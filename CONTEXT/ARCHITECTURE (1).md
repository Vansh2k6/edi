# Architecture — Personal Data Privacy Vault (VIT-IND-05)

Companion to PRD.md. Resolves the storage contradiction, key-ownership gap, onboarding, MFA, classification, federated learning placement, and security-control gaps identified in the original brief.

---

## 1. System Overview

```mermaid
flowchart TD
    subgraph Client["Client (React SPA)"]
        UI[Vault Dashboard]
        KeyGen[Client-side KEK derivation<br/>Argon2id via argon2-browser WASM]
        CryptoMod[WebCrypto AES-256-GCM<br/>encrypt/decrypt in browser]
        ZKProver[ZK Attribute Prover<br/>proves claims client-side]
    end

    subgraph Edge["API Gateway (Nginx)"]
        GW[Auth · Rate limiting · WAF<br/>reverse-proxy to FastAPI]
    end

    subgraph App["Application Services (FastAPI)"]
        AuthSvc[Auth + MFA Service]
        IngestSvc[Ingestion Service]
        ConsentSvc[Consent & App Access Gateway]
        ZKSvc[ZK Assertion Service]
        ClassifySvc[Classification Service]
        RiskSvc[Privacy Risk AI]
        FLCoord[Federated Learning Coordinator]
        AuditSvc[Audit Service - hash chained]
        AdminSvc[Admin Service]
        NotifSvc[Notification Service]
    end

    subgraph ExternalApps["External Applications (Simulated)"]
        AppA[Banking App]
        AppB[Healthcare App]
    end

    subgraph Data["Data Layer"]
        MetaDB[(PostgreSQL 15+)]
        ObjStore[(MinIO<br/>encrypted blobs only)]
        KMS[(HashiCorp Vault<br/>master key)]
        Cache[(Redis<br/>sessions + rate limits)]
    end

    subgraph FLNodes["Federated Nodes (simulated in MVP)"]
        N1[Node 1 — Docker container]
        N2[Node 2 — Docker container]
        N3[Node 3 — Docker container]
    end

    UI --> KeyGen --> CryptoMod --> GW
    ZKProver --> GW
    ExternalApps --> GW
    GW --> AuthSvc
    GW --> IngestSvc
    GW --> ConsentSvc
    GW --> ZKSvc
    GW --> AdminSvc
    IngestSvc --> ClassifySvc --> RiskSvc
    IngestSvc -->|wrapped DEK + pointer| MetaDB
    IngestSvc -->|encrypted object| ObjStore
    AuthSvc -->|wrapped KEK| KMS
    ConsentSvc --> MetaDB
    ConsentSvc --> ObjStore
    ZKSvc --> MetaDB
    RiskSvc --> FLCoord
    FLCoord <--> N1
    FLCoord <--> N2
    FLCoord <--> N3
    AuthSvc --> AuditSvc
    IngestSvc --> AuditSvc
    ConsentSvc --> AuditSvc
    ZKSvc --> AuditSvc
    AdminSvc --> AuditSvc
    AuditSvc --> MetaDB
    NotifSvc --> Cache
    AuthSvc --> Cache
```

**Storage rule:** the vault database never stores raw or unencrypted file bytes. Object storage holds encrypted blobs; the database holds only pointers, wrapped keys, and metadata. The database never has access to plaintext KEKs.

---

## 2. Tech Stack (MVP — locked)

| Layer | Technology | Why |
|---|---|---|
| **Frontend** | React 18 + TypeScript (Vite) | TSX/JSX components, fast HMR, team familiarity |
| **Client crypto** | `argon2-browser` (WASM) + WebCrypto API | Argon2id KEK derivation + AES-256-GCM encrypt/decrypt entirely in browser — no plaintext key leaves the client |
| **HTTP client** | Axios | Interceptors for JWT refresh, upload progress |
| **State management** | Zustand (or React Context for MVP) | Lightweight, no boilerplate |
| **Routing** | React Router v6 | SPA client-side routing |
| **Backend** | Python 3.11+ / FastAPI | Async, auto OpenAPI docs, Pydantic validation |
| **ORM** | SQLAlchemy 2.0 + Alembic (migrations) | Async support, mature ecosystem |
| **Task queue** | Celery + Redis broker | Background jobs: malware scan, FL rounds, retention enforcement, notifications |
| **Auth** | python-jose (JWT) + pyotp (TOTP) | Short-lived access tokens + refresh tokens + TOTP MFA |
| **Object storage** | MinIO (self-hosted, S3-compatible) | Encrypted blob storage, local dev parity |
| **Database** | PostgreSQL 15 | Metadata, keys (wrapped only), audit, consent |
| **Cache / sessions** | Redis 7 | Token blacklist, rate-limit counters, session data |
| **KMS** | HashiCorp Vault (dev mode for MVP) | Master key wrapping, secret management |
| **FL framework** | Flower (Python) | FedAvg orchestration, simulated nodes as separate containers |
| **Classification** | python-magic + custom rules | MIME detection + keyword/regex rules for category suggestion |
| **ZK Assertions** | Python cryptographic range/hash commitment module | Zero-knowledge attribute verification (e.g. Age >= 18) without transmitting raw documents |
| **Email/OTP** | FastAPI-Mail + Redis OTP store | OTP delivery, alert notifications |
| **Reverse proxy** | Nginx | TLS termination, rate limiting, WAF headers |
| **Containerization** | Docker + Docker Compose | Single `docker compose up` for full stack |
| **CI** | GitHub Actions | Lint (ruff), test (pytest), SAST (semgrep), SCA (pip-audit) |

---

## 3. Layer Responsibilities

| Layer | Responsibility | Technology |
|---|---|---|
| Client | KEK derivation (Argon2id WASM), file encrypt/decrypt (WebCrypto AES-256-GCM), ZK attribute proof generation, MFA prompt, upload/download | React 18 + TypeScript + Vite |
| API Gateway | TLS termination, rate limiting, WAF headers, reverse-proxy to FastAPI | Nginx |
| Auth + MFA | Registration, login, OTP verification, TOTP enrollment/verify, JWT issuance + refresh | FastAPI + python-jose + pyotp |
| Ingestion | Receive encrypted upload, validate, write blob to MinIO, write metadata + wrapped DEK to Postgres | FastAPI + boto3/minio-py |
| Classification | Auto-classify by MIME + content rules, reconcile with user-chosen category, flag mismatches | python-magic + custom rule engine |
| Consent & App Gateway | Manage time-boxed access grants, authenticate external application requests, enforce active consent before streaming permitted encrypted blobs | FastAPI + cryptography lib |
| ZK Assertion Service | Verify client-generated cryptographic attribute proofs (Age ≥ 18, eligibility) and issue signed assertions to apps without revealing raw DOB/IDs | FastAPI + cryptographic verifier |
| Privacy Risk AI | Score stored items for exposure risk based on category, sharing count, retention age, classification confidence | Dual-mode: deterministic rule engine (baseline) + FL-trained ML classifier (when deployed). UI shows both scores for comparison |
| FL Coordinator | Orchestrate simulated federated training rounds | Flower + FedAvg |
| Audit | Hash-chained, append-only log of all sensitive actions | Postgres append-only table, SHA-256 chain |
| Admin | User management, alert triage, FL session management, system health | FastAPI admin endpoints |
| Notifications | OTP delivery, security alerts to admins, consent expiry reminders | FastAPI-Mail + Celery |
| Storage | Encrypted blob storage | MinIO (S3-compatible) |
| Metadata DB | Users, consent, keys (wrapped only), audit, risk scores | PostgreSQL 15 |
| KMS | Wraps user KEKs with platform master key; never sees file plaintext | HashiCorp Vault |
| Cache | JWT blacklist, rate-limit counters, OTP store, session state | Redis 7 |

---

## 4. Onboarding Flow (sequence)

### 4.1 Registration + Vault Setup

```mermaid
sequenceDiagram
    participant U as User
    participant C as Client (React)
    participant A as Auth Service (FastAPI)
    participant K as KMS (Vault)

    U->>C: Register (email + password)
    C->>A: POST /api/v1/auth/register
    A-->>C: 201 + OTP sent to email
    U->>C: Enter OTP
    C->>A: POST /api/v1/auth/verify-otp
    A-->>C: 200 OK — email verified

    Note over C: === Vault Passphrase Setup ===
    U->>C: Enter master passphrase
    C->>C: Derive KEK locally (Argon2id via WASM)
    C->>A: GET /api/v1/auth/wrapping-key
    A->>K: GET transit public key
    K-->>A: Transit public key (RSA-OAEP)
    A-->>C: 200 {public_key, key_version}
    C->>C: Wrap KEK with Vault transit public key (RSA-OAEP)
    C->>A: POST /api/v1/auth/register-kek {wrapped_kek_ciphertext, key_version, kdf_params, salt}
    A-->>C: 200 — wrapped KEK stored (server never saw plaintext KEK)

    Note over C: === Recovery Key Generation ===
    C->>C: Generate random 256-bit recovery key
    C->>C: Wrap KEK with recovery key (AES-256-GCM)
    C->>A: POST /api/v1/auth/register-recovery {recovery_wrapped_kek, iv}
    A-->>C: 200 — recovery backup stored
    Note over C: Display recovery key as base58 string<br/>User writes it down — shown ONCE only

    Note over C: === MFA Enrollment ===
    C->>A: POST /api/v1/auth/mfa/enroll
    A-->>C: 200 + {qr_uri, secret}
    U->>C: Scan QR, enter TOTP code
    C->>A: POST /api/v1/auth/mfa/verify {totp_code}
    A-->>C: 200 + {backup_codes[10]} — shown once (these are MFA backup codes, NOT the vault recovery key)
    Note over C: Onboarding complete → redirect to /vault
```

### 4.2 Vault Recovery Flow (passphrase lost)

