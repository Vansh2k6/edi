"""Hash-chained, admin-only transfer ledger (FL_ARCHITECTURE.md 8.5).

Chain rule: ``hash = sha256(prev || canonical_json(entry_without_hash))``.
Run ``python -m privacyfl.ledger verify FILE`` to check a saved ledger offline.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
from pathlib import Path

from .artifact import canonical_json_bytes

ZERO_HASH = "0" * 64


def entry_hash(prev: str, entry_without_hash: dict) -> str:
    return hashlib.sha256(
        prev.encode("utf-8") + canonical_json_bytes(entry_without_hash)
    ).hexdigest()


def _same_fields(left: object, right: object) -> bool:
    if isinstance(left, dict) and isinstance(right, dict):
        return left.keys() == right.keys() and all(
            _same_fields(v, right[k]) for k, v in left.items()
        )
    if isinstance(left, list) and isinstance(right, list):
        return len(left) == len(right) and all(
            _same_fields(a, b) for a, b in zip(left, right, strict=True)
        )
    if isinstance(left, bool) or isinstance(right, bool):
        return type(left) is type(right) and left == right
    return left == right


def verify_chain(
    entries: list[dict], canonical_bodies: list[str] | None = None
) -> tuple[bool, int | None]:
    """Return (ok, first_broken_index). ``None`` index means the chain is valid."""
    prev = ZERO_HASH
    if canonical_bodies is not None and len(canonical_bodies) != len(entries):
        return False, 0
    for index, entry in enumerate(entries):
        if entry.get("i") != index:
            return False, index
        if entry.get("prev") != prev:
            return False, index
        body = {k: v for k, v in entry.items() if k != "hash"}
        if canonical_bodies is None:
            expected = entry_hash(prev, body)
        else:
            try:
                canonical = canonical_bodies[index]
                if not _same_fields(json.loads(canonical), body):
                    return False, index
                expected = hashlib.sha256(
                    prev.encode("utf-8") + canonical.encode("utf-8")
                ).hexdigest()
            except (ValueError, TypeError):
                return False, index
        if expected != entry.get("hash"):
            return False, index
        prev = entry["hash"]
    return True, None


class Ledger:
    def __init__(self, config: dict | None = None) -> None:
        self.entries: list[dict] = []
        if config is not None:
            config_sha = hashlib.sha256(canonical_json_bytes(config)).hexdigest()
            self.append({"dir": "config", "config_sha256": config_sha})

    def append(self, data: dict) -> dict:
        prev = self.entries[-1]["hash"] if self.entries else ZERO_HASH
        entry = {"i": len(self.entries), **data, "prev": prev}
        entry["hash"] = entry_hash(prev, entry)
        self.entries.append(entry)
        return entry

    @property
    def head(self) -> str:
        return self.entries[-1]["hash"] if self.entries else ZERO_HASH

    def to_json(self) -> dict:
        return {"entries": self.entries, "head": self.head}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="privacyfl.ledger", description="Verify a transfer ledger."
    )
    sub = parser.add_subparsers(dest="command", required=True)
    verify = sub.add_parser("verify", help="recompute the hash chain")
    verify.add_argument("path", help="ledger JSON file")
    args = parser.parse_args(argv)

    if args.command != "verify":
        parser.error("unknown command")
        return 2

    data = json.loads(Path(args.path).read_text("utf-8"))
    if isinstance(data, dict):
        entries = data.get("entries", [])
        head = data.get("head")
        canonical_bodies = data.get("canonical_bodies")
    else:
        entries = data
        head = None
        canonical_bodies = None

    ok, broken = verify_chain(entries, canonical_bodies)
    if not entries:
        print("FAIL: empty ledger")
        return 1
    if not ok:
        print(f"FAIL: chain broken at entry {broken}")
        return 1
    if head is not None and head != entries[-1]["hash"]:
        print(
            f"FAIL: head mismatch (stored {head[:12]}..., computed {entries[-1]['hash'][:12]}...)"
        )
        return 1
    print(f"OK: {len(entries)} entries, head {entries[-1]['hash']}")
    return 0


if __name__ == "__main__":  # pragma: no cover
    sys.exit(main())
