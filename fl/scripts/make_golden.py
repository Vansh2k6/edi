"""Generate fl/spec/golden.json. Python is the source of truth (5.7).

Run from the fl/ directory:
    python scripts/make_golden.py
"""

from __future__ import annotations

import hashlib
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from privacyfl.artifact import build_artifact
from privacyfl.generator import generate, split_profile
from privacyfl.model import train_local
from privacyfl.policy import org_score
from privacyfl.prng import fnv1a32, mulberry32, stream_seed
from privacyfl.profiles import PROFILES

STRINGS = ["", "abc", "privacyfl", "category_sensitivity", "session|bank|data"]
PRNG_SEEDS = [0, 1, 42]
ORG_INPUTS = [
    (1.00, 0, 0.0, 0, 0, 0.0),
    (1.00, 1, 0.5, 0, 0, 0.0),
    (1.00, 5, 1.5, 1, 1, 0.0),
    (0.60, 3, 0.7, 0, 1, 2.0),
    (0.85, 2, 1.2, 1, 0, 1.0),
    (1.00, 4, 0.0, 0, 0, 0.0),
    (0.60, 2, 1.5, 1, 0, -1.0),
    (0.85, 5, 1.0, 0, 1, 3.0),
    (1.00, 0, 1.5, 1, 1, 0.0),
    (0.60, 1, 0.3, 1, 0, 0.5),
]


def main() -> int:
    fnv = {s: fnv1a32(s) for s in STRINGS}

    prng: dict[str, list[float]] = {}
    for seed in PRNG_SEEDS:
        gen = mulberry32(seed)
        prng[str(seed)] = [gen() for _ in range(5)]

    rows: dict[str, list[dict]] = {}
    for name in ("bank", "hospital", "gov", "mobile"):
        ds = generate(PROFILES[name], 5, "data", 42)
        rows[name] = [
            {
                "x": [float(v) for v in ds.x[i]],
                "y": float(ds.y[i]),
                "age_raw": float(ds.age_raw[i]),
                "category": int(ds.category[i]),
                "share_count": int(ds.share_count[i]),
                "mismatch": float(ds.mismatch[i]),
                "long_expiry": float(ds.long_expiry[i]),
            }
            for i in range(5)
        ]

    org = []
    for w_cat, share_count, age_raw, mismatch, long_expiry, noise in ORG_INPUTS:
        value = org_score(
            w_cat=w_cat,
            share_count=share_count,
            age_raw=age_raw,
            mismatch=float(mismatch),
            long_expiry=float(long_expiry),
            noise=noise,
            mult=PROFILES["bank"].multipliers,
        )
        org.append(
            {
                "inputs": {
                    "w_cat": w_cat,
                    "share_count": share_count,
                    "age_raw": age_raw,
                    "mismatch": mismatch,
                    "long_expiry": long_expiry,
                    "noise": noise,
                },
                "expected": value,
            }
        )

    train, val = split_profile(PROFILES["bank"], 42)
    gen = mulberry32(stream_seed(42, "bank", "train_r1"))
    result = train_local(train, val, epochs=2, lr=0.1, batch=32, next_unit=gen)
    local_round = {
        "bank_r1": {
            "w": [float(v) for v in result.model.w],
            "b": float(result.model.b),
            "n": result.n,
            "train_loss": result.train_loss,
            "global_mae_on_local_val": result.global_mae_on_local_val,
        }
    }

    artifact = build_artifact(
        w=[0.0, 0.0, 0.0, 0.0, 0.0],
        b=0.0,
        version="golden",
        trained_on="synthetic",
        rounds=0,
        seed=42,
        metrics={"mae_points": 0.0, "r2": 0.0, "high_risk_acc": 0.0},
        key=b"golden-test-key",
    )

    thousand = "a" * 1000
    golden = {
        "fnv1a32": fnv,
        "prng": prng,
        "rows": rows,
        "org_score": org,
        "local_round": local_round,
        "artifact_content_sha256": artifact["content_sha256"],
        "artifact_hmac": artifact["hmac"],
        "sha256_vectors": {
            "": hashlib.sha256(b"").hexdigest(),
            "abc": hashlib.sha256(b"abc").hexdigest(),
            "1000": hashlib.sha256(thousand.encode("utf-8")).hexdigest(),
        },
    }

    out = Path(__file__).resolve().parents[1] / "spec" / "golden.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(golden, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    print(f"wrote {out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
