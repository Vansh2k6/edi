# AGENT.md — Personal Data Privacy Vault (VIT-IND-05)

Operating manual for AI coding agents and humans working in this repo.
Place at repo root. `decision.md` and `tasks.md` live in `/docs` next to `PRD.md` and `ARCHITECTURE.md`.

> Root copy. Canonical source: `CONTEXT/AGENT.md`. If they diverge, `CONTEXT/AGENT.md` wins until reconciled.

---

## 1. What this project is

A privacy vault where users store sensitive files (identity, financial, medical, location, communication) **encrypted in the browser** before upload, share them through expiring/revocable links, and see a privacy-risk score per file. A **simulated** federated-learning (FL) pipeline trains the risk model without centralizing data. Every sensitive action lands in a hash-chained audit log. Baseline: India DPDP Act 2023 (technical controls only, not legal certification).

**Root promise:** the backend must never be able to obtain plaintext user files, the vault passphrase, or any key that decrypts them.
This promise is only true if **ADR-002 is resolved as Option A**. Until it is, write no UI copy, README text, or comments claiming "zero-knowledge" or "the platform cannot read your data".

---

## 2. Source-of-truth order

1. `docs/decision.md` — Accepted ADRs override everything below.
2. `docs/ARCHITECTURE.md`
3. `docs/PRD.md`

Rules:
- **Open ADR governs your task → stop.** Do not guess. Mark the task `[!] BLOCKED: ADR-xxx` in `tasks.md` and pick an unblocked task.
- **Two docs contradict and no ADR covers it → do not choose silently.** Add a row to "Spec gaps" in `decision.md` and ask the human.
- Never edit `PRD.md` / `ARCHITECTURE.md` to make code "match". Change the ADR, then patch the docs in a dedicated commit.

---

## 3. Security invariants (a PR violating any of these is rejected)

| # | Invariant |
|---|---|
| I1 | Plaintext file bytes, vault passphrase, passphrase-derived keys, KEK, DEKs, Share Keys and Recovery Keys are **never** sent to, logged by, or stored on the backend in usable form. |
| I2 | No backend code path decrypts user vault content or unwraps user keys. Backend crypto is limited to: password hashing, JWT, TOTP secret protection, audit HMAC, checksum verification. |
| I3 | The DB stores **no file bytes**. Blobs live in MinIO; DB holds pointers, wrapped keys, metadata (§5 of ARCHITECTURE). |
| I4 | Client secrets live in JS memory only. **Never** `localStorage`, `sessionStorage`, cookies, or Zustand `persist` for auth/key state. Access token: memory. Refresh token: httpOnly cookie. |
| I5 | The Share Key exists only in the URL hash fragment and browser memory. Never in a request path, query string, header, body, or log. Strip it from history with `history.replaceState` after reading. |
| I6 | Every sensitive action emits an audit event through the audit pipeline only. **Never write to `TBL_AUDIT_TRAIL` directly.** The table is insert-only (DB role has no UPDATE/DELETE). |
| I7 | Authorization comes from the token. `user_id` is **never** read from a request body or path for ownership decisions. Every query on user data is scoped by owner; non-owned resources return 404. |
| I8 | No request/response bodies logged on `/auth/*`, `/vault/*`, `/shares/*`. Log redaction middleware is mandatory. |
| I9 | No hand-rolled crypto. Client: WebCrypto + one vetted Argon2id WASM lib. Server: `cryptography`. No ECB, no unauthenticated modes, no IV reuse. |
| I10 | Never load model artifacts with `joblib`/`pickle` from storage. FL model artifacts are JSON (ADR-014). |
| I11 | Expiry and revocation are enforced **at request time** in the query, never only by the hourly Celery job. |
| I12 | Third-party scripts are forbidden on `/register/*`, `/login/*`, `/vault/*`, `/recover`, `/share/*`. Strict CSP, no inline scripts, no `dangerouslySetInnerHTML`. |

---

## 4. Vocabulary — four different secrets, never conflate them

