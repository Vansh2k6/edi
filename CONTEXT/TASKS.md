# tasks.md — Implementation Backlog (VIT-IND-05 Personal Data Privacy Vault)

**Legend** `[ ]` todo · `[~]` in progress · `[x]` done · `[!]` blocked
**Priority** P0 = demo-critical · P1 = should ship · P2 = cut first
**Size** S ≤ 0.5 day · M 0.5–2 days · L 2–5 days (one experienced full-stack dev) — **[Guessing]** calibrated, not measured; re-estimate after Phase 2.
**Tags** `[ADR-xxx]` = governed by that ADR in `decision.md`. Tasks are written assuming every OPEN ADR resolves to its **recommendation**. If you reject one, revise the tagged tasks before starting them.

**Rules for agents:** read `agent.md` first. One task per PR. Do not start a task whose dependencies or ADR are unresolved. Update the checkbox in the same PR.

**Global Definition of Done** (agent.md §8): AC met · unit + integration tests · SEC-xx test if mapped · lint/type/SAST/SCA green · PR security checklist filled.

---

## Phase 0 — Decisions, threat model, scaffolding (gate for everything)

- [ ] **T0.1 Resolve key-model ADRs (002, 003, 004)** · P0 · S · human
  - AC: statuses updated in `decision.md`; ARCH §4, §5, §6.1, §10 patched to match; PRD §7 security claim reworded to what is actually true.
- [ ] **T0.2 Resolve remaining OPEN ADRs (005, 006, 007, 009, 010, 011 amendments, 014, 017, 019 scope)** · P0 · S · human
  - AC: every ADR is Accepted / Rejected / Superseded. No OPEN left that blocks Phase 1–4.
- [ ] **T0.3 Patch spec gaps G-01…G-25** · P0 · M · deps T0.1–T0.2
  - AC: ARCH §6 API tables include every endpoint the UI pages call (`PATCH /auth/me`, password reset, erasure, identity-doc upload as applicable); removed endpoints/fields per ADRs; PRD G2 wording fixed; PRD §5.4 says synthetic data.
- [ ] **T0.4 One-page threat model + "who can decrypt what" matrix** · P0 · S · deps T0.1
  - AC: adversaries covered — DB thief, app-server compromise, malicious admin/insider, malicious recipient, network attacker, XSS on app origin, lost device. Matrix states for each: can they read plaintext? Every README/UI security claim traces to a matrix row.
- [ ] **T0.5 Repo scaffold + Compose profiles** · P0 · M · deps T0.1
  - AC: layout per agent.md §6; `make up` starts `core` profile; `make up-full` adds workers/ClamAV/FL/mailhog; Vault uses persistent storage with scripted init/unseal [ADR-004]; `.env.example` has placeholders only; Makefile targets from agent.md §12 exist (may stub).
- [ ] **T0.6 CI pipeline** · P0 · S · deps T0.5
  - AC: GitHub Actions runs ruff, pytest, eslint, tsc, vitest, semgrep, pip-audit, npm audit; critical findings block merge.

---

## Phase 1 — Backend foundation and Auth

- [ ] **T1.1 Schema + Alembic migrations** · P0 · L · deps T0.3 · [ADR-006, ADR-011, ADR-005]
  - AC: all tables from ARCH §11 created with amendments — `Filename_Ciphertext/IV` on vault table; `subject_ref` and `ip_hash` on audit; `recovery_confirmed_at` on user/KEK; `audit_outbox` and `audit_integrity_flag` tables; enums/CHECKs for all status columns (G-23); no blob column. `upgrade` and `downgrade` both work on a clean DB. Audit writer DB role: INSERT only, verified by a test that UPDATE/DELETE fail.
- [ ] **T1.2 FastAPI skeleton** · P0 · M · deps T0.5
  - AC: app factory, config from env/Vault, response envelope, error codes §8.1, request-id, structured logging with **redaction middleware** (no bodies on auth/vault/shares), `/health`. Test proves a request body with a fake secret never appears in logs.
- [ ] **T1.3 Register + OTP** · P0 · M · deps T1.1, T1.2 · refs ARCH §6.1, §7
  - AC: `POST /register` (bcrypt/argon2 hash, 12-char min policy, breach check via k-anonymity with offline fallback/mocked in tests); OTP in Redis, 10 min TTL, 5 attempts then 15 min lockout; `/verify-otp` works; 3/min/IP rate limit; email via mailhog in dev.
