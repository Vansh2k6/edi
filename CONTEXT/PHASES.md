# PHASES.md — Implementation Roadmap & Execution Plan
**Project:** Personal Data Privacy Vault (VIT-IND-05)  
**Standard:** India DPDP Act 2023 Technical Baseline  
**Companion Documents:** `PRD (2).md`, `ARCHITECTURE (1).md`, `DECISION.md`, `TASKS.md`, `AGENT.md`

---

## 1. Executive Roadmap Overview

This document specifies the execution phases for building the Personal Data Privacy Vault MVP on localhost. Development is strictly phased and sequential: each phase produces an end-to-end verifiable vertical slice, with clear gates and Definition of Done (DoD) before proceeding to the next.

```mermaid
flowchart TD
    P0["Phase 0: Scaffolding, Threat Model & CI"] --> P1["Phase 1: Database & Auth Backend"]
    P1 --> P2["Phase 2: Client Crypto & Onboarding UI"]
    P2 --> P3["Phase 3: Vault Ingestion & Retrieval"]
    P3 --> P4["Phase 4: Link-Based Sharing"]
    P4 --> P5["Phase 5: Hash-Chained Audit Trail"]
    P5 --> P6["Phase 6: Privacy Risk Engine (Baseline)"]
    P6 --> P7["Phase 7: Simulated Federated Learning (Flower)"]
    P7 --> P8["Phase 8: App Consent Gateway & Erasure"]
    P8 --> P9["Phase 9: Hardening & Security Verification"]
    
    style P0 fill:#e1f5fe,stroke:#0288d1,stroke-width:2px
    style P3 fill:#e8f5e9,stroke:#388e3c,stroke-width:2px
    style P5 fill:#fff3e0,stroke:#f57c00,stroke-width:2px
    style P7 fill:#f3e5f5,stroke:#7b1fa2,stroke-width:2px
    style P9 fill:#ffebee,stroke:#d32f2f,stroke-width:2px
```

### Phase Summary Table

| Phase | Title | Primary Objective | Key Deliverables | Verification / Gate |
|---|---|---|---|---|
| **Phase 0** | Decisions & Scaffolding | Establish repo, environment, CI, threat model | Docker Compose profiles, CI pipeline, threat matrix | `make up` healthy, CI green |
| **Phase 1** | Backend Foundation & Auth | Secure multi-tenant API skeleton & auth | Schema migrations, 2-step login, TOTP MFA, rate limits | Auth & IDOR test harness passing |
| **Phase 2** | Client Crypto & Onboarding UI | Zero-leakage client key derivation & onboarding | `/src/crypto` (Argon2id WASM, WebCrypto), onboarding wizard | Roundtrip crypto unit tests ≥ 95% |
| **Phase 3** | Vault Ingestion & Retrieval | End-to-end client envelope encryption & storage | MinIO upload/download, browser classifier, vault UI | `SEC-02` (zero plaintext in transit) |
| **Phase 4** | Link Sharing & Revocation | Client-side item sharing with hash-fragment keys | Link generator (`#key=...`), recipient decrypt page, revoke | `SEC-03`, `SEC-08` |
| **Phase 5** | Hash-Chained Audit Trail | Tamper-evident, verifiable sequential audit log | Transactional outbox, single-writer worker, verifier | `SEC-05`, `SEC-06` |
| **Phase 6** | Privacy Risk Engine | Deterministic risk scoring baseline | Rule engine (§19.1), score rescan triggers, risk UI | Boundary tests, gauge rendering |
| **Phase 7** | Simulated Federated Learning | Privacy-preserving AI training across nodes | 3 Flower containers, synthetic data generator, FedAvg, dual scoring | `SEC-07` (gradients-only traffic) |
| **Phase 8** | Consent Gateway & Lifecycle | External app data delivery & DPDP erasure | App registry, consent grants, `/app/data` streaming, crypto-shredding | `SEC-10` (consent enforcement) |
| **Phase 9** | Hardening & Security Suite | Automated security verification and pen-testing | `SEC-01`..`SEC-10` automation, backup drill, demo scripts | 0 open critical findings, demo script |

---

## 2. Detailed Phase Breakdown

---

### Phase 0 — Decisions, Threat Model & Scaffolding
> **Focus:** Lay the deterministic foundation for development. Ensure no unresolved ADRs or missing environment prerequisites block code implementation.