```mermaid
sequenceDiagram
    participant U as User
    participant C as Client (React)
    participant A as Auth Service (FastAPI)
    participant K as KMS (Vault)

    U->>C: Navigate to /recover (logged in via password + MFA)
    U->>C: Enter recovery key (base58 string)
    C->>A: GET /api/v1/auth/recovery-backup
    A-->>C: 200 {recovery_wrapped_kek, iv}
    C->>C: Unwrap KEK using recovery key (AES-256-GCM)
    Note over C: KEK is now in browser memory

    U->>C: Enter new vault passphrase
    C->>C: Derive new KEK from new passphrase (Argon2id)
    C->>A: GET /api/v1/auth/wrapping-key
    A-->>C: 200 {public_key, key_version}
    C->>C: Re-wrap all DEKs: old KEK → decrypt DEK → new KEK → re-encrypt DEK
    C->>C: Wrap new KEK with Vault transit public key
    C->>A: POST /api/v1/auth/recover-vault {new_wrapped_kek, key_version, new_kdf_params, new_salt, rewrapped_deks[]}
    A->>K: Store new wrapped KEK
    A-->>C: 200 — vault recovered with new passphrase

    C->>C: Generate new recovery key
    C->>C: Wrap new KEK with new recovery key
    C->>A: POST /api/v1/auth/register-recovery {recovery_wrapped_kek, iv}
    A-->>C: 200 — new recovery backup stored
    Note over C: Display new recovery key — user writes it down
```

---

## 5. Key Hierarchy (Client-Side Encrypted Vault with Server-Assisted Unwrapping)

1. **Master Wrapping Key** — lives in HashiCorp Vault (transit secret engine). Has an asymmetric keypair: the **public key** (RSA-OAEP) is distributed to clients for wrapping; the **private key** never leaves Vault. Vault supports key versioning for smooth key rotation.
2. **User KEK (Key Encryption Key)** — derived client-side from the user's master passphrase via Argon2id (WASM). The **client** wraps the KEK using Vault's transit public key (RSA-OAEP) before sending it to the server. The database stores only the ciphertext (`wrapped_kek_ciphertext`) and salt/params. The database never requires or stores a plaintext copy of the KEK.
3. **Per-file DEK (Data Encryption Key)** — a fresh AES-256-GCM key generated in the browser (WebCrypto) for every file, used to encrypt that file locally, then itself wrapped by the user's KEK (AES-256-GCM).
4. **Recovery Key** — a random 256-bit key generated client-side at onboarding. Used to wrap a backup copy of the KEK (AES-256-GCM). The recovery-wrapped KEK backup is stored on the server. The recovery key itself is shown once as a base58 string and never stored on the platform.
5. **Share Key / App Grant Key (temporary)** — a random AES-256 key generated client-side per share link or consent grant. Used to re-wrap specific file DEKs for sharing. Embedded in the share URL hash fragment (for user-to-user links) or exchanged securely via scoped application grant tokens.

**Security properties:**
- **Database breach alone:** attacker gets wrapped KEKs and encrypted blobs. Cannot decrypt — needs Vault's private key to unwrap KEKs.
- **Database + Vault breach:** attacker can unwrap KEKs and then unwrap DEKs. Mitigation: Vault runs in a hardened, isolated environment with dedicated audit logging.
- **Server compromise (no Vault):** attacker sees wrapped KEK ciphertext in transit. Cannot decrypt without Vault. Plaintext file content is never stored on the application server.

**Client-side encryption flow (upload):**
1. Browser generates a random DEK (WebCrypto `generateKey`)
2. Browser encrypts the file with the DEK (AES-256-GCM)
3. Browser computes SHA-256 checksum of the encrypted blob
4. Browser wraps the DEK with the user's KEK (AES-256-GCM)
5. Browser uploads `{encrypted_blob, wrapped_dek, iv, checksum}` to the backend
6. Backend validates checksum, stores the blob in MinIO, stores the wrapped DEK + pointer in Postgres

**Client-side decryption flow (download):**
1. Browser requests wrapped KEK from server → server calls Vault `transit/decrypt` → returns plaintext KEK to browser in-memory session (over TLS 1.3)
2. Browser requests wrapped DEK + encrypted blob from server
3. Browser unwraps DEK using KEK (AES-256-GCM)
4. Browser decrypts file using DEK (AES-256-GCM)
5. Browser verifies checksum of decrypted content

> **Note on KEK transit during download:** In the download flow, the plaintext KEK transits through the server (Vault decrypts → server forwards to client over TLS 1.3). This represents a *client-encrypted vault with server-assisted key unwrapping* rather than a closed zero-knowledge storage vault. True Zero-Knowledge functionality is implemented as a dedicated **Attribute Verification & Claim Assertion Service** (§6.9, §22).

---

## 6. REST API Specification

Base URL: `/api/v1`

All endpoints return JSON. All non-public endpoints require `Authorization: Bearer <access_token>`. Responses follow a consistent envelope:

```json
{
  "status": "success" | "error",
  "data": { ... } | null,
  "error": { "code": "ERROR_CODE", "message": "Human-readable" } | null
}
```

### 6.1 Auth (`/api/v1/auth`)

| Method | Endpoint | Body / Params | Response | Notes |
|---|---|---|---|---|
| POST | `/register` | `{email, password, name, mobile?}` | `201 {user_id, message: "OTP sent"}` | Password hashed (bcrypt), OTP to email. Rate: 3/min/IP |
| POST | `/verify-otp` | `{email, otp_code}` | `200 {verified: true}` | OTP valid 10 min, max 5 attempts then lockout 15 min |
| GET | `/wrapping-key` | `—` | `200 {public_key, key_version}` | Returns Vault transit engine's RSA-OAEP public key for client-side KEK wrapping |
| POST | `/register-kek` | `{wrapped_kek_ciphertext, key_version, kdf_params, salt}` | `200 {kek_id}` | Client has already wrapped the KEK with Vault's public key. Server stores the ciphertext as-is — never sees plaintext KEK |
| POST | `/register-recovery` | `{recovery_wrapped_kek, iv}` | `200 {backup_id}` | Stores the KEK backup wrapped by the user's recovery key. Called during onboarding after KEK registration |
| GET | `/recovery-backup` | `—` | `200 {recovery_wrapped_kek, iv}` | Returns the recovery-wrapped KEK backup for client-side unwrapping during vault recovery |
| POST | `/recover-vault` | `{new_wrapped_kek, key_version, new_kdf_params, new_salt, rewrapped_deks[]}` | `200` | Full vault recovery: replaces wrapped KEK + all re-wrapped DEKs atomically |
| POST | `/mfa/enroll` | `{user_id}` | `200 {qr_uri, secret, issuer}` | TOTP secret encrypted at rest |
| POST | `/mfa/verify` | `{user_id, totp_code}` | `200 {backup_codes: string[10]}` | Confirms enrollment, backup codes shown once (hashed at rest). These are MFA backup codes, not vault recovery keys |
| POST | `/login` | `{email, password}` | `200 {mfa_required: true, session_token}` | Step 1 of login — password check only |
| POST | `/login/mfa` | `{session_token, totp_code}` | `200 {access_token, refresh_token, expires_in}` | Step 2 — TOTP check, issues JWT pair |
| POST | `/login/mfa/backup` | `{session_token, backup_code}` | `200 {access_token, refresh_token}` | Alternate MFA with one-time backup code |
| POST | `/refresh` | `{refresh_token}` | `200 {access_token, expires_in}` | Refresh token rotation — old token invalidated |
| POST | `/logout` | `—` (Bearer token) | `200` | Blacklists token in Redis |
| POST | `/password/change` | `{old_password, new_password}` | `200` | Changes login password only. Does NOT affect vault passphrase or KEK |
| GET | `/me` | `—` | `200 {user profile}` | Current user info |

### 6.2 Vault (`/api/v1/vault`)

| Method | Endpoint | Body / Params | Response | Notes |
|---|---|---|---|---|
| POST | `/upload` | `multipart: encrypted_blob, wrapped_dek, iv, checksum, content_type, user_category` | `201 {data_id, object_key, auto_category, mismatch_flag}` | Client validates file type/size pre-encryption. Backend stores blob in MinIO, never decrypts. |
| GET | `/files` | `?page=&limit=&category=&status=&sort=` | `200 {files: [...], total, page}` | Paginated file listing with filters |
| GET | `/files/{data_id}` | `—` | `200 {metadata, risk_score, classification, sharing_status}` | File detail (metadata only, not the blob) |
| GET | `/files/{data_id}/download` | `—` | `200 {encrypted_blob, wrapped_dek, iv, checksum}` | Returns encrypted blob + wrapped DEK. Client unwraps DEK via KEK, then decrypts file in browser |
| DELETE | `/files/{data_id}` | `—` | `200 {deleted: true}` | Deletes blob from MinIO + voids DEK + retains audit stub |
| GET | `/categories` | `—` | `200 {categories: [...]}` | List all data categories with sensitivity levels |
| GET | `/stats` | `—` | `200 {total_files, by_category, total_size, risk_summary}` | Dashboard summary stats |
| PATCH | `/files/{data_id}/classification` | `{user_category}` | `200 {updated_classification}` | User overrides auto-classification |

### 6.3 Sharing (`/api/v1/shares`) — Link-based, item-level

| Method | Endpoint | Body / Params | Response | Notes |
|---|---|---|---|---|
| POST | `/` | `{data_ids[], expiry_hours, permission_type}` | `201 {share_id, share_url, expires_at}` | Client generates temp share key, re-wraps DEKs, sends re-wrapped DEKs. Key in hash fragment (client-side only) |
| GET | `/` | `?status=&page=&limit=` | `200 {shares: [...], total}` | List user's outgoing share links |
| GET | `/{share_id}` | `—` | `200 {share detail + files + access_count}` | Share detail with list of included files |
| DELETE | `/{share_id}` | `—` | `200 {revoked: true}` | Immediate revocation — share record invalidated, link returns 404 |
| GET | `/{share_id}/access` | (Public — no auth required, share_id validated) | `200 {files: [{data_id, filename, content_type, size, rewrapped_dek}...], expires_at}` | Recipient entry point — returns metadata + re-wrapped DEKs |
| GET | `/{share_id}/download/{data_id}` | (Public — no auth required) | `200` binary stream | Recipient downloads encrypted blob; browser decrypts using share key |