- [ ] **T1.4 Onboarding-scope token** · P0 · S · deps T1.3 · [ADR-005]
  - AC: `/verify-otp` returns `scope:"onboarding"` JWT (30 min). Dependencies `require_onboarding`, `require_user` (scope full + mfa_verified), `require_mfa_complete` exist. Test: onboarding token is rejected by every non-onboarding route; `user_id` never read from body.
- [ ] **T1.5 Login (2-step) + JWT/refresh/logout** · P0 · L · deps T1.4 · [ADR-015]
  - AC: `/login` → session token (5 min, Redis); `/login/mfa` and `/login/mfa/backup` issue access (15 min, `jti`) + refresh (opaque, 7 days, hashed in Redis, **httpOnly cookie**, rotated on use, `SameSite=Strict` + CSRF header); `/refresh` reads the cookie; `/logout` blacklists `jti` for remaining TTL; blacklist checked per request; TOTP replay in same window rejected; lockouts per §9 (per account).
- [ ] **T1.6 MFA enroll/verify + protected TOTP secret** · P0 · M · deps T1.4, T0.5 · [ADR-004, ADR-005]
  - AC: TOTP secret encrypted with Vault transit (never stored plain); status `pending` → `active` only after verified code; 10 backup codes shown once, hashed at rest, single-use; abandoned enrollment can retry; upload/share endpoints return 403 until `onboarding_complete`.
- [ ] **T1.7 Rate limiting middleware** · P0 · M · deps T1.2
  - AC: Redis sliding-window per §9 table, `429` + `Retry-After`; per-IP and per-user variants; tests for each row.
- [ ] **T1.8 Authorization + IDOR test harness** · P0 · M · deps T1.5
  - AC: reusable pytest fixture creates two users; a generic test iterates every route and asserts unauthenticated → 401, wrong user → 404, missing MFA → 403. New routes fail CI if not registered in the harness.
- [ ] **T1.9 Profile + login-password endpoints** · P1 · S · deps T1.5
  - AC: `GET/PATCH /auth/me`, `POST /password/change`, login-password reset flow (does **not** touch vault passphrase or keys) (G-04, G-07).

---

## Phase 2 — Client crypto core and onboarding UI

- [x] **T2.1 `/src/crypto` library** · P0 · L · deps T0.5 · [ADR-002, ADR-003, ADR-017]
  - AC: framework-agnostic TS: Argon2id KDF, HKDF with labelled domains, AES-256-GCM encrypt/decrypt/wrap/unwrap with AAD, DEK generation, SHA-256, Base58 with checksum. Tests: known-answer vectors; round trip; 1-bit tamper → failure; wrong key → failure; 10,000 encryptions → all IVs unique; typed errors (`WrongPassphrase`, `TamperedCiphertext`, `ChecksumMismatch`). Coverage ≥ 95% for this folder.
- [ ] **T2.2 Argon2id benchmark + parameter selection** · P0 · S · deps T2.1 · [ADR-015]
  - AC: measured on a desktop and a mid-range phone; params chosen for ~0.5–1 s; stored as versioned `kdf_params`; library choice recorded (argon2-browser vs hash-wasm).
- [x] **T2.3 Key hierarchy + in-memory key holder** · P0 · M · deps T2.1 · [ADR-002, ADR-003]
  - AC: onboarding creates random KEK; PWK wraps it; Recovery Key wraps a backup; unwrap on login; KEK held only in a module-scoped non-extractable `CryptoKey` where possible; cleared on logout and tab close; static test/grep asserts no use of `localStorage`, `sessionStorage`, or Zustand `persist` in auth/key code.
- [ ] **T2.4 Key endpoints (backend)** · P0 · M · deps T1.6, T2.3 · [ADR-002, ADR-003, ADR-004]
  - AC: `GET /wrapping-key` only if the Vault pepper-wrap option is kept; `POST /register-kek`, `/register-recovery`, `GET /recovery-backup`, `POST /recover-vault` store/return **opaque blobs** and never attempt to interpret them; `recovery_confirmed_at` endpoint; audit events emitted. Test asserts no backend code path can produce plaintext KEK.
- [ ] **T2.5 Onboarding UI** · P0 · L · deps T2.3, T2.4, T1.6
  - AC: `/register` → `/register/verify` → `/register/passphrase` (strength meter, warning text) → Recovery Key modal (checksum-formatted base58, forced confirmation checkbox) → `/register/mfa` (QR + manual key) → backup-codes modal → `/vault`. Guards make steps blocking; cannot reach `/vault` early.
