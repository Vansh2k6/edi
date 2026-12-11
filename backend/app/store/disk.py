"""Persistent filesystem blobs and SQLite metadata for a single-instance deployment."""

from __future__ import annotations

import os
import tempfile
from pathlib import Path


def data_directory() -> Path:
    directory = Path(os.environ.get("VAULT_DATA_DIR", ".data"))
    if not directory.is_absolute():
        directory = Path(__file__).resolve().parents[3] / directory
    directory.mkdir(parents=True, exist_ok=True)
    return directory.resolve()


class FilesystemBlobStore:
    def __init__(self, root: Path | None = None):
        self.root = (root or data_directory() / "blobs").resolve()
        self.root.mkdir(parents=True, exist_ok=True)

    def _path(self, object_key: str) -> Path:
        target = (self.root / object_key).resolve()
        if not target.is_relative_to(self.root) or target == self.root:
            raise ValueError("Invalid object key")
        return target

    def put(self, object_key: str, data: bytes) -> None:
        target = self._path(object_key)
        target.parent.mkdir(parents=True, exist_ok=True)
        fd, temporary = tempfile.mkstemp(prefix=".upload-", dir=target.parent)
        try:
            with os.fdopen(fd, "wb") as stream:
                stream.write(data)
                stream.flush()
                os.fsync(stream.fileno())
            os.replace(temporary, target)
        finally:
            Path(temporary).unlink(missing_ok=True)

    def get(self, object_key: str) -> bytes | None:
        path = self._path(object_key)
        return path.read_bytes() if path.is_file() else None

    def delete(self, object_key: str) -> bool:
        path = self._path(object_key)
        try:
            path.unlink()
            return True
        except FileNotFoundError:
            return False

    def exists(self, object_key: str) -> bool:
        return self._path(object_key).is_file()


def build_sqlite_stores():
    from app.store.supabase.container import SupabaseBundle

    path = data_directory() / "vault.sqlite3"
    bundle = SupabaseBundle(f"sqlite+aiosqlite:///{path.as_posix()}")
    return bundle.users, bundle.keys, bundle.kv, bundle.files, bundle.shares, bundle.audit
