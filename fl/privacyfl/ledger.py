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
    return hashlib.sha256(prev.encode("utf-8") + canonical_json_bytes(entry_without_hash)).hexdigest()


def verify_chain(entries: list[dict]) -> tuple[bool, int | None]:
    """Return (ok, first_broken_index). ``None`` index means the chain is valid."""
    prev = ZERO_HASH
    for index, entry in enumerate(entries):
        if entry.get("i") != index:
            return False, index
        if entry.get("prev") != prev:
            return False, index
        body = {k: v for k, v in entry.items() if k != "hash"}
        if entry_hash(prev, body) != entry.get("hash"):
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
    parser = argparse.ArgumentParser(prog="privacyfl.ledger", description="Verify a transfer ledger.")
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
    else:
        entries = data
        head = None

    ok, broken = verify_chain(entries)
    if not entries:
        print("FAIL: empty ledger")
        return 1
    if not ok:
        print(f"FAIL: chain broken at entry {broken}")
        return 1
    if head is not None and head != entries[-1]["hash"]:
        print(f"FAIL: head mismatch (stored {head[:12]}..., computed {entries[-1]['hash'][:12]}...)")
        return 1
    print(f"OK: {len(entries)} entries, head {entries[-1]['hash']}")
    return 0


if __name__ == "__main__":  # pragma: no cover
    sys.exit(main())