### 6.4 Consent & Application Data Access Gateway (`/api/v1/consent`)

For formal, audited data access by registered external applications (e.g., Banking App, Healthcare App).

| Method | Endpoint | Body / Params | Response | Notes |
|---|---|---|---|---|
| POST | `/requests` | `{application_id, data_category, requested_items[], permission_type, purpose, expiry_days}` | `201 {request_id, status: "pending"}` | Application submits data access request |
| GET | `/requests` | `?status=pending&page=` | `200 {requests: [...]}` | User views incoming access requests needing approval |
| POST | `/grants` | `{request_id, application_id, data_ids[], rewrapped_deks[], expiry_date}` | `201 {grant_id, grant_token, expires_at}` | User approves request; client re-wraps DEKs with app grant key |
| GET | `/grants` | `?status=active&page=&limit=` | `200 {grants: [...], total}` | List user's active consent grants |
| DELETE | `/grants/{grant_id}` | `—` | `200 {revoked: true}` | User revokes consent; immediately invalidates grant token and blocks app access |
| POST | `/app/token` | `{application_id, api_key, grant_id}` | `200 {grant_token, expires_in}` | App authenticates and obtains scoped access token for active grant |
| GET | `/app/data` | Header: `Authorization: Bearer <grant_token>` | `200 {items: [{data_id, name, category, rewrapped_dek, content_type}]}` | App fetches list of permitted files and re-wrapped DEKs |
| GET | `/app/data/{data_id}` | Header: `Authorization: Bearer <grant_token>` | `200` binary stream | App streams permitted encrypted blob. Backend verifies active consent before streaming |
| GET | `/applications` | `?search=` | `200 {apps: [...]}` | List registered recipient applications |
| GET | `/history` | `?page=&limit=` | `200 {history: [...]}` | Full consent change history for the user |

### 6.5 Privacy Risk (`/api/v1/risk`)

| Method | Endpoint | Body / Params | Response | Notes |
|---|---|---|---|---|
| GET | `/scores` | `?category=&min_score=&max_score=&page=` | `200 {assessments: [...]}` | All risk assessments for user's files |
| GET | `/scores/{data_id}` | `—` | `200 {risk_score, rule_score, ml_score, risk_category, scoring_mode, recommendation, model_info}` | Per-file risk detail. `scoring_mode`: `rule_only` or `dual`. |
| POST | `/rescan` | `{data_id?}` | `202 {job_id}` | Trigger re-scoring (single file or all). Async via Celery |
| GET | `/summary` | `—` | `200 {overall_score, high_risk_count, recommendations[]}` | Aggregated risk dashboard data |

### 6.6 Federated Learning (`/api/v1/fl`) — Admin only

| Method | Endpoint | Body / Params | Response | Notes |
|---|---|---|---|---|
| GET | `/models` | `—` | `200 {models: [...]}` | List all FL models |
| POST | `/sessions` | `{model_id, node_ids[], epochs, data_category}` | `201 {session_id, status: "queued"}` | Start a new FL training session |
| GET | `/sessions` | `?status=&page=` | `200 {sessions: [...]}` | List training sessions |
| GET | `/sessions/{session_id}` | `—` | `200 {session detail + per-node metrics + gradient log}` | Session detail — includes proof that only gradients transferred |
| GET | `/nodes` | `—` | `200 {nodes: [...]}` | List federated nodes (simulated containers) |
| GET | `/sessions/{session_id}/logs` | `—` | `200 {transfer_log: [...]}` | Network transfer log showing gradients-only traffic |
| POST | `/models/{model_id}/deploy` | `{source_session_id}` | `200 {deployed: true, model_version, scoring_mode: "dual"}` | Deploy trained FL model to risk engine |

### 6.7 Audit (`/api/v1/audit`)

| Method | Endpoint | Body / Params | Response | Notes |
|---|---|---|---|---|
| GET | `/trail` | `?action=&resource=&start_date=&end_date=&page=&limit=` | `200 {entries: [...], total}` | User's own audit trail (paginated, filterable) |
| GET | `/trail/{audit_id}` | `—` | `200 {entry + hash_chain_valid: bool}` | Single entry with chain integrity check |
| GET | `/alerts` | `?severity=&status=&page=` | `200 {alerts: [...]}` | User's security alerts |
| PATCH | `/alerts/{alert_id}` | `{status: "acknowledged"}` | `200` | User acknowledges an alert |

### 6.8 Admin (`/api/v1/admin`) — Admin role required

| Method | Endpoint | Body / Params | Response | Notes |
|---|---|---|---|---|
| GET | `/users` | `?search=&status=&page=&limit=` | `200 {users: [...], total}` | List/search all users |
| GET | `/users/{user_id}` | `—` | `200 {user detail + stats}` | User detail (metadata only) |
| PATCH | `/users/{user_id}` | `{identity_status?, user_type?}` | `200` | Update user status |
| GET | `/audit/trail` | `?user_id=&action=&page=` | `200 {entries: [...]}` | System-wide audit trail (admin view) |
| GET | `/audit/integrity` | `—` | `200 {chain_valid: bool, last_verified, broken_at?}` | Run hash-chain integrity check |
| GET | `/alerts` | `?severity=&status=&page=` | `200 {alerts: [...]}` | System-wide security alerts |
| PATCH | `/alerts/{alert_id}` | `{status, resolution_note}` | `200` | Triage / resolve alerts |
| GET | `/stats` | `—` | `200 {system_stats}` | Platform-wide metrics |
| GET | `/applications` | `?page=` | `200 {apps: [...]}` | Manage registered applications |
| POST | `/applications` | `{app_name, org_name, security_rating, redirect_uri}` | `201 {application_id, api_key}` | Register a new recipient application |
| DELETE | `/applications/{app_id}` | `—` | `200` | Deregister an application |

### 6.9 Zero-Knowledge Attribute Verification (`/api/v1/zk`)

Enables users to prove attribute claims (e.g., Age ≥ 18, Income ≥ Threshold) to requesting applications without revealing underlying raw documents or exact dates.

| Method | Endpoint | Body / Params | Response | Notes |
|---|---|---|---|---|
| POST | `/requests` | `{application_id, claim_type, threshold_params, purpose}` | `201 {zk_request_id, status: "pending"}` | Application requests attribute proof (e.g. `AGE_GE_18`) |
| GET | `/requests` | `?status=pending` | `200 {zk_requests: [...]}` | User views incoming attribute verification requests |
| POST | `/prove` | `{zk_request_id, proof_payload, commitment}` | `200 {assertion_id, verified: true, assertion_token}` | Client submits cryptographic proof generated from local vault witness; verifier validates and signs assertion |
| GET | `/assertions/{assertion_id}` | Header: `Authorization: Bearer <app_api_key>` | `200 {assertion_id, user_id, claim_type, verified: true, issued_at, expires_at}` | Requesting application retrieves verified attribute assertion |

---

## 7. Session & Token Management

| Token | Lifetime | Storage | Rotation |
|---|---|---|---|
| **Access token** (JWT) | 15 minutes | Client: memory only (never localStorage) | Refreshed via refresh token |
| **Refresh token** (opaque) | 7 days | Client: httpOnly secure cookie. Server: hashed in Redis | Rotated on every use — old token invalidated |
| **OTP** | 10 minutes | Redis with TTL | Single-use, max 5 attempts then 15 min lockout |
| **MFA session token** | 5 minutes | Redis with TTL | Issued after password check, consumed by MFA verify |
| **KEK in browser** | Session duration | In-memory only (JS variable) | Cleared on tab close / logout. Never touches localStorage, sessionStorage, or cookies |

**JWT payload:**
```json
{
  "sub": "user_id",
  "role": "user" | "admin",
  "mfa_verified": true,
  "iat": 1234567890,
  "exp": 1234568790,
  "jti": "unique-token-id"
}
```

**Logout:** POST `/auth/logout` adds `jti` to Redis blacklist (TTL = remaining token lifetime). Middleware checks blacklist on every request.

---

## 8. Error Handling

### 8.1 Standard Error Codes

| HTTP Status | Error Code | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Pydantic validation failure |
| 401 | `TOKEN_EXPIRED` | Access token expired — client should refresh |
| 401 | `TOKEN_INVALID` | Token blacklisted or malformed |
| 401 | `MFA_REQUIRED` | Login step 1 passed, MFA step pending |
| 403 | `FORBIDDEN` | Valid token but insufficient role/permissions |
| 404 | `NOT_FOUND` | Resource doesn't exist or doesn't belong to user |
| 409 | `ALREADY_EXISTS` | Duplicate registration, duplicate consent grant |
| 413 | `FILE_TOO_LARGE` | Upload exceeds 50 MB limit (MVP) |
| 422 | `CLASSIFICATION_MISMATCH` | Auto-category conflicts with user-chosen — requires user confirmation |
| 429 | `RATE_LIMITED` | Too many requests — `Retry-After` header included |
| 500 | `INTERNAL_ERROR` | Unhandled server error — logged, no internals leaked |

### 8.2 Edge Case Flows

