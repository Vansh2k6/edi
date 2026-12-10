"""Print one federated run next to local-only and the pooled ceiling.

    python -m fl.mini.run_demo --profiles bank,hospital,mobile --rounds 15 --seed 42
"""

from __future__ import annotations

import argparse
import json

import numpy as np

from . import mini_fl as m


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--profiles", default="bank,hospital,mobile")
    ap.add_argument("--rounds", type=int, default=15)
    ap.add_argument("--epochs", type=int, default=8)
    ap.add_argument("--seed", type=int, default=42)
    args = ap.parse_args()

    profiles = [p.strip() for p in args.profiles.split(",") if p.strip()]
    unknown = [p for p in profiles if p not in m.PROFILES]
    if unknown:
        raise SystemExit(f"unknown profile(s): {unknown}. known: {sorted(m.PROFILES)}")

    # The seed selects the scenario; data generation is keyed by profile names.
    np.random.seed(args.seed)
    train, test = m.split(profiles, rows=500, test_rows=250)

    local = m.local_only(train, test, rounds=args.rounds, epochs=args.epochs)
    ceiling_model, ceiling = m.centralized_ceiling(train, test)
    history = m.run_federated(train, test, rounds=args.rounds, epochs=args.epochs, quiet=False)
    fed = history[-1].test_mae

    print("-" * 72)
    print(f"profiles       : {','.join(profiles)}")
    print(f"rows per node  : 500  (test {len(test)} rows)")
    print(f"local-only MAE : {local:6.3f} pts")
    print(f"federated MAE  : {fed:6.3f} pts  ({fed / local:.2%} of local-only)")
    print(f"ceiling MAE    : {ceiling:6.3f} pts  ({fed / ceiling:.2%} of ceiling)")
    print(f"R2 (fed)       : {m.r2(history[-1].model, test):.4f}")
    print(f"high-risk acc  : {m.high_risk_accuracy(history[-1].model, test):.4f}")
    print(f"artifact hash  : {history[-1].model.digest()}")
    print("-" * 72)

    frame = m.update_frame("fl_demo", "bank-1", 1, history[-1].model, 500)
    raw = m.encode(frame)
    print(f"sample update frame: {len(raw)} bytes (limit {m.FRAME_LIMIT})")
    print(json.dumps(frame)[:160] + " ...")

    ev = m.EvidenceEvent(
        type="update_received", round=1, node_id="hospital-1", profile="hospital",
        w=frame["w"], b=0.0, n=500, bytes_in=len(raw), sha256=history[-1].model.digest(),
    )
    for role in ("admin", "node", "public"):
        view = m.project(role, ev)
        print(f"{role:6s} sees: {json.dumps(view)[:100] if view else 'nothing'}")


if __name__ == "__main__":
    main()
