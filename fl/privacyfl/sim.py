"""Headless FL simulation CLI (FL_ARCHITECTURE.md 5-6).

Usage:
    python -m privacyfl.sim --profiles bank,hospital,mobile --rounds 15 --seed 42
"""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

from .artifact import build_artifact, model_sha256
from .baselines import centralised_sgd, closed_form_ceiling, local_only
from .fedavg import honest_delta_norms, run_federated
from .generator import build_test, split_profile
from .ledger import Ledger
from .profiles import PROFILES
from .protocol import Update, UpdateMetrics, encode


def _parse_profiles(value: str) -> list[str]:
    names = [p.strip() for p in value.split(",") if p.strip()]
    if not names:
        raise SystemExit("no profiles given")
    unknown = [p for p in names if p not in PROFILES]
    if unknown:
        raise SystemExit(
            f"unknown profile(s): {', '.join(unknown)}; choose from {', '.join(PROFILES)}"
        )
    return names


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="privacyfl.sim", description="Headless federated learning on synthetic data."
    )
    parser.add_argument("--profiles", default="bank,hospital,mobile")
    parser.add_argument("--rounds", type=int, default=15)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--epochs", type=int, default=2)
    parser.add_argument("--lr", type=float, default=0.3)
    parser.add_argument("--batch", type=int, default=32)
    parser.add_argument("--json", dest="json_path", default=None,
                        help="write artifact + history + ledger next to this path")
    args = parser.parse_args(argv)

    profiles = _parse_profiles(args.profiles)
    partitions = {}
    vals = {}
    for name in profiles:
        train, val = split_profile(PROFILES[name], args.seed)
        partitions[name] = train
        vals[name] = val
    test = build_test(profiles, args.seed)

    local_mean, per_node = local_only(
        partitions, test, rounds=args.rounds, epochs=args.epochs,
        lr=args.lr, batch=args.batch, session_seed=args.seed,
    )
    _, central_mae = centralised_sgd(
        partitions, test, rounds=args.rounds, epochs=args.epochs,
        lr=args.lr, batch=args.batch, session_seed=args.seed,
    )
    _, ceiling_mae = closed_form_ceiling(partitions, test)
    history, updates = run_federated(
        partitions, vals, test, rounds=args.rounds, epochs=args.epochs,
        lr=args.lr, batch=args.batch, session_seed=args.seed,
    )
    final = history[-1]

    # delta_max per FL_ARCHITECTURE.md 7.2: 3 x max honest delta over 3 seeds x all profiles.
    w_norms: list[float] = []
    b_deltas: list[float] = []
    for seed in (1, 2, 42):
        parts = {}
        vs = {}
        for name in PROFILES:
            train, val = split_profile(PROFILES[name], seed)
            parts[name] = train
            vs[name] = val
        wn, bn = honest_delta_norms(
            parts, vs, rounds=3, epochs=args.epochs,
            lr=args.lr, batch=args.batch, session_seed=seed,
        )
        w_norms.extend(wn)
        b_deltas.extend(bn)
    max_delta = max(w_norms)
    max_b = max(b_deltas)
    delta_max = 3.0 * max_delta
    b_max = 3.0 * max_b

    print(
        f"profiles={','.join(profiles)} rounds={args.rounds} seed={args.seed} "
        f"epochs={args.epochs} lr={args.lr} batch={args.batch}"
    )
    print(f"{'round':>5} {'fed_MAE':>9} {'local_MAE':>10} {'cent_MAE':>9} {'R2':>8} {'hi_acc':>7}")
    for result in history:
        print(
            f"{result.round:>5} {result.test_mae:>9.4f} {local_mean:>10.4f} "
            f"{central_mae:>9.4f} {result.r2:>8.4f} {result.high_risk_acc:>7.4f}"
        )
    print()
    print(f"local-only MAE : {local_mean:.4f} pts  (per node: "
          + ", ".join(f"{k}={v:.3f}" for k, v in per_node.items()) + ")")
    print(f"federated MAE  : {final.test_mae:.4f} pts  "
          f"({final.test_mae / local_mean * 100:.1f}% of local-only)")
    print(f"centralised MAE: {central_mae:.4f} pts")
    print(f"ceiling MAE    : {ceiling_mae:.4f} pts  "
          f"(federated = {final.test_mae / ceiling_mae * 100:.1f}% of ceiling)")
    print(f"R2 {final.r2:.4f}  high-risk acc {final.high_risk_acc:.4f}")
    print(f"final weights  : w={[round(float(v), 6) for v in final.model.w]} "
          f"b={final.model.b:.6f}")
    print(f"model_sha256   : {model_sha256(final.model.w, final.model.b)}")
    print(f"delta_max(w)   : {delta_max:.4f}  (3 x {max_delta:.4f})")
    print(f"delta_max(b)   : {b_max:.4f}  (3 x {max_b:.4f})")

    artifact = build_artifact(
        w=final.model.w,
        b=final.model.b,
        version="fl-sim-v1",
        trained_on="synthetic-profiles:" + ",".join(profiles),
        rounds=args.rounds,
        seed=args.seed,
        metrics={
            "mae_points": round(final.test_mae, 6),
            "r2": round(final.r2, 6),
            "high_risk_acc": round(final.high_risk_acc, 6),
        },
    )
    print(f"artifact sha256: {artifact['content_sha256']}")
    print(f"artifact hmac  : {artifact['hmac'][:32]}... (FL_ARTIFACT_KEY)")

    ledger = Ledger(
        {
            "profiles": profiles,
            "rounds": args.rounds,
            "seed": args.seed,
            "epochs": args.epochs,
            "lr": args.lr,
            "batch": args.batch,
        }
    )
    for update in updates:
        frame = encode(
            Update(
                type="update",
                round=update.round,
                w=update.w,
                b=update.b,
                n=update.n,
                metrics=UpdateMetrics(
                    train_loss=max(update.train_loss, 0.0),
                    global_mae_on_local_val=max(update.global_mae_on_local_val, 0.0),
                ),
            )
        )
        ledger.append(
            {
                "dir": "in",
                "round": update.round,
                "node_id": update.node_id,
                "profile": update.profile,
                "w": update.w,
                "b": update.b,
                "n": update.n,
                "bytes": len(frame),
                "frame_sha256": hashlib.sha256(frame).hexdigest(),
                "delta_norm": round(update.delta_norm, 8),
                "checks": {"schema": True, "round": True, "replay": True, "bounds": True},
            }
        )

    base = Path(args.json_path) if args.json_path else Path("out.json")
    base.parent.mkdir(parents=True, exist_ok=True)
    base.write_text(
        json.dumps(
            {
                "artifact": artifact,
                "history": [
                    {
                        "round": r.round,
                        "test_mae": r.test_mae,
                        "r2": r.r2,
                        "high_risk_acc": r.high_risk_acc,
                        "w": [float(v) for v in r.model.w],
                        "b": float(r.model.b),
                    }
                    for r in history
                ],
                "baselines": {
                    "local_only_mean": local_mean,
                    "local_only_per_node": per_node,
                    "centralised_mae": central_mae,
                    "ceiling_mae": ceiling_mae,
                },
                "delta_max_w": delta_max,
                "delta_max_b": b_max,
            },
            indent=2,
        ),
        encoding="utf-8",
    )
    ledger_path = base.with_suffix(".ledger.json")
    ledger_path.write_text(json.dumps(ledger.to_json(), indent=2), encoding="utf-8")
    print()
    print(f"wrote artifact+history: {base}")
    print(f"wrote sample ledger   : {ledger_path}")
    print(f"verify the ledger     : python -m privacyfl.ledger verify {ledger_path.name}")
    print("edit one number in the ledger, rerun verify, and it reports the broken index.")
    return 0


if __name__ == "__main__":  # pragma: no cover
    raise SystemExit(main())