| Scenario | Handling |
|---|---|
| **MFA enrollment fails midway** | TOTP secret is created but `Status = 'pending'`. User can retry `/mfa/enroll`. Only set `Status = 'active'` after successful `/mfa/verify`. If user abandons, they cannot upload data (MFA is blocking). |
| **File upload interrupted** | MinIO supports multipart upload. If incomplete, no metadata record is created (write metadata only after successful blob write). Orphaned MinIO parts are cleaned by a daily Celery job. |
| **Wrong passphrase (KEK mismatch)** | The client derives a *wrong* KEK → file decryption will fail (AEAD authentication tag mismatch). Client detects this and prompts "Incorrect passphrase." No server-side way to verify — by design. |
| **Consent expiry during download** | Access token is validated at request time. If consent expired between "click download" and "start streaming," the server returns `403 CONSENT_EXPIRED`. Already-in-progress streams are not interrupted. |
| **FL node crash mid-round** | Flower handles node failures: coordinator waits for a configurable timeout, then proceeds with available nodes' updates (FedAvg over partial results). Session log records the failure. |
| **Hash-chain corruption detected** | Integrity check job (`/admin/audit/integrity`) reports the broken link. Alert created with `severity = "critical"`. All records after the break are marked `integrity_suspect = true`. |

---

## 9. Rate Limiting

| Endpoint group | Limit | Window | Lockout |
|---|---|---|---|
| `/auth/register` | 3 requests | per minute per IP | — |
| `/auth/login` | 5 requests | per minute per IP | 15 min lockout after 10 failed attempts per account |
| `/auth/login/mfa` | 5 requests | per minute per IP | 15 min lockout after 5 failed TOTP attempts |
| `/auth/verify-otp` | 5 requests | per minute per IP | 15 min lockout per email |
| `/vault/upload` | 20 requests | per minute per user | — |
| `/vault/files/*/download` | 30 requests | per minute per user | — |
| `/consent/*` | 30 requests | per minute per user | — |
| `/fl/*` | 10 requests | per minute per admin | — |
| All other endpoints | 60 requests | per minute per user | — |

Implemented via Redis sliding-window counters. `429` response includes `Retry-After` header.

---

## 10. Frontend Pages & Components

> **Note:** This is a page inventory — what pages exist, what buttons/elements they contain, and what each one does. Detailed UI/UX design (layouts, colors, component styling) will be specified in a separate design document.

### 10.1 Public Pages (no auth required)

#### Page: `/login`
| Element | Type | Action |
|---|---|---|
| Email input | text field | User enters email |
| Password input | password field | User enters password |
| "Log In" button | primary button | `POST /auth/login` → if success, navigate to MFA step |
| "Create Account" link | link | Navigate to `/register` |
| "Forgot Password" link | link | Password reset flow (login password only — does not reset vault passphrase) |
| "Lost Vault Passphrase?" link | link | Navigate to `/recover` (requires login credentials + recovery key) |

#### Page: `/login/mfa`
| Element | Type | Action |
|---|---|---|
| TOTP code input | 6-digit input | User enters code from authenticator app |
| "Verify" button | primary button | `POST /auth/login/mfa` → on success, derive KEK from passphrase (prompted), store in memory, navigate to `/vault` |
| "Use backup code" link | link | Toggle to backup code input + `POST /auth/login/mfa/backup` |

#### Page: `/register`
| Element | Type | Action |
|---|---|---|
| Name input | text field | Full name |
| Email input | text field | Email address |
| Mobile input (optional) | text field | Mobile number |
| Password input | password field | Account password (must pass strength check) |
| Confirm password input | password field | Must match |
| "Register" button | primary button | `POST /auth/register` → navigate to `/register/verify` |

#### Page: `/register/verify`
| Element | Type | Action |
|---|---|---|
| OTP input | 6-digit input | Enter OTP received via email |
| "Verify" button | primary button | `POST /auth/verify-otp` → navigate to `/register/passphrase` |
| "Resend OTP" button | secondary button | `POST /auth/register` again (rate limited) |

#### Page: `/register/passphrase`
| Element | Type | Action |
|---|---|---|
| Master passphrase input | password field | The vault encryption passphrase (separate from login password) |
| Confirm passphrase input | password field | Must match |
| Strength meter | visual indicator | Real-time passphrase strength feedback |
| Warning text | static text | "This passphrase encrypts your vault. If lost, your vault can ONLY be recovered using your Recovery Key." |
| "Set Passphrase & Continue" button | primary button | 1. Derive KEK locally (Argon2id WASM)<br/>2. Fetch Vault public key via `GET /auth/wrapping-key`<br/>3. Wrap KEK with Vault public key → `POST /auth/register-kek`<br/>4. Generate random 256-bit Recovery Key<br/>5. Wrap KEK with Recovery Key (AES-256-GCM) → `POST /auth/register-recovery`<br/>6. Open Recovery Key Modal |
| Recovery Key Modal | modal dialog | Displays base58 Recovery Key. "I have written down and securely stored my Recovery Key" confirmation checkbox required before navigating to `/register/mfa` |

#### Page: `/register/mfa`
| Element | Type | Action |
|---|---|---|
| QR code display | image | Generated from `qr_uri` returned by `POST /auth/mfa/enroll` |
| Manual entry key | copyable text | TOTP secret for manual entry |
| TOTP code input | 6-digit input | User enters first code from authenticator |
| "Verify & Complete" button | primary button | `POST /auth/mfa/verify` → display backup codes modal → navigate to `/vault` |
| Backup codes modal | modal dialog | Shows 10 one-time codes. "I've saved these codes" checkbox required before dismissal (these are MFA backup codes, distinct from Vault Recovery Key) |

#### Page: `/share/{share_id}` (Public Share Recipient Access)
| Element | Type | Action |
|---|---|---|
| Share header | display card | Shows shared items count, expiry timer, permissions |
| Files list | data table | List of files in this share (Name, Size, Type, Download action) |
| Per-file "Download & Decrypt" button | primary button | 1. Parse share key from URL hash fragment (`#key=...`)<br/>2. Fetch encrypted blob and rewrapped DEK via `GET /shares/{share_id}/download/{data_id}`<br/>3. Decrypt DEK using share key in WebCrypto<br/>4. Decrypt file blob in browser using DEK and trigger browser download |
| Expired / Revoked banner | alert | Displayed if share link is invalid, expired, or revoked |

---

### 10.2 Authenticated Pages (auth + MFA required)

#### Page: `/recover` (Vault Recovery)
| Element | Type | Action |
|---|---|---|
| Recovery key input | text field / textarea | User enters base58 Recovery Key |
| New vault passphrase input | password field | Set a new master passphrase |
| Confirm new passphrase input | password field | Must match |
| "Recover & Reset Vault" button | primary button | 1. `GET /auth/recovery-backup` to get recovery-wrapped KEK<br/>2. Unwrap original KEK using recovery key in WebCrypto<br/>3. Derive new KEK from new passphrase<br/>4. Fetch all user DEKs from server and re-wrap: unwrap with old KEK, wrap with new KEK<br/>5. Wrap new KEK with Vault transit public key<br/>6. `POST /auth/recover-vault` with new wrapped KEK and re-wrapped DEKs<br/>7. Generate and display new Recovery Key |

#### Page: `/vault` (Dashboard — main landing page)
| Element | Type | Action |
|---|---|---|
| Stats cards | display cards | Total files, storage used, active shares, overall risk score (from `GET /vault/stats`) |
| Risk summary chart | chart/visual | Breakdown of files by risk category (low/medium/high/critical) |
| Recent files list | table/list | Last 10 uploaded files with name, category, risk score, date |
| Quick upload button | primary button | Opens upload modal |
| Category filter tabs | tab bar | Filter dashboard view by data category (All / Identity / Financial / Medical / Location / Communication) |
| "View All Files" link | link | Navigate to `/vault/files` |
| Notification bell | icon button | Shows unread security alerts count, opens alert dropdown |

#### Page: `/vault/files` (File Browser)
| Element | Type | Action |
|---|---|---|
| File table | data table | Columns: Name, Category, Size, Risk Score, Status, Uploaded Date, Actions |
| Search bar | text input | Filter files by name |
| Category filter | dropdown | Filter by data category |
| Sort controls | dropdown | Sort by date, size, risk score |
| Pagination | controls | Page through file list (`GET /vault/files?page=&limit=`) |
| "Upload" button | primary button | Opens upload modal |
| Per-row "View" button | icon button | Navigate to `/vault/files/{data_id}` |
| Per-row "Download" button | icon button | `GET /vault/files/{data_id}/download` → server calls Vault to unwrap KEK → returns DEK + encrypted blob → browser unwraps DEK with KEK → browser decrypts blob |
| Per-row "Delete" button | icon button (danger) | Confirmation dialog → `DELETE /vault/files/{data_id}` |
| Per-row "Share" button | icon button | Opens Share Link Creation modal for this file |

#### Upload Modal (appears over `/vault` or `/vault/files`)
| Element | Type | Action |
|---|---|---|
| File dropzone | drag-and-drop area | Select file(s) for upload |
| Category selector | dropdown | User picks data category (Identity / Financial / Medical / Location / Communication) |
| Upload progress bar | progress indicator | Shows client encryption progress → upload progress |
| "Upload" button | primary button | Client: generate fresh DEK (WebCrypto) → encrypt file → calculate SHA-256 checksum → wrap DEK with KEK → `POST /vault/upload` |
| Auto-classification result | info banner | After upload, shows auto-detected category. If mismatch, shows "We detected this as {X}, you selected {Y}. [Keep mine] [Use suggestion]" |

#### Share Link Creation Modal
| Element | Type | Action |
|---|---|---|
| File selector | multi-select list | Select specific items to share |
| Expiry selector | dropdown | 1 hour / 24 hours / 7 days / Custom |
| Permission type | radio buttons | Read / Download |
| "Generate Share Link" button | primary button | 1. Client generates random AES-256 Share Key<br/>2. Client unwraps selected files' DEKs using user KEK<br/>3. Client re-wraps DEKs using Share Key<br/>4. `POST /shares` with re-wrapped DEKs, expiry, and permission<br/>5. Server returns `share_id`<br/>6. Client constructs URL: `https://.../share/{share_id}#key={base58_share_key}`<br/>7. Shows copyable share URL (Key never touches server) |