| Term | What it is | Held by | Server may see it? |
|---|---|---|---|
| Login password | Account auth (bcrypt/argon2 hashed) | User, server hash | Hash only |
| Vault passphrase | Derives the key that protects the KEK (ADR-003) | User memory / client RAM | **Never** |
| MFA backup codes | 10 one-time codes for TOTP fallback | User; hashed at rest | Hashes only |
| Recovery Key | Random 256-bit key wrapping a KEK backup; shown once as base58(+checksum) | User (paper) | **Never** |
| PWK | Passphrase Wrapping Key = HKDF(Argon2id(passphrase)) — ADR-003 | Client RAM | **Never** |
| KEK | Random 256-bit key; wraps every DEK | Client RAM; wrapped blobs on server | Wrapped only |
| DEK | Per-file AES-256-GCM key | Client RAM; wrapped on server | Wrapped only |
| Share Key | Random AES-256 key per share link; re-wraps DEKs | URL fragment | **Never** |

Use these exact names in code, variables, API fields and UI copy. `recovery` always means Recovery Key; MFA codes are always `backup_codes`.

---

## 5. Stack (locked unless an ADR says otherwise)

| Layer | Tech |
|---|---|
| Frontend | React 18 + TypeScript (strict) + Vite, React Router v6, Zustand, Axios |
| Client crypto | WebCrypto AES-256-GCM, HKDF, SHA-256; Argon2id via WASM (library per ADR-015) |
| Backend | Python 3.11+, FastAPI, Pydantic v2, SQLAlchemy 2.0 async, Alembic |
| Auth | JWT via **PyJWT** (ADR-015), `pyotp` TOTP |
| Workers | Celery + Redis (broker), Celery Beat for schedules |
| Data | PostgreSQL 15, Redis 7, MinIO (S3), HashiCorp Vault (persistent, not dev-mode — ADR-004) |
| Scan | ClamAV via `pyclamd` — best-effort only (ADR-007) |
| FL | Flower, scikit-learn linear model, weights as JSON (ADR-014) |
| Edge | Nginx (TLS 1.3, HSTS, rate limits) |
| CI | GitHub Actions: ruff, pytest, semgrep, pip-audit, eslint, tsc, vitest |

---

## 6. Repo layout

```
/frontend
  /src/crypto        # framework-agnostic; NO React imports; 100% unit-tested
  /src/features      # auth, vault, share, consent, risk, audit, admin
  /src/api           # Axios client, interceptors
/backend
  /app/api/v1        # routers: auth, vault, shares, consent, risk, fl, audit, admin
  /app/services      # ingestion, classification, sharing, risk, audit, notifications
  /app/workers       # celery tasks
  /app/models        # SQLAlchemy
  /app/core          # config, security, errors, logging/redaction
  /migrations        # Alembic
  /tests             # unit, integration, security (sec_XX_*.py)
/fl                  # coordinator, node image, synthetic data generator
/infra               # docker-compose.yml, nginx, vault config/init scripts
/docs                # PRD.md ARCHITECTURE.md decision.md tasks.md
AGENT.md
```

---

## 7. Conventions

**API**
- Base `/api/v1`. Envelope: `{status, data, error:{code,message}}`. Error codes exactly as ARCHITECTURE §8.1.
- Pydantic models with `extra="forbid"`. Every route declares its auth dependency explicitly (`require_onboarding`, `require_user`, `require_admin`).
- Rate limits per ARCHITECTURE §9, Redis sliding window, `Retry-After` on 429.
- 404 (not 403) for resources the caller does not own.

**Database**
- Every schema change = Alembic migration with working downgrade. No manual DDL.
- Enumerated string columns (`Data_Status`, `Identity_Status`, `Consent_Status`, …) get a CHECK constraint or enum defined in one place.
- Timestamps `TIMESTAMPTZ`, UTC.
- **Phase 0 temp backend:** `DATABASE_URL` unset (or `memory`) → in-memory store (SQLite shared-connection). Set `DATABASE_URL=postgresql+asyncpg://…` (Supabase) to switch without code changes. Alembic remains authoritative for Postgres.