- [ ] **T2.6 Login UI with passphrase prompt** · P0 · M · deps T2.5, T1.5
  - AC: password → TOTP (or backup code) → passphrase prompt; wrong passphrase yields "Incorrect passphrase" from GCM failure with no server call; page reload re-prompts (documented).
- [ ] **T2.7 Recovery + passphrase change** · P0 · M · deps T2.4 · [ADR-003] · SEC-04
  - AC: Recovery Key → unwrap KEK → new passphrase → new PWK → re-wrap **KEK only** → store; issue new Recovery Key; old passphrase stops working; all previously uploaded files still decrypt. `/settings` "Change Vault Passphrase" uses the same path.
- [ ] **T2.8 Frontend security headers + CSP** · P0 · S · deps T0.5 · [invariant I12]
  - AC: strict CSP (no inline, no `unsafe-eval` except what the WASM lib strictly needs, documented), `Referrer-Policy: no-referrer`, `X-Content-Type-Options`, HSTS at Nginx; automated header test; no third-party script tags on sensitive routes.

---

## Phase 3 — Vault ingestion and retrieval

- [ ] **T3.1 MinIO setup** · P0 · S · deps T0.5 · [ADR-012]
  - AC: private bucket; **versioning off, no Object Lock**; key scheme `{subject_ref}/{uuid}`; app credentials least-privilege; write-once policy in code (no overwrite path).
- [x] **T3.2 Upload endpoint** · P0 · L · deps T1.6, T3.1, T1.1 · [ADR-006, ADR-017] · SEC-02
  - AC: streaming multipart, ≤ 50 MB enforced at Nginx **and** app (`413 FILE_TOO_LARGE`); server SHA-256 of received bytes must equal client `checksum` else reject; blob written **before** metadata row; on failure no metadata row; stores encrypted filename fields; category from user; classification result stored; audit event via outbox; rate limit 20/min/user. mitmproxy test shows only ciphertext.
- [x] **T3.3 Client upload pipeline** · P0 · L · deps T2.3, T3.2 · [ADR-007, ADR-017]
  - AC: validate size + MIME → classify locally → generate DEK → encrypt (in Web Worker, progress) → SHA-256 of ciphertext → wrap DEK (AAD per ADR-017) → encrypt filename with DEK → upload. Mismatch banner shows "Keep mine / Use suggestion".
- [x] **T3.4 Browser-side classifier** · P0 · M · deps T2.1 · [ADR-007]
  - AC: magic-byte MIME sniff; filename rules; Aadhaar (with Verhoeff), PAN, IFSC, account-number regex detectors on text-extractable files; returns `{auto_category, confidence}`; unit tests with positive and negative fixtures; no network calls.
- [x] **T3.5 Files list/detail/stats/categories/classification-override endpoints** · P0 · M · deps T3.2
  - AC: ARCH §6.2 endpoints with pagination, filters, ownership scoping; list returns wrapped DEK + IV + filename ciphertext; category seed data with sensitivity + default retention (§20.1); `PATCH classification` triggers re-score (T6.2).
- [x] **T3.6 Download flow** · P0 · M · deps T3.5, T2.3 · [ADR-017]
  - AC: endpoint returns ciphertext + wrapped DEK + IV + checksum; client verifies **ciphertext** checksum, unwraps DEK, decrypts, saves; tampered blob → `ChecksumMismatch`/`TamperedCiphertext` shown; 30/min/user limit; audit event.
- [ ] **T3.7 ClamAV best-effort integration** · P2 · S · deps T3.2 · [ADR-007]
  - AC: Celery task scans blob on receipt; result stored as `scan_status`; UI label "Not a malware guarantee". Skippable for the demo.
- [~] **T3.8 Vault UI** · P0 · L · deps T3.3–T3.6
  - AC: `/vault` dashboard (stats, recent files, category tabs, alerts bell), `/vault/files` (client-side filename search, sort, pagination, per-row actions), upload modal, `/vault/files/{id}` detail. Filenames decrypted client-side.

---

## Phase 4 — Sharing