#### Page: `/vault/files/{data_id}` (File Detail)
| Element | Type | Action |
|---|---|---|
| File metadata | display fields | Name, category, content type, size, upload date, source, retention period |
| Classification info | display card | Auto-category, user-category, confidence, mismatch flag |
| Risk assessment | display card | Risk score (gauge/color), risk category, recommendation text, scoring mode badge. When dual mode active: shows rule score, ML score, and combined score side by side with visual comparison |
| Sharing status | display section | List of active share links containing this file with expiry and [Revoke] button |
| "Download" button | primary button | Download + decrypt in browser |
| "Delete" button | danger button | Confirmation → delete file + DEK + blob |
| "Re-scan Risk" button | secondary button | `POST /risk/rescan {data_id}` → async re-score |
| "Override Category" button | secondary button | Opens category picker → `PATCH /vault/files/{data_id}/classification` |
| Audit history section | collapsible list | Actions performed on this file (from audit trail, filtered by resource) |

#### Page: `/sharing` — App Consent Tab (consolidated from `/consent`)
| Element | Type | Action |
|---|---|---|
| Active grants table | data table | Columns: Application, Specific Items Shared, Permission, Granted Date, Expiry, Status, Actions |
| "Create Application Grant" button | primary button | Opens Application Consent Creation modal |
| Per-row "View" button | icon button | Navigate to `/sharing/consent/{consent_id}` or open grant detail drawer |
| Per-row "Revoke" button | danger button | Confirmation → `DELETE /consent/grants/{consent_id}` (immediately revokes associated share link) |
| Expired/revoked toggle | tab bar | Switch between Active / Expired / Revoked grants |
| Consent history timeline | collapsible section | `GET /consent/history` — chronological log of all grant/revoke actions |

#### Application Consent Creation Modal
| Element | Type | Action |
|---|---|---|
| Application selector | searchable dropdown | Pick from registered apps (`GET /consent/applications`) |
| Item selector | multi-select list | Specific vault items to include in consent scope |
| Permission type | radio buttons | Read / Analyze / Download |
| Expiry date picker | date input | When the grant auto-expires |
| "Grant Access" button | primary button | Generates application-scoped share link with re-wrapped DEKs → `POST /consent/grants` |

#### Page: `/consent/{consent_id}` (Grant Detail)
| Element | Type | Action |
|---|---|---|
| Grant info | display fields | Application, item list, permission, created, expiry, status |
| Change history | timeline | All changes to this grant (created, modified, revoked) from `TBL_CONSENT_HISTORY` |
| "Revoke" button | danger button | `DELETE /consent/grants/{consent_id}` |

#### Page: `/risk` (Privacy Risk Dashboard)
| Element | Type | Action |
|---|---|---|
| Overall risk gauge | visual gauge | Aggregated risk score across all files |
| Scoring mode indicator | info badge | Shows "Rule-based only" (no FL model deployed) or "Dual mode: Rules + ML v{version}" (FL model active) |
| Score comparison toggle | toggle switch | When dual mode active: switch high-risk table between combined score, rule-only score, or ML-only score |
| Risk distribution chart | bar/pie chart | Files by risk category (low / medium / high / critical) |
| High-risk files table | data table | Files with risk score above threshold — columns: Name, Category, Score, Recommendation |
| Per-row "View" button | icon button | Navigate to `/vault/files/{data_id}` |
| "Re-scan All" button | secondary button | `POST /risk/rescan` (no data_id = scan all) |
| Recommendations list | card list | Actionable suggestions (e.g., "3 files have been shared for >90 days — review consent grants") |

#### Page: `/audit` (Audit Trail)
| Element | Type | Action |
|---|---|---|
| Audit log table | data table | Columns: Seq #, Timestamp, Action, Resource, IP Address, Hash Status |
| Date range filter | date pickers | Filter by start/end date |
| Action type filter | dropdown | Filter by action (Upload, Download, Share, Revoke, Delete, Login, etc.) |
| Search | text input | Search by resource name |
| Pagination | controls | `GET /audit/trail?page=&limit=` |
| Per-row "Details" button | icon button | Expand row to show full entry + cryptographic hash validation |

#### Page: `/settings` (User Settings)
| Element | Type | Action |
|---|---|---|
| Profile section | form fields | Name, email, mobile (read-only email) |
| "Update Profile" button | primary button | `PATCH /auth/me` |
| Change password section | password fields | Old password + new password + confirm (login password only) |
| "Change Password" button | primary button | `POST /auth/password/change` |
| MFA section | display | MFA status, enrolled date |
| "Regenerate MFA Backup Codes" button | warning button | Invalidates old TOTP backup codes, shows new 10 codes once |
| Change vault passphrase section | password fields | Old passphrase + new passphrase |
| "Change Vault Passphrase" button | danger button | Re-derive KEK from new passphrase → re-wrap all DEKs → `POST /auth/recover-vault` |
| "Delete Account" button | danger button | Confirmation (type "DELETE") → purge all data, blobs, keys. Retain minimal audit stub |

#### Page: `/alerts` (Security Alerts)
| Element | Type | Action |
|---|---|---|
| Alerts list | card list | Each alert: type, severity badge, description, timestamp |
| Severity filter | tab bar | All / Critical / High / Medium / Low |
| Status filter | toggle | Unread / Acknowledged |
| Per-alert "Acknowledge" button | secondary button | `PATCH /audit/alerts/{alert_id} {status: "acknowledged"}` |

---

### 10.3 Admin Pages (admin role required)

#### Page: `/admin` (Admin Dashboard)
| Element | Type | Action |
|---|---|---|
| System stats cards | display cards | Total users, total files, total storage, active shares, pending verifications (`GET /admin/stats`) |
| Recent alerts | list | Last 10 security alerts system-wide |
| Quick links | button group | Navigate to Users, Alerts, FL, Applications, Audit |

#### Page: `/admin/users`
| Element | Type | Action |
|---|---|---|
| User table | data table | Columns: Name, Email, Status, User Type, Files Count, Registered Date |
| Search bar | text input | Search by name/email |
| Status filter | dropdown | Active / Suspended / Pending |
| Per-row "View" button | icon button | Navigate to `/admin/users/{user_id}` |
| Per-row "Suspend" / "Activate" button | toggle button | `PATCH /admin/users/{user_id} {identity_status}` |

#### Page: `/admin/users/{user_id}` (User Detail — Admin View)
| Element | Type | Action |
|---|---|---|
| User info | display fields | Profile, status, MFA enrolled, registered date, last login |
| Stats | display cards | Total files, total shares, risk score average |
| Identity verification section | form | For pending verifications: view uploaded ID doc metadata, "Approve" / "Reject" buttons → `POST /admin/identity/verify/{identity_id}` |
| "Suspend User" / "Activate User" button | warning button | `PATCH /admin/users/{user_id}` |
| User audit trail | table | Admin can view this user's audit entries (action/time only, not file content) |

#### Page: `/admin/alerts`
| Element | Type | Action |
|---|---|---|
| System-wide alerts table | data table | Columns: User, Type, Severity, Description, Time, Status |
| Severity filter | tab bar | All / Critical / High / Medium / Low |
| Status filter | dropdown | Open / Acknowledged / Resolved |
| Per-alert "Resolve" button | primary button | `PATCH /admin/alerts/{alert_id} {status: "resolved", resolution_note}` |
| Resolution note input | text area | Appears when resolving — admin writes what was done |

#### Page: `/admin/fl` (Federated Learning Management)
| Element | Type | Action |
|---|---|---|
| Models table | data table | List of FL models (`GET /fl/models`) |
| Sessions table | data table | All training sessions with status, accuracy, dates |
| "Start Training" button | primary button | Opens modal: select model, nodes, epochs, data category → `POST /fl/sessions` |
| Per-session "View" button | icon button | Navigate to `/admin/fl/sessions/{session_id}` |
| Nodes list | card list | Simulated nodes with status (`GET /fl/nodes`) |

#### Page: `/admin/fl/sessions/{session_id}` (Training Session Detail)
| Element | Type | Action |
|---|---|---|
| Session info | display fields | Model, status, start/end time, epochs |
| Simulation Notice | info banner | "MVP Demo Mode: Nodes are container-isolated simulated clients on sample partitions. Demonstrates weight aggregation without data centralization." |
| Per-node metrics | table | Node name, local accuracy, rounds completed, status |
| Accuracy chart | line chart | Global model accuracy over training rounds |
| Gradient transfer log | table/log viewer | `GET /fl/sessions/{session_id}/logs` — shows that only weight deltas were transferred (the demo proof) |
| "Gradients Only" proof badge | visual badge | Green checkmark if log confirms no raw data transferred |
| "Deploy to Risk Engine" button | primary button | Visible when session `status = 'completed'`. Triggers `deploy_fl_model` Celery task: serializes global model → stores in MinIO → activates in `TBL_AI_MODEL_MASTER` → batch re-scores all files in dual mode. Shows confirmation with deployed model version |
| Active model badge | status badge | Shows "✓ Active Model" if this session's model is the currently deployed risk scoring model |

#### Page: `/admin/applications` (Application Management)
| Element | Type | Action |
|---|---|---|
| Applications table | data table | Columns: Name, Organization, Security Rating, Active Grants Count |
| "Register Application" button | primary button | Modal: app name, org name, security rating → `POST /admin/applications` → shows API key once |
| Per-row "Delete" button | danger button | `DELETE /admin/applications/{app_id}` — revokes all grants |

#### Page: `/admin/audit`
| Element | Type | Action |
|---|---|---|
| System-wide audit table | data table | Same as user audit but unfiltered — all users, all actions |
| "Run Integrity Check" button | warning button | `GET /admin/audit/integrity` → displays result (chain valid / broken at record X) |
| Integrity status banner | alert banner | Shows last integrity check result + timestamp |
| Export button | secondary button | Download audit log as CSV (filtered by date range) |