**Crypto (client)**
- AES-256-GCM, 96-bit random IV from `crypto.getRandomValues`, 128-bit tag, fresh IV for every encryption.
- Domain separation via HKDF labels (`vault/pwk/v1`, `vault/meta/v1`). Labels are constants in one file.
- Argon2id parameters are read from the stored `kdf_params`, never hard-coded at call sites.
- Recovery Key text format: Base58 with checksum, grouped for readability; validate checksum before attempting unwrap.
- Prefer non-extractable `CryptoKey` objects wherever the flow permits.
- Errors from decryption surface as typed errors (`WrongPassphrase`, `TamperedCiphertext`, `ChecksumMismatch`) — never raw exceptions to UI.

**Frontend**
- TS `strict`, no `any` in `/src/crypto`. Crypto runs in a module with no DOM/React dependency so it can be tested in Node + Web Worker.
- Long crypto (Argon2id, file encrypt) runs in a Web Worker; UI shows progress.

**Backend**
- Async everywhere; no blocking I/O in request handlers.
- Constant-time comparison (`hmac.compare_digest`) for tokens/hashes.
- Config via env / Vault; no secrets in repo or compose file. `.env.example` has placeholders only.

---

## 8. Testing & Definition of Done

A task is done only when **all** are true:
1. Acceptance criteria in `tasks.md` are met and checked off.
2. Unit tests + at least one integration test. Crypto code additionally needs: round-trip, tamper (flip 1 bit → fail), wrong-key, and IV-uniqueness tests.
3. If the task maps to a `SEC-xx` test, that test exists and passes in CI.
4. `ruff`, `tsc --noEmit`, `eslint`, `pytest`, `vitest`, `semgrep`, `pip-audit` all green.
5. PR security checklist (§11) completed in the PR description.
6. Docs touched if behavior changed; `tasks.md` status updated.

Negative tests are not optional: for every endpoint, test unauthenticated, wrong-user (IDOR), expired token, and missing-MFA.

---

## 9. Workflow rules for agents

- Work **one task at a time**, in dependency order from `tasks.md`. Read the referenced ARCHITECTURE/PRD sections and any ADR tagged on the task before writing code.
- Small PRs: one task, one PR. No drive-by refactors.
- If a task's ADR is Open → blocked (see §2). If an ADR is Accepted with "Amended" notes, follow the amendment.
- Do not add features, endpoints, tables, or dependencies not in `tasks.md`. If you believe something is missing, propose it in `decision.md → Spec gaps`.
- Never weaken a security invariant to make a test or demo pass. Raise it.
- When unsure whether something touches a plaintext/key boundary, assume it does and ask.

---

## 10. Out of scope (do not build, do not scaffold)

Blockchain ledger · ZK-SNARK/STARK identity · verifiable claims · live multi-org FL · automated KYC · data-source connectors · FIDO2 · Kubernetes · differential privacy / secure aggregation. (PRD §3, §9; ARCHITECTURE §17.)

Any UI that shows FL must display the **"Simulated — container-isolated nodes on synthetic data"** banner. Never describe MVP FL as solving real inter-organization data siloing.

---

## 11. PR security checklist (paste into every PR)

- [ ] No plaintext/key material added to any request, response, log, DB column, or Redis key
- [ ] Ownership derived from token; IDOR test added
- [ ] Expiry/revocation enforced in-query
- [ ] Audit event emitted via pipeline for each sensitive action
- [ ] No new browser storage use; no new third-party script
- [ ] Inputs validated (Pydantic `extra="forbid"`, size limits)
- [ ] Errors leak no internals; codes match §8.1
- [ ] New crypto: IV uniqueness, AEAD, tamper test present
- [ ] Dependencies scanned (`pip-audit`, `npm audit`)

---

## 12. Commands (created in task T0.5 — treat as the contract)

```
make up            # docker compose --profile core up -d   (postgres, redis, minio, vault, backend, frontend, nginx)
make up-full       # + celery, celery-beat, clamav, fl-node-1..3
make down
make migrate       # alembic upgrade head
make test          # backend pytest + frontend vitest
make test-sec      # SEC-xx suite
make lint          # ruff, eslint, tsc
make seed-fl       # generate synthetic FL data
make audit-verify  # run hash-chain integrity check
```

Local Phase-0 fallback (no Docker on this machine): `make test-local` runs pytest with the in-memory DB + frontend vitest.