- [ ] **T4.1 Share create/list/detail/revoke endpoints** · P0 · L · deps T3.5 · [ADR-008, ADR-009] · SEC-03
  - AC: `POST /shares` accepts `{data_ids[], expiry_hours, permission_type, share_key_hash, rewrapped_deks[]}`; ownership of every `data_id` verified; server never receives the Share Key (test inspects logs + request capture); `DELETE` sets `Revoked_Flag`; `Permission_Type` stored as advisory label.
- [ ] **T4.2 Public recipient endpoints** · P0 · M · deps T4.1 · [ADR-008] · SEC-08
  - AC: `/{id}/access` and `/{id}/download/{data_id}` require `X-Share-Proof`; expiry and revocation checked **in the query** (I11); invalid/revoked/expired → indistinguishable 404; `Access_Count` incremented; audit events; rate limited. Test: revoke → next request fails immediately with no cron run.
- [ ] **T4.3 Share-creation client flow** · P0 · M · deps T4.1, T2.3
  - AC: generate 256-bit Share Key → unwrap selected DEKs with KEK → re-wrap under Share Key (with AAD) → compute `share_key_hash` → POST → build URL `https://…/share/{id}#key={base58}`; copyable URL; key never leaves the browser.
- [ ] **T4.4 Recipient page** · P0 · M · deps T4.2, T2.8 · [invariants I5, I12]
  - AC: reads `#key`, immediately `history.replaceState`; fetches metadata, decrypts filenames and DEKs, per-file "Download & Decrypt"; generic "link unavailable" banner; `Referrer-Policy: no-referrer`; no third-party scripts.
- [ ] **T4.5 Share management UI** · P0 · M · deps T4.3
  - AC: create modal (multi-select, expiry, advisory permission label), outgoing list, revoke button, per-file sharing status with revoke.
- [ ] **T4.6 Sharing security tests** · P0 · S · deps T4.2 · SEC-03, SEC-08, SEC-15
  - AC: share key absent from all server logs/requests; revoked link fails; expired link fails **without** waiting for `check_consent_expiry`.

---

## Phase 5 — Audit trail

- [ ] **T5.1 Audit ingestion (transactional outbox)** · P0 · M · deps T1.1 · [ADR-011]
  - AC: `emit_audit()` writes an outbox row in the **same DB transaction** as the action; sensitive routes fail closed if outbox insert fails; no PII/filenames in `Resource_Accessed`; user mapped to `subject_ref`; IP stored as HMAC.
- [ ] **T5.2 Single-writer chain worker** · P0 · L · deps T5.1, T1.6 (Vault) · [ADR-011] · SEC-06
  - AC: exactly one writer (advisory lock); assigns `seq = prev.seq + 1`; canonical JSON hash input; HMAC-SHA256 with Vault-held key; writes atomically; idempotent on retry. Test: 100 concurrent actions → contiguous `seq`, valid chain.
- [ ] **T5.3 Integrity verifier** · P0 · M · deps T5.2 · [ADR-011] · SEC-05
  - AC: walks chain 1…N, recomputes HMACs, reports first break with sequence number; `GET /admin/audit/integrity`; daily Celery job; break → `TBL_SECURITY_ALERT` severity critical + rows in `audit_integrity_flag` (chain rows untouched). Test tampers a row and deletes a row.
- [ ] **T5.4 Audit read endpoints + UI (user and admin) + CSV export** · P1 · M · deps T5.2
  - AC: ARCH §6.7 and §6.8 endpoints and `/audit`, `/admin/audit` pages; filters; per-entry hash validity; admin export CSV by date range.
- [ ] **T5.5 Signed checkpoints** · P2 · M · deps T5.3 · [ADR-011]
  - AC: every N records the chain head is signed via Vault transit and stored outside Postgres (MinIO object or file); verifier cross-checks checkpoints.
- [ ] **T5.6 Audit tests incl. erasure compatibility** · P0 · S · deps T5.3 · SEC-05, SEC-06
  - AC: after simulated account erasure (mapping deleted), full-chain verification still passes.
- [ ] **T5.7 Anomaly/leak alert rules v1 (F07)** · P2 · M · deps T5.2 · G-12
  - AC: rules — download burst (> N/min), repeated failed MFA, share accessed from many distinct IPs, login from new IP; each creates `TBL_SECURITY_ALERT`; thresholds in config; tests per rule. Alerts endpoints/UI per §6.7, §10.2.

---

## Phase 6 — Privacy risk engine