* **Prerequisites:** Workspace directory initialized, Docker & Docker Compose installed.
* **Architecture References:** `ARCHITECTURE (1).md` §2, §13; `DECISION.md`; `AGENT.md` §6, §12.
* **Mapped Tasks:**
  * `T0.1` Resolve key-model ADRs (P0)
  * `T0.2` Resolve remaining OPEN ADRs (P0)
  * `T0.3` Patch spec gaps G-01…G-25 (P0)
  * `T0.4` One-page threat model & "who can decrypt what" matrix (P0)
  * `T0.5` Repo scaffolding & Compose profiles (`core` vs `full`) (P0)
  * `T0.6` GitHub Actions CI pipeline (lint, typecheck, tests, SAST/SCA) (P0)
* **Deliverables:**
  1. Complete repo layout (`/frontend`, `/backend`, `/fl`, `/infra`, `/docs`).
  2. `docker-compose.yml` supporting `core` (PostgreSQL, Redis, MinIO, Vault, FastAPI, React/Nginx) and `full` (+ Celery, ClamAV, Flower FL nodes).
  3. Vault initialization script creating transit keys for pepper-wrapping and TOTP secret protection.
  4. CI workflow executing `ruff`, `eslint`, `tsc --noEmit`, `pytest`, `vitest`, `semgrep`, and `pip-audit`.
* **Exit Criteria:**
  * `make up` boots the core stack cleanly without errors.
  * All CI checks run and pass on master branch.

---

### Phase 1 — Backend Foundation & Authentication
> **Focus:** Establish the relational data layer, API gateway conventions, rate limiting, and 2-step TOTP MFA authentication.

* **Prerequisites:** Phase 0 complete.
* **Architecture References:** `ARCHITECTURE (1).md` §6.1, §7, §8, §9, §11; `AGENT.md` §3, §4, §7.
* **Mapped Tasks:**
  * `T1.1` Database schema & Alembic migrations (P0)
  * `T1.2` FastAPI skeleton, envelope responses, error handling, redaction middleware (P0)
  * `T1.3` Registration & email OTP verification (P0)
  * `T1.4` Onboarding-scoped JWT token & route guards (P0)
  * `T1.5` 2-step login, refresh token rotation in httpOnly cookie, logout blacklist (P0)
  * `T1.6` Mandatory TOTP MFA enrollment & backup codes (P0)
  * `T1.7` Redis sliding-window rate limiting middleware (P0)
  * `T1.8` Authorization & automated IDOR test harness (P0)
  * `T1.9` User profile & login password change endpoints (P1)
* **Security Invariants Enforced:**
  * `I4`: Auth tokens in memory/httpOnly cookies only; no tokens in `localStorage`.
  * `I7`: Ownership derived strictly from JWT subject; `user_id` never trusted from request body.
  * `I8`: Request and response bodies on `/auth/*` redacted in all logs.
* **Exit Criteria:**
  * User can register, verify OTP, enroll TOTP MFA, and complete 2-step authentication.
  * IDOR test harness verifies that cross-user access attempts return `404 Not Found`.

---

### Phase 2 — Client Crypto Core & Onboarding UI
> **Focus:** Implement the client-side cryptographic primitives and the user onboarding wizard in the React frontend.

* **Prerequisites:** Phase 1 complete.
* **Architecture References:** `ARCHITECTURE (1).md` §5, §10.1; `DECISION.md` ADR-002, ADR-003, ADR-015; `AGENT.md` §7.
* **Mapped Tasks:**
  * `T2.1` Framework-agnostic `/src/crypto` TypeScript library (P0)
  * `T2.2` Argon2id WASM benchmarking and parameter selection (~0.5–1.0s target) (P0)
  * `T2.3` In-memory key hierarchy holder (non-extractable `CryptoKey`) (P0)
  * `T2.4` Backend opaque key storage endpoints (`/register-kek`, `/register-recovery`) (P0)
  * `T2.5` Frontend Onboarding wizard UI (passphrase setup, base58 recovery key modal) (P0)
  * `T2.6` Login UI with master passphrase prompt & client unwrap (P0)
  * `T2.7` Vault recovery & passphrase reset workflow (P0)
  * `T2.8` Strict CSP and frontend security headers configuration (P0)
* **Cryptographic Invariants Enforced:**
  * User KEK derived locally via Argon2id WASM; master passphrase **never** sent to server.
  * One-time 256-bit Recovery Key generated client-side, displayed once in formatted base58.
  * AES-256-GCM authenticated encryption with 96-bit unique random IV and domain-separated HKDF labels.
* **Exit Criteria:**
  * Crypto test suite passes known-answer vectors, tamper tests, and 10,000 IV uniqueness runs.
  * User can forget passphrase, enter Recovery Key, and successfully regain access to their vault (`SEC-04`).

---