---

## 11. Database Schema

Fixes applied vs. original brief: removed `Encrypted_Data BLOB` from the vault table, added MFA/onboarding tables, added key-hierarchy tables (with separate recovery backup table and link-based item sharing tables), added sequential hash-chain fields to audit.

**A. Identity**
- `TBL_USER_MASTER` (User_ID UUID PK, Name VARCHAR, Email VARCHAR UNIQUE, Mobile VARCHAR, Password_Hash VARCHAR, Registration_Date TIMESTAMPTZ, Identity_Status VARCHAR, User_Type VARCHAR DEFAULT 'user')
- `TBL_MFA_ENROLLMENT` (MFA_ID UUID PK, User_ID FK, TOTP_Secret_Encrypted VARCHAR, Backup_Codes_Hashed TEXT[], Enrolled_Date TIMESTAMPTZ, Status VARCHAR)
- `TBL_DIGITAL_IDENTITY_MASTER` (Identity_ID UUID PK, User_ID FK, Identity_Type VARCHAR, Document_Storage_Key VARCHAR, Verification_Status VARCHAR, Verification_Date TIMESTAMPTZ, Issuing_Authority VARCHAR)

**B. Vault**
- `TBL_DATA_CATEGORY_MASTER` (Data_Category_ID UUID PK, Category_Name VARCHAR UNIQUE, Sensitivity_Level INTEGER, Description TEXT)
- `TBL_PERSONAL_DATA_VAULT` (Data_ID UUID PK, User_ID FK, Data_Category_ID FK, **Object_Storage_Key** VARCHAR, Original_Filename VARCHAR, Content_Type VARCHAR, Size_Bytes BIGINT, Checksum VARCHAR, Created_Date TIMESTAMPTZ, Data_Status VARCHAR) — *no blob field*
- `TBL_DATA_METADATA` (Metadata_ID UUID PK, Data_ID FK, Data_Source VARCHAR, Collection_Date TIMESTAMPTZ, Retention_Period INTERVAL)
- `TBL_FILE_CLASSIFICATION` (Classification_ID UUID PK, Data_ID FK, Auto_Category VARCHAR, User_Category VARCHAR, Mismatch_Flag BOOLEAN, Classifier_Confidence FLOAT)

**C. Key Management**
- `TBL_USER_KEK` (KEK_ID UUID PK, User_ID FK, Wrapped_KEK_Ciphertext BYTEA, Key_Version INTEGER, Wrap_Algorithm VARCHAR, Salt BYTEA, KDF_Params JSONB, Created_Date TIMESTAMPTZ, Rotated_Date TIMESTAMPTZ)
- `TBL_VAULT_RECOVERY_BACKUP` (Backup_ID UUID PK, User_ID FK, Recovery_Wrapped_KEK BYTEA, IV BYTEA, Created_Date TIMESTAMPTZ, Used_Date TIMESTAMPTZ)
- `TBL_FILE_DEK` (DEK_ID UUID PK, Data_ID FK, Wrapped_DEK BYTEA, IV BYTEA, Wrapped_By VARCHAR, Created_Date TIMESTAMPTZ)
- `TBL_ENCRYPTION_TRANSACTION_LOG` (Transaction_ID UUID PK, Data_ID FK, Operation_Type VARCHAR, User_ID FK, Timestamp TIMESTAMPTZ)

**D. Consent & Sharing (Link-Based & Item-Level)**
- `TBL_APPLICATION_MASTER` (Application_ID UUID PK, Application_Name VARCHAR, Organization_Name VARCHAR, Security_Rating INTEGER, API_Key_Hash VARCHAR, Redirect_URI VARCHAR, Created_Date TIMESTAMPTZ)
- `TBL_FILE_SHARE` (Share_ID UUID PK, User_ID FK, Share_Key_Hash VARCHAR, Expiry_Date TIMESTAMPTZ, Permission_Type VARCHAR, Created_Date TIMESTAMPTZ, Revoked_Flag BOOLEAN DEFAULT FALSE, Access_Count INTEGER DEFAULT 0)
- `TBL_SHARE_ITEM` (Share_Item_ID UUID PK, Share_ID FK, Data_ID FK, Rewrapped_DEK BYTEA, IV BYTEA)
- `TBL_DATA_ACCESS_CONSENT` (Consent_ID UUID PK, User_ID FK, Application_ID FK, Share_ID FK, Permission_Type VARCHAR, Start_Date TIMESTAMPTZ, Expiry_Date TIMESTAMPTZ, Consent_Status VARCHAR)
- `TBL_CONSENT_HISTORY` (History_ID UUID PK, Consent_ID FK, Action VARCHAR, Timestamp TIMESTAMPTZ, Changed_By UUID FK)

**E. Privacy AI / Federated Learning**
- `TBL_AI_MODEL_MASTER` (Model_ID UUID PK, Model_Name VARCHAR, Model_Type VARCHAR, Algorithm VARCHAR, Framework VARCHAR, Version VARCHAR, Artifact_Storage_Key VARCHAR, Is_Active BOOLEAN DEFAULT FALSE, Deployed_Date TIMESTAMPTZ, Source_Session_ID UUID FK → TBL_FEDERATED_TRAINING_SESSION)
- `TBL_PRIVACY_RISK_ASSESSMENT` (Assessment_ID UUID PK, Data_ID FK, Model_ID FK, Risk_Score FLOAT, Rule_Score FLOAT, ML_Score FLOAT NULL, Scoring_Mode VARCHAR DEFAULT 'rule_only', Risk_Category VARCHAR, Recommendation TEXT, Assessed_Date TIMESTAMPTZ)
- `TBL_FEDERATED_NODE_MASTER` (Node_ID UUID PK, Organization_Name VARCHAR, Node_Type VARCHAR, Security_Level INTEGER, Status VARCHAR)
- `TBL_FEDERATED_TRAINING_SESSION` (Session_ID UUID PK, Model_ID FK, Training_Start TIMESTAMPTZ, Training_End TIMESTAMPTZ, Global_Accuracy FLOAT, Status VARCHAR, Config JSONB)
- `TBL_FL_SESSION_NODE` (ID UUID PK, Session_ID FK, Node_ID FK, Local_Accuracy FLOAT, Rounds_Completed INTEGER, Status VARCHAR)

**F. Audit (hash-chained, sequential single-writer)**
- `TBL_AUDIT_TRAIL` (Audit_ID UUID PK, **Sequence_Number BIGSERIAL UNIQUE**, User_ID FK, Action_Performed VARCHAR, Resource_Accessed VARCHAR, Timestamp TIMESTAMPTZ, IP_Address INET, **Prev_Record_Hash** VARCHAR, **Record_Hash** VARCHAR, Integrity_Suspect BOOLEAN DEFAULT FALSE)
- `TBL_SECURITY_ALERT` (Alert_ID UUID PK, User_ID FK, Alert_Type VARCHAR, Severity VARCHAR, Description TEXT, Created_Time TIMESTAMPTZ, Status VARCHAR, Resolution_Note TEXT, Resolved_By UUID, Resolved_Time TIMESTAMPTZ)

---

## 12. Federated Learning — "where" answered explicitly