- [ ] **T6.1 Rule engine (pure function)** · P0 · M · deps T1.1 · [ADR-007]
  - AC: implements ARCH §19.1 exactly, thresholds §19.2; table-driven tests at every boundary (29.9/30.0, 59.9/60.0, 79.9/80.0), cap at 100, age ratio cap 1.5, share tiers 0/1/2–4/5+; recommendation text per category.
- [ ] **T6.2 `score_risk` job + triggers** · P0 · M · deps T6.1 · G-09
  - AC: runs after classification **and** on share create/revoke/expiry, category override, and daily (age changes); writes `TBL_PRIVACY_RISK_ASSESSMENT`; `rescan` endpoint returns 202 + job id.
- [ ] **T6.3 Risk endpoints + UI** · P0 · M · deps T6.2
  - AC: §6.5 endpoints; `/risk` page (gauge, distribution, high-risk table, recommendations); file-detail risk card shows scoring mode badge and, when dual, rule/ML/combined side by side.
- [ ] **T6.4 Retention defaults** · P1 · S · deps T3.5
  - AC: category default retention (§20.1) copied onto each file at upload; used by age ratio.

---

## Phase 7 — Simulated federated learning

- [ ] **T7.1 Synthetic data generator** · P0 · M · deps T6.1 · [ADR-013, ADR-014]
  - AC: deterministic (seeded) generator; ~500 rows/node; features per §19.3; label = rule score/100 + Gaussian noise (σ=5 on 0–100 scale); **non-IID** partitions across 3 nodes; also emits held-out test set and pooled data for the baseline. `make seed-fl`.
- [ ] **T7.2 Model + FedAvg logic** · P0 · M · deps T7.1 · [ADR-014]
  - AC: Ridge/SGD linear model; sample-weighted FedAvg on `coef_`/`intercept_`; JSON artifact `{schema_version, feature_order, coef, intercept, version, sha256}`; **centralized baseline** trained on pooled data for comparison; unit tests for aggregation math.
- [ ] **T7.3 Flower coordinator + 3 node containers** · P0 · L · deps T7.2, T0.5 · [ADR-013] · SEC-07
  - AC: nodes on an internal Docker network with **no route** to Postgres/MinIO; each mounts only its own data volume; node crash mid-round handled (timeout, partial FedAvg, logged) per §8.2.
- [ ] **T7.4 Transfer log + evidence capture** · P0 · M · deps T7.3 · [ADR-013] · SEC-07
  - AC: transport-level log of message type, tensor shapes, byte counts, hashes; "gradients-only" badge derived by validating messages against an allow-list schema (not self-reported); `scripts/capture_fl_traffic.sh` produces a pcap; test asserts no record-shaped payload crosses node interfaces.
- [ ] **T7.5 FL session API (admin)** · P0 · M · deps T7.3, T1.8
  - AC: §6.6 endpoints, admin-only, 10/min; async Celery session; per-node metrics; logs endpoint.
- [ ] **T7.6 Deploy to risk engine** · P0 · M · deps T7.2, T6.2 · [ADR-014]
  - AC: `POST /fl/models/{id}/deploy` verifies artifact checksum, validates predictions on the held-out set (max error threshold), stores in MinIO, sets `Is_Active` (deactivates previous), batch re-scores in dual mode; rollback endpoint/flag; **no joblib/pickle anywhere**.
- [ ] **T7.7 Dual-mode scoring** · P0 · S · deps T7.6
  - AC: `ML_Score = clip(pred×100, 0, 100)`; `Risk = 0.6×Rule + 0.4×ML`; `rule_only` fallback when no active model; tests both modes.
- [ ] **T7.8 FL admin UI** · P1 · M · deps T7.5
  - AC: `/admin/fl` and session detail: accuracy-per-round chart (FL vs centralized baseline line), per-node table, transfer log, proof badge, deploy button, active-model badge, permanent **"Simulated" banner**.

---

## Phase 8 — Application Consent & Lifecycle Gateway

- [ ] **T8.1 Application registry & authentication (admin)** · P1 · S · deps T1.8 · [ADR-010, ADR-021]
  - AC: `POST/GET/DELETE /api/v1/admin/applications`; application registration with name, org, security rating; API keys hashed at rest; deregistration immediately revokes all associated consent grants.
- [ ] **T8.2 Application access requests & consent grants** · P0 · M · deps T4.1, T8.1 · [ADR-009, ADR-010, ADR-021]
  - AC: `POST /api/v1/consent/requests` (app submits request), `GET /api/v1/consent/requests` (user retrieves pending requests), `POST /api/v1/consent/grants` (user approves, browser re-wraps DEKs with app grant key); history table populated; `DELETE /api/v1/consent/grants/{id}` immediately revokes grant; UI on `/consent`.