### Phase 3 — Vault Ingestion & Retrieval
> **Focus:** Implement per-file envelope encryption, chunk-free upload/download, local classification, and the main vault dashboard.

* **Prerequisites:** Phase 2 complete.
* **Architecture References:** `ARCHITECTURE (1).md` §5, §6.2, §10.2, §20; `PRD (2).md` §5.2.
* **Mapped Tasks:**
  * `T3.1` MinIO private bucket setup & least-privilege service credentials (P0)
  * `T3.2` Streaming multipart upload endpoint with SHA-256 ciphertext validation (P0)
  * `T3.3` Client upload Web Worker pipeline (DEK generation, file encrypt, wrap DEK) (P0)
  * `T3.4` Browser-side content classifier (magic-byte MIME sniff + PII regex) (P0)
  * `T3.5` File metadata listing, detail, categories, and classification override endpoints (P0)
  * `T3.6` Client download & decryption pipeline with ciphertext integrity verification (P0)
  * `T3.7` ClamAV metadata/header scanning background job (P2)
  * `T3.8` Vault UI dashboard, file browser, upload modal, and category filters (P0)
* **Security Invariants Enforced:**
  * `I1`, `I2`: Files are encrypted with AES-256-GCM in the browser before upload; backend receives and stores ciphertext only.
  * `I3`: MinIO stores encrypted blobs; PostgreSQL stores metadata, pointers, and wrapped DEKs.
* **Exit Criteria:**
  * Intercepting HTTP traffic during upload (`SEC-02`) shows 100% ciphertext and zero plaintext bytes.
  * Uploaded files decrypt cleanly in the browser; tampered blobs fail with authenticated integrity errors.

---

### Phase 4 — Link-Based Item Sharing & Revocation
> **Focus:** Enable secure, time-boxed sharing of specific vault items with temporary keys embedded in URL hash fragments.

* **Prerequisites:** Phase 3 complete.
* **Architecture References:** `ARCHITECTURE (1).md` §5, §6.3, §10.2; `DECISION.md` ADR-008.
* **Mapped Tasks:**
  * `T4.1` Share creation, list, detail, and revocation endpoints (P0)
  * `T4.2` Public recipient endpoints (`/access`, `/download/{data_id}`) (P0)
  * `T4.3` Client-side share creation (Share Key generation, DEK re-wrapping) (P0)
  * `T4.4` Public recipient view page (hash fragment consumption, download & decrypt) (P0)
  * `T4.5` User share management UI (active shares table, instant revoke buttons) (P0)
  * `T4.6` Automated sharing security test suite (P0)
* **Security Invariants Enforced:**
  * `I5`: Share Key exists only in the URL hash fragment (`#key=...`) and client RAM; **never** sent to server in paths, headers, or query params.
  * `I11`: Expiry and revocation checked in-query at request time, not dependent on cron jobs.
* **Exit Criteria:**
  * Recipient can open share URL, decrypt permitted files client-side, and download them (`SEC-03`).
  * Clicking "Revoke" immediately causes subsequent recipient download attempts to return `404/403` (`SEC-08`).

---

### Phase 5 — Hash-Chained Audit Trail & Tamper Detection
> **Focus:** Build an immutable, append-only audit trail capturing every sensitive action in a sequential cryptographic hash chain.

* **Prerequisites:** Phase 1 complete (can run in parallel with Phases 3–4).
* **Architecture References:** `ARCHITECTURE (1).md` §6.7, §6.8, §14; `DECISION.md` ADR-011.
* **Mapped Tasks:**
  * `T5.1` Transactional audit outbox pattern in FastAPI (`emit_audit`) (P0)
  * `T5.2` Single-writer sequential queue worker (Redis Stream / Advisory Lock) (P0)
  * `T5.3` Hash-chain mathematical integrity verifier (`/admin/audit/integrity`) (P0)
  * `T5.4` Audit trail read endpoints, user/admin audit log UI, CSV export (P1)
  * `T5.5` Vault-signed periodic audit checkpoints (P2)
  * `T5.6` Audit chain resilience & account erasure compatibility tests (P0)
  * `T5.7` Anomaly detection rules v1 (download bursts, IP jumps) (P2)
* **Integrity Formula:**
  $$\text{Record\_Hash}_i = \text{SHA-256}\left(\text{Seq}_i \parallel \text{Record\_Hash}_{i-1} \parallel \text{User\_ID} \parallel \text{Action} \parallel \text{Resource} \parallel \text{Timestamp} \parallel \text{IP\_Hash}\right)$$
* **Exit Criteria:**
  * 100 concurrent requests maintain strict, unbroken monotonic sequence numbers (`SEC-06`).
  * Tampering with a database row or deleting an audit entry is detected by the verifier with the exact broken index (`SEC-05`).

