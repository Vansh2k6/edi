"""Supabase (Postgres + Storage) implementations of the store Protocols.

Migration map (in-memory → Supabase):
- MemoryUserStore      → SupabaseUserStore      (table ``app_user``)
- MemoryKeyStore       → SupabaseKeyStore       (``kek_blob`` / ``recovery_blob`` /
                                                  ``recovery_confirmation``)
- MemoryKV             → SupabaseKVStore        (``kv_entry`` with ``expires_at``)
- FileRegistry         → SupabaseFileRegistry   (``vault_file``)
- MemoryBlobStore      → SupabaseBlobStore      (Supabase Storage bucket,
                                                 private, service-role key)

Everything is flipped by config: VAULT_DB_BACKEND=supabase +
VAULT_BLOB_BACKEND=supabase + DATABASE_URL. Zero call-site changes elsewhere —
this package is the seam store/base.py promised. The frontend NEVER receives
Supabase credentials (I1/I2): the browser keeps talking only to FastAPI.
"""