- [ ] **T8.3 Application data access execution gateway** · P0 · M · deps T8.2, T3.5 · [ADR-021] · SEC-10
  - AC: `POST /api/v1/consent/app/token` (exchanges API key + grant_id for scoped `grant_token`); `GET /api/v1/consent/app/data` (returns permitted file metadata + rewrapped DEKs); `GET /api/v1/consent/app/data/{data_id}` streams permitted encrypted blob. Backend verifies active consent before streaming; revoked grant returns 403 `CONSENT_REVOKED`.
- [ ] **T8.4 Admin core & identity verification** · P1 · M · deps T1.8, T5.4
  - AC: users list/detail, suspend/activate, system stats, alert triage, manual identity verification decision `POST /admin/identity/verify/{id}`; admin requires MFA; every admin action audited.
- [ ] **T8.5 Erasure workflow (Crypto-Shredding)** · P0 · L · deps T3.5, T4.1, T5.6 · [ADR-012] · SEC-14
  - AC: user-initiated file delete and full account erasure (type "DELETE"): delete DEK rows, share rows, TOTP secret, KEK/recovery blobs, Redis sessions, Vault entries; delete blob (all versions if any); delete `subject_ref` mapping; audit stub retained; job idempotent and retry-safe. Test enumerates DB + MinIO + Redis and asserts no residual data.
- [ ] **T8.6 `enforce_retention` job** · P1 · S · deps T8.5, T6.4
  - AC: daily; files past retention go through the same erasure path; 30-day-prior notification for identity docs.
- [ ] **T8.7 Expiry job + notifications** · P1 · S · deps T4.2
  - AC: hourly `check_consent_expiry` marks status (enforcement already in-query); email via FastAPI-Mail (mailhog in dev) for expiry, security alerts, FL completion.
- [ ] **T8.8 `cleanup_orphan_uploads` job** · P1 · S · deps T3.2
  - AC: daily; removes blobs/multipart parts with no metadata row.

---

## Phase 9 — Hardening, Security Verification & Release

- [ ] **T9.1 Automate SEC-01…SEC-08 + SEC-10** · P0 · L · deps Phases 2–8
  - AC: `sec_01_key_isolation.py` (database cannot unwrap without Vault token), `sec_02_client_encryption.py` (upload stream is 100% ciphertext), `sec_03_share_isolation.py` (share key absent from server logs), `sec_04_vault_recovery.py` (recovery key successfully resets vault), `sec_05_audit_tamper.py` (tampered audit row detected), `sec_06_concurrent_audit.py` (100 concurrent requests maintain sequence), `sec_07_fl_isolation.py` (gradients only across container boundary), `sec_08_share_revocation.py` (instant share download termination), `sec_10_app_consent_enforcement.py` (application data gateway blocks unauthorized or revoked grant access); all run in `make test-sec` and CI.
- [ ] **T9.2 Hardening test harness (SEC-11…SEC-17)** · P0 · M · deps T1.8
  - AC: SEC-11 IDOR across every route · SEC-12 JWT abuse (`alg:none`, expired, blacklisted, wrong scope) · SEC-13 XSS/CSP + fragment not in Referer/history · SEC-14 erasure completeness · SEC-15 full-stack restart with Vault persistence · SEC-16 rate limit + lockout · SEC-17 expiry/revocation enforced without cron.
- [ ] **T9.3 Backup/restore drill** · P1 · M · deps T8.5
  - AC: Postgres, MinIO and Vault backup/restore documented and rehearsed; backup retention window recorded and referenced by the erasure statement (ADR-012).
- [ ] **T9.4 Performance check** · P1 · S · deps T3.3
  - AC: encrypt + upload ≤ 3 s for a 10 MB file on modern broadband (PRD §7); 50 MB file works on desktop; memory behaviour on a mid-range phone recorded.
- [ ] **T9.5 DPDP checklist + counsel review** · P1 · M · deps T0.4 · [ADR-019]
  - AC: control checklist with completion %; counsel review of Rules-level obligations; ARCH §16 disclaimer copied verbatim into README; "advisory permission" and "best-effort erasure" wording reflected.