- **MVP:** FL Coordinator service runs centrally as a FastAPI background task (Celery); 2–3 simulated Node processes each run as separate Docker containers, each holding a disjoint partition of consented sample data (in the same deployment, isolated by container — not truly cross-organization, and the PRD/demo must say so).
- **Each round:** Coordinator sends current global model → each node trains locally for N epochs on its own data → node sends back only weight deltas → Coordinator applies FedAvg → repeat.
- **What never happens:** raw records leaving a node. This is the property to visibly demonstrate (log/network capture showing only gradients in transit — exposed via `GET /fl/sessions/{id}/logs`).
- **Training data (MVP):** Each simulated node receives a disjoint partition of ~500 synthetic labeled examples. These are generated by a seed script that runs the rule engine (§19.1) on randomized feature combinations with added Gaussian noise (σ = 5.0 on the score), producing realistic labeled training data without using any real user data.
- **Model output → Risk Engine:** After FedAvg training completes, the global model (scikit-learn logistic regression or decision tree, serialized via joblib) is stored in MinIO. Admin deploys it from the FL session detail page (`POST /fl/models/{model_id}/deploy`). Once deployed, the Privacy Risk AI switches to **dual mode**: every `score_risk` invocation runs both the deterministic rule engine and the ML model, storing `Rule_Score`, `ML_Score`, and a combined `Risk_Score`. This is what makes the project's "Privacy-Preserving AI" claim concrete — the AI model is trained via privacy-preserving federated learning and actively used for risk assessment.
- **Phase 2:** replace simulated nodes with real external participants (e.g., a partner hospital's on-prem node), add differential-privacy noise to gradients, add secure aggregation so even the coordinator can't inspect individual node updates.

---

## 13. Deployment Architecture (MVP)

```yaml
# docker-compose.yml (simplified)
services:
  nginx:          # Reverse proxy + TLS + rate limiting
  frontend:       # React app (Vite build, served by Nginx)
  backend:        # FastAPI (uvicorn, 4 workers)
  celery-worker:  # Background tasks (malware scan, FL, retention, notifications)
  celery-beat:    # Periodic tasks scheduler
  postgres:       # PostgreSQL 15
  redis:          # Sessions, rate limits, task broker
  minio:          # S3-compatible object storage
  vault:          # HashiCorp Vault (dev mode)
  clamav:         # Malware scanner
  fl-node-1:      # Simulated FL node (Flower client)
  fl-node-2:      # Simulated FL node
  fl-node-3:      # Simulated FL node
```

**Single command:** `docker compose up -d` brings up the entire stack.

**Environment separation:**
- `dev`: Docker Compose, Vault in dev mode, self-signed TLS
- `staging`: Same Compose with production Vault, Let's Encrypt TLS
- `prod`: Would move to K8s (Phase 2 — not designed here)

---

## 14. Background Jobs (Celery & Redis Streams)

| Job | Trigger / Schedule | What it does |
|---|---|---|
| `append_audit_entry` | Immediate (Redis Stream Single-Writer) | Single worker processes sequential audit events. Reads previous record's `Record_Hash`, computes `SHA-256(Seq_Num + Prev_Hash + User_ID + Action + Resource + Timestamp + IP)`, and writes atomically to `TBL_AUDIT_TRAIL`. Eliminates race conditions in concurrent hash chain generation. |
| `scan_upload` | On every file upload | Runs ClamAV on the encrypted blob metadata/headers. Flags suspicious uploads |
| `classify_file` | After upload accepted | Runs python-magic + rule engine. Writes to `TBL_FILE_CLASSIFICATION` |
| `score_risk` | After classification | Dual-mode risk scoring: runs rule engine (§19.1) for `Rule_Score`; if an active FL model exists in `TBL_AI_MODEL_MASTER`, runs ML inference for `ML_Score` and computes combined `Risk_Score = 0.6 × Rule + 0.4 × ML`. Falls back to rule-only if no model deployed. Writes all scores to `TBL_PRIVACY_RISK_ASSESSMENT` |
| `deploy_fl_model` | Admin triggers from FL session detail page | Loads trained model artifact from MinIO, validates predictions on a test batch, marks model `Is_Active = true` in `TBL_AI_MODEL_MASTER` (deactivates previous), triggers batch `score_risk` re-run for all user files |
| `generate_fl_training_data` | Seed script on first deployment | Generates synthetic labeled training data by running the rule engine on randomized feature combinations with Gaussian noise. Partitions output across FL node mounted volumes |
| `run_fl_session` | Admin triggers via API | Orchestrates Flower FL training round across simulated nodes |
| `enforce_retention` | Daily (Celery Beat) | Finds files past retention period → auto-deletes (blob + DEK + metadata). Audit stub retained |
| `check_consent_expiry` | Hourly (Celery Beat) | Marks expired consent grants and share links as `status = 'expired'`. Sends notification to user |
| `verify_audit_chain` | Daily (Celery Beat) | Walks `TBL_AUDIT_TRAIL` hash chain sequentially from record 1 to N, verifies `Record_Hash` calculations, and reports breaks to `TBL_SECURITY_ALERT` |
| `cleanup_orphan_uploads` | Daily (Celery Beat) | Removes MinIO multipart uploads with no corresponding metadata record |
| `send_notification` | On event | Sends email alerts (security alerts, consent expiry, FL completion) |

---

## 15. Cybersecurity Checks (MVP-required, not aspirational)

- TLS 1.3 everywhere (Nginx terminates); HSTS enabled.
- AES-256-GCM for data at rest; envelope encryption per §5.
- Client-side encryption: plaintext never reaches the backend.
- Best-effort container/header scanning on every upload (ClamAV) before storage.
- SAST (Semgrep) and dependency scanning (pip-audit) in CI, blocking on critical findings.
- Rate limiting (§9) + WAF headers at Nginx; brute-force lockout on login and MFA attempts.
- Password policy (min 12 chars, breach-password check via k-anonymity API) at registration.
- Secrets management via HashiCorp Vault — no secrets in code or `.env` files in plaintext.
- Key rotation policy for the platform master key (annual, or on suspected compromise).
- Anomaly detection on access patterns (unusual location/time/volume) feeding `TBL_SECURITY_ALERT`.
- Independent penetration test before any real-user launch; zero open criticals required to launch.
- Signed, hash-chained audit log with dedicated single-writer queue and daily integrity verification job (§14).

---

## 16. DPDP Act 2023 — Control Mapping (Baseline Technical Controls)

| DPDP requirement | Architecture control |
|---|---|
| Consent-first processing | `TBL_DATA_ACCESS_CONSENT` gates every share; no default-on data use |
| Purpose limitation | `Permission_Type` scopes what a grant allows (Read/Analyze/Download) |
| Right to erasure | Deletion workflow: purge object + DEK, retain minimal audit stub |
| Breach notification | `TBL_SECURITY_ALERT` + email notifications via `NotifSvc` |
| Data localization | Deploy all containers in India region if using cloud infrastructure |

> **Compliance Disclaimer:** The controls listed above represent technical safeguards and security architectural patterns designed to facilitate compliance with India's Digital Personal Data Protection (DPDP) Act 2023. They do not constitute formal legal advice or certification of statutory compliance. Legal compliance requires organizational policies, Data Protection Officer (DPO) governance, and contractual agreements in addition to technical controls.

---

## 17. Phase 2 Additions (explicitly deferred, not designed here)

- Blockchain audit ledger (Hyperledger/Ethereum) replacing the hash-chained Postgres log
- Real ZK-SNARK/STARK-based identity claims
- Live cross-organization federated learning with differential privacy + secure aggregation
- Automated government ID/KYC verification integration
- FIDO2/hardware-key MFA option alongside TOTP
- Structured data source connectors / direct database sync
- Kubernetes deployment (replacing Docker Compose)

---

## 18. Known Limitations (state these, don't hide them)

- Client-side key derivation means there is no server-side password reset — only a one-time recovery key issued at onboarding. If the user loses both passphrase and recovery key, data is unrecoverable by design. This is the correct trade-off for a genuine zero-knowledge vault; document it clearly in onboarding UX.
- Once a recipient has decrypted shared data, revocation cannot delete their already-downloaded copy — no vault architecture solves this; only future access is actually revoked.
- MVP federated learning is simulated across local Docker containers, not a real cross-organization network — do not present it as solving live inter-org data siloing until Phase 2 is built.
- Client-side encryption depends on browser WebCrypto API availability — supported in all modern browsers but not in IE11 or very old mobile browsers.
- ClamAV scans encrypted blob metadata/headers, not plaintext content (since the backend never sees plaintext). Its effectiveness is limited to detecting known patterns in encrypted container formats. The primary malware defense is client-side validation, sandbox execution, and zero-trust transport.

---

## 19. Privacy Risk Scoring Engine

The privacy risk score is a deterministic, rule-based value between 0.0 and 100.0 computed per stored item and aggregated across the user's vault.

### 19.1 Scoring Formula

$$\text{Risk Score} = \min\left(100,\; (W_{\text{cat}} \times 40) + (S_{\text{active}} \times 15) + (A_{\text{age}} \times 10) + (C_{\text{mismatch}} \times 15) + (R_{\text{no\_expiry}} \times 20)\right)$$

| Factor | Description | Value Range |
|---|---|---|
| $W_{\text{cat}}$ | Data Category Sensitivity Weight | Medical / Identity: 1.0<br/>Financial: 0.85<br/>Location / Communication: 0.6<br/>Other: 0.3 |
| $S_{\text{active}}$ | Active Shares Count | 0 shares: 0.0<br/>1 share: 0.5<br/>2–4 shares: 1.0<br/>5+ shares: 2.0 |
| $A_{\text{age}}$ | Age / Retention Ratio | $\frac{\text{Current Age}}{\text{Configured Retention Period}}$ (capped at 1.5) |
| $C_{\text{mismatch}}$ | Category Mismatch Flag | 1.0 if auto-classifier and user disagree; 0.0 if aligned |
| $R_{\text{no\_expiry}}$ | Indefinite / Long Expiry Share | 1.0 if any active share has expiry > 30 days or no expiry; 0.0 otherwise |

### 19.2 Risk Thresholds & UI Action Matrix

| Score Range | Category | Color Badge | UI Recommendation / Action |
|---|---|---|---|
| 0.0 – 29.9 | Low | Green | "Vault posture healthy. No immediate action required." |
| 30.0 – 59.9 | Medium | Yellow | "Review file sharing permissions and verify data retention period." |
| 60.0 – 79.9 | High | Orange | "High exposure risk. Consider revoking unused shares or archiving sensitive documents." |
| 80.0 – 100.0 | Critical | Red | "Immediate attention required. High-sensitivity document actively exposed across multiple open shares." |

### 19.3 ML Scoring Mode (FL-Trained Classifier)

When an admin deploys a trained FL model (see §12), risk scoring switches to **dual mode**. The rule engine (§19.1) continues to run as the baseline; the ML model provides a second independent score.

**ML Model:**
- Type: Logistic regression or small decision tree (explainable, lightweight)
- Framework: scikit-learn, serialized via joblib, stored in MinIO (referenced by `TBL_AI_MODEL_MASTER.Artifact_Storage_Key`)
- Training: FedAvg across simulated nodes on synthetic labeled data (see §12)

**Feature Vector (per file, all normalized to [0, 1]):**

| Feature | Source | Normalization |
|---------|--------|---------------|
| `category_sensitivity` | `TBL_DATA_CATEGORY_MASTER.Sensitivity_Level` | Divided by max sensitivity level |
| `active_shares_count` | Count of non-expired, non-revoked shares containing this file | `min(count, 5) / 5` |
| `age_retention_ratio` | `current_age / configured_retention_period` | Capped at 1.0 |
| `classification_mismatch` | `TBL_FILE_CLASSIFICATION.Mismatch_Flag` | 0 or 1 |
| `has_long_expiry_share` | Any active share with expiry > 30 days or no expiry | 0 or 1 |

**Dual-Mode Combined Score:**

$$\text{Risk Score} = (0.6 \times \text{Rule Score}) + (0.4 \times \text{ML Score})$$

Both individual scores and the combined score are stored in `TBL_PRIVACY_RISK_ASSESSMENT` (`Rule_Score`, `ML_Score`, `Risk_Score`). The same thresholds from §19.2 apply to the combined score. The risk detail UI displays all three values, enabling direct comparison of deterministic rules vs. learned model.

**Fallback:** If no FL model is deployed (`Scoring_Mode = 'rule_only'`), `Risk_Score = Rule_Score` and `ML_Score = NULL`.

---

## 20. Retention Governance & Object Immutability

### 20.1 Category Default Retention Periods

| Category | Default Retention Period | Auto-Purge Policy |
|---|---|---|
| Identity Documents | 365 days (1 year) | User prompted 30 days prior to expiry for renewal or auto-purge |
| Financial Records | 730 days (2 years) | Auto-delete after retention period unless explicit hold applied |
| Medical Records | 1825 days (5 years) | Retain with annual re-confirmation reminder |
| Location Data | 90 days | Automatic scheduled purge via daily Celery job |
| Communication Logs | 180 days | Automatic scheduled purge via daily Celery job |

### 20.2 Object Storage Integrity & Immutability

1. **SHA-256 Checksum Validation:**
   - Pre-upload: Browser computes SHA-256 of the encrypted blob.
   - Post-upload: Backend computes SHA-256 upon receiving the stream and verifies matching checksum before saving to MinIO.
   - Storage Metadata: MinIO stores `x-amz-meta-checksum-sha256`.
2. **MinIO Object Versioning & Locking:**
   - Bucket configured with **Object Versioning** enabled to prevent accidental overwrites.
   - Ingestion service applies `WORM` (Write Once Read Many) headers for critical identity archives where deletion requires cryptographic DEK erasure.
3. **Cryptographic Erasure (Crypto-Shredding):**
   - When a user deletes a file or retention expires:
     1. PostgreSQL marks record `Data_Status = 'deleted'`.
     2. Associated DEK in `TBL_FILE_DEK` is permanently overwritten with zero-bytes and row deleted.
     3. Any `TBL_SHARE_ITEM` re-wrapped keys are deleted.
     4. MinIO object blob is deleted asynchronously.
     5. Even if storage backup remnants exist, data is mathematically irrecoverable without the DEK.

---

## 21. Security Test Plan & Verification Matrix

| Test ID | Security Category | Test Objective | Test Procedure / Assertion | Expected Result |
|---|---|---|---|---|
| SEC-01 | Key Isolation (Option B) | Verify server cannot unwrap KEK without Vault transit engine | Query Postgres `TBL_USER_KEK` directly; attempt local decryption without Vault token. | Decryption fails; ciphertext is unreadable without Vault transit decrypt call. |
| SEC-02 | Client Encryption | Ensure no plaintext bytes hit backend during upload | Intercept HTTP multipart upload stream using proxy/mitmproxy. | Request payload contains only AES-GCM ciphertext blob and wrapped DEK; zero plaintext strings detectable. |
| SEC-03 | Share Link Isolation | Verify share key is never sent to backend | Inspect URL transmission and server access logs during share creation and access. | Share key exists solely in client URL hash fragment (`#key=...`); server logs record only `share_id`. |
| SEC-04 | Vault Recovery | Test complete recovery when master passphrase is forgotten | Simulate lost passphrase: provide base58 Recovery Key → fetch recovery backup → unwrap KEK → set new passphrase → re-wrap DEKs. | All vault files remain decryptable with new passphrase; old passphrase invalidated. |
| SEC-05 | Audit Tamper Detection | Detect malicious record modification or row deletion | Manually alter an audit row's `Action_Performed` or delete a row in Postgres; execute `GET /api/v1/admin/audit/integrity`. | Integrity check returns `chain_valid: false`, pinpointing exact broken sequence index; critical alert triggered. |
| SEC-06 | Concurrent Audit Writes | Prevent race conditions in audit hash chain under load | Dispatch 100 concurrent file upload and download requests simultaneously. | Single-writer Redis Stream worker processes events sequentially; all sequence numbers and hash links maintain strict unbroken continuity. |
| SEC-07 | FL Data Isolation | Confirm zero raw record transfer during FL training rounds | Capture simulated container network traffic on `fl-node-*` interfaces during FL session. | Only model weight tensors and parameter gradients transit the network; raw records never leave container local filesystem. |
| SEC-08 | Immediate Share Revocation | Verify revocation immediately halts file download | Revoke an active share via `DELETE /api/v1/shares/{id}`; immediately attempt download via recipient link. | Server returns `404 Not Found` / `403 Revoked`; subsequent DEK download requests rejected. |
| SEC-09 | ZK Proof Soundness | Verify invalid witness fails proof verification | Attempt generating an "Age >= 18" ZK proof using a witness date corresponding to age 16. | Verifier rejects proof with `400 INVALID_PROOF`; no assertion issued. |
| SEC-10 | App Consent Enforcement | Ensure app cannot access unauthorized or revoked data | App attempts fetching `GET /consent/app/data/{data_id}` after user revokes grant. | Consent gateway returns `403 CONSENT_REVOKED`; data stream blocked. |

---

## 22. Zero-Knowledge Attribute Verification Protocol

The Zero-Knowledge Verification subsystem allows external applications (e.g. Banking, Age-Gated Services) to verify user qualification claims without ever receiving the user's underlying personal documents, Date of Birth, or national identity numbers.

```mermaid
sequenceDiagram
    autonumber
    actor User as User (Client SPA)
    participant App as Requesting App (e.g. Bank)
    participant API as Vault API Gateway
    participant ZKSvc as ZK Verification Service
    participant DB as PostgreSQL

    App->>API: POST /api/v1/zk/requests {claim_type: "AGE_GE_18", purpose: "KYC"}
    API->>DB: Create ZK Request (status: pending)
    API-->>App: 201 {zk_request_id}
    
    User->>API: GET /api/v1/zk/requests (fetch pending)
    API-->>User: 200 [{zk_request_id, claim_type: "AGE_GE_18", app_name: "Bank"}]
    
    Note over User: Client evaluates vault document (DOB: 2001-05-14)<br/>Calculates Age = 25 >= 18 (True)<br/>Generates ZK Range Proof (pi) + Hash Commitment (C)
    
    User->>API: POST /api/v1/zk/prove {zk_request_id, proof: pi, commitment: C}
    API->>ZKSvc: Validate Proof(pi, C, statement: "Age >= 18")
    Note over ZKSvc: Verifies mathematical validity<br/>without learning DOB
    ZKSvc->>DB: Store Assertion {assertion_id, claim: "AGE_GE_18", verified: true}
    ZKSvc-->>User: 200 {assertion_id, verified: true}
    
    App->>API: GET /api/v1/zk/assertions/{assertion_id} (with App API Key)
    API-->>App: 200 {verified: true, claim: "AGE_GE_18", expires_at, assertion_token}
    Note over App: Bank verifies age qualification<br/>Zero PII/DOB transferred
```

### 22.1 Cryptographic Parameters & Structure
1. **Public Statement ($S$):** The predicate being asserted (e.g. $\text{DOB} \le (\text{Current Date} - 18\text{ years})$).
2. **Private Witness ($w$):** The sensitive plaintext value stored in the client vault (e.g., `dob = 2001-05-14`).
3. **Commitment ($C$):** $C = \text{HMAC-SHA256}(w, r)$ where $r$ is a random client-generated blinding salt.
4. **Proof ($\pi$):** Range/predicate proof verifying $w$ satisfies $S$ and binds to $C$.
5. **Signed Assertion Token:** A cryptographically signed JWT issued by `ZKSvc` containing:
   ```json
   {
     "iss": "privacy-vault-zk",
     "sub": "user_id_anonymized",
     "aud": "application_id",
     "claim": "AGE_GE_18",
     "verified": true,
     "assertion_id": "zk_ast_9872134",
     "exp": 1729837200
   }
   ```

---

## 23. Application Consent & Data Access Execution Pipeline

This pipeline provides the end-to-end execution path for how external organizations request data, how users grant access, how applications stream permitted data, and how revocation takes effect immediately.

```mermaid
sequenceDiagram
    autonumber
    actor User as User (Client SPA)
    participant App as External App
    participant API as Vault Consent Gateway
    participant DB as PostgreSQL
    participant MinIO as MinIO Object Storage

    App->>API: POST /api/v1/consent/requests {app_id, category: "Financial", data_ids: [101, 102], purpose: "Loan"}
    API->>DB: Record TBL_DATA_ACCESS_CONSENT (status: pending)
    API-->>App: 201 {request_id}

    User->>API: GET /api/v1/consent/requests
    API-->>User: 200 [{request_id, app_name, requested_items}]
    
    Note over User: User reviews requested items on /consent page<br/>Unwraps DEK_101, DEK_102 using user KEK<br/>Re-wraps DEKs with App Grant Key (K_grant)
    
    User->>API: POST /api/v1/consent/grants {request_id, rewrapped_deks: [...], expiry: "2026-10-01"}
    API->>DB: Update TBL_DATA_ACCESS_CONSENT (status: active, grant_token_hash)
    API-->>User: 201 {grant_id, grant_token}

    Note over App: App receives grant_token via webhook or user redirect
    App->>API: GET /api/v1/consent/app/data (Header: Bearer grant_token)
    API->>DB: Validate grant_token, verify status == active AND now < expiry
    API-->>App: 200 {permitted_items: [{data_id: 101, rewrapped_dek: "..."}]}

    App->>API: GET /api/v1/consent/app/data/101 (Header: Bearer grant_token)
    API->>DB: Verify file 101 is in active grant scope
    API->>MinIO: Stream encrypted blob 101
    MinIO-->>App: Encrypted binary payload
    Note over App: App decrypts DEK using K_grant<br/>Decrypts blob locally

    rect rgb(255, 230, 230)
    Note over User, MinIO: Revocation Flow
    User->>API: DELETE /api/v1/consent/grants/{grant_id}
    API->>DB: Update TBL_DATA_ACCESS_CONSENT (status: revoked)
    API-->>User: 200 {revoked: true}
    
    App->>API: GET /api/v1/consent/app/data/101 (Header: Bearer grant_token)
    API->>DB: Check consent status -> 'revoked'
    API-->>App: 403 FORBIDDEN {error: "CONSENT_REVOKED"}
    end
```