---

### Phase 6 — Privacy Risk Engine (Deterministic Baseline)
> **Focus:** Implement the explainable, deterministic rule-based privacy exposure risk engine.

* **Prerequisites:** Phase 3 & 4 complete.
* **Architecture References:** `ARCHITECTURE (1).md` §6.5, §19; `PRD (2).md` F03.
* **Mapped Tasks:**
  * `T6.1` Pure function deterministic rule engine implementation (§19.1) (P0)
  * `T6.2` Asynchronous `score_risk` Celery job and lifecycle triggers (upload, share, revoke, override) (P0)
  * `T6.3` Risk dashboard UI (`/risk`), exposure gauge, category breakdown, recommendations (P0)
  * `T6.4` Category retention period defaults configuration (§20.1) (P1)
* **Scoring Formula (§19.1):**
  $$\text{Risk Score} = \min\left(100,\; (W_{\text{cat}} \times 40) + (S_{\text{active}} \times 15) + (A_{\text{age}} \times 10) + (C_{\text{mismatch}} \times 15) + (R_{\text{no\_expiry}} \times 20)\right)$$
* **Exit Criteria:**
  * Table-driven unit tests pass at all threshold boundaries (29.9/30.0, 59.9/60.0, 79.9/80.0).
  * Dashboard accurately displays risk category badges (Low, Medium, High, Critical) and actionable recommendations.

---

### Phase 7 — Simulated Federated Learning Pipeline
> **Focus:** Demonstrate the "intelligence moves, data doesn't" principle using Flower and FedAvg across container-isolated nodes on synthetic data.

* **Prerequisites:** Phase 6 complete.
* **Architecture References:** `ARCHITECTURE (1).md` §6.6, §12, §19.3; `PRD (2).md` §5.6; `DECISION.md` ADR-013, ADR-014.
* **Mapped Tasks:**
  * `T7.1` Synthetic labeled training data generator script (`make seed-fl`) (P0)
  * `T7.2` Linear model implementation with sample-weighted FedAvg aggregation (P0)
  * `T7.3` Flower coordinator & 3 isolated client node containers in Docker network (P0)
  * `T7.4` Network transfer logger capturing gradients-only payload (`capture_fl_traffic.sh`) (P0)
  * `T7.5` Admin FL session API (`POST /fl/sessions`, `GET /fl/sessions/{id}`) (P0)
  * `T7.6` Model deployment pipeline (`POST /fl/models/{id}/deploy`) to MinIO as JSON (P0)
  * `T7.7` Dual-mode scoring switch: $\text{Combined} = (0.6 \times \text{Rule}) + (0.4 \times \text{ML})$ (P0)
  * `T7.8` Admin FL dashboard UI with accuracy curves, transfer proof badge, and "Simulated" banner (P1)
* **Security & Transparency Invariants:**
  * `I10`: Model serialized as pure JSON weights; zero usage of `pickle`/`joblib`.
  * Node containers have no network route to PostgreSQL or MinIO.
  * Mandatory permanent UI disclosure: "Simulated — container-isolated nodes on synthetic data".
* **Exit Criteria:**
  * Network capture (`SEC-07`) verifies only model weight deltas and tensors cross container boundaries.
  * Deploying a trained FL model switches risk scoring to dual mode, displaying both scores side by side.

---

### Phase 8 — Application Consent & Lifecycle Gateway
> **Focus:** Build formal third-party application data access flows and statutory DPDP compliance erasure (crypto-shredding).

* **Prerequisites:** Phases 3, 4, 5 complete.
* **Architecture References:** `ARCHITECTURE (1).md` §6.4, §20, §23; `DECISION.md` ADR-012, ADR-021; `PRD (2).md` §5.4, §5.7.
* **Mapped Tasks:**
  * `T8.1` Third-party application registry & API key authentication (P1)
  * `T8.2` Consent request submission & user approval flow under `/sharing` (App Consent tab) (P0)
  * `T8.3` Application scoped data retrieval gateway (`POST /app/token`, `GET /app/data/{id}`) (P0)
  * `T8.4` Admin user management & manual ID verification (P1)
  * `T8.5` Crypto-shredding account & file erasure workflow (P0)
  * `T8.6` Daily retention enforcement Celery Beat job (P1)
  * `T8.7` Hourly consent expiry & email notification job (P1)
  * `T8.8` Daily orphaned MinIO upload cleanup job (P1)