- [ ] **T9.6 Pen test + fixes** · P0 · L · deps T9.1–T9.2
  - AC: independent or structured internal pen test; zero open critical findings at launch (PRD §8).
- [ ] **T9.7 Demo script + honest-limits page** · P0 · S · deps all P0
  - AC: scripted demo (onboard → upload → share → consent request & app data stream → revoke → audit tamper detect → FL round → deploy → dual score); page listing ARCH §18 limitations plus: metadata visibility, advisory permissions, simulated FL, recipient-copy irrevocability, best-effort erasure.
- [ ] **T9.8 README claims audit** · P0 · S · deps T0.4
  - AC: every security claim in README/UI copy maps to a threat-model row; accurate naming ("Client-side encrypted vault with server-assisted key unwrapping").

---

## Design scaffold (T0.5-frontend subset)

- [x] Design-system scaffold per CONTEXT/DESIGN.md — tokens, primitives, shell, dashboard, ceremony (see CONTEXT/plans/2026-09-23-design-system-scaffold.md)

## Phases 1–3 implementation record (in-memory mode, Supabase swap later)

- [x] Phase 1 backend: FastAPI app, envelope/errors/redaction, `/health`; in-memory store seam (`store/base.py` protocols + `memory.py` + `container.py` — Supabase migration = new protocol impls + config flags, zero call-site changes); register + OTP (`dev_otp` until SMTP) + onboarding-scope JWT + guards; 2-step login, refresh rotation (httpOnly cookie), logout blacklist; TOTP MFA + backup codes; rate limiter. ADR-002 **Option A** / ADR-003 recommendation implemented provisionally (statuses stay OPEN for human confirmation).
- [x] Phase 2 crypto: `src/crypto` (AES-256-GCM + AAD, HKDF labels, Argon2id→PWK via hash-wasm, base58check recovery key, RFC 6238 TOTP verified against official vectors, typed errors); key hierarchy holder (memory-only, I4); `/vault/keys` + register-kek/recovery/recover-vault with client-generated salt; ceremony + dashboard UI from the design scaffold; auth API client + unlock bridge.
- [x] Phase 3 vault: upload endpoint (server SHA-256 == client ciphertext checksum, blob-before-metadata, classification stored), files list/detail/download/categories/stats/override; SEC-02 wire test backend (blob + payload scan) and client mirror (no plaintext substring reconstructible from wire log); browser classifier (Verhoeff fixed to standard composition); Files browser UI with upload modal + decrypt-on-demand download. Known deviations from locked stack: in-memory stores (per user decision), no Web Worker offload yet, risk scores provisional until T6.2, T3.8 partially complete (detail page + client-side search pending).
- Gates at record time: ruff clean · 22 backend tests · eslint + tsc clean · 69 frontend tests · vite build clean · impeccable detector clean.

## Bug-hunt fixes (post-Phase-3, H/M/L triage)

Every fix landed root-cause-first with a failing regression test written before the change; commits e06da82, af95b46, ff1d299, ad17eb0, 8ee8d23, cc8fc97, b2fb620.

- **H1 — downloads dead on arrival:** the server discarded the client-minted `data_id` and substituted its own, so file/DEK/filename AAD (bound client-side per ADR-017) never matched and every download failed GCM auth. Upload now requires and adopts the client `data_id` (`dat_`+16hex validated, duplicates 409 with blob rollback); client mints contract-shaped ids; download envelope now also carries `filename_ct_b64`/`filename_iv_b64` so downloads decrypt in one round trip. Found by a new full upload→download/list round-trip pipeline test against a contract-enforcing mock server.
- **H2 — Recovery Key login always failed:** `recoverWithRecoveryKey` double-counted the IV when the server sent `recovery_iv_b64` alongside the iv‖ct blob. Unwrap now strips the embedded prefix when a separate IV arrives (both blob shapes covered by tests).
- **H3 — rewrap produced an unusable backup:** `wrapKekWithPassphrase` re-issued a Recovery Key but never returned it. `WrappedBlobs.recoveryKeyB58` (one-time display, server-blind) is returned and proven to unlock the rewrapped backup in tests.
- **H4 — 5th normal TOTP login locked the account:** the per-user attempts counter was incremented but only ever popped on the OTP path. Success now clears it (both TOTP and backup paths); regression test drives 7 consecutive live-TOTP logins.
- **M1 — Files list always showed "(locked)":** page rendered the raw wire row (filename is ciphertext per ADR-006) instead of using `listFilesDecrypted`; component test covers unlocked (real names) and locked states.
- **M2 — onboarding token destroyed by login:** onboarding and full tokens shared one memory slot; onboarding now has its own slot plus `restoreOnboardingToken` for ceremony resume. `mfaEnroll` wire type corrected to the backend shape (`qr_uri`).
- **M3 — volatile KV entries immortal:** `KVStore.set/incr` gained Redis-like `ttl_s` (lazy expiry in memory, injectable clock, counter windows); auth call sites pass OTP/lockout/session/refresh/blacklist TTLs from config. Protocol is the swap seam for Supabase/Redis.
- **L1/L2 —** dead `issue_refresh_token` removed; download checksum failures now throw the crypto layer's typed `ChecksumMismatch` instead of a parallel error class. L3 (non-extractable CryptoKey) / L4 (secure-cookie prod guard) intentionally deferred — hardening, not defects.
- Gates after fixes: ruff clean · 34 backend tests · tsc + eslint clean · 74 frontend tests · vite build clean · impeccable detector clean.

