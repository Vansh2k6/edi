# Privacy Vault — Complete Project Handbook

> Latest account, email and automatic FL behaviour: see
> [11 December 2026 runbook](docs/FINALISATION_RUNBOOK.md). Historical status and
> forward-plan statements below have not all been rewritten to match that change.

**Project:** Personal Data Privacy Vault (VIT-IND-05)
**Tagline:** *Cyber-Defense: Personal Data Privacy Vault using Privacy-Preserving AI & Encryption*
**Document status:** Full as-built implementation record + complete forward plan
**Code baseline:** `main` @ `beae46e` plus the current uncommitted working-tree changes (sphere background, admin sub-routes, placeholder Recovery Key)
**Last updated:** 8 December 2026

> This is the single, complete picture of the project: what exists today, how it is built, how it stores and protects data, how it is accessed, how sharing/consent/FL will work, and what is still only planned. It is written to be read top-to-bottom by a new engineer, an evaluator, or an AI agent picking the repo up cold.
>
> Where the original specification (`CONTEXT/ARCHITECTURE (1).md`, `CONTEXT/PRD (2).md`) and the *actual code* disagree, this document tells you both and marks the deviation. Nothing here is aspirational unless it is explicitly labelled **PLANNED**.

---

## Table of contents

1. [Executive summary](#1-executive-summary)
2. [Product definition and scope](#2-product-definition-and-scope)
3. [Status at a glance — implemented, partial, planned](#3-status-at-a-glance--implemented-partial-planned)
4. [System architecture (as-built and target)](#4-system-architecture-as-built-and-target)
5. [Repository layout and file map](#5-repository-layout-and-file-map)
6. [Technology stack — spec vs. reality](#6-technology-stack--spec-vs-reality)
7. [Security model: invariants, threat model, who can decrypt what](#7-security-model-invariants-threat-model-who-can-decrypt-what)
8. [Key hierarchy and client cryptography](#8-key-hierarchy-and-client-cryptography)
9. [Authentication and onboarding, end to end](#9-authentication-and-onboarding-end-to-end)
10. [Database: schema, storage semantics, and access patterns](#10-database-schema-storage-semantics-and-access-patterns)
11. [Blob storage, upload and download pipelines](#11-blob-storage-upload-and-download-pipelines)
12. [Authorization and access control](#12-authorization-and-access-control)
13. [Frontend: routes, shell, state, pages](#13-frontend-routes-shell-state-pages)
14. [Theme and design system](#14-theme-and-design-system)
15. [Sharing (link-based, item-level) — design and implementation plan](#15-sharing-link-based-item-level--design-and-implementation-plan)
16. [Consent gateway and application access (planned)](#16-consent-gateway-and-application-access-planned)
17. [Privacy risk engine](#17-privacy-risk-engine)
18. [Federated learning — how it will actually work](#18-federated-learning--how-it-will-actually-work)
19. [Audit trail (hash-chained) — design and implementation plan](#19-audit-trail-hash-chained--design-and-implementation-plan)
20. [Zero-knowledge assertions, erasure, retention, notifications](#20-zero-knowledge-assertions-erasure-retention-notifications)
21. [API reference — implemented and planned](#21-api-reference--implemented-and-planned)
22. [Testing, quality gates, and CI](#22-testing-quality-gates-and-ci)
23. [Local development, configuration, and operations](#23-local-development-configuration-and-operations)
24. [Roadmap: phases mapped to reality](#24-roadmap-phases-mapped-to-reality)
25. [Deviation register and known limitations](#25-deviation-register-and-known-limitations)
26. [Architecture decision record index](#26-architecture-decision-record-index)
27. [Appendix A — glossary](#appendix-a--glossary)
28. [Appendix B — file-by-file reference](#appendix-b--file-by-file-reference)

---

## 1. Executive summary

Privacy Vault is a **client-side encrypted personal data vault**. A user registers, verifies email, sets a **vault passphrase** that never leaves the browser, enrols TOTP MFA, and then uploads files that are **encrypted with AES-256-GCM in the browser before they touch the network**. The server receives ciphertext, an opaque *wrapped* copy of the file key, an encrypted filename, and non-sensitive metadata (category, size, timestamps, a provisional risk score).

The backend is architecturally **blind** to content, filenames, the passphrase, the Key Encryption Key (KEK), the per-file Data Encryption Keys (DEKs), the Recovery Key, and any future Share Key. It holds opaque base64 blobs it cannot interpret. There is no endpoint anywhere that returns a plaintext key.

What is built today is a **vertical slice through Phases 1–3**: full authentication, full client-side key ceremony, full encrypted upload/download, a live dashboard and file browser, and a Supabase-backed persistence layer selectable by environment flag with an in-memory fallback. What is **not** built yet: link sharing, the application-consent gateway, risk scoring (beyond a placeholder), the hash-chained audit log, the zero-knowledge assertion service, erasure/retention jobs, admin surfaces, and the entire federated-learning pipeline. Those parts exist as specification, schemas, ADRs and UI placeholders.

The three headline differentiators of the finished product are:

1. **Envelope encryption with client-held keys** — the platform literally cannot decrypt a vault. Proven by construction, not by policy.
2. **A privacy-risk score per file**, computed by an explainable deterministic rule engine and optionally blended (60/40) with a linear model trained by **simulated federated learning** across three container-isolated nodes on synthetic data — "intelligence moves, data doesn't".
3. **A tamper-evident hash-chained audit trail** of every sensitive action, plus DPDP-aligned consent records and crypto-shredding erasure.

The current codebase is ~2,500 lines of Python in `backend/app`, ~4,700 lines of TypeScript/TSX in `frontend/src`, 76 backend test functions and 18 frontend test files (~80 tests). It runs locally with FastAPI on `:8000` and Vite on `:5173`, with `/api` proxied.

---

## 2. Product definition and scope

### 2.1 Problem

Users hand identity documents, bank statements, medical reports, location history and chat exports to dozens of applications with no real control over storage, reuse, sharing or retention — including reuse in AI training. Existing "cloud storage" answers trust the provider. This project answers with mathematics: encrypt before upload, keep the keys client-side, and make every access decision explicit, time-boxed, revocable and auditable.

### 2.2 Goals (from the PRD, with implementation reality)

| ID | Goal | Reality today |
|---|---|---|
| G1 | Register, verify identity, set up a client-side encrypted vault protected by a user-derived key the DB never stores in plaintext | **Built.** Full ceremony, opaque blobs only |
| G2 | Upload, classify, encrypt client-side (envelope, AES-256-GCM), store in object storage | **Built** (Supabase Storage or in-memory blob store; MinIO is the documented production target) |
| G3 | Grant/manage/revoke time-boxed, item-scoped access for registered applications | **Planned.** No consent endpoints yet; `/consent` is a placeholder route |
| G4 | Zero-knowledge attribute proofs (e.g. Age ≥ 18 without revealing DOB) | **Planned.** Design only (`/zk` section of the architecture) |
| G5 | Simulated federated learning round without centralising raw data | **Planned.** `fl/` is empty; no FL endpoints; admin FL page is a placeholder |
| G6 | Every access, share and admin action in a tamper-evident audit trail | **Planned.** No audit table, no emitter, no UI |
| G7 | Mandatory TOTP MFA before any data is stored or shared | **Built.** MFA is mandatory; the full-scope token carries `mfa_verified: true` |

### 2.3 Non-goals for the MVP

- Production blockchain ledger (the audit log is a SHA-256/HMAC hash chain in Postgres).
- General-purpose zk-SNARK circuits (a concrete commitment + range/predicate protocol instead).
- A live multi-organisation FL network (three simulated Docker containers on synthetic data).
- Automated KYC / government-ID integration.
- FIDO2/WebAuthn, Kubernetes, differential privacy, secure aggregation.
- Structured data-source connectors, import/sync.

### 2.4 Personas

| Persona | What they do in the product |
|---|---|
| **Individual (citizen)** | Owns the vault. Uploads documents, unlocks with a passphrase, downloads/decrypts, creates share links, approves or denies app requests, watches the risk score and audit trail. Not a security expert — the UI translates crypto into plain language. |
| **Organisation (bank / hospital / department)** | Mostly API-driven: submits consent requests, exchanges an API key + grant for a scoped token, streams permitted ciphertext + re-wrapped DEKs. Appears in the user's consent inbox as a request card. |
| **Platform admin / security team** | Monitors system stats, triages alerts, verifies the audit chain, registers applications, runs and deploys FL sessions. Sees metadata, never content. |

### 2.5 The root promise

> The backend must never be able to obtain plaintext user files, the vault passphrase, or any key that decrypts them.

This promise is only true under **ADR-002 Option A** (server never receives or returns a plaintext KEK). The codebase implements Option A. Until that ADR is formally marked Accepted, the project rule is: **write no UI copy, README text or comment claiming "zero-knowledge" or "the platform cannot read your data."** The honest phrasing is "client-side encrypted vault" — the server holds ciphertext and opaque wrapped keys only.

---

## 3. Status at a glance — implemented, partial, planned

### 3.1 Feature matrix

| Area | Status | Notes |
|---|---|---|
| Email registration + OTP | ✅ Implemented | OTP returned as `dev_otp` (no SMTP yet); abandoned registrations resume |
| Onboarding-scope JWT | ✅ Implemented | 30-minute token, accepted only on onboarding routes |
| Two-step login + TOTP | ✅ Implemented | Password → session token → TOTP or backup code → full JWT |
| TOTP replay protection | ✅ Implemented | Last accepted time-step stored per user; earlier steps refused |
| MFA retry after wrong code | ✅ Implemented | Session survives a failed code; attempts counter + rate limit bound brute force |
| Backup codes | ✅ Implemented | 10 codes, SHA-256 hashes at rest, single use |
| Refresh-token rotation | ✅ Implemented | Opaque token, httpOnly cookie, hashed in KV, rotated on use |
| Logout blacklist | ✅ Implemented | `jti` blacklisted for the token's remaining lifetime |
| Rate limiting | ✅ Implemented | In-memory sliding window; per-IP for auth, per-user for vault |
| Argon2id → PWK → KEK wrapping | ✅ Implemented | `hash-wasm` Argon2id + HKDF domain separation |
| Recovery Key (base58check) | ✅ Implemented | Generated client-side, shown once, wraps the KEK |
| Encrypted filename | ✅ Implemented | AES-GCM under the file DEK, AAD binds `data_id` |
| Client upload pipeline | ✅ Implemented | classify → DEK → encrypt → checksum → wrap DEK → multipart POST |
| Browser-side classifier | ✅ Implemented | Magic bytes, filename rules, Aadhaar/Verhof, PAN, IFSC regex |
| Server checksum verification | ✅ Implemented | SHA-256 of received ciphertext must equal `X-Checksum-SHA256` |
| File list / detail / stats / delete / category override | ✅ Implemented | All owner-scoped |
| Download + client decrypt | ✅ Implemented | Checksum verified before decrypt; typed crypto errors |
| Dashboard (live data) | ✅ Implemented | Stats + recent files, filenames decrypted client-side |
| Files browser + upload modal | ✅ Implemented | Filter, per-row download, phase-labelled progress |
| One-time secrets overlay | ✅ Implemented | Recovery Key + backup codes shown once over the dashboard |
| Ambient 3D background | ✅ Implemented | Wireframe **sphere** + lime core + node field (was a cylinder "drum") |
| Supabase Postgres store | ✅ Implemented | Six tables, idempotent DDL, sync-over-async bridge |
| Supabase Storage blobs | ✅ Implemented | Private bucket via service-role REST |
| In-memory store/blob fallback | ✅ Implemented | Default when env flags are unset |
| Link sharing | ✅ Implemented | `/sharing` (Link Shares tab), `/share/:shareId` recipient page, backend `/api/v1/shares/*` |
| Consent gateway | 🟡 Planned | Consolidated into the `App Consent` tab under `/sharing` (`/consent` redirects to `/sharing`) |
| Privacy risk rule engine | 🟡 Partial | Upload stores fixed `risk_score = 40`, `risk_category = "medium"`; UI chip thresholds exist |
| Audit trail | 🟡 Planned | No table, no emitter, `/audit` placeholder |
| Alerts | 🟡 Planned | `/alerts` placeholder |
| Settings | 🟡 Planned | `/settings` placeholder; `changePassword` client exists but is unused by UI |
| Admin surfaces | 🟡 Placeholder routes | `/admin`, `/admin/users`, `/admin/fl`, `/admin/audit` render headings |
| Federated learning | 🟡 Planned | `fl/` empty; no Flower, no scikit-learn, no endpoints, no pages |
| Zero-knowledge assertions | 🟡 Planned | Design only |
| Erasure / crypto-shredding | 🟡 Planned | File delete exists; account erasure does not |
| Celery workers / beat | 🟡 Planned | `app/workers/__init__.py` is empty; compose references a non-existent module |
| Alembic migrations | 🟡 Planned | `migrations/versions/` empty; schema is applied by startup DDL |
| Docker Compose stack | 🟡 Partial | `infra/docker-compose.yml` references Dockerfiles/nginx/vault configs not present in the repo |
| CI (GitHub Actions) | 🟡 Planned | `.github/` contains no workflows |
| Password reset (login password) | 🟡 Planned | No endpoint |
| Profile update (`PATCH /auth/me`) | 🟡 Planned | Only `GET /me` exists |
| MFA backup-code regeneration | 🟡 Planned | Not implemented |
| Web Worker crypto offload | 🟡 Planned | Pipeline is async and phase-labelled but runs on the main thread |
| CSP / security headers | 🟡 Planned | No nginx config in repo; no header middleware |

Legend: ✅ built and wired · 🟡 partial/placeholder/design-only · ❌ absent.

### 3.2 What a reviewer can demo today, end to end

1. Open `/signup`, create an account (min 12-char password).
2. The dev OTP is displayed on screen; enter it.
3. Set a vault passphrase (min 12 chars). Argon2id derives the PWK; a random 256-bit KEK is wrapped twice (by PWK and by a fresh Recovery Key).
4. The Recovery Key is displayed once (base58check, grouped for reading); tick the confirmation.
5. TOTP secret and `otpauth://` URI are displayed; enter a code (any RFC 6238 app, or compute one).
6. Ten backup codes are shown; tick and finish.
7. Land on `/vault` with a one-time overlay showing the Recovery Key and backup codes again; dismiss to consume them.
8. Upload a file: it is classified locally, encrypted locally, checksummed, and POSTed as ciphertext. The list shows the decrypted name.
9. Download it: the browser verifies the ciphertext checksum, unwraps the DEK with the in-memory KEK, decrypts, and saves.
10. Sign out. Log in again: password → TOTP (or backup code) → passphrase unlock → dashboard.

Everything above was exercised in a live browser E2E during development, including the Supabase-backed store. Known automation gotcha: the 30-second TOTP window can expire between generating a code in a terminal and submitting it through browser automation; the production UI is fine.

---

## 4. System architecture (as-built and target)

### 4.1 As-built (today)

```mermaid
flowchart TD
    subgraph Browser["Browser (React 18 + Vite)"]
        UI["Pages: Login, Signup, Vault, Files"]
        Crypto["crypto/: Argon2id, HKDF, AES-GCM, base58, TOTP, classifier"]
        Mem["Module memory: KEK, access token, onboarding token, one-time secrets"]
        Sess["session.ts: live identity + lock state"]
    end

    subgraph API["FastAPI (app.main:app)"]
        AuthR["/api/v1/auth/*"]
        VaultR["/api/v1/vault/*"]
        Deps["deps.py: require_onboarding / require_user"]
        Sec["security.py: bcrypt, PyJWT HS256, OTP"]
        RL["ratelimit.py: in-memory sliding window"]
        Env["envelope.py + errors.py: {status,data,error}"]
        Log["RedactionMiddleware: method/path/status/duration only"]
    end

    subgraph Stores["Store protocols (container.py)"]
        direction LR
        MemStore["memory: KV, users, keys, files, blobs"]
        SupaStore["supabase: kv_entry, app_user, kek_blob, recovery_blob, vault_file"]
    end

    subgraph Cloud["Supabase (when enabled)"]
        PG[("Postgres")]
        Storage[("Storage bucket vault-blobs (private)")]
    end

    UI -->|"fetch + Bearer (memory)"| API
    UI --- Crypto
    UI --- Mem
    UI --- Sess
    AuthR --> Deps --> Sec
    VaultR --> Deps
    AuthR --> Stores
    VaultR --> Stores
    SupaStore --> PG
    SupaStore --> Storage
    MemStore -.->|default| Stores
```

**Requests are synchronous FastAPI handlers running in a threadpool.** The store layer is synchronous by design (`store/base.py` Protocols). In Supabase mode a private background asyncio loop (`AsyncBridge`) bridges those sync calls to async SQLAlchemy, with one retry on transient pooled-connection failures.

### 4.2 Target architecture (full MVP)

```mermaid
flowchart TD
    subgraph Client["Client (React SPA)"]
        UI[Vault dashboard]
        KeyCeremony[Argon2id KDF + WebCrypto]
        ShareKey[Share Key generation + DEK re-wrap]
        Classifier[Browser classifier]
    end
    subgraph Edge["Nginx"]
        TLS[TLS 1.3, HSTS, rate limits, CSP]
    end
    subgraph App["FastAPI services"]
        Auth[Auth + MFA]
        Ingest[Ingestion]
        Consent[Consent & App Gateway]
        Risk[Risk engine]
        FL[FL coordinator]
        Audit[Audit single-writer]
        Admin[Admin]
        Notif[Notifications]
    end
    subgraph Data["Data layer"]
        PG[(PostgreSQL 15)]
        MinIO[(MinIO / S3 — ciphertext only)]
        Redis[(Redis — sessions, rate limits, broker)]
        Vault[(HashiCorp Vault — TOTP secrets, audit HMAC, JWT secret)]
    end
    subgraph FLNodes["FL nodes (simulated)"]
        N1[Node 1]
        N2[Node 2]
        N3[Node 3]
    end

    UI --> TLS --> Auth
    UI --> Ingest
    UI --> Consent
    KeyCeremony --> Ingest
    ShareKey --> Consent
    Ingest --> PG
    Ingest --> MinIO
    Auth --> PG
    Auth --> Redis
    Auth --> Vault
    Risk --> PG
    FL <--> N1
    FL <--> N2
    FL <--> N3
    Audit --> PG
    Consent --> MinIO
    Notif --> Redis
```

### 4.3 Trust boundaries

| Boundary | What crosses it | Protection |
|---|---|---|
| Browser → API | Ciphertext, wrapped DEKs, encrypted filenames, auto-category + confidence, auth tokens, opaque key blobs | TLS in production; no plaintext, passphrase, KEK, DEK, Recovery Key or Share Key ever crosses |
| API → Postgres | Users, password hashes, hashes of backup codes, wrapped key blobs, file metadata, KV entries | Postgres credentials server-side only |
| API → Object storage | Ciphertext blobs under opaque keys `{owner_id}/{data_id}` | Private bucket; service-role key server-side only |
| API → KV | OTPs, lockouts, MFA session tokens, refresh hashes, blacklist entries, TOTP secrets (base64 today) | TTLs; production target is Redis + Vault |
| Browser → share recipient | Share URL with key in the **fragment** | Fragment never sent to a server; stripped with `history.replaceState` (planned) |

---

## 5. Repository layout and file map

```
/
├─ AGENT.md                     Operating manual for agents/humans (invariants, conventions)
├─ PROJECT_HANDBOOK.md          ← this document
├─ CONTEXT/                     Source specifications (read-only authority)
│  ├─ AGENT.md                  Canonical agent rules (root copy defers to this)
│  ├─ PRD (2).md                Product requirements
│  ├─ ARCHITECTURE (1).md       System design, API, schema, risk formula, FL, ZK
│  ├─ DECISION.md               21 ADRs + spec-gap register
│  ├─ PHASES.md                 10-phase roadmap with gates
│  ├─ TASKS.md                  Backlog with status and the implementation record
│  ├─ DESIGN.md                 Visual/interaction authority
│  └─ plans/2026-09-23-design-system-scaffold.md   Step-by-step scaffold plan
├─ backend/
│  ├─ app/
│  │  ├─ main.py                FastAPI app, exception handlers, /health
│  │  ├─ api/
│  │  │  ├─ deps.py             Bearer extraction + scope guards
│  │  │  ├─ schemas.py          Auth request models (extra="forbid")
│  │  │  ├─ schemas_vault.py    Vault request models + CATEGORIES
│  │  │  └─ v1/{__init__,auth,vault}.py
│  │  ├─ core/{config,db,envelope,errors,logging,ratelimit,security}.py
│  │  ├─ models/{__init__,health}.py     Phase-0 SQLAlchemy registry (unused by the store layer)
│  │  ├─ services/__init__.py           Empty — business services land with later phases
│  │  ├─ store/
│  │  │  ├─ base.py             KVStore / UserStore / KeyStore / BlobStore Protocols
│  │  │  ├─ memory.py           In-memory implementations (TTL-aware KV)
│  │  │  ├─ container.py        FileRegistry + backend selection by env
│  │  │  ├─ kv_defaults.py      Namespaced KV key vocabulary
│  │  │  └─ supabase/{db,container,schema,stores}.py
│  │  └─ workers/__init__.py    Empty — Celery lands with audit/FL/retention
│  ├─ migrations/               alembic.ini + empty versions/ (schema is DDL-driven today)
│  ├─ tests/                    76 test functions across 8 modules
│  ├─ requirements.txt          Runtime deps (see gap in §25)
│  ├─ pyproject.toml            ruff + pytest + coverage config
│  ├─ pytest.ini, ruff.toml, alembic.ini
│  └─ .env                      Local secrets/flags — git-ignored, never committed
├─ frontend/
│  ├─ src/
│  │  ├─ main.tsx               ReactDOM + BrowserRouter + StrictMode
│  │  ├─ App.tsx                Route table (live pages + placeholders)
│  │  ├─ crypto/                Framework-agnostic crypto library (no React)
│  │  ├─ features/
│  │  │  ├─ auth/               AuthFrame, Login, Signup, api, session, unlock, overlay, CSS
│  │  │  ├─ ceremony/           CeremonyScreen + RecoveryKeyScreen (placeholder key)
│  │  │  ├─ dashboard/          DashboardPage, RiskBars, CSS
│  │  │  ├─ vault/              FilesPage, upload-pipeline, categories, wire, types, CSS
│  │  │  └─ mocks/              types.ts (shared types), vault.ts/session.ts (test fixtures)
│  │  ├─ shell/                 AppShell, Sidebar, TopBar, shell.css
│  │  ├─ components/            AmbientBackground, Button, Card, MetricCard, RiskChip, StatusChip
│  │  ├─ styles/               tokens.css (single source of visual truth), global.css
│  │  └─ test/                  18 test files + setup + test-bridge
│  ├─ vite.config.ts            React plugin, /api → :8000 proxy, vitest jsdom config
│  └─ package.json
├─ fl/                          EMPTY — FL node image + coordinator land in Phase 7
├─ infra/
│  └─ docker-compose.yml        Profile-based stack (references files not yet present)
├─ docs/                        Empty (specs live in CONTEXT/)
├─ migrations/                  Root-level empty dir (Alembic lives under backend/)
└─ .github/                     Present but contains no workflows
```

### 5.1 File responsibilities you will actually touch

| File | Why it matters |
|---|---|
| `backend/app/store/base.py` | The seam. Implement these Protocols and the whole app works on a new backend. |
| `backend/app/store/container.py` | Chooses memory vs Supabase at import time; also holds `FileRegistry` and `DATA_ID_RE`. |
| `backend/app/store/supabase/schema.py` | The real, executable schema today. Adding a table means adding DDL here (and a migration later). |
| `backend/app/api/v1/auth.py` | Every auth rule: scopes, OTP, TOTP replay, lockouts, refresh rotation. |
| `backend/app/api/deps.py` | The only place identity is derived. Any new route must pick a guard here. |
| `frontend/src/crypto/vault-keys.ts` | The key hierarchy. If you touch this, read §8 first. |
| `frontend/src/features/vault/upload-pipeline.ts` | Encryption/decryption of files and filenames; the AAD contract. |
| `frontend/src/features/auth/Signup.tsx` | The six-step ceremony and the exact order of key registration. |
| `frontend/src/styles/tokens.css` | Every colour, radius, spacing, shadow, motion and type value. |
| `frontend/src/test/security-static.test.ts` | Enforces invariant I4 (no browser storage) statically. |

---

## 6. Technology stack — spec vs. reality

### 6.1 Locked specification stack

| Layer | Spec |
|---|---|
| Frontend | React 18 + TypeScript (strict) + Vite, React Router v6, Zustand, Axios |
| Client crypto | WebCrypto AES-256-GCM, HKDF, SHA-256; Argon2id via WASM |
| Backend | Python 3.11+, FastAPI, Pydantic v2, SQLAlchemy 2.0 async, Alembic |
| Auth | PyJWT, `pyotp` TOTP, bcrypt/argon2 password hashing |
| Workers | Celery + Redis, Celery Beat |
| Data | PostgreSQL 15, Redis 7, MinIO (S3), HashiCorp Vault (persistent) |
| Scan | ClamAV via `pyclamd` — best-effort only |
| FL | Flower, scikit-learn linear model, weights as JSON |
| Edge | Nginx (TLS 1.3, HSTS, rate limits) |
| CI | GitHub Actions: ruff, pytest, semgrep, pip-audit, eslint, tsc, vitest |

### 6.2 What the code actually uses

| Layer | Reality | Deviation |
|---|---|---|
| Frontend | React 18.3, TypeScript 5.5 strict, Vite 5, React Router 6 | No Zustand, no Axios — plain `fetch` + module-scoped state |
| Fonts | `@fontsource/geist-sans`, `@fontsource/geist-mono` | Self-hosted, satisfies "no third-party scripts" |
| 3D | `three` 0.169 | Sphere wireframe + points |
| Client crypto | `hash-wasm` (Argon2id), WebCrypto (AES-GCM, HKDF, HMAC-SHA1 for TOTP) | Matches ADR-015's recommendation to prefer `hash-wasm` |
| Backend | FastAPI, Pydantic v2, SQLAlchemy 2.0 async (Supabase path only) | No Alembic run; no Celery; no MinIO; no Vault |
| Password hashing | `passlib` bcrypt | — |
| JWT | `PyJWT` HS256 with `iss`, `jti`, `scope`, `mfa_verified` | Matches ADR-015 (PyJWT over python-jose) |
| TOTP | `pyotp` | Secrets base64 in KV, not Vault-encrypted |
| Persistence | Supabase Postgres + Supabase Storage REST, or in-memory | Replaces Postgres+MinIO+Redis in one config flip |
| Rate limiting | In-process sliding window | Redis-swappable class interface |
| Tests | pytest, httpx TestClient, vitest, Testing Library, jsdom | semgrep/pip-audit/CI not wired |

### 6.3 Dependency gap (important)

`backend/requirements.txt` lists only FastAPI, uvicorn, Pydantic, SQLAlchemy, aiosqlite, pytest, pytest-asyncio, httpx and ruff. The code additionally imports **`pyotp`, `passlib`, `PyJWT`, `asyncpg`, `httpx` (runtime, for Storage) and `cryptography`** (transitively). These are installed in the local venv but not declared. Any clean install from `requirements.txt` will fail at import. Fixing this is a five-line change and should be part of the next commit. `asyncpg`/`alembic` are commented out on purpose in the file, which is now stale because the Supabase path is live.

---

## 7. Security model: invariants, threat model, who can decrypt what

### 7.1 The twelve invariants

A pull request violating any of these is rejected, regardless of tests passing.

| # | Invariant |
|---|---|
| **I1** | Plaintext file bytes, the vault passphrase, passphrase-derived keys, KEK, DEKs, Share Keys and Recovery Keys are **never** sent to, logged by, or stored on the backend in usable form. |
| **I2** | No backend code path decrypts vault content or unwraps user keys. Backend crypto is limited to password hashing, JWT, TOTP secret protection, audit HMAC, checksum verification. |
| **I3** | The database stores **no file bytes**. Blobs live in object storage; the DB holds pointers, wrapped keys, metadata. |
| **I4** | Client secrets live in JS memory only. **Never** `localStorage`, `sessionStorage`, cookies or persisted state for auth/key material. Access token: memory. Refresh token: httpOnly cookie. |
| **I5** | The Share Key exists only in the URL hash fragment and browser memory. Never in a path, query, header, body or log. Strip it with `history.replaceState` after reading. |
| **I6** | Every sensitive action emits an audit event through the audit pipeline only. Never write to the audit table directly; it is insert-only. |
| **I7** | Authorization comes from the token. `user_id` is never read from a request body or path for ownership decisions. Every user-data query is owner-scoped; non-owned resources return **404**, not 403. |
| **I8** | No request/response bodies logged on `/auth/*`, `/vault/*`, `/shares/*`. Redaction is structural. |
| **I9** | No hand-rolled crypto. Client: WebCrypto + one vetted Argon2id WASM library. Server: `cryptography`. No ECB, no unauthenticated modes, no IV reuse. |
| **I10** | Never load model artifacts with `joblib`/`pickle`. FL artifacts are JSON. |
| **I11** | Expiry and revocation are enforced **at request time** in the query, never only by a cron job. |
| **I12** | No third-party scripts on `/register/*`, `/login/*`, `/vault/*`, `/recover`, `/share/*`. Strict CSP, no inline scripts, no `dangerouslySetInnerHTML`. |

### 7.2 Four different secrets — never conflate them

| Term | What it is | Held by | Server may see it? |
|---|---|---|---|
| **Login password** | Account authentication | User; server hash | Hash only (bcrypt) |
| **Vault passphrase** | Derives the PWK that protects the KEK | User memory / client RAM | **Never** |
| **MFA backup codes** | 10 one-time codes for TOTP fallback | User; SHA-256 hashes at rest | Hashes only |
| **Recovery Key** | Random 256-bit key wrapping a KEK backup; shown once as base58check | User (paper/offline) | **Never** |
| **PWK** | Passphrase Wrapping Key = HKDF(Argon2id(passphrase)) | Client RAM | **Never** |
| **KEK** | Random 256-bit key; wraps every DEK | Client RAM; wrapped blobs on server | Wrapped only |
| **DEK** | Per-file AES-256-GCM key | Client RAM; wrapped on server | Wrapped only |
| **Share Key** | Random AES-256 key per share link; re-wraps DEKs | URL fragment + client RAM | **Never** |

Use these exact names in code, variables, API fields and UI copy. `recovery` always means the Recovery Key; MFA codes are always `backup_codes`.

### 7.3 Threat model — who can decrypt what

| Adversary | What they obtain | Can they read file plaintext? | Why |
|---|---|---|---|
| **Database thief** | `app_user`, `kek_blob`, `recovery_blob`, `vault_file`, `kv_entry` | **No** | Wrapped KEK needs the PWK, which needs the passphrase; wrapped DEKs need the KEK. GCM tags make offline guessing detectable but not decryptable. |
| **Object-storage thief** | Ciphertext blobs | **No** | AES-256-GCM under per-file DEKs that exist only wrapped in the DB. |
| **Application-server compromise** | Everything the API can read: wrapped blobs, ciphertext, JWT secret, Supabase service key, TOTP secrets | **No** | There is no code path that produces a plaintext KEK or DEK. The passphrase never arrives. |
| **Malicious admin / insider** | The same as server compromise, plus admin endpoints | **No** (content) | Admin surfaces are metadata-only by design. |
| **Network attacker** | TLS traffic | **No** | Payload is ciphertext + wrapped keys; production requires TLS 1.3. |
| **XSS on the app origin** | Live JS context while unlocked | **Yes, while unlocked** | This is the real risk. Mitigations: strict CSP, no third-party scripts, memory-only keys (reload clears), short sessions. |
| **Malicious share recipient** | Decrypted copy they already downloaded | **Yes, for that copy** | Revocation stops future access only; no architecture can recall plaintext. |
| **Lost/stolen unlocked device** | Browser memory | **Yes until reload/lock** | The passphrase is never stored; a reload returns to Locked. |
| **Someone with the Recovery Key + account access** | Recovery-wrapped KEK | **Yes** | That is the purpose of recovery. TOTP still gates login. |
| **Compromised Supabase service-role key** | DB + bucket | **No** | Same as server compromise: wrapped keys only. |

### 7.4 Honest limitations to state in the UI and README

- There is **no server-side passphrase reset**. Lose the passphrase *and* the Recovery Key and the vault is unrecoverable by design.
- Revocation cannot delete a copy the recipient already decrypted.
- The MVP FL is **simulated** across local containers on synthetic data; never described as live inter-organisation training.
- Client-side encryption requires WebCrypto (all modern browsers; not IE11).
- Malware scanning (when added) sees ciphertext; it is best-effort and must be labelled "not a malware guarantee".
- Metadata leakage: category, size, timestamps, provisional risk score and (until ADR-006 is fully applied everywhere) any place a plaintext name appears. Filenames **are** encrypted in the current upload path.

---

## 8. Key hierarchy and client cryptography

### 8.1 The hierarchy

```
vault passphrase
   │  Argon2id(m=64 MiB, t=3, p=1, salt=16 random bytes)
   ▼
  IKM ──HKDF-SHA256("vault/pwk/v1")──▶ PWK (32 bytes, AES-256 key)
                                          │
                                          │ AES-256-GCM, AAD="vault/pwk/v1"
                                          ▼
                                    KEK (random 32 bytes)  ◀── wrapped copy stored on server
                                          │
                    ┌─────────────────────┼──────────────────────┐
                    │ AES-GCM,            │ AES-GCM,             │
                    │ AAD="vault/dek/v1:{data_id}"               │ AAD="vault/meta/v1"
                    ▼                     ▼                      ▼
                  DEK₁                  DEK₂             Recovery Key (random 32 B)
                    │                     │                      │
        AAD="vault/meta/v1:{data_id}"    │             wraps a backup of the KEK
                    ▼                     ▼             (AAD="vault/meta/v1")
              file ciphertext      file ciphertext
                    │
        AAD="vault/meta/v1:name:{data_id}"
                    ▼
             filename ciphertext
```

The **server stores exactly two opaque blobs per user**:
- `wrapped_kek_b64` = `iv ‖ AES-GCM(PWK, KEK)` under AAD `vault/pwk/v1`
- `recovery_wrapped_kek_b64` = `iv ‖ AES-GCM(RecoveryKey, KEK)` under AAD `vault/meta/v1`
- plus `salt_b64` and `kdf_params` (both non-secret, needed to derive the PWK again)

Per file, the server stores `wrapped_dek_b64` = `iv ‖ AES-GCM(KEK, DEK)` under AAD `vault/dek/v1:{data_id}`, `iv_b64` (file IV), the encrypted filename pair, and the ciphertext checksum. **Every one of these is useless without the passphrase.**

### 8.2 Why a random KEK rather than KEK = KDF(passphrase)

If the KEK were derived directly from the passphrase, changing the passphrase would require re-wrapping every DEK and submitting them atomically — O(files), unbounded request bodies, and a mid-way failure bricks the vault. Instead the KEK is random and the passphrase only wraps it. A passphrase change re-wraps **one object**. This is ADR-003 and the Bitwarden/1Password pattern.

A wrong passphrase produces a **GCM authentication failure**, which the client converts to `WrongPassphrase("Incorrect passphrase")`. There is no server oracle: the server never sees the attempt.

### 8.3 Domain separation labels

`frontend/src/crypto/labels.ts` is the only place labels are defined:

```ts
export const LABELS = {
  PWK: 'vault/pwk/v1',        // PWK = HKDF(Argon2id(passphrase))
  META: 'vault/meta/v1',      // file bytes + filename context
  DEK_WRAP: 'vault/dek/v1',   // KEK wraps DEKs
  SHARE: 'vault/share/v1',    // share-key re-wrap (planned)
} as const;
```

Every encryption derives a distinct key or AAD from these, so a ciphertext produced for one purpose cannot be replayed as another.

### 8.4 Argon2id parameters

```ts
export function defaultKdfParams(): KdfParams {
  // ADR-015 baseline: m=64 MiB, t=3, p=1 (~0.5–1 s target)
  return { m: 65536, t: 3, p: 1, version: 1 };
}
```

Parameters are **versioned and travel with the wrapped KEK** (`kdf_params` column / JSON). Unlock always reads the stored params, never hard-coded call-site values, so old vaults keep working after a parameter change.

Tuning task (T2.2) is still open: measure on desktop and a mid-range phone and record the chosen parameters.

### 8.5 Vault setup (onboarding) — the real code

`frontend/src/crypto/vault-keys.ts`:

```ts
export async function setupVault(
  passphrase: string,
): Promise<{ blobs: WrappedBlobs; recoveryKey: string }> {
  const kek = generateRawKey();                       // random 256-bit KEK
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const params = (await import('./kdf')).defaultKdfParams();

  const pwk = await derivePwkKey(passphrase, salt, params);   // Argon2id → HKDF
  const { iv: kekIv, ct: kekCt } = await encryptWithRaw(
    pwk, kek, new TextEncoder().encode(LABELS.PWK),
  );

  const recoveryKey = generateRawKey();               // random 256-bit Recovery Key
  const { iv: recIv, ct: recCt } = await encryptWithRaw(
    recoveryKey, kek, new TextEncoder().encode(LABELS.META),
  );

  const recoveryKeyB58 = await base58CheckEncode(recoveryKey);

  return {
    blobs: {
      wrapped_kek_b64: toBase64(concatIvCt(kekIv, kekCt)),
      recovery_wrapped_kek_b64: toBase64(concatIvCt(recIv, recCt)),
      recovery_iv_b64: toBase64(recIv),
      salt_b64: toBase64(salt),
      kdf_params: params,
    },
    recoveryKey: recoveryKeyB58,   // shown once; never sent anywhere
  };
}
```

### 8.6 Unlock

```ts
export async function unwrapKekWithPassphrase(
  passphrase: string,
  blobs: StoredBlobs,
): Promise<Uint8Array> {
  const salt = fromBase64(blobs.salt_b64);
  const pwk = await derivePwkKey(passphrase, salt, blobs.kdf_params);
  const blob = fromBase64(blobs.wrapped_kek_b64);
  try {
    return await decryptWithRaw(
      pwk, blob.slice(0, 12), blob.slice(12),
      new TextEncoder().encode(LABELS.PWK),
    );
  } catch {
    // GCM auth failure with the PWK IS the wrong-passphrase oracle (ADR-003).
    throw new WrongPassphrase('Incorrect passphrase');
  }
}
```

`unlockWithPassphrase` then stores the KEK in the module-scoped session holder (`crypto/session-internal.ts`). That holder is the **only** definition of "unlocked" in the app; `isUnlocked()` reads it, and `lockVault()` clears it. Nothing persists across a reload, which is why a refresh asks for the passphrase again.

### 8.7 Recovery

```ts
export async function recoverWithRecoveryKey(
  recoveryKeyB58: string,
  recoveryWrappedB64: string,
  recoveryIvB64: string,
): Promise<void> {
  const recoveryKey = await base58CheckDecode(recoveryKeyB58);   // checksum validated
  const blob = fromBase64(recoveryWrappedB64);
  // The stored blob is iv‖ct. When a separate IV field is supplied it must
  // match the embedded prefix — strip it, or GCM auth fails every time (H2).
  const iv = recoveryIvB64 ? fromBase64(recoveryIvB64) : blob.slice(0, 12);
  const ct = !recoveryIvB64 || blobStartsWith(blob, iv) ? blob.slice(12) : blob;
  const kek = await decryptWithRaw(
    recoveryKey, iv, ct, new TextEncoder().encode(LABELS.META),
  );
  _setSession(kek);
}
```

After recovery, `rewrapForNewPassphrase`/`wrapKekWithPassphrase` re-wraps the same KEK under a new PWK and **returns a fresh Recovery Key** (`recoveryKeyB58`), because the old one must be voided. That return value is essential — omitting it produced an unusable backup in an earlier bug (H3).

### 8.8 Per-file envelope encryption and ADR-017 binding

```ts
export async function wrapDek(dek: Uint8Array, dataId: string): Promise<WrappedDek> {
  const kek = requireKek();
  // ADR-017: wrapped DEK AAD binds to the file identity.
  const { iv, ct } = await encryptWithRaw(
    kek, dek, new TextEncoder().encode(`${LABELS.DEK_WRAP}:${dataId}`),
  );
  return { wrapped_dek_b64: toBase64(concatIvCt(iv, ct)) };
}

export async function encryptFile(dek: Uint8Array, plaintext: Uint8Array, dataId: string) {
  // ADR-017: file ciphertext AAD binds to data_id.
  const { iv, ct } = await encryptWithRaw(
    dek, plaintext, new TextEncoder().encode(`${LABELS.META}:${dataId}`),
  );
  return { iv, ct };
}
```

Because the AAD includes the `data_id`, a hostile server cannot swap one file's wrapped DEK or ciphertext with another's: decryption fails authentication. This is why the server **must adopt the client-minted `data_id`** rather than minting its own (bug H1: every download failed before this was fixed).

### 8.9 AES-GCM primitives

```ts
export const IV_LENGTH = 12; // 96 bits, fresh random IV per encryption

export async function encryptWithRaw(rawKey, plaintext, aad?) {
  const key = rawKey instanceof CryptoKey ? rawKey : await importAesKey(rawKey);
  const iv = randomBytes(IV_LENGTH);
  const ct = new Uint8Array(await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: aad }, key, plaintext,
  ));
  return { iv, ct };
}

export async function decryptWithRaw(rawKey, iv, ct, aad?) {
  try {
    return new Uint8Array(await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv, additionalData: aad }, key, ct,
    ));
  } catch {
    // Any GCM auth failure is a tamper/wrong-key event — one typed error.
    throw new TamperedCiphertext('Authentication failed (wrong key, tampered data, or AAD mismatch)');
  }
}
```

Typed errors (`crypto/errors.ts`): `WrongPassphrase`, `TamperedCiphertext`, `ChecksumMismatch`. Raw exceptions never reach the UI.

### 8.10 Base58 with checksum

The Recovery Key is displayed as base58check, grouped for legibility. Validation happens **before** any unwrap attempt, so a mistyped key produces "invalid key", not a confusing auth failure. A 32-byte key encodes to ~44–48 base58 characters depending on leading zeros.

### 8.11 Crypto test coverage

`frontend/src/test/crypto.test.ts`, `vault-keys.test.ts`, `totp.test.ts`, `classifier.test.ts` cover: round-trip, one-bit tamper → failure, wrong key → failure, IV uniqueness across many encryptions, TOTP against RFC 4226/6238 vectors, base58 round-trip and checksum rejection, filename encryption/decryption, and the recovery-blob shape variants.

---

## 9. Authentication and onboarding, end to end

### 9.1 The full lifecycle

```mermaid
sequenceDiagram
    autonumber
    participant U as User
    participant C as Browser
    participant A as FastAPI
    participant K as Store (KV / users / keys)

    U->>C: name, email, password
    C->>A: POST /auth/register
    A->>K: create/resume user, store OTP (10 min TTL)
    A-->>C: 201 {user_id, dev_otp}
    U->>C: 6-digit OTP
    C->>A: POST /auth/verify-otp
    A->>K: compare constant-time, consume OTP
    A-->>C: {access_token, scope: "onboarding"} (30 min)

    Note over C: passphrase never leaves the browser
    C->>C: Argon2id → PWK; random KEK; wrap KEK twice
    C->>A: POST /auth/register-kek {wrapped_kek_b64, kdf_params, salt_b64}
    C->>A: POST /auth/register-recovery {wrapped_kek_b64, iv_b64}
    C->>C: display Recovery Key once
    C->>A: POST /auth/recovery/confirm {confirmed_at}
    C->>A: POST /auth/mfa/enroll
    A-->>C: {qr_uri, secret, issuer}
    U->>C: TOTP code from authenticator
    C->>A: POST /auth/mfa/verify {totp_code}
    A->>K: mfa_status=active, store active secret, 10 backup code hashes
    A-->>C: {backup_codes, access_token (FULL scope), user_id}

    Note over C: dashboard (overlay shows Recovery Key + backup codes once)

    U->>C: sign out, then sign in
    C->>A: POST /auth/login {email,password}
    A-->>C: {mfa_required, session_token} (5 min TTL)
    C->>A: POST /auth/login/mfa {session_token, totp_code | backup_code}
    A-->>C: {access_token (15 min), expires_in} + httpOnly refresh cookie (7 d)
    C->>C: passphrase prompt → GET /vault/keys → unwrap KEK in memory
    C->>A: GET /auth/me → identity
    C->>A: GET /vault/stats, /vault/files → dashboard (names decrypt locally)
```

### 9.2 Token and session model

| Artifact | Lifetime | Storage | Rotation / revocation |
|---|---|---|---|
| Onboarding JWT | 30 min | Browser module memory | Expires unused after onboarding |
| Full access JWT | 15 min | Browser module memory | Re-issued by `/refresh`; `jti` blacklisted on logout |
| MFA session token | 5 min | Server KV (`mfa_session:{token}`) | Consumed on successful `/login/mfa` |
| Refresh token | 7 days | httpOnly cookie (`vault_refresh`, SameSite=Strict, path `/api/v1/auth`); SHA-256 hash in KV | Rotated on every use; old hash popped |
| OTP | 10 min | KV (`otp:{email}`) | Single use; 5 attempts then 15 min lockout |
| TOTP secret (pending) | until verified | KV (`totp_secret:{user_id}`) base64 | Popped on successful verify |
| TOTP secret (active) | permanent | KV (`totp_active:{user_id}`) base64 | Used by `/login/mfa` |
| Backup codes | permanent | `app_user.backup_code_hashes` (SHA-256 hex) | Removed one at a time on use |
| KEK | session | Client JS memory only | Cleared on lock/logout/reload |

**JWT payload**

```json
{
  "sub": "usr_…",
  "role": "user",
  "scope": "onboarding" | "full",
  "mfa_verified": true,
  "iat": 1765000000,
  "exp": 1765000900,
  "jti": "…",
  "iss": "privacy-vault"
}
```

Signed HS256 with `VAULT_JWT_SECRET` (default is a dev-only string; **must** be set in any shared environment). Decoding pins `algorithms=["HS256"]` and `issuer="privacy-vault"`, so `alg:none` and foreign-issuer tokens fail.

### 9.3 Scope guards — the only source of identity

`backend/app/api/deps.py`:

```python
def extract_claims(creds = Depends(bearer)) -> dict[str, Any]:
    if creds is None:
        raise ApiError("TOKEN_INVALID", "Missing bearer token")
    claims = decode_token(creds.credentials)
    if _blacklisted(claims["jti"]):
        raise ApiError("TOKEN_INVALID", "Token blacklisted")
    return claims


def require_onboarding(claims = Depends(extract_claims)) -> str:
    if claims.get("scope") != "onboarding":
        raise ApiError("FORBIDDEN", "Onboarding scope required")
    return claims["sub"]


def require_user(claims = Depends(extract_claims)) -> str:
    if claims.get("scope") != "full":
        raise ApiError("TOKEN_INVALID", "Full-scope token required")
    if not claims.get("mfa_verified"):
        raise ApiError("MFA_REQUIRED", "MFA verification pending")
    return claims["sub"]


def require_admin(claims = Depends(extract_claims)) -> str:
    if claims.get("role") != "admin":
        raise ApiError("FORBIDDEN", "Admin role required")
    return claims["sub"]
```

Every route declares its guard explicitly. **No request schema contains `user_id`.** Ownership comes only from `claims["sub"]` (invariant I7). `require_admin` exists and is unused today; it is the guard for the planned admin routes.

### 9.4 Registration and OTP

```python
@router.post("/register", status_code=201)
def register(body: RegisterIn, request: Request):
    rate_limit(request, "register")                       # 3/min per IP
    existing = users.get_user_by_email(body.email)
    if existing and existing.get("email_verified"):
        raise ApiError("ALREADY_EXISTS", "Email already registered")
    if existing:
        # H-BUG: an abandoned (unverified) registration resumes instead of
        # dead-ending the address: refresh credentials, re-issue OTP.
        users.update_user(existing["user_id"], name=body.name,
                          password_hash=hash_password(body.password),
                          identity_status="pending", mfa_status="none")
        user = existing
        kv.pop(kv_defaults.otp_attempts_key(user["email"]))
        kv.pop(kv_defaults.lockout_key(user["email"]))
    else:
        user = users.create_user(email=body.email.lower(), name=body.name, ...)
    otp = generate_otp()
    kv.set(kv_defaults.otp_key(user["email"]), otp, ttl_s=config.OTP_TTL_SECONDS)
    return envelope({"user_id": user["user_id"], "message": "OTP sent", "dev_otp": otp}, 201)
```

The OTP is returned in the response (`dev_otp`) because there is no SMTP transport yet. That field is a **development affordance** and must be removed when MailHog/SMTP lands; it is not a security hole in the client-side model (the OTP proves email control, not vault access), but it is an onboarding shortcut.

`verify_otp` uses `secrets.compare_digest`, consumes the OTP on success, counts failures, and locks the email after 5 attempts for 15 minutes. On success it issues the **onboarding-scope** token:

```python
token = issue_onboarding_token(user["user_id"])
return envelope({"verified": True, "access_token": token,
                 "token_type": "bearer", "scope": "onboarding"})
```

### 9.5 Key registration

Three onboarding-scope endpoints store **opaque** material and never interpret it:

```python
@router.post("/register-kek")
def register_kek(body: RegisterKekIn, user_id: str = Depends(require_onboarding)):
    # Server stores the opaque client-wrapped blob verbatim. It must never
    # attempt to interpret, decrypt, or re-wrap it (I1/I2).
    keys.set_kek_blob(user_id, body.wrapped_kek_b64, body.kdf_params, body.salt_b64)
    return envelope({"kek_id": f"kek_{user_id}"})

@router.post("/register-recovery")
def register_recovery(body: RegisterRecoveryIn, user_id: str = Depends(require_onboarding)):
    keys.set_recovery_blob(user_id, body.wrapped_kek_b64, body.iv_b64)
    return envelope({"backup_id": f"rec_{user_id}"})

@router.post("/recovery/confirm")
def confirm_recovery(body: ConfirmRecoveryIn, user_id: str = Depends(require_onboarding)):
    if not keys.get_recovery_blob(user_id):
        raise ApiError("FORBIDDEN", "Register a recovery backup first")
    keys.set_recovery_confirmed(user_id, body.confirmed_at)
    return envelope({"confirmed": True})
```

`onboarding_complete(user_id)` = KEK blob ∧ recovery blob ∧ `recovery_confirmed_at` ∧ MFA active. `GET /auth/me` exposes it so the shell can reason about incomplete onboarding. Note the honest limitation: the server cannot verify the user actually wrote the key down; the checkbox is a UX gate, and `recovery_confirmed_at` records that the gate was passed.

`POST /recover-vault` (onboarding scope) replaces the wrapped KEK, the recovery blob and the confirmation timestamp in one request; DEKs are untouched because the KEK is unchanged. **This endpoint has no UI yet** — the `/recover` screen is designed but not routed.

### 9.6 MFA enrolment

```python
@router.post("/mfa/enroll")
def mfa_enroll(user_id: str = Depends(require_onboarding)):
    secret = pyotp.random_base32()
    kv.set(f"totp_secret:{user_id}", base64.b64encode(secret.encode()).decode())
    users.update_user(user_id, mfa_status="pending")
    uri = pyotp.totp.TOTP(secret).provisioning_uri(name="vault-user", issuer_name="PrivacyVault")
    return envelope({"qr_uri": uri, "secret": secret, "issuer": "PrivacyVault"})

@router.post("/mfa/verify")
def mfa_verify(body: MfaVerifyEnrollIn, user_id: str = Depends(require_onboarding)):
    raw = kv.get(f"totp_secret:{user_id}")
    if not raw:
        raise ApiError("FORBIDDEN", "Enroll first")
    secret = base64.b64decode(raw).decode()
    totp = pyotp.TOTP(secret)
    if not totp.verify(body.totp_code, valid_window=1):
        raise ApiError("TOKEN_INVALID", "Invalid TOTP code")
    users.update_user(user_id, mfa_status="active")
    kv.pop(f"totp_secret:{user_id}")
    kv.set(f"totp_active:{user_id}", base64.b64encode(secret.encode()).decode())
    codes = _generate_backup_codes()
    users.update_user(user_id, backup_code_hashes=_backup_code_hashes(codes))
    # Onboarding completion: issue the full-scope token NOW. The user has just
    # proved email OTP + TOTP — the same strength as a login.
    access, _ = issue_access_token(user_id, role=user.get("role", "user"))
    return envelope({"backup_codes": codes, "access_token": access,
                     "token_type": "bearer", "user_id": user_id})
```

Two deliberate design notes:

- **The secret is returned to the client** so the UI can render a manual-entry key and an `otpauth://` URI without a QR library. It is also shown on screen, which is acceptable for enrolment (the user is the legitimate owner) but means the screen must be treated as sensitive.
- **`mfa/verify` promotes to a full token.** Strictly, ADR-005 says only `/login/mfa` issues full tokens. This is a documented, deliberate deviation: the user just proved OTP + TOTP, so requiring an immediate re-login would add friction with no security gain. The onboarding token simply expires unused. If a strict reading is required, remove the `issue_access_token` call and route the user to `/login`.

### 9.7 Two-step login with replay protection

```python
@router.post("/login")
def login(body: LoginIn, request: Request):
    rate_limit(request, "login")                              # 5/min per IP
    email = body.email.lower()
    if kv.get(kv_defaults.lockout_key(email)):
        raise ApiError("FORBIDDEN", "Account temporarily locked — try later")
    user = users.get_user_by_email(email)
    if not user or not verify_password(body.password, user.get("password_hash", "")):
        fails = kv.incr(kv_defaults.login_fail_key(email), ttl_s=900)
        if fails >= config.LOGIN_LOCKOUT_THRESHOLD:             # 10 failures
            kv.set(kv_defaults.lockout_key(email), "1", ttl_s=900)
            raise ApiError("FORBIDDEN", "Account locked after repeated failures")
        raise ApiError("TOKEN_INVALID", "Invalid credentials")
    kv.pop(kv_defaults.login_fail_key(email))
    session_token = secrets.token_urlsafe(32)
    kv.set(kv_defaults.mfa_session_key(session_token), user["user_id"], ttl_s=300)
    return envelope({"mfa_required": True, "session_token": session_token})
```

`/login/mfa` supports a TOTP code **or** a backup code. The TOTP path walks candidates `{-1, 0, +1}` steps and refuses any step at or below the last accepted one:

```python
last_counter = kv.get(kv_defaults.totp_last_counter_key(uid))
now_counter = _totp_counter_at(_TOTP_NOW())
accepted_counter: int | None = None
for step in (-1, 0, 1):
    candidate = now_counter + step
    if last_counter is not None and candidate <= int(last_counter):
        continue
    if totp.verify(body.totp_code, valid_window=0, for_time=candidate * 30):
        accepted_counter = candidate
        break
if accepted_counter is not None:
    ok = True
    kv.set(kv_defaults.totp_last_counter_key(uid), str(accepted_counter), ttl_s=900)
```

This closes the replay window: a code observed once cannot be reused within its 30-second validity (bug B1). A failed code **does not consume the MFA session** (bug B3): the session survives to its 5-minute TTL so the user can retry, while the attempts counter (`> 5`) and the rate limiter bound brute force. On success the session is popped exactly once and the attempts counter is cleared, so five normal logins never trip the guard (bug H4).

On success the server issues a 15-minute access token and a rotated refresh cookie:

```python
response.set_cookie(
    REFRESH_COOKIE, refresh_raw,
    httponly=True, samesite="strict",
    secure=False,                      # True behind TLS at production swap
    max_age=int(config.REFRESH_TTL.total_seconds()),
    path="/api/v1/auth",
)
```

`secure=False` is a **development-only** setting: with `True` the cookie is not sent over `http://localhost`. Flipping it must be part of the TLS/deployment task.

### 9.8 Refresh, logout, profile

- `POST /refresh` reads the cookie, pops the old hash (rotation), issues a new access token and a new cookie. A reused refresh token fails because its hash was consumed.
- `POST /logout` blacklists the access token's `jti` for its remaining lifetime, pops the refresh hash, and deletes the cookie.
- `GET /me` returns `{user_id, email, name, mobile, role, mfa_status, onboarding_complete}`.
- `POST /password/change` verifies the old login password and re-hashes the new one. It **does not touch the vault passphrase or any key.** The client wrapper exists but no UI calls it yet.

### 9.9 Frontend auth client contract

`frontend/src/features/auth/api.ts` speaks the real envelope and keeps tokens in module memory:

```ts
let accessToken: string | null = null;
let userId: string | null = null;
// Onboarding-scope bearer kept separately (ADR-005): the full token issued
// at login/mfa must NOT overwrite it, or mid-onboarding re-auth loses the
// only credential that satisfies require_onboarding.
let onboardingToken: string | null = null;

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      ...(init?.body && !(init.body instanceof FormData)
        ? { 'Content-Type': 'application/json' } : {}),
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...init?.headers,
    },
  });
  const body = (await res.json().catch(() => ({}))) as Envelope<T>;
  if (!res.ok || body.status !== 'success' || body.data === undefined) {
    throw new Error(body.error?.message ?? `Request failed: ${res.status}`);
  }
  return body.data;
}
```

Two memory slots exist for a reason: during the signup ceremony the onboarding token must remain usable even if a full token appears (bug M2). `restoreOnboardingToken()` re-activates it for ceremony resume.

### 9.10 Rate limits (implemented)

| Bucket | Limit | Window | Key |
|---|---|---|---|
| `register` | 3 | 60 s | per IP |
| `verify_otp` | 5 | 60 s | per IP |
| `login` | 5 | 60 s | per IP |
| `login_mfa` | 5 | 60 s | per IP |
| `upload` | 20 | 60 s | per user |
| `download` | 30 | 60 s | per user |
| default | 60 | 60 s | per user |

Plus account lockouts: 10 failed passwords → 15 min; 5 failed OTPs → 15 min; more than 5 TOTP attempts in a window → `FORBIDDEN`. The limiter is an in-process sliding window (`SlidingWindowLimiter`), swappable for Redis without call-site changes. `Retry-After` is **not** yet emitted on 429 — the API returns the error envelope instead.

### 9.11 Error envelope and codes

Every response, including framework failures, uses:

```json
{ "status": "success" | "error", "data": … | null, "error": { "code": "…", "message": "…" } | null }
```

`main.py` installs handlers for `ApiError`, `RequestValidationError` (→ `VALIDATION_ERROR`), `HTTPException` (404 → `NOT_FOUND`), and `Exception` (→ `INTERNAL_ERROR`, details only in logs). This was bug B2: unhandled exceptions previously escaped as plain-text 500s and broke the client contract.

| Code | HTTP | When |
|---|---|---|
| `VALIDATION_ERROR` | 400 | Pydantic failure, bad category, checksum mismatch |
| `TOKEN_EXPIRED` | 401 | Access token expired |
| `TOKEN_INVALID` | 401 | Bad/blacklisted token, wrong credentials, wrong OTP/TOTP |
| `MFA_REQUIRED` | 401 | Full-scope token without `mfa_verified` |
| `FORBIDDEN` | 403 | Wrong scope/role, lockout, missing recovery backup |
| `NOT_FOUND` | 404 | Missing or non-owned resource (deliberate 404 for IDOR) |
| `ALREADY_EXISTS` | 409 | Verified email re-registered, duplicate `data_id` |
| `FILE_TOO_LARGE` | 413 | Upload > 50 MB |
| `CLASSIFICATION_MISMATCH` | 422 | Defined in spec; not raised yet (mismatch is stored, not rejected) |
| `RATE_LIMITED` | 429 | Sliding window exceeded |
| `INTERNAL_ERROR` | 500 | Unhandled; no internals leaked |

---

## 10. Database: schema, storage semantics, and access patterns

### 10.1 Two schema worlds

The specification defines ~20 `TBL_*` tables with UUID keys and FKs. The **running code** defines six tables, dialect-safe for Postgres and SQLite, with TEXT ids and no foreign keys. The executable source of truth today is `backend/app/store/supabase/schema.py`. Alembic exists but `migrations/versions/` is empty.

### 10.2 Current schema (executed idempotently at startup)

```sql
-- Users -------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS app_user (
    user_id            TEXT PRIMARY KEY,   -- usr_ + 16 hex
    email              TEXT NOT NULL,
    name               TEXT,
    mobile             TEXT,
    password_hash      TEXT,               -- bcrypt
    identity_status    TEXT,               -- 'pending' today
    mfa_status         TEXT,               -- 'none' | 'pending' | 'active'
    email_verified     INTEGER,            -- 0/1
    backup_code_hashes TEXT,               -- JSON array of SHA-256 hex
    role               TEXT,               -- 'user' | 'admin'
    created_at         TEXT                -- UTC ISO-8601
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_app_user_email ON app_user (LOWER(email));

-- Wrapped key material (opaque; the server cannot interpret any of it) -----
CREATE TABLE IF NOT EXISTS kek_blob (
    user_id         TEXT PRIMARY KEY,
    wrapped_kek_b64 TEXT NOT NULL,         -- iv ‖ AES-GCM(PWK, KEK)
    kdf_params      TEXT,                  -- JSON: {m,t,p,version}
    salt_b64        TEXT                   -- client-generated Argon2id salt
);

CREATE TABLE IF NOT EXISTS recovery_blob (
    user_id         TEXT PRIMARY KEY,
    wrapped_kek_b64 TEXT NOT NULL,         -- iv ‖ AES-GCM(RecoveryKey, KEK)
    iv_b64          TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS recovery_confirmation (
    user_id      TEXT PRIMARY KEY,
    confirmed_at TEXT NOT NULL
);

-- Volatile KV: OTPs, lockouts, MFA sessions, refresh hashes, blacklist -----
CREATE TABLE IF NOT EXISTS kv_entry (
    key        TEXT PRIMARY KEY,
    value      TEXT NOT NULL,
    expires_at TEXT                        -- UTC ISO-8601, NULL = immortal
);
CREATE INDEX IF NOT EXISTS ix_kv_entry_expires ON kv_entry (expires_at);

-- File metadata: pointer + wrapped keys only, never bytes (I3) -------------
CREATE TABLE IF NOT EXISTS vault_file (
    data_id         TEXT PRIMARY KEY,      -- dat_ + 16 lowercase hex (client minted)
    owner_id        TEXT NOT NULL,         -- token subject
    object_key      TEXT NOT NULL,         -- {owner_id}/{data_id}
    category        TEXT NOT NULL,         -- user-chosen
    auto_category   TEXT,                  -- browser classifier
    confidence      REAL,
    mismatch_flag   INTEGER,
    size_bytes      INTEGER,               -- ciphertext size
    filename_ct_b64 TEXT,                  -- encrypted name
    filename_iv_b64 TEXT,
    wrapped_dek_b64 TEXT,                  -- iv ‖ AES-GCM(KEK, DEK)
    iv_b64          TEXT,                  -- file IV
    checksum_sha256 TEXT,                  -- of ciphertext
    status          TEXT,                  -- 'active' | 'deleted' (planned)
    risk_score      INTEGER,               -- provisional 40 today
    risk_category   TEXT,                  -- 'medium' today
    uploaded_at     TEXT,
    content_type    TEXT                   -- always application/octet-stream today
);
CREATE INDEX IF NOT EXISTS ix_vault_file_owner ON vault_file (owner_id);
```

**What is deliberately absent:** any blob/bytea column for file content; any plaintext filename; any plaintext key; any FK cascade (deletion is explicit). That is invariant I3 in schema form.

### 10.3 Volatile KV semantics

The KV has Redis-like behaviour, identically in both backends:

| Operation | Semantics |
|---|---|
| `set(key, value, ttl_s)` | Writes. `ttl_s=None` clears any existing expiry (immortal). |
| `get(key)` | Lazy expiry: an expired row is treated as missing (and deleted in Postgres mode). |
| `pop(key)` | Removes and returns; expired → `None`. Used for single-use consumption. |
| `incr(key, ttl_s)` | Creates at 1 or adds 1. **The TTL window opens on the first hit and is kept on later hits**, matching the lockout model. An overwrite without TTL clears expiry. |

In Postgres this is a single-statement upsert with a `CASE` on `expires_at <= now`, so a lazily-expired row restarts at 1 and re-opens the window. This closed bug M3 (volatile entries were immortal in the first implementation).

Key vocabulary (`store/kv_defaults.py`):

```
otp:{email}                 otp_attempts:{email}       lockout:{email}
login_fail:{email}          mfa_session:{token}        refresh:{sha256}
bl:{jti}                    totp_attempts:{user_id}    totp_last_counter:{user_id}
totp_secret:{user_id}       totp_active:{user_id}
```

### 10.4 How the Supabase path works

`app/store/supabase/db.py`:

- `build_engine(url)` creates an async SQLAlchemy engine.
- `AsyncBridge` owns a private event loop on a daemon thread and exposes blocking `run(coro)` / `run_fn(factory)`.
- `engine_kwargs_for` sets `pool_recycle=120` and disables prepared-statement caches for **pgbouncer/Supabase pooler compatibility**. This fixed live `WinError 1236` mid-request failures (B2).
- `run_fn` retries exactly once on `ConnectionAbortedError`, `ConnectionResetError`, `InterfaceError`, `ConnectionDoesNotExistError` — a checked-out connection killed between pre-ping and use.

`SupabaseBundle` applies DDL once (`apply_schema`, timeout 120 s), then wires the four stores over a shared `run(sql, params)` closure that executes inside `engine.begin()`.

`SupabaseKVStore`, `SupabaseUserStore`, `SupabaseKeyStore`, `SupabaseFileRegistry` implement the same Protocols as the memory versions. Notable details:

- `app_user.backup_code_hashes` is JSON text, parsed on read.
- Boolean-ish columns (`email_verified`, `mismatch_flag`) are coerced to 0/1 for Postgres.
- `vault_file` sorting whitelists `uploaded_at`, `size_bytes`, `risk_score` (default `uploaded_at DESC`) — no SQL injection through `sort`.
- Duplicate `data_id` raises `ValueError("duplicate data_id: …")`, mapped upstream to 409 **with blob rollback**.
- All file accessors take `owner_id` and filter on it (`get_owned`, `list_owned`) — I7 enforced in SQL, not in the handler.

### 10.5 Target schema (planned, for the remaining phases)

The specification's tables map to the current six like this:

| Spec table | Purpose | Today |
|---|---|---|
| `TBL_USER_MASTER` | users | `app_user` |
| `TBL_MFA_ENROLLMENT` | TOTP secret + backup hashes | folded into `app_user` + `kv_entry` |
| `TBL_DIGITAL_IDENTITY_MASTER` | identity docs / verification | absent |
| `TBL_DATA_CATEGORY_MASTER` | categories, sensitivity, retention | hard-coded list in `vault.py` |
| `TBL_PERSONAL_DATA_VAULT` | file metadata | `vault_file` |
| `TBL_DATA_METADATA` | source, retention | absent |
| `TBL_FILE_CLASSIFICATION` | auto vs user category | folded into `vault_file` |
| `TBL_USER_KEK` | wrapped KEK | `kek_blob` |
| `TBL_VAULT_RECOVERY_BACKUP` | recovery-wrapped KEK | `recovery_blob` (+ `recovery_confirmation`) |
| `TBL_FILE_DEK` | per-file wrapped DEK | folded into `vault_file.wrapped_dek_b64` |
| `TBL_ENCRYPTION_TRANSACTION_LOG` | key operations | absent |
| `TBL_APPLICATION_MASTER` | registered apps | absent |
| `TBL_FILE_SHARE` | share links | absent |
| `TBL_SHARE_ITEM` | files in a share + re-wrapped DEKs | absent |
| `TBL_DATA_ACCESS_CONSENT` | consents/grants | absent |
| `TBL_CONSENT_HISTORY` | consent changes | absent |
| `TBL_AI_MODEL_MASTER` | FL model artifacts + active flag | absent |
| `TBL_PRIVACY_RISK_ASSESSMENT` | rule/ML/combined scores | absent (`risk_score` only) |
| `TBL_FEDERATED_NODE_MASTER` | FL nodes | absent |
| `TBL_FEDERATED_TRAINING_SESSION` | FL sessions | absent |
| `TBL_FL_SESSION_NODE` | per-node metrics | absent |
| `TBL_AUDIT_TRAIL` | hash chain | absent |
| `TBL_SECURITY_ALERT` | alerts | absent |

**Design rules for adding tables:**
1. Add DDL to `schema.py` (idempotent `CREATE TABLE IF NOT EXISTS`) so the app self-heals on startup.
2. Add a matching Alembic migration in the same change, and start using `alembic upgrade head` as the authoritative path.
3. Enumerated columns get a CHECK or a shared enum definition — not free text scattered across handlers.
4. Timestamps are `TIMESTAMPTZ` (or UTC ISO text for dialect-safe tables), always UTC.
5. No blob columns. Ever.

### 10.6 Query patterns

| Operation | Query shape |
|---|---|
| Register | `SELECT * FROM app_user WHERE LOWER(email)=:e`; then `INSERT` |
| Login | same `SELECT` by email, bcrypt verify |
| Get me | `SELECT * FROM app_user WHERE user_id=:u` |
| Update user | `UPDATE app_user SET <whitelisted fields> WHERE user_id=:u RETURNING *` |
| Wrapped KEK | `SELECT/INSERT … ON CONFLICT (user_id) DO UPDATE` |
| KV get/set/pop | single-row `SELECT` / `INSERT … ON CONFLICT` / `DELETE … RETURNING` |
| KV incr | single-statement upsert with expiry `CASE` |
| Create file | `INSERT INTO vault_file (18 columns) VALUES (…)` |
| List files | `SELECT * FROM vault_file WHERE owner_id=:o [AND category=:c] [AND status=:s] ORDER BY <whitelisted> [ASC\|DESC] NULLS LAST` |
| File detail | `SELECT * WHERE data_id=:d AND owner_id=:o` |
| Delete file | `DELETE FROM vault_file WHERE data_id=:d RETURNING data_id` |

All values are bound parameters. Column names in dynamic `UPDATE`/`ORDER BY` come from internal whitelists, never from user input.

### 10.7 Migration path to real Postgres + Redis + MinIO

1. Implement the four Protocols against SQLAlchemy models (`app/models/`) with Alembic migrations.
2. Point `DATABASE_URL` at Postgres; remove the startup DDL path.
3. Replace `MemoryKV` with a Redis implementation (same four methods; native `SETEX`, `GETDEL`, `INCR` + `EXPIRE`).
4. Replace `SupabaseBlobStore` with an S3/MinIO implementation (`put/get/delete/exists`).
5. Move TOTP secrets into Vault transit (`transit/encrypt` on write, `transit/decrypt` on read, key-scoped AppRole policy).
6. Keep the memory implementations for tests.

No call site outside `store/` changes. That is the entire point of the seam.

---

## 11. Blob storage, upload and download pipelines

### 11.1 Blob backends

| Flag | Implementation | Behaviour |
|---|---|---|
| `VAULT_BLOB_BACKEND=memory` (default) | `MemoryBlobStore` | Dict of `object_key → bytes`, process-local, dies on restart |
| `VAULT_BLOB_BACKEND=supabase` | `SupabaseBlobStore` | Private Supabase Storage bucket over REST with the service-role key |

`SupabaseBlobStore` speaks directly to `/storage/v1/object/{bucket}/{key}`:

- `put`: `POST` with `x-upsert: true`; on 409 retries with `PUT`; raises on other failures.
- `get`: `GET`, `404 → None`.
- `delete`: `DELETE`, treats both `400` and `404` as "nothing to delete" (Storage returns 400 for a missing key).
- `exists`: `HEAD`, true only on 200.

Config (server-side only): `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_STORAGE_BUCKET` (default `vault-blobs`, **must be private**). Object keys are `{owner_id}/{data_id}` — opaque and unguessable, with no filename in the path.

### 11.2 Upload — exact order of operations

```mermaid
sequenceDiagram
    participant B as Browser
    participant A as API
    participant S as Blob store
    participant D as DB

    B->>B: read File → Uint8Array
    B->>B: classifyFile(name, bytes) → {auto_category, confidence}
    B->>B: mint data_id = dat_ + 16 hex
    B->>B: DEK = random 32 B
    B->>B: ct = AES-GCM(DEK, bytes, AAD="vault/meta/v1:{data_id}")
    B->>B: checksum = SHA-256(ct)
    B->>B: wrapped_dek = AES-GCM(KEK, DEK, AAD="vault/dek/v1:{data_id}")
    B->>B: filename_ct = AES-GCM(DEK, name, AAD="vault/meta/v1:name:{data_id}")
    B->>A: multipart {file=ct, user_category, data_id, auto_category,
                     confidence, wrapped_dek_b64, iv_b64,
                     filename_ct_b64, filename_iv_b64}
                     header X-Checksum-SHA256
    A->>A: validate category/confidence/fields/data_id shape
    A->>A: sha256(received bytes) == header? else 400
    A->>S: put(object_key, ct)
    A->>D: insert vault_file (blob written BEFORE metadata)
    A-->>B: 201 {data_id, object_key, auto_category, mismatch_flag}
```

Server-side rules that matter:

- **Size** is checked against `MAX_UPLOAD_BYTES` (50 MB) after reading; Nginx must also enforce it in production (`413`).
- **Checksum** is SHA-256 of the **ciphertext**, matching the client's header — not of plaintext (ADR-017).
- **`data_id` is client-minted and adopted.** It must match `^dat_[0-9a-f]{16}$`. Adopting it is mandatory because the AAD binds to it; substituting a server id breaks every later decrypt (bug H1).
- **Blob first, metadata second.** If the metadata insert fails (e.g. duplicate id), the just-written blob is deleted so no orphan ciphertext survives.
- **`content_type` is stored as `application/octet-stream`** because the server cannot be trusted to know the plaintext type, and a declared type would be attacker-controlled metadata.
- **`mismatch_flag`** is `user_category != auto_category`, stored for the UI warning.
- **Rate limit** 20 uploads/min/user.

### 11.3 Download — verify before decrypt

```mermaid
sequenceDiagram
    participant B as Browser
    participant A as API
    participant S as Blob store
    participant D as DB

    B->>A: GET /vault/files/{id}/download (Bearer)
    A->>D: get_owned(id, user_id)  → 404 if not owner
    A->>S: get(object_key)          → 404 if missing
    A-->>B: {ciphertext_b64, wrapped_dek_b64, iv_b64, checksum_sha256,
             filename_ct_b64, filename_iv_b64}
    B->>B: SHA-256(ciphertext) == checksum? else ChecksumMismatch
    B->>B: DEK = AES-GCM-decrypt(KEK, wrapped_dek, AAD="vault/dek/v1:{id}")
    B->>B: plaintext = AES-GCM-decrypt(DEK, ct, iv, AAD="vault/meta/v1:{id}")
    B->>B: filename = AES-GCM-decrypt(DEK, filename_ct, …)
    B->>B: Blob → object URL → <a download=filename>.click()
```

Ciphertext checksum verification happens **before** any decryption. GCM's tag then authenticates the plaintext. The client never asks the server "is this the right key?" — the tag answers locally.

One-round-trip detail: the download envelope carries the encrypted filename so the browser can name the saved file without a second call. This was added with H1.

### 11.4 File list and client-side names

`GET /vault/files` returns per row: `data_id`, `filename_ct_b64`, `filename_iv_b64`, `wrapped_dek_b64`, `iv_b64`, `category`, `size_bytes`, `risk_score`, `risk_category`, `status`, `uploaded_at`. It never returns the name. The client unwraps each row's DEK and decrypts the name:

```ts
export async function listFilesDecrypted(params = {}): Promise<DecryptedFileRow[]> {
  const res = await fetch(`${API}/vault/files?${qs}`, { headers: authHeader() });
  …
  return Promise.all(rows.map(async (row) => {
    try {
      const dek = await unwrapDek({ wrapped_dek_b64: row.wrapped_dek_b64 }, row.data_id);
      const filename = await decryptFilename(dek, row.filename_iv_b64, row.filename_ct_b64, row.data_id);
      return { ...row, filename };
    } catch {
      return { ...row, filename: '(locked)' };   // locked vault degrades calmly
    }
  }));
}
```

Consequence: **search by name is necessarily client-side** (the server cannot index ciphertext). The Files page filters locally today; the planned upgrade is a client-side search box over the decrypted list.

### 11.5 Delete

`DELETE /vault/files/{data_id}` verifies ownership, deletes the blob, deletes the metadata row, and returns `{deleted: true}`. The DEK dies with the row — that is the basis for crypto-shredding. The planned audit stub is not written yet. If the blob delete succeeds but the row delete fails, a retry is safe (delete is idempotent for both stores).

### 11.6 Categories and sensitivity

`GET /vault/categories` returns a static list (no auth dependency today — worth tightening):

| Category | Sensitivity | Default retention (days) |
|---|---|---|
| Identity | high | 3650 |
| Financial | high | 2555 |
| Medical | high | 3650 |
| Location | medium | 730 |
| Communication | medium | 1095 |

Note these differ from the ARCH document's retention table (Identity 365, Financial 730, Medical 1825, Location 90, Communication 180). The **code is the current authority**; the two must be reconciled when the retention job lands (T6.4/T8.6).

The frontend mirrors the five names in `features/vault/categories.ts` and adds a UI risk tier (`Identity/Medical: high`, `Financial: critical`, `Location: medium`, `Communication: low`).

---

## 12. Authorization and access control

### 12.1 Principles

1. **Identity is the token subject.** No body or path field participates in ownership decisions. `user_id` does not exist in any request schema.
2. **Non-owned returns 404, not 403.** A 403 would confirm the resource exists. Every file accessor filters by owner in the query.
3. **Scopes are explicit.** Onboarding routes accept only onboarding tokens; everything else requires `scope=full` **and** `mfa_verified=true`.
4. **Guards are declared per route.** There is no global "authenticated by default" middleware, so adding a route forces a conscious choice.
5. **Admin is a role claim**, checked by `require_admin`; no admin route is live yet.

### 12.2 Per-endpoint access table (current)

| Endpoint | Guard | Ownership | Rate limit |
|---|---|---|---|
| `POST /auth/register` | none | — | 3/min/IP |
| `POST /auth/verify-otp` | none | — | 5/min/IP |
| `POST /auth/register-kek` | onboarding | self (token) | default |
| `POST /auth/register-recovery` | onboarding | self | default |
| `POST /auth/recovery/confirm` | onboarding | self | default |
| `GET /auth/recovery-backup` | onboarding | self | default |
| `POST /auth/recover-vault` | onboarding | self | default |
| `POST /auth/mfa/enroll` | onboarding | self | default |
| `POST /auth/mfa/verify` | onboarding | self | default |
| `POST /auth/login` | none | — | 5/min/IP |
| `POST /auth/login/mfa` | MFA session token in body | session → user | 5/min/IP |
| `POST /auth/refresh` | refresh cookie | cookie → user | default |
| `POST /auth/logout` | any bearer | token | default |
| `GET /auth/me` | full | self | default |
| `POST /auth/password/change` | full | self | default |
| `GET /vault/keys` | full | self | default |
| `POST /vault/upload` | full | self | 20/min/user |
| `GET /vault/files` | full | owner filter | default |
| `GET /vault/files/{id}` | full | owner filter | default |
| `GET /vault/files/{id}/download` | full | owner filter | 30/min/user |
| `DELETE /vault/files/{id}` | full | owner filter | default |
| `GET /vault/categories` | **none** | — | default |
| `GET /vault/stats` | full | owner filter | default |
| `PATCH /vault/files/{id}/classification` | full | owner filter | default |

### 12.3 What must be added for the remaining phases

- `require_mfa_complete` (spec ADR-005): block upload/share until KEK + recovery + MFA are complete. Today `/me` reports `onboarding_complete` but vault routes do not require it — a user could in principle obtain a full token with an incomplete ceremony only via `/login/mfa`, which itself requires active MFA. Formalising the dependency closes the gap.
- Share recipient routes must be **public but proof-gated** (`X-Share-Proof`) and must check expiry/revocation in the query (I11).
- Every admin route must use `require_admin` **and** emit an audit event.
- Application routes (`/consent/app/*`) use a grant token, not a user JWT.

---

## 13. Frontend: routes, shell, state, pages

### 13.1 Route table

| Route | Component | Status |
|---|---|---|
| `/login` | `features/auth/Login` | ✅ Credentials → TOTP/backup → passphrase unlock |
| `/signup` | `features/auth/Signup` | ✅ Six-step ceremony |
| `/vault` | `features/dashboard/DashboardPage` | ✅ Live stats + recent files + one-time overlay |
| `/vault/files` | `features/vault/FilesPage` | ✅ Live list, upload modal, download, share |
| `/vault/files/:dataId` | `features/vault/FileDetailPage` | ✅ Metadata, category override, risk card, download/share/delete |
| `/sharing` | `features/sharing/SharingPage` | ✅ Link Shares + App Consent tab |
| `/share/:shareId` | `features/sharing/RecipientSharePage` | ✅ Public bare recipient decrypt page |
| `/consent` | Redirect → `/sharing` | — Standalone page removed; lives under Sharing |
| `/risk` | `features/risk/RiskPage` | ✅ Rule engine + `/api/v1/risk/*` + demo FL dual-mode preview |
| `/audit` | `features/audit/AuditPage` | ✅ HMAC-SHA256 hash-chained audit trail + proof inspector |
| `/alerts` | `features/audit/AlertsPage` | ✅ Security alerts + severity/status filters + acknowledge |
| `/settings` | `features/settings/SettingsPage` | ✅ Profile, login password, backup codes, passphrase re-wrap, erasure |
| `/admin` | `features/admin/AdminOverviewPage` | ✅ Metadata-only stats & alert triage (`require_admin`) |
| `/admin/users` | `features/admin/AdminUsersPage` | ✅ Metadata-only user directory & suspend/activate |
| `/admin/fl` | `features/fl/admin/AdminConsole` | 🟡 FL track (separate agent) |
| `/admin/audit` | `features/admin/AdminAuditPage` | ✅ System audit trail, integrity check, CSV export |
| `*` | Placeholder "Not Found" | — |

`RequireSignedOut` bounces a signed-in user away from `/login` and `/signup` to `/vault`. `AppShell` renders auth pages **fully bare** (no sidebar/topbar) and redirects every other route to `/login` when signed out.

### 13.2 Shell behaviour

- **Signed out + auth page:** `<Outlet />` only. `AuthFrame` owns the viewport.
- **Signed out + other route:** `<Navigate to="/login" replace />`.
- **Loading (not an auth page):** centred "Loading session…".
- **Signed in:** `AmbientBackground intensity={0.6}`, black icon sidebar, top bar with identity/email tooltip, lock-state pill, sign out.
- The lock pill navigates to `/login` on click — deliberate, because unlocking is a ceremony, not a toggle. A true in-place unlock modal is a design improvement, not a correctness issue.
- Sign out calls `/auth/logout`, clears the auth tokens **and** the in-memory KEK via the unlock bridge, then re-renders.

### 13.3 State model

There is no Zustand and no Redux. State lives in three places:

| State | Where | Persistence |
|---|---|---|
| Access token + user id + onboarding token | `features/auth/api.ts` module variables | Memory only (I4) |
| KEK | `crypto/session-internal.ts` module variable | Memory only (I4) |
| Identity + unlocked flag for the UI | `features/auth/session.ts` hook + listener set | Derived; re-read on demand |
| One-time secrets (Recovery Key, backup codes) | `features/auth/oneTimeCodes.ts` module variable | Memory only; consumed on dismiss |
| Page data | Component `useState` | Memory |

The session hook is a tiny observable:

```ts
export function refreshSession(): void { for (const fn of listeners) fn(); }

export function useLiveSession(): LiveSession & { signOut: () => Promise<void> } {
  const [state, setState] = useState({ me: null, unlocked: isUnlocked(), loading: true });
  const reload = useCallback(async () => {
    const { accessToken } = getAuth();
    const unlocked = isUnlocked();
    if (!accessToken) return setState({ me: null, unlocked, loading: false });
    try { setState({ me: await getMe(), unlocked, loading: false }); }
    catch { clearAuth(); setState({ me: null, unlocked: isUnlocked(), loading: false }); }
  }, []);
  // subscribe on mount, unsubscribe on unmount; signOut() calls apiLogout + clearAuth
}
```

Consequence: **a page reload signs the user out and re-locks the vault.** That is by design (I4), and the UI treats it as routine. Phase-2 improvement (L3 in the backlog) is a non-extractable `CryptoKey` in IndexedDB with an explicit "remember this device" ceremony; not part of the MVP.

### 13.4 Signup ceremony (six steps)

1. **Account** — first/last name, email, password (min 12) with a five-bar strength meter. Terms line. Calls `register`, stores `dev_otp`, advances.
2. **Verify email** — six-digit input, dev OTP displayed, calls `verifyOtp` (onboarding token activates).
3. **Passphrase** — min 12, explanation that it is separate from the login password. Calls `setupVault` (Argon2id ~0.5–1 s), `registerKek`, `registerRecovery`, then `unlockWithPassphrase` so the KEK holder is seeded for the dashboard. Displays the Recovery Key.
4. **Recovery** — key in a mono block, forced checkbox, calls `confirmRecovery` then `mfaEnroll`.
5. **MFA** — secret and `otpauth://` URI displayed; six-digit code; calls `mfaVerifyEnroll`, which promotes the full token.
6. **Backup codes** — ten chips, forced checkbox. `finish()` pushes both secrets to `oneTimeCodes`, refreshes the session and navigates to `/vault`, where the overlay presents them once.

Progress is `stepIndex / 5` with a "Step n of 6" label. Error copy is calm and specific ("Password must be at least 12 characters", "Confirm you have saved the Recovery Key first").

### 13.5 Login ceremony (three steps)

1. **Credentials** — email + password, `login` → `session_token`.
2. **TOTP** — six-digit or, after the toggle, a backup code; `loginMfa` promotes the full token. A wrong code shows the server message and the session survives (retry works).
3. **Unlock** — passphrase; `unlockVault` fetches `/vault/keys`, derives the PWK, unwraps the KEK. Wrong passphrase throws locally with no network call. On success, `refreshSession()` and `/vault`.

If the vault is already unlocked in memory (e.g. the user navigated back to `/login` without reloading), step 3 is skipped.

### 13.6 Dashboard

- Loads `GET /vault/stats` and `GET /vault/files?limit=5` in parallel, then `listFilesDecrypted({limit: '5'})`.
- Four metric cards: total files, storage (formatted), vault keys ("In memory" / "Locked" with a hint), overall risk (provisional, labelled as such).
- Risk distribution bars for low/medium/high/critical (`RiskBars`).
- Recent files table with decrypted names, category, size, risk chip, date.
- Empty and error states are calm sentences, never red walls.
- `OnboardingSecretsOverlay` renders above it when secrets are pending.

### 13.7 Files page

- Category chip filter (All + five categories), client-side filtering.
- Table: name, category, risk chip, size, status chip, uploaded date, Download.
- Upload is disabled while locked, with a tooltip explaining why.
- Upload modal: file input, category select with risk tier in the option label, phase-labelled progress (`Classifying locally…` → `Encrypting…` → `Uploading…`), inline error, primary "Encrypt & Upload".
- Download constructs a Blob and triggers a download named with the decrypted filename.

### 13.8 Component inventory

| Component | Purpose |
|---|---|
| `AmbientBackground` | Fixed Three.js layer; sphere + lime core + drifting nodes; pauses on reduced motion and hidden tab; try/catch for no WebGL |
| `AuthFrame` | Light full-screen auth frame: BACK top-left, link top-right, centred card, progress bar, wide variant |
| `Button` | primary (charcoal) / secondary / danger; imports `button.css` |
| `Card` | White surface, subtle border + shadow, optional title |
| `MetricCard` | Big tabular value, label, hint |
| `RiskChip` | Score → low/medium/high/critical chip (thresholds 30/60/80) |
| `StatusChip` | active/shared/archived/pending/expired/revoked |
| `RiskBars` | Thin distribution bars |
| `CeremonyScreen` / `RecoveryKeyScreen` | Dark ceremony surface; the standalone recovery screen now shows a **placeholder** glyph run, never a fabricated key |
| `OnboardingSecretsOverlay` | One-time Recovery Key + backup codes over the dashboard |

### 13.9 The `(locked)` degradation

Every place that needs a filename handles the locked case explicitly: the list helper catches a failed unwrap and returns `filename: '(locked)'`; the dashboard and Files page render it. Before unlock, the server data is still visible (category, size, dates, risk), which is intentional and documented as metadata leakage.

---

## 14. Theme and design system

### 14.1 Concept

Professional, trustworthy, calm, precise. A private bank vault operated through a modern productivity dashboard. Not a hacker aesthetic, not a marketing page. At any moment the user should be able to answer three questions: **What is encrypted? Who can see what, until when? What has happened to my data?**

### 14.2 Palette (exact tokens)

`frontend/src/styles/tokens.css` is the single source of truth; values are not hardcoded elsewhere.

| Token | Value | Meaning |
|---|---|---|
| `--color-canvas` | `#F7F6F3` | Warm off-white app canvas |
| `--color-surface` | `#FFFFFF` | Cards |
| `--color-surface-warm` | `#FCFCFA` | Alternate surface |
| `--color-sidebar` | `#111111` | Black nav rail |
| `--color-sidebar-ink` | `#F5F5F4` | Sidebar icons |
| `--color-ceremony` | `#0E0E0E` | One-time-secret surface |
| `--color-ceremony-ink` | `#F5F1E8` | Ceremony text |
| `--color-ink` | `#151515` | Primary text |
| `--color-ink-soft` | `#2F3437` | Secondary headings |
| `--color-ink-muted` | `#777777` | Body secondary |
| `--color-ink-faint` | `#8A8A8A` | Captions |
| `--color-border` | `#E8E8E5` | Hairlines |
| `--color-border-strong` | `#D8D8D4` | Emphasised borders |
| `--color-accent` | `#7EDB3A` | Lime — **semantic only** |
| `--color-accent-strong` | `#6CCB2E` | Focus ring |
| `--color-accent-tint` | `#EEFBE7` | Success tint |
| `--color-accent-ink` | `#2E5A0E` | Text on tint |
| `--color-risk-low` | `#7EDB3A` | Low risk |
| `--color-risk-medium` | `#F2B33D` | Medium risk |
| `--color-risk-high` | `#F07A2F` | High risk |
| `--color-risk-critical` | `#E5484D` | Critical / destructive |
| `--color-risk-medium-tint` | `#FDF4E3` | Chip background |
| `--color-risk-high-tint` | `#FDEEE3` | Chip background |
| `--color-risk-critical-tint` | `#FCE9EA` | Chip background |
| `--color-info` | `#5B8DEF` | Mismatch suggestions, dual-mode notes |

**Colour discipline is the brand.** Lime means *protected, verified, healthy*; its rarity is what makes trust legible. Amber and red are semantic only — risk, expiry, destruction — never decoration. Primary buttons are **charcoal, not lime**. No blue-heavy enterprise styling, no purple gradients.

### 14.3 Typography

- Sans: Geist Sans (self-hosted `@fontsource`), fallbacks Manrope / Plus Jakarta Sans / system UI.
- Mono: Geist Mono, fallbacks JetBrains Mono / IBM Plex Mono.
- Mono is used for Recovery Keys (grouped in fours), OTP/TOTP codes, checksums, hashes, share URLs, KDF parameters. Never below 14 px, always with a copy affordance nearby.
- Fixed rem scale (~1.2 ratio): `--text-xs: .75rem`, `sm: .8125`, `md: .9375`, `lg: 1.125`, `xl: 1.375`, `2xl: 1.75`, `metric: 2.25rem`.
- Tabular numerals (`.tnum`) on every table, metric, hash and date.

### 14.4 Layout and shape

- Persistent 64 px black icon rail; labels on hover/title; admin group appears only for admins.
- Sticky top bar (64 px) with blurred canvas background, title, lock pill, avatar, sign out.
- Content max-width 1200 px, 32 px padding (16 px under 720 px).
- Radii: 6 / 10 / 16 / 20 px. Cards use 16 px and `--shadow-card` (two very soft layers). Modals use `--shadow-pop`.
- 4 px spacing base: 4, 8, 12, 16, 24, 32, 48, 64.

### 14.5 Motion

- Ambient 3D moves constantly but slowly; never shifts layout.
- UI transitions 120–180 ms, `cubic-bezier(0.22, 1, 0.36, 1)`, ease-out.
- Long crypto shows honest phase labels, never fake spinners.
- `prefers-reduced-motion` kills CSS transitions globally and renders a single static 3D frame.
- Hidden tabs pause the animation loop (visibilitychange).

### 14.6 The 3D background (current)

A fixed, `aria-hidden`, pointer-events-none layer at z-index 0; content sits above.

- Outer **sphere**: `SphereGeometry(4.2, 20, 14)` wireframe, colour `#2a2a2a`, opacity `0.14 × intensity`.
- Inner **core**: `IcosahedronGeometry(1.9, 1)` wireframe, lime `#7EDB3A`, opacity `0.10 × intensity`.
- 90 drifting lime points at opacity `0.16 × intensity`.
- Camera perspective 45°, z = 14. Group rotates `y += 0.0016` per frame with a slow sine wobble on `x`; nodes rotate the other way.
- `ResizeObserver` keeps the canvas sized to its mount; renderer pixel ratio capped at 2.
- `try/catch` around `WebGLRenderer` so jsdom or GPU-blocked browsers simply get no layer.
- Dashboard mounts it at `intensity = 0.6`; DESIGN permits more presence on pre-auth/ceremony screens (currently auth pages render without it).

The design language is *isolation and protection* — sealed layers, linked nodes — never surveillance or hacker imagery. The earlier cylinder "vault drum" was replaced by this sphere at the user's request.

### 14.7 Ceremony surfaces

One-time secrets (Recovery Key, backup codes) use the near-black ceremony surface with warm-white/lime mono text, exactly one primary action, and a forced written-confirmation checkbox. The overlay variant dims and blurs the dashboard underneath, and dismissal **consumes** the secrets so they can never be re-shown. The UI says "shown only this once" *before* dismissal, not after.

### 14.8 Copy rules

- Distinguish **login password** and **vault passphrase** in every label touching either.
- Never call passphrase recovery "password reset"; it is a key ceremony.
- Permission labels carry "advisory — not technically enforced" (planned sharing UI).
- Malware scanning carries "not a malware guarantee" (if added).
- Erasure carries "best-effort cryptographic erasure".
- Every FL surface carries **"Simulated — container-isolated nodes on synthetic data"** and says "model updates", never "gradients" in user-facing copy (code and logs may say gradients).
- No "zero-knowledge" or "the platform cannot read your data" until ADR-002 is formally Accepted.
- Errors are calm, coded, and never leak internals. Wrong passphrase reads "Incorrect passphrase".

### 14.9 What to avoid

Marketing hero sections, decorative gradient blobs, playful/cartoon visuals, fast or distracting 3D, particle storms, heavy glassmorphism, dense enterprise clutter, security theatre (unearned padlocks, "unhackable", "military-grade"), keys/hashes as decoration, red as ambient styling, fake progress, "remember my passphrase", auto-download on the public share page, unexplained jargon in user copy.

---

## 15. Sharing (link-based, item-level) — design and implementation plan

### 15.1 What exists today

Nothing but a route placeholder. There are no share tables, endpoints, keys or UI. What exists is a complete, reviewed design (ADR-008, ARCH §6.3, DESIGN §11–12) and the client crypto primitives needed to build it. This section is the build specification.

### 15.2 The security idea in one paragraph

To share files, the browser generates a **fresh random AES-256 Share Key** for that link. It unwraps the selected files' DEKs with the in-memory KEK, re-wraps each DEK under the Share Key, and sends only the re-wrapped DEKs plus the **hash** of the Share Key to the server. The Share Key itself goes into the URL **fragment**: `https://…/share/{id}#key={base58}`. Fragments are never sent to servers, so the platform can hand out ciphertext and re-wrapped keys but can never decrypt them. The recipient's browser reads the fragment, immediately strips it from history, and uses it to unwrap the DEKs and decrypt the files. Revocation is a server-side status flip checked **in the query** at request time.

### 15.3 Crypto construction (proposed, consistent with ADR-017)

The existing wrapper binds AAD to `data_id`. A share re-wrap should bind to **both** the share and the file, so a re-wrapped DEK cannot be moved between shares or files:

```ts
// labels.ts already reserves: SHARE: 'vault/share/v1'
const aad = new TextEncoder().encode(`${LABELS.SHARE}:${shareId}:${dataId}`);
const { iv, ct } = await encryptWithRaw(shareKey, dek, aad);
// stored as share_item.rewrapped_dek_b64 = base64(iv ‖ ct)
```

**`share_id` must be minted by the client before wrapping**, exactly like `data_id`. Rationale: the AAD cannot reference an id the server has not issued yet, and having the server re-key or rewrite the blob is forbidden (it cannot interpret it). Proposed format `shr_` + 16 lowercase hex, with the server validating shape and treating collisions as 409 (same contract as `dat_`). If you prefer server-minted ids, then drop `share_id` from the AAD and bind only `data_id` — weaker, because a hostile server could replay a wrapped DEK into a different share of the same file.

**Access proof.** The client computes `share_key_hash = SHA-256(share_key_bytes)` (hex) at creation and sends it with the re-wrapped DEKs. Recipient requests carry `X-Share-Proof: <hex>`. The server compares in constant time against the stored hash. This is what makes "the link itself is the capability" enforceable at the API edge: without the fragment key you cannot fetch the ciphertext or the re-wrapped DEKs. It is not encryption (the server has the hash), but it prevents enumeration and accidental exposure.

**Indistinguishable failures.** Invalid, expired and revoked shares must all return the same `404 NOT_FOUND` body (SEC-08), so an attacker cannot probe which share ids existed.

### 15.4 Schema (planned)

```sql
CREATE TABLE IF NOT EXISTS share (
    share_id        TEXT PRIMARY KEY,          -- shr_ + 16 hex (client minted)
    owner_id        TEXT NOT NULL,
    share_key_hash  TEXT NOT NULL,             -- SHA-256 hex, client computed
    permission_type TEXT NOT NULL,             -- 'read' | 'download' (advisory)
    expires_at      TEXT NOT NULL,             -- UTC ISO; expiry checked in query
    revoked_at      TEXT,                      -- NULL = active
    access_count    INTEGER NOT NULL DEFAULT 0,
    created_at      TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_share_owner ON share (owner_id);

CREATE TABLE IF NOT EXISTS share_item (
    share_id          TEXT NOT NULL,
    data_id           TEXT NOT NULL,
    rewrapped_dek_b64 TEXT NOT NULL,           -- iv ‖ AES-GCM(shareKey, DEK), AAD binds both ids
    PRIMARY KEY (share_id, data_id)
);
```

No plaintext filename: the recipient gets the encrypted filename from `vault_file` and decrypts it with the unwrapped DEK, which it already needs for the content.

### 15.5 API (planned)

| Method | Path | Auth | Purpose |
|---|---|---|---|
| `POST` | `/api/v1/shares` | user | Create a share: `{share_id, data_ids[], expires_in_hours, permission_type, share_key_hash, items:[{data_id, rewrapped_dek_b64}]}`. Verifies ownership of every `data_id`. |
| `GET` | `/api/v1/shares` | user | List own shares with status, expiry, access count, item count. |
| `GET` | `/api/v1/shares/{share_id}` | user (owner) | Detail + items. |
| `DELETE` | `/api/v1/shares/{share_id}` | user (owner) | Set `revoked_at`; effective immediately. |
| `GET` | `/api/v1/shares/{share_id}/access` | public + `X-Share-Proof` | Metadata + items (names still ciphertext) + `expires_at`. 404 if invalid/expired/revoked. |
| `GET` | `/api/v1/shares/{share_id}/download/{data_id}` | public + `X-Share-Proof` | Ciphertext + re-wrapped DEK + IV + checksum + encrypted filename. Increments access count. |

Validation rules: `expires_in_hours` in a bounded set (1, 24, 168, or custom ≤ 720); every `data_id` owned by the caller and active; item count 1..50; total request size bounded; rate limited (create 10/min/user, public access 60/min/IP).

### 15.6 Recipient flow (planned page `/share/:shareId`)

```mermaid
sequenceDiagram
    participant R as Recipient browser
    participant A as API

    R->>R: read location.hash → key (base58check)
    R->>R: history.replaceState(null, '', location.pathname)   // I5
    R->>A: GET /shares/{id}/access  (X-Share-Proof)
    A-->>R: {items:[{data_id, filename_ct, filename_iv, rewrapped_dek, iv}], expires_at}
    R->>R: unwrap each DEK with the share key, decrypt filenames
    R->>A: GET /shares/{id}/download/{data_id}  (X-Share-Proof)
    A-->>R: {ciphertext, checksum, …}
    R->>R: verify checksum → decrypt → save
```

The page must: render a neutral "link unavailable" banner for all failure states; set `Referrer-Policy: no-referrer`; use no third-party scripts; never display the key; never auto-download before an explicit click; show an expiry timer and the advisory permission label.

### 15.7 Revocation semantics

- `revoked_at` (or status) is checked in the same query that loads the share: `WHERE share_id = :id AND revoked_at IS NULL AND expires_at > :now`.
- No cron is required for correctness; an hourly job may additionally flip statuses for display.
- Already-downloaded plaintext cannot be recalled. Say so in the UI and README.

### 15.8 UI (planned)

- **Create modal** from the Files page row action or a multi-select toolbar: file multi-select, expiry (1 h / 24 h / 7 d / custom), permission (Read / Download, labelled *advisory — not technically enforced*), "Generate link".
- After creation: one-time copyable mono URL with a note that the key is in the link; "Copy" and "Done".
- **Sharing page** (`/sharing`): outgoing shares table — files, created, expires, access count, status chip, Revoke (typed confirmation), copy link (only possible while the key is still in the creator's memory; otherwise explain that the link cannot be reconstructed).
- **File detail** row: active shares containing the file with expiry and Revoke.

### 15.9 Build order

1. Schema + `ShareStore` Protocol (memory + Supabase) with owner-scoped and proof-checked accessors.
2. `POST/GET/DELETE /shares` + ownership validation + constant-time proof compare.
3. Public `/access` and `/download` with indistinguishable 404s and in-query expiry.
4. Client `createShare` (share id mint, key gen, DEK re-wrap, hash) and `openShare` (fragment read/strip, proof header, decrypt).
5. Create modal, `/sharing` page, recipient page, route registration.
6. Tests: share key absent from all requests/logs (SEC-03); revoked link fails immediately (SEC-08); expired link fails without cron (SEC-15); IDOR on share ids; proof mismatch → 404; AAD swap between shares fails.

---

## 16. Consent gateway and application access (planned)

### 16.1 Purpose

Link sharing is human-to-human. The consent gateway is **application-to-vault**: a registered organisation (bank, hospital) requests scoped access to specific items for a stated purpose and duration; the user approves; the application streams permitted ciphertext and re-wrapped DEKs with a scoped grant token; revocation blocks the next request.

### 16.2 The hard key-distribution problem (state it honestly)

A browser link can carry a fragment key. A **server** cannot read a fragment. The MVP therefore has two options, and ADR-010 chooses the first:

- **MVP:** a grant produces a consent record plus a link the user delivers to the application's contact out-of-band. The application receives the share URL and uses the share key like any recipient. This is functional and honest, but manual.
- **Phase 2:** add a public key to the application registry and wrap the DEKs to it (ECDH P-256 or RSA-OAEP) so grants can be pushed and consumed without a human relaying a link.

Do not claim that an application can "fetch its key" in the MVP. It cannot.

### 16.3 Schema (planned)

```sql
CREATE TABLE IF NOT EXISTS application (
    application_id TEXT PRIMARY KEY,        -- app_ + 16 hex
    name           TEXT NOT NULL,
    organization   TEXT NOT NULL,
    security_rating INTEGER,                -- 0..100, shown to the user
    api_key_hash   TEXT NOT NULL,           -- SHA-256 of the issued key
    redirect_uri   TEXT,
    created_at     TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS consent_request (
    request_id     TEXT PRIMARY KEY,
    application_id TEXT NOT NULL,
    user_id        TEXT NOT NULL,
    purpose        TEXT NOT NULL,
    data_ids       TEXT NOT NULL,           -- JSON array of requested items
    permission_type TEXT NOT NULL,
    requested_days INTEGER NOT NULL,
    status         TEXT NOT NULL,           -- 'pending' | 'approved' | 'denied' | 'expired'
    created_at     TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS consent_grant (
    grant_id       TEXT PRIMARY KEY,
    request_id     TEXT NOT NULL,
    application_id TEXT NOT NULL,
    user_id        TEXT NOT NULL,
    permission_type TEXT NOT NULL,
    expires_at     TEXT NOT NULL,
    revoked_at     TEXT,
    status         TEXT NOT NULL,           -- 'active' | 'expired' | 'revoked'
    created_at     TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS consent_grant_item (
    grant_id          TEXT NOT NULL,
    data_id           TEXT NOT NULL,
    rewrapped_dek_b64 TEXT NOT NULL,        -- wrapped to the app grant key / share key
    PRIMARY KEY (grant_id, data_id)
);

CREATE TABLE IF NOT EXISTS consent_history (
    history_id TEXT PRIMARY KEY,
    grant_id   TEXT NOT NULL,
    action     TEXT NOT NULL,               -- created | revoked | expired | denied
    actor      TEXT NOT NULL,               -- 'user' | 'system' | 'admin'
    at         TEXT NOT NULL
);
```

### 16.4 API (planned)

| Method | Path | Auth | Purpose |
|---|---|---|---|
| `POST` | `/api/v1/consent/requests` | application API key | Submit a request |
| `GET` | `/api/v1/consent/requests` | user | Inbox of pending requests |
| `POST` | `/api/v1/consent/grants` | user | Approve: re-wrapped DEKs + expiry |
| `GET` | `/api/v1/consent/grants` | user | Active/expired/revoked grants |
| `DELETE` | `/api/v1/consent/grants/{id}` | user | Revoke immediately |
| `GET` | `/api/v1/consent/history` | user | Consent timeline |
| `GET` | `/api/v1/consent/applications` | user | Registry for the picker |
| `POST` | `/api/v1/consent/app/token` | app API key + grant_id | Exchange for scoped grant token |
| `GET` | `/api/v1/consent/app/data` | grant token | Permitted items + re-wrapped DEKs |
| `GET` | `/api/v1/consent/app/data/{data_id}` | grant token | Stream ciphertext if in active scope |

Error contract: revoked/expired → `403 FORBIDDEN` with code `CONSENT_REVOKED`; not in scope → `404`; app key invalid → `401`.

### 16.5 Enforcement points (do not miss these)

1. Grant token is scoped to one grant, one application, one expiry.
2. Every data fetch re-checks: grant active, not expired, not revoked, `data_id` in `consent_grant_item`.
3. Revocation writes `revoked_at` and deletes/invalidates cached tokens.
4. Every request and revocation emits an audit event.
5. The app registry's API key is shown once, stored hashed.
6. Rate limit app endpoints per application.

### 16.6 UI (planned)

The **App Consent** tab under `/sharing` hosts the user's consent inbox: pending request cards (application, purpose, requested items, duration, security rating), Approve/Deny; active grants table with scope, permission, expiry, status, Revoke; tabs Active/Expired/Revoked; full history timeline. Approval shows an honest "Preparing keys…" phase while DEKs are re-wrapped client-side.

---

## 17. Privacy risk engine

### 17.1 What exists today

At upload the server writes a **fixed** `risk_score = 40` and `risk_category = "medium"`, explicitly labelled provisional in code and UI. The dashboard computes `overall_risk` as the max score across files, and the risk distribution buckets from stored categories. The chip component maps any 0–100 score to low/medium/high/critical at 30/60/80. There is no rule engine, no assessment table, no rescan endpoint and no `/risk` page.

### 17.2 The deterministic rule engine (specified)

$$\text{Risk} = \min\left(100,\; 40 W_{cat} + 15 S_{shares} + 10 A_{age} + 15 C_{mismatch} + 20 R_{expiry}\right)$$

| Factor | Definition | Values |
|---|---|---|
| `W_cat` | Category sensitivity | Medical/Identity 1.0 · Financial 0.85 · Location/Communication 0.6 · Other 0.3 |
| `S_shares` | Active share count | 0 → 0.0 · 1 → 0.5 · 2–4 → 1.0 · 5+ → 2.0 |
| `A_age` | Age ÷ configured retention | capped at **1.5** |
| `C_mismatch` | Classifier vs user category disagreement | 0 or 1 |
| `R_expiry` | Any active share expiring > 30 days out or never | 0 or 1 |

Note `S_shares` can reach 2.0, so the shares term can contribute 30 points (not 15). That is intentional in the spec and should be tested at the boundaries.

### 17.3 Thresholds and recommendations

| Score | Category | Colour | Recommendation copy |
|---|---|---|---|
| 0.0–29.9 | Low | Lime | "Vault posture healthy. No immediate action required." |
| 30.0–59.9 | Medium | Amber | "Review file sharing permissions and verify data retention period." |
| 60.0–79.9 | High | Orange | "High exposure risk. Consider revoking unused shares or archiving sensitive documents." |
| 80.0–100.0 | Critical | Red | "Immediate attention required. High-sensitivity document actively exposed across multiple open shares." |

Boundary tests must cover 29.9/30.0, 59.9/60.0 and 79.9/80.0, plus the score cap and the age cap.

### 17.4 Inputs available today vs. needed

| Input | Available now | Needed |
|---|---|---|
| Category | ✅ `vault_file.category` | — |
| Mismatch | ✅ `mismatch_flag` | — |
| File age | ✅ `uploaded_at` | Retention period per category (hard-coded list exists; should be a table) |
| Active share count | ❌ | Sharing tables (§15) |
| Long-expiry share flag | ❌ | Sharing tables |

So the rule engine cannot be complete before sharing exists. The pragmatic order is: build sharing, then the rule engine, then the risk UI.

### 17.5 Running it

- Pure function `score_risk(record, share_stats, retention_days) -> {score, category, factors}` with no I/O, unit-tested table-driven.
- A Celery task (`score_risk`) recomputes and writes `risk_assessment` rows on: upload, share create/revoke/expiry, category override, and a daily age sweep.
- `POST /risk/rescan` (single or all) returns `202 {job_id}`.
- Store `rule_score`, `ml_score` (nullable), `scoring_mode` (`rule_only`/`dual`), `risk_score`, `risk_category`, `recommendation`, `assessed_at`.

### 17.6 Dual mode with the FL model

When a model is deployed: `risk_score = 0.6 × rule_score + 0.4 × ml_score`, `ml_score = clip(prediction × 100, 0, 100)`. The file detail shows all three side by side with a scoring-mode badge. If no model is active, `ml_score = NULL`, `scoring_mode = 'rule_only'`, `risk_score = rule_score`.

### 17.7 What the demo should say

Honest framing: the ML model is trained on **synthetic** labels produced by the rule engine plus Gaussian noise, so it largely learns to imitate the rules. The demo proves the **federated mechanics and the privacy property** (only model updates cross node boundaries), not superior detection. To add real signal later, feed it features the rules ignore (share-access velocity, recipient security rating) and label from an independent generator.

---

## 18. Federated learning — how it will actually work

### 18.1 Current state

`fl/` is empty. There is no Flower dependency, no scikit-learn, no coordinator, no node, no endpoint, no page beyond the `/admin/fl` placeholder. Everything below is the build specification derived from ADR-013/ADR-014 and ARCH §12/§19.3, corrected where the original spec is internally inconsistent.

### 18.2 Topology

```
                 ┌──────────────────────────────────────┐
                 │ Coordinator (Celery task in backend) │
                 │  owns: global weights, round loop,   │
                 │        metrics, transfer log         │
                 └───────┬──────────┬──────────┬────────┘
                         │          │          │        model updates only
                 ┌───────▼──┐ ┌─────▼────┐ ┌───▼──────┐
                 │ fl-node-1│ │ fl-node-2│ │ fl-node-3│
                 │ synthetic│ │ synthetic│ │ synthetic│
                 │ partition│ │ partition│ │ partition│
                 │ (non-IID)│ │ (non-IID)│ │ (non-IID)│
                 └──────────┘ └──────────┘ └──────────┘
                 internal Docker network, NO route to Postgres or MinIO
```

- Three containers on a dedicated internal network.
- Each mounts only its own partition volume.
- Nodes never receive user data; the coordinator never reads node data. Only parameters cross the boundary.
- Existing user vault data is **never** used. Synthetic only (ADR-013 amendment, resolving the PRD's contradictory "consented sample data").

### 18.3 The model

A **linear regression** (Ridge or SGDRegressor), not a decision tree — trees have no averageable parameters, so FedAvg is undefined. One global model per feature order.

**Feature vector (all normalised to [0,1]):**

| Feature | Source | Normalisation |
|---|---|---|
| `category_sensitivity` | category | sensitivity ÷ max sensitivity |
| `active_shares_count` | share count | `min(count, 5) / 5` |
| `age_retention_ratio` | file age ÷ retention | capped at **1.0** (the rule engine caps at 1.5 — document the mapping) |
| `classification_mismatch` | mismatch flag | 0 or 1 |
| `has_long_expiry_share` | any share > 30 d | 0 or 1 |

**Label:** rule score ÷ 100 + Gaussian noise (σ ≈ 0.05 on the 0–1 scale, equivalent to σ = 5 on 0–100).

### 18.4 FedAvg

Each round:
1. Coordinator broadcasts the global `(coef, intercept)`.
2. Each node trains locally for N epochs on its own partition, producing local parameters and a sample count.
3. Nodes return `(coef_i, intercept_i, n_i)` — parameters, not gradients, not data.
4. Coordinator computes `w = Σ n_i · w_i / Σ n_i` per parameter.
5. Coordinator evaluates the global model on a **held-out test set** it owns and records accuracy/MAE per round.
6. Repeat for the configured rounds/epochs; record per-node metrics and a transport log.

Also train a **centralised baseline** on the pooled synthetic data and display its metric next to the FL curve. Without that comparison the demo shows nothing about the cost of federation.

### 18.5 Artifact format (no pickle, ever)

```json
{
  "schema_version": 1,
  "model_type": "linear_regression",
  "feature_order": [
    "category_sensitivity",
    "active_shares_count",
    "age_retention_ratio",
    "classification_mismatch",
    "has_long_expiry_share"
  ],
  "coef": [0.31, 0.22, 0.11, 0.14, 0.18],
  "intercept": 0.04,
  "version": "fl-2026-12-08-1",
  "trained_on": "synthetic-non-iid-3node",
  "rounds": 10,
  "sha256": "<hash of the canonical artifact without this field>"
}
```

Loading verifies the checksum and the feature order. No `joblib`, no `pickle`, no executable artifact (I10).

### 18.6 Scoring integration

- Deploy sets exactly one `is_active` model row (deactivating the previous) and stores the artifact in object storage.
- A batch job re-scores all files in dual mode and writes `risk_assessment` rows.
- Rollback deactivates the model; scoring returns to `rule_only`.
- Deployment validates predictions on the held-out set and refuses an artifact whose error exceeds a threshold.

### 18.7 API (planned, admin-only)

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/v1/fl/models` | List models + active flag |
| `POST` | `/api/v1/fl/sessions` | Start `{model_type, node_ids[], epochs, category}` |
| `GET` | `/api/v1/fl/sessions` | List sessions |
| `GET` | `/api/v1/fl/sessions/{id}` | Detail: per-node metrics, per-round metrics, transfer summary |
| `GET` | `/api/v1/fl/sessions/{id}/logs` | Transport log (message types, shapes, byte counts, hashes) |
| `GET` | `/api/v1/fl/nodes` | Node list + status |
| `POST` | `/api/v1/fl/models/{id}/deploy` | Validate + activate + re-score |
| `POST` | `/api/v1/fl/models/{id}/rollback` | Deactivate |

All admin-only (`require_admin`), rate limited 10/min, every action audited.

### 18.8 The "model updates only" proof

Do not self-report a boolean. Derive evidence from transport instrumentation:

- Every message between coordinator and node is logged with its type, tensor/array shapes and byte count.
- A validator checks each message against an allow-list schema (parameters + counts + metrics). Any record-shaped payload fails the check.
- `scripts/capture_fl_traffic.sh` captures a pcap on the internal interface for the demo.
- Nodes have no route to Postgres/MinIO, so even a malicious node cannot pull vault rows.

The UI badge is computed from that validation, not from a hand-set flag.

### 18.9 Admin UI (planned)

`/admin/fl`: models table (version, active, trained date, metric), sessions table (status, rounds, global metric, started/ended), nodes card list, "Start training" modal, session detail with a per-round metric chart including the centralised baseline, per-node table, transport log panel, deploy/rollback with confirmation, active-model badge.

**Every FL surface carries the permanent banner:** *"Simulated — container-isolated nodes on synthetic data."* Copy says "model updates", never "gradients" (the mechanism is parameter averaging).

### 18.10 Dependencies to add

`flower`, `flwr` (client/server), `scikit-learn`, `numpy`, plus a tiny JSON artifact reader in the backend. Add them to `requirements.txt` (or a dedicated `fl/requirements.txt`) and pin versions. Do not add `joblib`.

### 18.11 Build order and gates

1. Synthetic generator (`make seed-fl`): deterministic seed, ~500 rows/node, non-IID skew, held-out set, pooled baseline set.
2. Model + FedAvg + aggregation unit tests (including sample weighting and a single-node round).
3. Coordinator + three containers on an internal network; node-crash timeout with partial aggregation.
4. Transport logger + schema validator + pcap script (SEC-07).
5. Session API + Celery task + per-round persistence.
6. Deploy/rollback + dual-mode scoring + batch re-score.
7. Admin UI + banner + metric chart.
8. Tests: no record payload crosses the boundary; checksum-verified artifact load; deploy switches scoring; rollback restores rule-only; a tampered artifact is refused.

---

## 19. Audit trail (hash-chained) — design and implementation plan

### 19.1 Current state

Absent. No table, no emitter, no worker, no endpoints, `/audit` placeholder. `app/workers/` is empty. The design below incorporates every ADR-011 amendment, because the naive version in the original architecture is not actually tamper-evident.

### 19.2 Why the naive chain fails

A plain `SHA-256(seq ‖ prev ‖ user ‖ action ‖ resource ‖ timestamp ‖ ip)` chain stored in the same database is **not** tamper-evident against anyone who can write rows: they can recompute the whole chain. Also: `BIGSERIAL` leaves gaps after rolled-back transactions; concatenating fields without delimiters allows boundary-shifting collisions; erasing a user by editing `user_id` in old rows breaks the chain; raw IPs are personal data.

### 19.3 The corrected design

1. **Transactional outbox.** The business action and its audit event are written in the **same DB transaction**. A sensitive route fails closed if the outbox insert fails. No event is lost if Redis dies.
2. **Single writer.** One worker (advisory lock) drains the outbox, assigns `seq = prev.seq + 1` itself (no DB sequence), and inserts the chain row. Concurrent requests cannot fork the chain.
3. **HMAC-SHA256 with a Vault-held key**, not a bare hash. An attacker with DB write access but no Vault token cannot forge a valid chain. Periodic signed checkpoints (chain head signed by Vault transit, stored outside Postgres) close the "recompute everything" gap.
4. **Canonical input.** Sorted-key canonical JSON (UTF-8) or length-prefixed fields; UTC ISO-8601 with microseconds.
5. **Pseudonymous subjects.** `subject_ref` (random UUID at registration, distinct from `user_id`) and `ip_hash = HMAC(ip)`. Erasure deletes the mapping, never the chain rows.
6. **Insert-only role.** The writer role has INSERT only; no UPDATE/DELETE. Integrity problems are recorded in a side table (`audit_integrity_flag`), not by mutating rows.
7. **Daily verifier.** Walks 1..N, recomputes HMACs, reports the first break with its sequence number, raises a critical alert.

### 19.4 Schema (planned)

```sql
CREATE TABLE IF NOT EXISTS audit_outbox (
    id         TEXT PRIMARY KEY,
    subject_ref TEXT NOT NULL,
    action     TEXT NOT NULL,
    resource   TEXT NOT NULL,          -- data_id, share_id, … (no filenames/PII)
    ip_hash    TEXT,
    payload    TEXT,                   -- canonical JSON of extra fields
    created_at TEXT NOT NULL,
    processed_at TEXT
);

CREATE TABLE IF NOT EXISTS audit_trail (
    seq         INTEGER PRIMARY KEY,   -- assigned by the single writer
    audit_id    TEXT NOT NULL UNIQUE,
    subject_ref TEXT NOT NULL,
    action      TEXT NOT NULL,
    resource    TEXT NOT NULL,
    at          TEXT NOT NULL,
    ip_hash     TEXT,
    prev_hmac   TEXT NOT NULL,
    hmac        TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_integrity_flag (
    flag_id    TEXT PRIMARY KEY,
    from_seq   INTEGER NOT NULL,
    to_seq     INTEGER,
    reason     TEXT NOT NULL,
    detected_at TEXT NOT NULL
);
```

### 19.5 Chain computation

```
canonical = json.dumps({
    "seq": seq, "subject_ref": subject_ref, "action": action,
    "resource": resource, "at": at, "ip_hash": ip_hash,
    "prev": prev_hmac, "payload": payload,
}, sort_keys=True, separators=(",", ":"), ensure_ascii=False)

hmac_i = HMAC-SHA256(vault_audit_key, canonical.encode("utf-8")).hexdigest()
```

Genesis: `prev = "0" * 64`.

### 19.6 Events to emit (minimum set)

`auth.register`, `auth.verify_otp`, `auth.kek_registered`, `auth.recovery_registered`, `auth.recovery_confirmed`, `auth.mfa_enrolled`, `auth.login`, `auth.login_failed`, `auth.logout`, `vault.upload`, `vault.download`, `vault.delete`, `vault.category_override`, `share.create`, `share.access`, `share.revoke`, `consent.request`, `consent.grant`, `consent.revoke`, `risk.rescan`, `fl.session_start`, `fl.model_deploy`, `admin.user_suspend`, `admin.alert_resolve`, `account.erase`.

Never put filenames, key material, IPs in clear, or passphrases in `resource`/`payload`.

### 19.7 API and UI (planned)

| Method | Path | Auth | Purpose |
|---|---|---|---|
| `GET` | `/api/v1/audit/trail` | user | Own entries, filters (action, resource, date), paginated |
| `GET` | `/api/v1/audit/trail/{audit_id}` | user | Entry + `hash_chain_valid` |
| `GET` | `/api/v1/audit/alerts` | user | Own alerts |
| `PATCH` | `/api/v1/audit/alerts/{id}` | user | Acknowledge |
| `GET` | `/api/v1/admin/audit/trail` | admin | System-wide |
| `GET` | `/api/v1/admin/audit/integrity` | admin | `{chain_valid, checked, broken_at?}` |
| `GET` | `/api/v1/admin/audit/export` | admin | CSV by date range |

UI: table with seq, timestamp, action, resource, hashed IP, hash-status glyph; filters; row expansion showing the recomputed HMAC and `prev`; a persistent chain-valid indicator; a calm but unmissable critical state on a broken chain that names the first broken sequence.

### 19.8 Jobs

- Single-writer drain: continuous (worker loop or every few seconds).
- Daily integrity verification (Celery Beat).
- Periodic signed checkpoint (every N records) stored outside Postgres.

### 19.9 Tests

- SEC-05: tamper a row → verifier reports the exact break; delete a row → detected.
- SEC-06: 100 concurrent actions → contiguous sequence, valid chain.
- Erasure compatibility: delete the subject mapping → full chain still verifies.
- Outbox fail-closed: a forced outbox failure rejects the business action.
- Forged chain without the Vault key → verifier rejects.

---

## 20. Zero-knowledge assertions, erasure, retention, notifications

### 20.1 Zero-knowledge attribute assertions (planned)

The goal: prove a predicate about a vault document ("age ≥ 18", "income ≥ threshold") to an application without revealing the document, the date of birth, or the exact value.

**Specified protocol (ARCH §22):**

1. Application creates a request (`POST /zk/requests`) with `claim_type`, threshold parameters and purpose.
2. The user's client evaluates the document locally (the witness never leaves the browser).
3. The client builds a commitment `C = HMAC-SHA256(witness, blinding_salt)` and a range/predicate proof `π` that the committed value satisfies the statement.
4. The server-side verifier checks `π` against `C` and the public statement, stores a signed, time-limited assertion (`{claim, verified, assertion_id, exp, aud}`), and returns it.
5. The application fetches the assertion with its API key.

**Honest engineering caveat.** A commitment plus a signed boolean is **not** zero-knowledge by itself — it proves the user asserted something, unless the verifier can actually check a range proof. Implementing a real proof requires a vetted library (e.g. Bulletproofs/zk-SNARK bindings with Python support) and a fixed statement format. Budget an explicit decision task: choose the library and circuit/statement, or narrow the claim to "signed assertion with a commitment audit trail" and stop calling it zero-knowledge. Do not ship UI copy promising ZK while the verifier trusts the client's boolean.

Endpoints (planned): `POST /zk/requests`, `GET /zk/requests`, `POST /zk/prove`, `GET /zk/assertions/{id}`.

### 20.2 Erasure and crypto-shredding (planned)

**File deletion (partially built):** blob deleted, metadata row deleted, DEK dies with the row. Missing: audit stub and asynchronous orphan cleanup.

**Account erasure (not built):**

1. Mark the account deleted; revoke all sessions and refresh tokens.
2. Delete all `kek_blob`, `recovery_blob`, `recovery_confirmation` rows.
3. Delete all `vault_file` rows (destroying every wrapped DEK) and all blobs.
4. Delete every share and share item, every consent grant and request, every TOTP secret and backup-code hash.
5. Delete the `subject_ref ↔ user_id` mapping; retain the audit chain untouched (stubs stay verifiable).
6. Overwrite/delete the user row, keeping only a minimal statutory stub.
7. Idempotent and retry-safe; a test enumerates DB + bucket + KV and asserts no residue (SEC-14).

**Honest limits:** "mathematically irrecoverable" is only true where the wrapped DEK and blob are gone everywhere. MVCC dead tuples, WAL, replicas and backups can retain ciphertext/wrapped-key remnants for the backup retention window. Say "best-effort cryptographic erasure" and document the window. Also: **no object versioning and no WORM/Object Lock** on the blob bucket (ADR-012) — versioning would leave prior copies after a delete.

### 20.3 Retention (planned)

A daily job finds files past their category retention, routes them through the erasure path, and notifies 30 days before expiry for long-retention categories. Category retention must become a table (or a single constants module) and be reconciled with the numbers currently hard-coded in `vault.py` (see §11.6).

### 20.4 Notifications and alerts (planned)

| Event | Channel | Notes |
|---|---|---|
| Security alert (chain break, anomaly) | in-app + email | admin and affected user |
| Consent expiring | in-app + email | 7 days and 1 day before |
| Share accessed | in-app (optional) | rate-limited, not per-view spam |
| FL session complete | in-app (admin) | metric summary |
| Retention imminent | email + in-app | 30 days before long-retention purge |

MVP transport is MailHog; production uses a transactional provider. Alerts are rows with severity, status, resolution note and resolver, plus `/alerts` and admin triage UI.

---

## 21. API reference — implemented and planned

### 21.1 Conventions

- Base path `/api/v1`; health at `/health` (root, unversioned).
- JSON envelope always: `{status, data, error}`.
- `Authorization: Bearer <jwt>` on protected routes.
- `Content-Type: application/json` except multipart upload.
- Error codes as §9.11. Non-owned resources return 404.
- The Vite dev server proxies `/api` to `http://localhost:8000`.

### 21.2 Implemented — auth

#### `POST /api/v1/auth/register`

```json
// request
{ "email": "ada@example.com", "password": "a-12-char-min-password", "name": "Ada Lovelace", "mobile": "+91…" }
// 201
{ "status": "success", "data": { "user_id": "usr_ab12…", "message": "OTP sent", "dev_otp": "482913" }, "error": null }
```

Rate: 3/min/IP. Password min 12. Re-registering an unverified email resumes it and issues a fresh OTP; a verified email returns 409.

#### `POST /api/v1/auth/verify-otp`

```json
{ "email": "ada@example.com", "otp_code": "482913" }
→ { "verified": true, "access_token": "<onboarding jwt>", "token_type": "bearer", "scope": "onboarding" }
```

5/min/IP; 5 wrong attempts → 15-minute email lockout.

#### `POST /api/v1/auth/register-kek` *(onboarding)*

```json
{ "wrapped_kek_b64": "<base64 iv‖ct>", "kdf_params": { "m": 65536, "t": 3, "p": 1, "version": 1 }, "salt_b64": "<base64>" }
→ { "kek_id": "kek_usr_…" }
```

#### `POST /api/v1/auth/register-recovery` *(onboarding)*

```json
{ "wrapped_kek_b64": "<base64 iv‖ct>", "iv_b64": "<base64>" }
→ { "backup_id": "rec_usr_…" }
```

#### `POST /api/v1/auth/recovery/confirm` *(onboarding)*

```json
{ "confirmed_at": "2026-12-08T10:00:00.000Z" } → { "confirmed": true }
```

#### `GET /api/v1/auth/recovery-backup` *(onboarding)*

Returns `{wrapped_kek_b64, iv_b64}` or 404.

#### `POST /api/v1/auth/recover-vault` *(onboarding)*

```json
{
  "new_wrapped_kek_b64": "…", "new_kdf_params": {…}, "new_salt_b64": "…",
  "new_recovery_wrapped_b64": "…", "new_recovery_iv_b64": "…"
}
→ { "recovered": true }
```

#### `POST /api/v1/auth/mfa/enroll` *(onboarding)*

```json
→ { "qr_uri": "otpauth://totp/…", "secret": "BASE32SECRET", "issuer": "PrivacyVault" }
```

#### `POST /api/v1/auth/mfa/verify` *(onboarding)*

```json
{ "totp_code": "123456" }
→ { "backup_codes": ["a1b2c3d4", … 10 items], "access_token": "<full jwt>", "token_type": "bearer", "user_id": "usr_…" }
```

`valid_window=1`. Wrong code leaves the enrolment pending and retryable.

#### `POST /api/v1/auth/login`

```json
{ "email": "ada@example.com", "password": "…" }
→ { "mfa_required": true, "session_token": "<opaque 5-min token>" }
```

5/min/IP; 10 failures → 15-minute lockout.

#### `POST /api/v1/auth/login/mfa`

```json
{ "session_token": "…", "totp_code": "123456" }
// or { "session_token": "…", "backup_code": "a1b2c3d4" }
→ { "access_token": "<15-min jwt>", "token_type": "bearer", "expires_in": 900, "user_id": "usr_…" }
```

Sets `vault_refresh` httpOnly cookie. TOTP replay refused; failed codes do not consume the session.

#### `POST /api/v1/auth/refresh`

No body. Reads the cookie, rotates it, returns `{access_token, expires_in}`.

#### `POST /api/v1/auth/logout`

Bearer. Blacklists `jti`, deletes the refresh hash and cookie. Returns `{logged_out: true}`.

#### `GET /api/v1/auth/me` *(full)*

```json
{ "user_id": "usr_…", "email": "ada@example.com", "name": "Ada Lovelace",
  "mobile": null, "role": "user", "mfa_status": "active", "onboarding_complete": true }
```

#### `POST /api/v1/auth/password/change` *(full)*

```json
{ "old_password": "…", "new_password": "…" } → { "changed": true }
```

Login password only; no key material is affected.

### 21.3 Implemented — vault

All routes require a full-scope token unless noted.

#### `GET /api/v1/vault/keys`

```json
{ "wrapped_kek_b64": "…", "salt_b64": "…", "kdf_params": { "m": 65536, "t": 3, "p": 1, "version": 1 } }
```

404 if the vault was never initialised. This is what `unlockVault` fetches.

#### `POST /api/v1/vault/upload` — multipart/form-data, 201

| Field | Type | Notes |
|---|---|---|
| `file` | bytes | Ciphertext blob |
| `data_id` | text | `dat_` + 16 lowercase hex, client-minted |
| `user_category` | text | One of the five categories |
| `auto_category` | text | Classifier result |
| `confidence` | float | 0..1 |
| `wrapped_dek_b64` | text | `iv‖ct` |
| `iv_b64` | text | File IV |
| `filename_ct_b64` | text | Encrypted name |
| `filename_iv_b64` | text | Name IV |
| header `X-Checksum-SHA256` | hex | SHA-256 of the ciphertext |

```json
// 201
{ "data_id": "dat_1a2b…", "object_key": "usr_…/dat_1a2b…", "auto_category": "Financial", "mismatch_flag": false }
```

20/min/user. 50 MB cap. Checksum mismatch → 400. Duplicate `data_id` → 409 with blob rollback.

#### `GET /api/v1/vault/files`

Query: `category`, `status`, `sort` (`-uploaded_at` default, `uploaded_at`, `size_bytes`, `risk_score`), `page` (1-based), `limit` (default 20).

```json
{ "files": [ { "data_id": "dat_…", "filename_ct_b64": "…", "filename_iv_b64": "…",
  "wrapped_dek_b64": "…", "iv_b64": "…", "category": "Medical", "size_bytes": 66560,
  "risk_score": 40, "risk_category": "medium", "status": "active", "uploaded_at": "2026-…" } ],
  "total": 1, "page": 1 }
```

#### `GET /api/v1/vault/files/{data_id}`

Metadata detail, including `auto_category`, `confidence`, `mismatch_flag`, `checksum_sha256`. 404 for non-owned.

#### `GET /api/v1/vault/files/{data_id}/download`

```json
{ "data_id": "…", "ciphertext_b64": "…", "wrapped_dek_b64": "…", "iv_b64": "…",
  "checksum_sha256": "…", "filename_ct_b64": "…", "filename_iv_b64": "…" }
```

30/min/user. 404 if not owned or blob missing.

#### `DELETE /api/v1/vault/files/{data_id}`

`{ "deleted": true }`. Deletes blob then metadata.

#### `GET /api/v1/vault/categories` — **no auth today**

```json
{ "categories": [ { "name": "Identity", "sensitivity": "high", "default_retention_days": 3650 }, … ] }
```

#### `GET /api/v1/vault/stats`

```json
{ "total_files": 3, "total_size_bytes": 123456, "by_category": { "Identity": 1, … },
  "risk_summary": { "low": 0, "medium": 3, "high": 0, "critical": 0 }, "overall_risk": 40 }
```

`overall_risk` is currently the max score.

#### `PATCH /api/v1/vault/files/{data_id}/classification`

```json
{ "user_category": "Financial" } → { "updated_classification": "Financial", "mismatch_flag": true }
```

### 21.4 Implemented — misc

#### `GET /health`

```json
{ "status": "success", "data": { "app": "privacy-vault", "service": "privacy-vault-api", "state": "ok" }, "error": null }
```

### 21.5 Planned endpoint catalogue

| Area | Endpoints |
|---|---|
| Shares | `POST/GET /shares`, `GET/DELETE /shares/{id}`, `GET /shares/{id}/access`, `GET /shares/{id}/download/{data_id}` |
| Consent | `POST/GET /consent/requests`, `POST/GET /consent/grants`, `DELETE /consent/grants/{id}`, `GET /consent/history`, `GET /consent/applications`, `POST /consent/app/token`, `GET /consent/app/data[/{id}]` |
| Risk | `GET /risk/scores`, `GET /risk/scores/{data_id}`, `POST /risk/rescan`, `GET /risk/summary` |
| FL | `GET /fl/models`, `POST/GET /fl/sessions`, `GET /fl/sessions/{id}`, `GET /fl/sessions/{id}/logs`, `GET /fl/nodes`, `POST /fl/models/{id}/deploy`, `POST /fl/models/{id}/rollback` |
| Audit | `GET /audit/trail`, `GET /audit/trail/{id}`, `GET /audit/alerts`, `PATCH /audit/alerts/{id}` |
| Admin | `GET /admin/users`, `GET/PATCH /admin/users/{id}`, `GET /admin/audit/trail`, `GET /admin/audit/integrity`, `GET /admin/audit/export`, `GET/PATCH /admin/alerts`, `GET /admin/stats`, `GET/POST/DELETE /admin/applications` |
| ZK | `POST/GET /zk/requests`, `POST /zk/prove`, `GET /zk/assertions/{id}` |
| Account | `PATCH /auth/me`, `POST /auth/password/reset`, `POST /auth/account/erase`, `POST /auth/mfa/backup-codes/regenerate` |

---

## 22. Testing, quality gates, and CI

### 22.1 Backend suite

`backend/tests/` contains **76 test functions**:

| File | Focus |
|---|---|
| `test_phase0.py` | Health, envelope shape, error handling, redaction |
| `test_auth_flow.py` | Register → OTP → keys → MFA → login → refresh → logout |
| `test_high_fixes.py` | Regression tests for H1–H4, M1–M3 and onboarding full-token issuance |
| `test_totp_replay_and_retry.py` | B1 replay guard, B3 session survival, retry after failure |
| `test_vault.py` | Upload/list/detail/download/delete/stats/override, ownership, checksum |
| `test_kv_ttl.py` | KV TTL/increment semantics with an injectable clock |
| `test_supabase_stores.py` | Postgres store parity against SQLite dialect |
| `conftest.py` | `register_and_verify`, `enroll_mfa`, `full_onboard` helpers |

`tests/unit`, `tests/integration`, `tests/security` exist but are empty — the SEC-01…SEC-17 suite is not written yet.

```bash
cd backend
./venv/Scripts/python.exe -m pytest -q                 # expect 76 passed
./venv/Scripts/python.exe -m ruff check app tests      # lint
./venv/Scripts/ruff format --check .                   # optional format gate
```

### 22.2 Frontend suite

18 test files, ~80 tests:

| File | Focus |
|---|---|
| `crypto.test.ts` | AES-GCM round trip, tamper, wrong key, IV uniqueness, HKDF, base64 |
| `vault-keys.test.ts` | Setup, unlock, wrong passphrase, DEK wrap/unwrap, filename, recovery shapes |
| `totp.test.ts` | RFC 4226/6238 vectors, base32 |
| `classifier.test.ts` | Magic bytes, filename rules, Aadhaar/Verhoeff, PAN, IFSC, negatives |
| `pipeline.test.ts` | Upload contract (client id, checksum, multipart fields), download verify-before-decrypt |
| `api.test.ts` | Envelope parsing, onboarding vs full token slots |
| `unlock.test.ts` | Unlock bridge, wrong passphrase fails closed, lock clears both |
| `onboarding-secrets.test.tsx` | Peek/consume, StrictMode safety, forced confirmation |
| `files-page.test.tsx` | Locked vs unlocked rendering, list decryption |
| `dashboard.test.tsx` | Metrics, risk bars, recent files |
| `shell.test.tsx` | Nav, lock indicator, admin visibility |
| `security-static.test.ts` | **No `localStorage`/`sessionStorage`/persisting auth anywhere** |
| `tokens.test.ts` | Palette and risk-scale tokens pinned to DESIGN |
| `button/card/chips/ceremony/mocks` | Primitive and fixture contracts |

```bash
cd frontend
npx tsc --noEmit          # typecheck
npm test                  # vitest run
npm run lint              # eslint, max-warnings 0
npm run build             # tsc + vite build
```

### 22.3 The gates that matter (and their current state)

| Gate | Status |
|---|---|
| `tsc --noEmit` | ✅ clean at last run |
| `eslint --max-warnings 0` | ✅ clean |
| `vite build` | ✅ clean |
| `vitest` | ✅ 80 passing / 18 files |
| `pytest` | ✅ 76 passing |
| `ruff check` | ✅ clean |
| semgrep / pip-audit / npm audit | ❌ not wired |
| GitHub Actions CI | ❌ no workflows |
| SEC-01…SEC-17 harness | ❌ empty dirs |
| Alembic upgrade/downgrade | ❌ not exercised |
| Docker Compose boot | ❌ references missing Dockerfiles/nginx/vault config |

### 22.4 Regression history worth knowing

These bugs shaped the current code; each has a test.

| ID | Bug | Fix |
|---|---|---|
| H1 | Every download failed GCM auth | Server adopts the client-minted `data_id`; download envelope carries the encrypted filename |
| H2 | Recovery Key login always failed | Strip the embedded IV when a separate IV field is supplied |
| H3 | Re-wrap returned no Recovery Key | `WrappedBlobs.recoveryKeyB58` returned once |
| H4 | 5th normal TOTP login locked the account | Clear the attempts counter on success |
| M1 | Files list always showed "(locked)" | Use `listFilesDecrypted` instead of raw rows |
| M2 | Onboarding token destroyed by login | Separate memory slot + `restoreOnboardingToken` |
| M3 | Volatile KV entries immortal | `ttl_s` on `set`/`incr`, lazy expiry, injectable clock |
| L1/L2 | Dead refresh issuer; two checksum error classes | Removed; unified on `ChecksumMismatch` |
| B1 | TOTP replay within a window | Last accepted counter refused |
| B2 | Unhandled exceptions broke the envelope | Catch-all handler + pool retry/recycle |
| B3 | One wrong MFA code ended the session | Session survives; attempts counter bounds brute force |
| H-BUG | Abandoned registration dead-ended the email | Resume + fresh OTP + cleared counters |

### 22.5 Security test plan (to build)

| ID | Assertion |
|---|---|
| SEC-01 | DB alone cannot unwrap (no plaintext KEK path exists) |
| SEC-02 | Upload wire traffic is 100% ciphertext, no plaintext substring |
| SEC-03 | Share key never appears in a request, log or DB column |
| SEC-04 | Recovery Key resets the passphrase; all files still decrypt |
| SEC-05 | Audit tamper/delete detected at the exact sequence |
| SEC-06 | 100 concurrent writes keep a contiguous chain |
| SEC-07 | Only model updates cross node boundaries |
| SEC-08 | Revoked share fails immediately with no cron |
| SEC-09 | Invalid ZK witness rejected |
| SEC-10 | Revoked consent blocks app data |
| SEC-11 | IDOR: every route, wrong user → 404 |
| SEC-12 | JWT abuse: `alg:none`, expired, blacklisted, wrong scope |
| SEC-13 | XSS/CSP; fragment not in Referer/history |
| SEC-14 | Erasure leaves no residual rows/objects |
| SEC-15 | Expiry enforced without the expiry job |
| SEC-16 | Rate limits and lockouts per row of the table |
| SEC-17 | Restart with persistent Vault still authenticates |

---

## 23. Local development, configuration, and operations

### 23.1 Ports and processes

| Service | Address | Notes |
|---|---|---|
| FastAPI | `http://127.0.0.1:8000` | `/health`, `/docs` (OpenAPI), `/api/v1/*` |
| Vite | `http://127.0.0.1:5173` | Proxies `/api` → `:8000` |
| Supabase | remote | Postgres + Storage, when the flags are set |
| MailHog (planned) | `:8025` | Compose `full` profile |
| MinIO (planned) | `:9000/:9001` | Compose `core` profile |

### 23.2 Commands

```bash
# Backend (Windows/Git Bash layout in this repo)
cd backend
./venv/Scripts/python.exe -m uvicorn app.main:app --port 8000
./venv/Scripts/python.exe -m pytest -q
./venv/Scripts/python.exe -m ruff check app tests

# Frontend
cd frontend
npm install
npm run dev            # vite on :5173
npm test
npm run lint
npm run build
```

If `bun` is unavailable on the host, the repository is a standard npm project; keep `package-lock.json` authoritative.

### 23.3 Environment variables

| Variable | Default | Purpose |
|---|---|---|
| `VAULT_JWT_SECRET` | dev-only insecure string | HS256 signing key — **must** be set outside local dev |
| `VAULT_DB_BACKEND` | `memory` | `memory` \| `supabase` |
| `VAULT_BLOB_BACKEND` | `memory` | `memory` \| `supabase` |
| `DATABASE_URL` | `sqlite+aiosqlite:///:memory:` | Postgres URL for the Supabase path |
| `SUPABASE_URL` | — | Project URL, server-side only |
| `SUPABASE_SERVICE_ROLE_KEY` | — | Service-role key, server-side only; bypasses RLS |
| `SUPABASE_STORAGE_BUCKET` | `vault-blobs` | Private bucket name |
| `POSTGRES_*`, `MINIO_*`, `REDIS_URL` | compose defaults | Full-stack compose only |

`backend/.env` is loaded by `config._load_dotenv()` for convenience and is **ignored under pytest** so tests stay hermetic. It is git-ignored. Real environment variables always win over the file.

Rate limits, TTLs, upload caps and MIME prefixes are constants in `app/core/config.py` — not env-driven yet. Moving them to env/`.env.example` is a small hardening task.

### 23.4 Switching to Supabase

```bash
# backend/.env (never committed)
VAULT_DB_BACKEND=supabase
VAULT_BLOB_BACKEND=supabase
DATABASE_URL=postgresql+asyncpg://postgres:<pw>@db.<ref>.supabase.co:5432/postgres
SUPABASE_URL=https://<ref>.supabase.co
SUPABASE_SERVICE_ROLE_KEY=<service-role-key>
SUPABASE_STORAGE_BUCKET=vault-blobs
```

Restart the API. `SupabaseBundle` applies the six-table DDL idempotently. Create the bucket as **private**; no RLS policies are needed because only the service role touches it.

Pooler note: the engine sets `pool_recycle=120` and disables prepared-statement caches for pgbouncer compatibility. Do not remove those without reproducing a long-idle request first.

### 23.5 Restarting after backend changes

The dev server runs **without `--reload`**. Any change to `backend/app/**` requires a restart. Frontend changes hot-reload through Vite.

### 23.6 Known local pitfalls

- Two servers on `:8000` silently conflict; the second fails to bind while the first keeps serving. Check the listener before debugging a "stale" API.
- `cd` chaining with `&` in one shell line can background the whole `cd && cmd` list, leaving the next command in the original directory. Start each server in its own command.
- TOTP codes expire in 30 seconds. Browser automation that takes more than ~60 seconds between generating and submitting a code fails; the UI itself is fine. Backup codes do not expire and are the reliable path for automated login.
- A page reload signs the user out and locks the vault by design. Do not treat it as a session bug.
- `backend/.env` is never read under pytest; a test that seems to "lose" Supabase config is behaving correctly.

### 23.7 Docker Compose (partial)

`infra/docker-compose.yml` defines the intended stack with `core` and `full` profiles (postgres, redis, minio, vault, backend, frontend, nginx; plus celery worker/beat, clamav, mailhog, three FL nodes). It is **not runnable as committed**: there are no `backend/Dockerfile`, `frontend/Dockerfile`, `fl/Dockerfile`, `infra/nginx/nginx.conf` or `infra/vault/config.hcl` in the tree (the directories exist but are empty), and `app.workers.celery_app` does not exist. Treat it as the deployment contract, not a working environment. The local dev path (uvicorn + vite) is the supported one today.

### 23.8 Backup and restore (planned)

- Postgres: logical dump + PITR; test a restore into a scratch database.
- Object storage: bucket replication or a periodic mirror; **no versioning/Object Lock** (ADR-012).
- Vault: raft/file storage snapshot plus unseal material held offline.
- Record the backup retention window and reference it in the erasure statement, because ciphertext/wrapped-key remnants can outlive a delete.

---

## 24. Roadmap: phases mapped to reality

| Phase | Title | Status | What remains |
|---|---|---|---|
| **0** | Decisions, threat model, scaffolding | 🟡 Partial | Resolve OPEN ADRs (002/003/004/005/006/007/009/010/011 amendments/014/017/019), write the one-page threat matrix, make Compose runnable, add CI |
| **1** | Backend foundation & auth | ✅ Mostly done | Alembic migrations, Redis limiter, Vault-backed TOTP secrets, `Retry-After`, CSRF header, IDOR harness, profile update, password reset |
| **2** | Client crypto & onboarding UI | ✅ Mostly done | Argon2id benchmark record, Web Worker offload, non-extractable keys where possible, `/recover` screen wired, CSP headers |
| **3** | Vault ingestion & retrieval | ✅ Core done | File detail page, client-side name search, pagination controls, MinIO backend, ClamAV (P2), real retention fields |
| **4** | Link-based sharing | ❌ Not started | Everything in §15 |
| **5** | Hash-chained audit | ❌ Not started | Everything in §19 |
| **6** | Privacy risk engine | 🟡 Placeholder score | Rule function, assessment table, triggers, `/risk` page, dual-mode plumbing |
| **7** | Simulated FL | ❌ Not started | Everything in §18 |
| **8** | Consent gateway & lifecycle | ❌ Not started | §16 plus erasure, retention, expiry jobs, notifications |
| **9** | Hardening & release | 🟡 Ongoing | SEC suite, pen test, backup drill, performance check, demo script, claims audit |

### 24.1 Recommended next five work items (dependency order)

1. **Fix packaging and CI** — declare the real dependencies, add a workflow that runs ruff/pytest/tsc/vitest/eslint/build. Cheap, unblocks everything.
2. **Sharing (Phase 4)** — the largest demo-visible gap, and a prerequisite for the risk engine's share factors.
3. **Risk rule engine + `/risk` (Phase 6)** — now computable once sharing exists; replaces the placeholder 40.
4. **Audit chain (Phase 5)** — makes every later feature auditable; retrofitting it is more expensive than adding it now.
5. **FL (Phase 7)** — the headline differentiator, but it depends on stable risk inputs and an admin surface.

Consent (Phase 8) fits after sharing because the MVP grant reuses the share mechanism.

---

## 25. Deviation register and known limitations

### 25.1 Deviations from the locked specification

| # | Spec | Reality | Why / impact |
|---|---|---|---|
| D1 | Postgres + Redis + MinIO + Vault | Supabase Postgres + Storage, or in-memory | Single managed dependency for the demo; the store Protocols keep the swap cheap |
| D2 | Alembic is authoritative | Idempotent DDL at startup; `versions/` empty | Speed during Phases 1–3; must be corrected before any real deployment |
| D3 | OTP delivered by email | `dev_otp` in the response | No SMTP yet; remove before any shared environment |
| D4 | TOTP secret Vault-encrypted | base64 in `kv_entry` | Vault not deployed; acceptable only in the current trust model |
| D5 | `python-jose` | PyJWT | ADR-015 recommendation; advisories on python-jose |
| D6 | `argon2-browser` | `hash-wasm` | ADR-015 recommendation; better maintenance |
| D7 | Zustand + Axios | React state + `fetch` | Smaller surface; the crypto/session split made a store unnecessary |
| D8 | Celery/Beat jobs | None | Workers are empty; planned features that need them are not built |
| D9 | Full-scope token only at `/login/mfa` | `mfa/verify` also issues it | Deliberate UX decision documented in §9.6; remove the call for a strict reading |
| D10 | `require_mfa_complete` blocks vault routes | Only `/me` reports completeness | No practical bypass (login requires active MFA) but the guard should exist |
| D11 | Risk score from the rule engine | Fixed 40/medium | Engine depends on sharing data |
| D12 | Web Worker for Argon2/encryption | Main thread, async with phase labels | UI can jank on huge files; offload is a contained change |
| D13 | MinIO with versioning/WORM (ARCH §20.2) | No versioning, no WORM | ADR-012 explicitly overrides: versioning contradicts erasure |
| D14 | `joblib` model artifacts (ARCH §12) | JSON only (planned) | ADR-014/I10: pickle is code execution |
| D15 | 14-container Compose stack | Local uvicorn + vite; Compose incomplete | Missing Dockerfiles/nginx/vault configs |
| D16 | Strict CSP and security headers | Not configured | No nginx config; must land with deployment |
| D17 | `Retry-After` on 429 | Envelope only | Small follow-up |
| D18 | CSRF header on refresh | SameSite=Strict only | Acceptable locally; add double-submit before production |
| D19 | DPDP retention numbers in ARCH | Different numbers hard-coded in `vault.py` | Reconcile in one constants module |
| D20 | `requirements.txt` complete | Missing pyotp/passlib/PyJWT/asyncpg | Clean installs fail; fix immediately |
| D21 | No dead code | `features/mocks/session.ts` (MOCK_SESSION), `api.refresh()` and `api.changePassword()` have no runtime callers | Not a security issue and no dummy data is rendered, but remove or wire them before the code review pass |

### 25.2 Known limitations (product-level, to state honestly)

1. **No passphrase reset.** Lose the passphrase and the Recovery Key and the data is gone. This is the cost of the security model.
2. **Reload locks the vault.** Keys are memory-only; re-entry is routine, not a failure.
3. **Metadata is visible.** Category, size, timestamps, provisional risk and the fact that a file exists are plaintext in the DB. Filenames are encrypted in the current path.
4. **Revocation cannot recall copies.** It stops future access only.
5. **FL is simulated** on synthetic data across local containers; it is not live inter-organisation training and its model largely imitates the rule engine.
6. **Malware scanning, if added, sees ciphertext.** Best-effort, never a guarantee.
7. **XSS while unlocked is the real threat.** CSP, no third-party scripts, memory-only keys and short sessions are the mitigations.
8. **Erasure is best-effort.** Backups and WAL can retain ciphertext/wrapped keys for the retention window.
9. **ZK assertions are not truly zero-knowledge until a real proof system is chosen.** Do not overclaim.
10. **The audit chain is only tamper-evident once HMAC keys live outside the database.** A bare SHA-256 chain in the same DB is recomputable by anyone with write access.

### 25.3 Claim hygiene checklist

Before any README/UI text ships, every security sentence must trace to §7.3. Forbidden until proven: "zero-knowledge", "the platform cannot read your data" (say "client-side encrypted vault"), "unhackable", "military-grade", "blockchain-secured", "tamper-proof" (say "tamper-evident"), "deleted forever" (say "crypto-shredded, best-effort").

---

## 26. Architecture decision record index

| ADR | Decision | Status in spec | Implemented? |
|---|---|---|---|
| 001 | Client-side envelope encryption, per-file DEK | Accepted | ✅ |
| 002 | Key custody: Option A (server never sees plaintext KEK) | OPEN — recommend A | ✅ implemented as A |
| 003 | Random KEK wrapped by passphrase-derived PWK | OPEN — recommend | ✅ |
| 004 | Vault persistent, least-privilege AppRole | OPEN | ❌ (no Vault) |
| 005 | Onboarding-scope token, `user_id` from token | OPEN — recommend | ✅ (except D9) |
| 006 | Encrypted filenames; category/size plaintext | OPEN — recommend | ✅ |
| 007 | Classify in the browser; ClamAV best-effort | OPEN — recommend | ✅ classifier; ❌ ClamAV |
| 008 | Link sharing with hash-fragment key | Accepted + amended | ❌ |
| 009 | One cryptographic capability; Read/Download advisory | OPEN — recommend | ❌ |
| 010 | App grants via link in MVP; ID verification via share | OPEN — recommend | ❌ |
| 011 | Hash-chained audit, outbox, single writer, HMAC, subject_ref | Accepted + OPEN amendments | ❌ |
| 012 | Erasure / crypto-shredding / no versioning | Accepted + amended | 🟡 file delete only |
| 013 | Simulated FL, synthetic data, model updates | Accepted + amended | ❌ |
| 014 | Linear model, JSON artifact, 60/40 blend | OPEN — recommend | ❌ |
| 015 | TOTP mandatory, PyJWT, hash-wasm, memory keys, replay guard | Accepted + amended | ✅ (secure cookie/CSRF pending) |
| 016 | Stack & Compose profiles | Accepted + amended | 🟡 partial |
| 017 | Checksum of ciphertext + AAD binding | OPEN — recommend | ✅ |
| 018 | MVP cut line | Proposed | 🟡 advisory |
| 019 | DPDP framing needs counsel | OPEN | ❌ (disclaimer only) |
| 021 | Application consent & data access gateway | Accepted | ❌ |

**Before starting Phase 4+, resolve the ADRs that block it.** In particular, ADR-008's amendments (share-key hash as proof, indistinguishable 404, fragment stripping) are mandatory, and ADR-014 must be accepted before building the model artifact format.

---

## Appendix A — glossary

| Term | Meaning |
|---|---|
| **PWK** | Passphrase Wrapping Key — `HKDF(Argon2id(passphrase))`. Wraps the KEK. |
| **KEK** | Key Encryption Key — random 256-bit key that wraps every DEK. |
| **DEK** | Data Encryption Key — random 256-bit AES-GCM key per file. |
| **Recovery Key** | Random 256-bit key wrapping a KEK backup; shown once as base58check. |
| **Share Key** | Random 256-bit key per share link; re-wraps DEKs; lives in the URL fragment. |
| **Envelope encryption** | Encrypt data with a DEK, encrypt the DEK with a KEK, encrypt/protect the KEK with a passphrase-derived key. |
| **AAD** | Additional Authenticated Data — authenticated but not encrypted; used here to bind ciphertext to `data_id`. |
| **Argon2id** | Memory-hard password KDF; parameters `m=65536` KiB, `t=3`, `p=1`. |
| **HKDF** | HMAC-based key derivation used for domain separation. |
| **base58check** | Base58 with a checksum, used for human-transcribable keys. |
| **Scope** | `onboarding` (30 min, ceremony only) or `full` (15 min, `mfa_verified`). |
| **jti** | JWT id; blacklisted at logout. |
| **Crypto-shredding** | Destroying the wrapped key so ciphertext becomes permanently unreadable. |
| **Dual mode** | Risk score = 0.6 × rule + 0.4 × ML when a model is deployed. |
| **FedAvg** | Federated averaging of model parameters weighted by sample count. |
| **Non-IID** | Partitions deliberately skewed so nodes are not statistically identical. |
| **Outbox** | Table written in the same transaction as the business action, drained by a single audit writer. |
| **subject_ref** | Random per-user identifier used in audit rows instead of `user_id`, so erasure can drop the mapping. |
| **IDOR** | Insecure Direct Object Reference; here prevented by token-derived ownership and 404s. |
| **DPDP** | India's Digital Personal Data Protection Act 2023 (technical baseline only, not certification). |

---

## Appendix B — file-by-file reference

### Backend

| File | Responsibility |
|---|---|
| `app/main.py` | App factory, routers, exception handlers, `/health`, redaction middleware |
| `app/core/config.py` | Env loading (skipped under pytest), TTLs, rate limits, upload caps, backend flags |
| `app/core/security.py` | bcrypt hashing, PyJWT issue/decode, OTP generation, constant-time compare |
| `app/core/envelope.py` | `{status,data,error}` helpers and error responses |
| `app/core/errors.py` | `ApiError` + `ERROR_CODES` map |
| `app/core/logging.py` | `RedactionMiddleware` — metadata-only structured logs, `X-Request-ID` |
| `app/core/ratelimit.py` | In-memory sliding-window limiter |
| `app/core/db.py` | Phase-0 SQLAlchemy base / memory SQLite helper |
| `app/api/deps.py` | Bearer extraction, blacklist check, scope/role guards |
| `app/api/schemas.py` | Auth request models (`extra="forbid"`, no `user_id`) |
| `app/api/schemas_vault.py` | `CATEGORIES`, classification override model |
| `app/api/v1/__init__.py` | Router aggregation under `/api/v1` |
| `app/api/v1/auth.py` | All authentication endpoints and rules |
| `app/api/v1/vault.py` | Keys, upload, files, download, delete, categories, stats, override |
| `app/store/base.py` | KV/User/Key/Blob Protocols — the migration seam |
| `app/store/memory.py` | TTL-aware KV, copy-on-read users, opaque keys, byte blobs |
| `app/store/container.py` | `FileRegistry`, `DATA_ID_RE`, backend selection by env |
| `app/store/kv_defaults.py` | Namespaced KV key builders |
| `app/store/supabase/db.py` | Engine, pooler-safe kwargs, `AsyncBridge` with one retry |
| `app/store/supabase/schema.py` | Six-table idempotent DDL |
| `app/store/supabase/stores.py` | Postgres implementations of the four Protocols |
| `app/store/supabase/container.py` | Storage REST client + bundle/factory |
| `app/models/__init__.py`, `models/health.py` | Phase-0 registry (not used by the store layer) |
| `app/services/__init__.py` | Empty — business services land with later phases |
| `app/workers/__init__.py` | Empty — Celery app lands with audit/FL/retention |
| `tests/*` | 76 tests covering auth, vault, fixes, TTL, Supabase parity |
| `scripts/smoke_supabase.py` | Manual Supabase connectivity/store smoke check |
| `requirements.txt` | Incomplete dependency declaration (see D20) |
| `pyproject.toml`, `ruff.toml`, `pytest.ini`, `alembic.ini` | Tooling configuration |

### Frontend

| File | Responsibility |
|---|---|
| `main.tsx` | Global CSS, StrictMode, BrowserRouter |
| `App.tsx` | Route table, `RequireSignedOut`, placeholders |
| `crypto/aes.ts` | AES-GCM encrypt/decrypt, HKDF, base64 helpers |
| `crypto/kdf.ts` | Argon2id (hash-wasm) → HKDF → PWK, versioned params |
| `crypto/vault-keys.ts` | Key hierarchy: setup, unlock, recovery, rewrap, DEK/filename operations |
| `crypto/session-internal.ts` | Module-scoped KEK holder (the definition of unlocked) |
| `crypto/base58.ts`, `sha2.ts` | base58check, SHA-256 hex |
| `crypto/totp.ts` | RFC 4226/6238 TOTP (WebCrypto HMAC-SHA1) |
| `crypto/classifier.ts` | Magic bytes, filename rules, Aadhaar/Verhoeff, PAN, IFSC |
| `crypto/labels.ts`, `errors.ts` | Domain-separation labels; typed errors |
| `features/auth/api.ts` | Envelope-aware API client; memory token slots |
| `features/auth/session.ts` | Live identity/unlocked state + listener bus |
| `features/auth/unlock.ts` | `GET /vault/keys` → unwrap; lock clears keys + token |
| `features/auth/Signup.tsx` | Six-step ceremony |
| `features/auth/Login.tsx` | Credentials → TOTP/backup → unlock |
| `features/auth/AuthFrame.tsx`, `auth.css` | Light auth layout and styles |
| `features/auth/oneTimeCodes.ts` | Peek/consume one-time secrets |
| `features/auth/OnboardingSecretsOverlay.tsx` | One-time overlay over the dashboard |
| `features/vault/upload-pipeline.ts` | Upload, download, decrypted listing, token glue |
| `features/vault/FilesPage.tsx` | List, filter, upload modal, download |
| `features/vault/categories.ts`, `wire.ts`, `types.ts` | Category tiers, checksum/base64 helpers, wire types |
| `features/dashboard/DashboardPage.tsx`, `RiskBars.tsx` | Live dashboard and distribution bars |
| `features/ceremony/*` | Ceremony shell + placeholder recovery screen |
| `features/mocks/*` | Shared types (`types.ts`) + test-only fixtures (`vault.ts`, used by `mocks.test.ts`). `mocks/session.ts` is currently unreferenced dead code — no dummy data is rendered at runtime |
| `shell/AppShell.tsx` | Signed-out bare routes, signed-in chrome, redirects |
| `shell/Sidebar.tsx`, `TopBar.tsx`, `shell.css` | Icon rail, lock pill, avatar, sign out |
| `components/*` | AmbientBackground (sphere), Button, Card, MetricCard, chips |
| `styles/tokens.css` | Every visual value |
| `styles/global.css` | Reset, fonts, focus, mono/tnum, reduced motion |
| `test/*` | 18 files, ~80 tests, including the static I4 guard |
| `scripts/qr-debug7.ts` | Ad-hoc QR/TOTP debugging helper — not part of the app bundle |

### Root and context

| File | Responsibility |
|---|---|
| `AGENT.md` / `CONTEXT/AGENT.md` | Invariants, vocabulary, conventions, DoD, PR checklist |
| `CONTEXT/PRD (2).md` | Problem, goals, flows, requirements, metrics |
| `CONTEXT/ARCHITECTURE (1).md` | Diagrams, API tables, schema, risk formula, FL, ZK, consent |
| `CONTEXT/DECISION.md` | 21 ADRs + spec-gap register |
| `CONTEXT/PHASES.md` | Ten phases with exit criteria |
| `CONTEXT/TASKS.md` | Backlog, implementation record, bug-fix history |
| `CONTEXT/DESIGN.md` | Visual and interaction authority |
| `CONTEXT/plans/…scaffold.md` | Step-by-step design-system build plan |
| `infra/docker-compose.yml` | Intended core/full stack (incomplete) |
| `fl/`, `docs/`, root `migrations/` | Empty placeholders for later phases |

---

## Closing note

The project's strongest asset is that its central claim is **structural rather than rhetorical**: the server holds ciphertext and opaque blobs, and there is no code path that turns them into plaintext. That property is already true in the running slice. The work remaining is not to make the claim true but to make the rest of the product — sharing, consent, risk, audit, federated learning — live up to the same standard of honesty, and to remove the deviations in §25.1 that are shortcuts rather than design choices.

When in doubt, prefer the smaller feature that is fully true over the larger one that is partly claimed.

