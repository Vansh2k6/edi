"""FL coordinator services (Phase 2).

These modules import the single-source protocol/projection/ledger/artifact
definitions from the ``privacyfl`` package (``fl/``). The symbol definitions
live in that package only; nothing is re-implemented here.

Session, artifact and ledger state lives in KV and in-process memory for
now (FL_ARCHITECTURE 8.5): data survives only for the life of this backend
process until Postgres/Redis replace the in-memory stores.
"""