## MFA QR enrollment + 4-step signup (branch `feature/mfa-qr-code`)

- [x] **T2.5 MFA step is now scannable (QR + manual key)** · two changes. (1) `auth.py mfa_enroll` labels the provisioning URI with the user's email in Google Authenticator's `Issuer:account` format — `otpauth://totp/PrivacyVault:<email>?secret=…` — so scanning lands a recognizable entry ("PrivacyVault: you@example.com") instead of the old generic "vault-user". (2) New `QrCodePanel` (frontend/src/features/auth/QrCodePanel.tsx) renders the URI as a client-side SVG QR — new dependency `qrcode.react@^4.2.0`, no network calls, the secret never leaves the enrollment round trip — with a "Copy setup key" fallback that confirms only on a real clipboard write (a false "Copied!" on missing-clipboard was caught by test before landing); the manual setup key stays selectable for no-camera entry. Tests: backend asserts URI shape, embedded secret, issuer param and secret rotation on re-enroll; frontend mocks the QR encoder to assert URI wiring and clipboard-failure resilience.
- [x] **T2.5 signup ceremony collapsed to 4 steps — one-time secrets shown exactly once** · account → OTP → passphrase → MFA (QR): the "Save Your Recovery Key" and "Save Your Backup Codes" steps are REMOVED from signup. The Recovery Key is generated and registered at the passphrase step but held in a `useRef` (memory only, never rendered); `confirmRecovery` fires invisibly right after `registerRecovery`; backup codes arrive with the TOTP verification. Both secrets leave signup via `pushSecrets` immediately after `mfa/verify` succeeds and are displayed ONLY in the one-time "Your vault is ready" overlay over the dashboard (`OnboardingSecretsOverlay`, consumed on the saved-checkbox dismissal) — they never appear inside the signup ceremony. Backend contract unchanged (register-kek → register-recovery → recovery/confirm → mfa/enroll → mfa/verify); `onboarding_complete` (KEK ∧ recovery ∧ confirmed ∧ MFA) is still satisfied before the dashboard. New flow test `src/test/signup-flow.test.tsx`: full 4-step walk with mocked API/crypto, asserts no recovery/backup UI exists at any signup step, registration+confirmation happen without a display step, and the /vault overlay is the only renderer (consumed exactly once).
- Verified live end-to-end (real browser + backend): signup → OTP → passphrase (keys derived, recovery registered + confirmed invisibly) → QR step directly → TOTP derived from the displayed secret verifies → straight to /vault with the one-time overlay → dismissal consumes the secrets (nothing re-shows).
- Gates: ruff clean · 77 backend tests · tsc + eslint clean · 88 frontend tests (20 files) · vite build clean.

## MVP cut line (ADR-018)

**Ship (P0):** Phases 0–4 · T5.1–T5.4, T5.6 · Phase 6 (T6.1–T6.3) · Phase 7 (T7.1–T7.7) · Phase 8 (T8.2, T8.3, T8.5) · Phase 9 (T9.1, T9.2, T9.6, T9.7, T9.8).
**Then (P1):** T1.9, T5.4 admin export, T6.4, T7.8, T8.1, T8.4, T8.6–T8.8, T9.3–T9.5.
**Cut first, in order (P2):** T5.7 anomaly rules → T5.5 signed checkpoints → email notifications (T8.7 mail part) → T3.7 ClamAV.