* **Crypto-Shredding Execution Path:**
  1. Record marked `Data_Status = 'deleted'`.
  2. DEK row in PostgreSQL overwritten with zeroes and deleted.
  3. Re-wrapped share keys deleted.
  4. MinIO object purged asynchronously.
  5. Minimal statutory audit stub retained in hash chain.
* **Exit Criteria:**
  * External application successfully streams permitted data using grant token, but is rejected with `403 FORBIDDEN` immediately upon user revocation (`SEC-10`).
  * Account erasure destroys keys, rendering residual backups permanently unrecoverable (`SEC-14`).

---

### Phase 9 — Hardening, Security Verification & Release
> **Focus:** Full test suite automation (`SEC-01`..`SEC-10`), pen testing, performance verification, and demo rehearsals.

* **Prerequisites:** Phases 0 through 8 complete.
* **Architecture References:** `ARCHITECTURE (1).md` §15, §16, §18, §21.
* **Mapped Tasks:**
  * `T9.1` Automated test suite for `SEC-01` through `SEC-08` + `SEC-10` (P0)
  * `T9.2` Extended hardening test harness (`SEC-11`..`SEC-17`) (P0)
  * `T9.3` Database, Vault, and MinIO backup/recovery rehearsal drill (P1)
  * `T9.4` Performance validation (≤3s for 10MB upload/encrypt roundtrip) (P1)
  * `T9.5` DPDP control checklist audit & legal disclaimer verification (P1)
  * `T9.6` Structured internal penetration test & remediation (target: 0 criticals) (P0)
  * `T9.7` End-to-end scripted demo walkthrough & honest limitations page (P0)
  * `T9.8` README & UI security claims audit against threat model (P0)
* **Exit Criteria:**
  * `make test-sec` runs all security test cases cleanly in CI.
  * Full walkthrough demo script executes smoothly from onboarding to federated learning and revocation.

---

## 3. Demo Milestone Checkpoints

| Milestone | Target State | Demonstration Narrative |
|---|---|---|
| **M1: The Encrypted Vault**<br/>*(After Phase 3)* | Phases 0–3 Complete | User signs up with TOTP MFA, derives key from master passphrase, downloads base58 recovery key, uploads documents encrypted in-browser. Inspecting network logs proves the server sees zero plaintext. |
| **M2: Sharing & Auditability**<br/>*(After Phase 5)* | Phases 4–5 Complete | User shares a medical record via link with 1-hour expiry. Recipient decrypts via hash fragment. User clicks "Revoke", link dies immediately. User opens Audit Trail to verify every action is hash-chained. |
| **M3: Privacy AI & Federated Learning**<br/>*(After Phase 7)* | Phases 6–7 Complete | File detail displays privacy risk score. Admin launches simulated FL session across 3 Docker nodes. Network logs prove only gradients move. Admin deploys model; risk engine switches to dual mode ($0.6 \times \text{Rule} + 0.4 \times \text{ML}$). |
| **M4: Application Access & DPDP Erasure**<br/>*(After Phase 8)* | Phase 8 Complete | Simulated Banking app requests income docs. User approves under `/sharing` (App Consent). Bank fetches data with grant token. User revokes grant $\rightarrow$ app blocked. User clicks "Delete Account" $\rightarrow$ crypto-shredding permanently purges DEKs. |
| **M5: Evaluator Ready**<br/>*(After Phase 9)* | All P0 Complete | Zero open critical pen test findings. Automated security suite (`make test-sec`) passes in front of evaluators. Honest limitations page clearly discloses boundaries. |

---

## 4. Scope Cut-Line & Governance

### Priority Guidelines
* **P0 (Demo-Critical):** Must be built and verified. Missing any P0 task breaks a core requirement of the brief.
* **P1 (High Value / Polish):** Build if on schedule; enhance UX and administrative fidelity.
* **P2 (Deferred / Cut First):** Drop immediately if time is constrained:
  1. `T3.7` ClamAV scanning (since backend scans only encrypted headers).
  2. `T5.5` Signed audit checkpoints (local SHA-256 chain is sufficient for demo).
  3. `T5.7` Complex anomaly alert rules (basic error logs suffice).
  4. Real email delivery via SMTP (MailHog in Docker is sufficient).

### Phase 2 Boundary (Explicitly Out of MVP)
The following are **Phase 2 future additions** and must **not** be scaffolded in the MVP codebase:
* Production Ethereum/Hyperledger blockchain integration.
* General multi-circuit zk-SNARK proving systems.
* Live multi-organization federated learning network across distinct networks.
* Automated government ID/KYC integration.
* Hardware security key (FIDO2/WebAuthn) support.
* Kubernetes orchestration (Docker Compose is locked for MVP).
