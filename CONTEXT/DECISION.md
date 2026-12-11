# decision.md — Decision Log (VIT-IND-05 Personal Data Privacy Vault)

Architecture Decision Records derived from `PRD.md` and `ARCHITECTURE.md`, plus a review of where those documents contradict themselves or overclaim.

**Status values**
- **Accepted** — build against it.
- **Accepted + Amended** — core accepted; amendments listed are mandatory.
- **OPEN** — recommendation given, human decision required. Dependent tasks are blocked (see `tasks.md`). Agents must not implement against an OPEN ADR.

**Confidence tags** on review findings: **[Certain]** follows directly from the documents' own text or hard technical fact · **[Likely]** strong inference · **[Guessing]** filling gaps.

> **Read first.** ADR-002 is the one that matters. As specified (Option B), the platform *can* decrypt every user's vault, and the docs claim it can't. Everything else is secondary to fixing that.

---

## Summary

| ADR | Decision | Status | Blocks |
|---|---|---|---|
| 001 | Client-side envelope encryption, per-file DEK | Accepted | — |
| 002 | Key custody model (Option A vs B) | **OPEN — recommend A** | Phase 1 auth, all of Phase 2–4 |
| 003 | KEK structure (random KEK + passphrase wrapping) | **OPEN — recommend** | T2.3, T2.6 |
| 004 | Vault (HashiCorp) role and persistence | **OPEN** (follows 002) | T0.5, T1.6, T5.2 |
| 005 | Onboarding auth scope (token between OTP and login) | **OPEN — recommend** | T1.3–T1.6 |
| 006 | Metadata exposure / filename encryption | **OPEN — recommend** | T1.1, T3.2–T3.4 |
| 007 | Classification & malware-scan placement | **OPEN — recommend** | T3.3, T3.6, T3.7, T6.1 |
| 008 | Link sharing with hash-fragment key | Accepted + Amended | — |
| 009 | Permission semantics (Read/Download/Analyze) | **OPEN — recommend** | T4.1, T8.2 |
| 010 | Application-scoped grants & admin ID verification | **OPEN — recommend** | T8.2, T8.4 |
| 011 | Hash-chained audit log | Accepted + Amended (**OPEN** amendments) | T1.1, T5.x |
| 012 | Erasure / crypto-shredding / object versioning | Accepted + Amended | T3.1, T8.5 |
| 013 | Simulated federated learning | Accepted + Amended | — |
| 014 | ML model form, score scale, serialization | **OPEN — recommend** | T7.x |
| 015 | Auth stack: MFA, JWT, refresh, libraries | Accepted + Amended | T1.5, T2.1 |
| 016 | Stack & deployment (Docker Compose) | Accepted + Amended | T0.5 |
| 017 | Checksum & AEAD binding semantics | **OPEN — recommend** | T2.1, T3.2, T3.5 |
| 018 | MVP cut line | **Proposed** | planning |
| 019 | Compliance framing (DPDP) | **OPEN** (needs counsel) | T9.5 |
| 021 | Application Consent & Data Access Execution Gateway | Accepted | T8.2, T8.3 |

---

## ADR-001 — Client-side envelope encryption
**Status:** Accepted
**Decision:** Browser generates a fresh AES-256-GCM DEK per file, encrypts the file, computes SHA-256 of the ciphertext, wraps the DEK with the user's KEK, uploads `{ciphertext, wrapped_dek, iv, checksum, metadata}`. Backend stores blob in MinIO; DB stores pointer, wrapped DEK, metadata. (PRD §5.2, ARCH §5.)
**Consequences:** Server cannot classify content, scan for malware, or run analytics on plaintext (see ADR-007, ADR-009). File size ceiling is browser memory (WebCrypto AES-GCM is one-shot): 50 MB is acceptable on desktop, risky on low-end mobile. **[Likely]** Note in UX; chunked encryption is Phase 2.

---

## ADR-002 — Key custody model: Option B vs Option A
**Status:** OPEN — recommend **reject Option B, adopt Option A**

**Context.** Option B (PRD §10, ARCH §5): client derives KEK from passphrase, wraps it with Vault's transit public key, server stores the ciphertext; on every download the server calls Vault `transit/decrypt` and returns the **plaintext KEK** to the browser.

**Problems**
1. **[Certain]** The app server holds a Vault token authorised for `transit/decrypt`. It can therefore decrypt any user's KEK on demand. With the KEK plus the wrapped DEKs and blobs it already stores, it can decrypt every file. ARCH §5 says "compromise of the application server alone is insufficient; Vault must also be compromised" — false as soon as the attacker obtains the server's Vault credentials, which live on the server.
2. **[Certain]** PRD §7 states the platform is "architecturally incapable of decrypting stored blobs without invoking Vault KMS." Invoking Vault is one API call the server is already permitted to make. The claim is technically worded and practically empty. ARCH §5's own note admits the server can intercept the KEK.
3. **[Certain]** It is unnecessary. The client already re-derives the KEK from the passphrase at login (ARCH §10.1 `/login/mfa`). Nothing requires the server to ever return the KEK.
4. **[Certain]** SEC-01 only tests "database stolen, no Vault token". It never tests "app server compromised", which is the realistic case.

**Recommendation (Option A).** The server never obtains plaintext KEK/DEK. Vault is repurposed for what it is good at:
- encrypt TOTP secrets at rest;
- HMAC/sign the audit chain (ADR-011);
- optional server-side *pepper wrap* over the client-wrapped KEK blob (DB thief needs Vault even to attempt offline passphrase brute force) — the blob returned to the client is still passphrase-wrapped ciphertext;
- JWT signing secrets.
Remove the "server returns plaintext KEK" step and any endpoint that does it.

**I disagree with Option B because** it makes the headline claim false. **Instead:** Option A + ADR-003. **The risk in Option B is** first review by a security-literate evaluator, a subpoena, or a malicious insider, each of which reduces the "zero-knowledge vault" to "server-assisted custody".

**If you insist on B:** rename every claim to "server-assisted key custody", remove "zero-knowledge" wording from PRD/ARCH/UI, and add an app-server-compromise scenario to SEC-01 that shows failure.

---

## ADR-003 — KEK structure: random KEK wrapped by passphrase-derived key
**Status:** OPEN — recommend adopt

**Problem.** **[Certain]** KEK derived directly from the passphrase means every passphrase change or recovery must re-wrap every DEK (O(files)) and submit them in one atomic `POST /auth/recover-vault` (`rewrapped_deks[]`). The spec has no endpoint to bulk-fetch DEKs, body size grows with the vault, and a mid-way failure bricks the vault.

**Recommendation.**
- At onboarding the client generates a **random 256-bit KEK**.
- `PWK = HKDF(Argon2id(passphrase, salt, params), label="vault/pwk/v1")`.
- Server stores two opaque blobs: `KEK wrapped by PWK` and `KEK wrapped by Recovery Key` (both AES-256-GCM).
- Login: derive PWK → unwrap KEK. **Wrong passphrase = GCM auth failure**, giving a clean "Incorrect passphrase" without any server oracle.
- Passphrase change / recovery re-wraps **one object**. DEKs and shares untouched.
- `POST /auth/recover-vault` body becomes `{new_wrapped_kek, new_kdf_params, new_salt}`; drop `rewrapped_deks[]`.

**Consequences.** Standard design (Bitwarden/1Password-style). KEK rotation (new random KEK + re-wrap DEKs) stays possible later via `Key_Version`.

---

## ADR-004 — Vault role and persistence
**Status:** OPEN (follows ADR-002)
**Problem.** **[Certain]** Vault dev mode keeps data in memory and is lost on restart. Under Option B that destroys every user's wrapped KEK on any container restart. Under Option A it destroys the key that encrypts TOTP secrets, breaking every MFA enrollment.
**Recommendation.** Use Vault with integrated (raft) or file storage, initialised once, with a scripted unseal for dev (unseal keys in a gitignored file) and proper unseal for staging/prod. Add test SEC-13: restart the whole stack → login + MFA + audit verification still work. AppRole with least privilege: `transit/encrypt|decrypt` on the TOTP key only; `transit/hmac|sign` on the audit key only.

---

## ADR-005 — Onboarding authentication scope
**Status:** OPEN — recommend adopt
**Problem.** **[Certain]** ARCH §6 says all non-public endpoints require a Bearer token and §6.1 issues tokens only at `/login/mfa`. Yet `/wrapping-key`, `/register-kek`, `/register-recovery`, `/mfa/enroll` and `/mfa/verify` are called before any login. Also `/mfa/enroll` and `/mfa/verify` take `user_id` in the body — an IDOR by design.
**Recommendation.**
- `/verify-otp` returns a short-lived (30 min) JWT with `scope:"onboarding"`, `mfa_verified:false`.
- That token is accepted **only** by onboarding endpoints. All other endpoints require `scope:"full"` and `mfa_verified:true`.
- `user_id` always comes from the token; remove it from request bodies.
- Server-side `onboarding_complete` = KEK blob registered ∧ recovery blob registered ∧ `recovery_confirmed_at` set ∧ MFA `active`. `require_mfa_complete` dependency enforces PRD §5.1's "blocking" rule for upload and share endpoints.
- **[Certain]** The server cannot verify the user actually wrote the Recovery Key down; the checkbox is a UX gate. Record `recovery_confirmed_at` anyway and say so in §18 limitations.

---

## ADR-006 — Metadata exposure and filename encryption
**Status:** OPEN — recommend adopt
**Problem.** **[Certain]** `TBL_PERSONAL_DATA_VAULT.Original_Filename`, `Content_Type`, `Size_Bytes` and category are plaintext. Filenames leak exactly what the vault protects ("hiv_report_rahul.pdf").
**Recommendation.**
- Encrypt the filename client-side with the file's **DEK** (AES-256-GCM, own IV); store `Filename_Ciphertext`, `Filename_IV`. Share recipients get the filename for free via the re-wrapped DEK.
- File list endpoint returns wrapped DEK + IV + filename ciphertext per row; client decrypts names locally. Search-by-name is client-side.
- Keep **category, size, coarse content_type plaintext** — needed for risk scoring, quotas, UI. Document as known metadata leakage in ARCH §18.
- No filenames or other PII in audit `Resource_Accessed` (use `data_id`).

---

## ADR-007 — Classification and malware scanning placement
**Status:** OPEN — recommend adopt
**Problem.** **[Certain]** The backend only ever sees ciphertext. `python-magic` on AES-GCM output returns "data"; ClamAV cannot match signatures or parse container headers inside ciphertext. PRD §5.2 step 7, F10 and F-scan reduce to comparing client-declared MIME/filename with a user-picked category — and `C_mismatch` (15 points of the risk score) is fed by that.
**Recommendation.**
- Classify **in the browser before encryption**: magic-byte MIME sniff, filename rules, and regex + checksum detectors on text-extractable files (Aadhaar 12-digit with Verhoeff check, PAN `[A-Z]{5}[0-9]{4}[A-Z]`, IFSC, account-number patterns, ICD/medical keywords). Send only `{auto_category, confidence}`.
- Server reconciles with the user category, stores `Mismatch_Flag`. **[Certain]** A malicious client can lie about `auto_category`; acceptable, it only affects that user's own score.
- ClamAV: keep as best-effort or drop from MVP. UI must say "not a malware guarantee". Do not list malware protection as a delivered control.

---

## ADR-008 — Link-based sharing with hash-fragment key
**Status:** Accepted + Amended
**Decision:** Per ARCH §5/§6.3: temp AES-256 Share Key per link, DEKs re-wrapped under it, key in `#key=` fragment, server stores share record + re-wrapped DEKs.
**Amendments (mandatory)**
1. Recipient page reads the fragment then calls `history.replaceState` to remove it; `Referrer-Policy: no-referrer`; strict CSP; no third-party JS (invariants I5, I12). **[Certain]** An XSS on the public share origin is equivalent to key theft.
2. **[Certain]** ARCH §5 says the server stores "a SHA-256 hash of the share key" but the server never receives the key. The **client** computes `SHA-256(share_key)` and sends it at create time. Use it as an access proof (`X-Share-Proof` on `/access` and `/download`) so ciphertext and re-wrapped DEKs are served only to holders of the full link; otherwise drop the column.
3. Invalid, expired and revoked shares return an **indistinguishable 404** from the API (satisfies SEC-08). The recipient UI shows a generic "link unavailable" banner.
4. Known limit (already in §18): revocation cannot recall data already decrypted.

---

## ADR-009 — Permission semantics (Read / Download / Analyze)
**Status:** OPEN — recommend adopt
**Problem.** **[Certain]** With client-side E2E encryption, "Read" vs "Download" is not cryptographically enforceable — any client that can render a file can save it. "Analyze" has no server-side compute path because the server cannot read plaintext. ARCH §16 maps DPDP *purpose limitation* to `Permission_Type`; that overstates the control.
**Recommendation.** One cryptographic capability ("access"). Keep Read/Download as **advisory policy labels** shown to the recipient and recorded in consent history, labelled "advisory — not technically enforced" in UI and in the DPDP mapping. Remove "Analyze" from MVP.
**Risk if unchanged:** the DPDP mapping claims a control that does not exist.

---

## ADR-010 — Application-scoped grants and admin ID verification
**Status:** OPEN — recommend adopt
**Problem.** **[Certain]** (a) A registered *application* is a server, not a browser; it has no way to receive a fragment key except a human pasting the URL, and `TBL_APPLICATION_MASTER` has no public key. (b) F05 requires an admin to review an ID document, while the admin surface promises admins "cannot see plaintext data".
**Recommendation.**
- MVP: an application grant = consent record + link share the user delivers to the application contact. Phase 2: add `Public_Key` to `TBL_APPLICATION_MASTER` and wrap DEKs to it (ECDH P-256 / RSA-OAEP) so grants are pushed without a link.
- ID verification: the user creates a normal time-boxed share addressed to the reviewer; no special plaintext path for admins. Mark T8.4 P2.

---

## ADR-011 — Hash-chained audit log
**Status:** Accepted + Amended. Core (hash chain, single writer, daily verification) accepted. The following amendments are **OPEN** until confirmed.

1. **[Certain] Not tamper-evident against DB write access.** An attacker who can modify rows can recompute the whole chain. ARCH §15 says "signed" but nothing specifies signing. → Use **HMAC-SHA256** with a key held in Vault (writer only) and/or periodic **signed checkpoints** (chain head signed via Vault transit) stored outside Postgres.
2. **[Certain] Erasure breaks the chain.** `Record_Hash` covers `User_ID` and `IP`; PRD §5.5 later "anonymizes" the user reference, changing hashed content. → Store `subject_ref` (random UUID minted at registration, distinct from `User_ID`) and `ip_hash` (HMAC of IP) from day one. Erasure deletes the `subject_ref ↔ User_ID` mapping; chain rows are never edited. **[Likely]** raw IPs kept forever are personal data under DPDP.
3. **[Certain] `BIGSERIAL` leaves gaps** after rolled-back transactions, contradicting SEC-06's "strict unbroken continuity". → The single writer assigns `seq = prev.seq + 1` inside its own transaction; no DB sequence.
4. **[Certain] Ambiguous hash input.** `SHA-256(Seq + Prev + User + Action + Resource + Timestamp + IP)` without delimiters allows boundary-shifting collisions. → Canonical JSON (sorted keys, UTF-8) or length-prefixed encoding; UTC ISO-8601 microsecond timestamp.
5. **[Likely] Lost events.** Action commits, Redis crashes before the audit event is consumed → silent gap. → **Transactional outbox** in Postgres (event row written in the same transaction as the action) drained by the single writer. Redis Streams acceptable only with AOF and a documented loss window.
6. **[Certain] Insert-only enforcement.** The spec's "mark later records `integrity_suspect = true`" needs UPDATE. → Keep chain rows immutable (writer role: INSERT only); record suspect ranges in a side table `audit_integrity_flag`.

---

## ADR-012 — Erasure / crypto-shredding / object versioning
**Status:** Accepted + Amended
**Decision:** Right-to-erasure deletes DEK rows, share rows and the blob; a minimal audit stub remains (PRD §5.5, ARCH §20.3).
**Amendments**
1. **[Certain] Versioning + WORM contradict erasure.** With MinIO versioning on, `DeleteObject` only adds a delete marker; prior versions remain. With Object Lock (compliance mode) deletion is blocked entirely. → **No versioning and no WORM on the blob bucket.** Keys are write-once UUIDs; the app never overwrites. If versioning is kept, erasure must delete every version.
2. **[Certain] "Overwrite DEK with zeros" in Postgres does not scrub** MVCC dead tuples, WAL, replicas or backups. "Mathematically irrecoverable" is only true where the wrapped DEK and blob are gone everywhere. → Say "cryptographic erasure, best-effort", document a backup retention window (e.g. 30 days) after which remnants age out, and rely on the fact that ciphertext without the wrapped DEK is unreadable.
3. Full account erasure also purges: Redis sessions/tokens, TOTP secret, KEK and recovery blobs, identity docs, Vault entries, share rows. Test SEC-12 asserts no residual rows/objects.
4. Audit stub uses `subject_ref` per ADR-011.

---

## ADR-013 — Simulated federated learning
**Status:** Accepted + Amended
**Decision:** Flower, FedAvg, 3 Docker nodes, synthetic partitioned data, coordinator in Celery (PRD §5.4, ARCH §12).
**Amendments**
- **[Certain]** PRD §5.4 says the platform partitions "consented sample data"; ARCH §12 says synthetic data. **Synthetic only.** Real user data never enters FL in the MVP. The coordinator must not read node data.
- **[Certain]** Flower FedAvg exchanges model parameters, not raw gradients. Use "model updates" in code and UI.
- **[Likely]** The "gradients-only proof" must not be a self-reported flag. Derive it from transport-level instrumentation (message types, tensor shapes, byte counts, hashes) plus a captured pcap for SEC-07; nodes sit on an internal network with no route to Postgres or MinIO.
- Use **non-IID partitions** (nodes skewed to different categories) and report a **centralized-baseline accuracy** next to the FL accuracy. Without that comparison the demo shows nothing.
- Simulation banner is mandatory wherever FL appears (agent.md §10).

---

## ADR-014 — ML model form, score scale, serialization
**Status:** OPEN — recommend adopt
**Problems**
1. **[Certain]** Unit mismatch: `Risk = 0.6×Rule(0–100) + 0.4×ML` but logistic regression outputs a probability in [0,1].
2. **[Certain]** Decision trees cannot be FedAvg'd — there are no averageable parameters. ARCH §19.3 permits "logistic regression or small decision tree".
3. **[Certain]** `joblib` is pickle. Loading an artifact from MinIO is arbitrary code execution if the bucket is tampered with.
4. **[Certain]** Training labels are rule score + Gaussian noise (σ=5). The model learns to imitate the rule engine and adds no independent signal. The 60/40 blend demonstrates FL mechanics, not better risk detection.
**Recommendation**
- Linear model (Ridge/SGDRegressor) predicting `rule_score/100` from the 5 normalized features; FedAvg on `coef_` and `intercept_`, weighted by sample count.
- Artifact = JSON `{schema_version, feature_order, coef, intercept, version, sha256}`; verify checksum on load; **never** joblib.
- `ML_Score = clip(pred × 100, 0, 100)`.
- Align normalizations: rule engine caps age ratio at 1.5, ML feature caps at 1.0; share tiers vs `min(count,5)/5` — document the mapping.
- Be honest in the demo. To add real signal later, give the model features the rules ignore (share-access velocity, recipient security rating) and labels from an independent generator.

---

## ADR-015 — Auth stack
**Status:** Accepted + Amended
**Decision:** TOTP mandatory; JWT access 15 min in memory; opaque refresh 7 days rotated; KEK in memory only (ARCH §7).
**Amendments**
1. **[Likely]** `python-jose` has had security advisories and slow maintenance → use **PyJWT** (or Authlib).
2. **[Certain]** `/refresh` lists `{refresh_token}` in the body, but the token lives in an httpOnly cookie that JS cannot read. The endpoint reads the cookie. Add CSRF defense: `SameSite=Strict` plus a required custom header/double-submit token.
3. **[Certain]** KEK in JS memory means every page reload prompts for the passphrase. Accept for MVP; Phase 2: non-extractable `CryptoKey` in IndexedDB.
4. **[Likely]** `argon2-browser` is poorly maintained; evaluate `hash-wasm`. Baseline Argon2id `m=64 MiB, t=3, p=1`, tuned by benchmark (T2.2) to roughly 0.5–1 s on a mid-range phone; params stored with a version in `kdf_params`.
5. **[Likely]** Nginx "WAF headers" are not a WAF. Add ModSecurity + OWASP CRS or drop the claim.
6. Reject TOTP code reuse within the same time window; lock per account, not only per IP.

---

## ADR-016 — Stack and deployment
**Status:** Accepted + Amended
**Decision:** Stack per ARCH §2, Docker Compose per §13.
**Amendments.** 14 containers is heavy for a laptop. Use Compose profiles: `core` (postgres, redis, minio, vault, backend, frontend, nginx) and `full` (+ celery, celery-beat, clamav, fl-node-1..3, mailhog). Vault per ADR-004. `.env.example` placeholders only.

---

## ADR-017 — Checksum and AEAD binding semantics
**Status:** OPEN — recommend adopt (small)
**Problem.** **[Certain]** Upload computes SHA-256 of the **ciphertext**; ARCH §5 download step 5 says "verify checksum of decrypted content" — those values cannot match.
**Recommendation.** `checksum` = SHA-256(ciphertext). Download: verify checksum **before** decrypt; GCM tag authenticates plaintext. Delete the "checksum of decrypted content" step. Bind context with AES-GCM AAD: wrapped DEK uses AAD = `data_id ‖ key_version`; file ciphertext uses AAD = `data_id`. Stops a hostile server swapping wrapped DEKs/blobs between files. 96-bit random IV for every encryption.

---

## ADR-018 — MVP cut line
**Status:** Proposed
**Observation.** **[Likely]** The "MVP" is ~55 endpoints, 14 containers, and three hard subsystems (E2E crypto vault, FL pipeline, tamper-evident audit) plus admin. **[Guessing]** ~10–14 weeks for one experienced full-stack developer; ~6–8 weeks if the cut line below is applied.
**Recommendation.** Ship in vertical slices. Demo-critical path = Phases 0–4, audit core (T5.1–T5.4, T5.6), rule engine + risk UI (Phase 6), minimal FL (T7.1–T7.6), security tests (Phase 9). **Cut first, in order:** F07 anomaly rules (T5.7) → admin ID verification (T8.4) → checkpoint anchoring (T5.5) → email notifications → application grants (T8.2, links cover the demo) → admin user management beyond suspend/activate.

---

## ADR-019 — Compliance framing (DPDP)
**Status:** OPEN — needs counsel
**Notes.** **[Likely]** The DPDP Act 2023 is supplemented by subordinate Rules; ARCH §16 maps only the Act. Verify breach-notification duties, consent-manager provisions and timelines against the Rules. **[Likely]** The Act does not impose blanket data localization; hosting in India is a conservative choice, not a stated requirement — label it as such. Whether the platform is a Data Fiduciary, a Processor, or something needing Consent Manager registration is a legal question this repo cannot answer. Keep the ARCH §16 disclaimer verbatim in README. Task T9.5.

---

## ADR-021 — Application Consent & Data Access Execution Gateway
**Status:** Accepted
**Decision:** Implement an end-to-end data delivery execution pipeline for registered applications (ARCH §6.4, §23).
1. **Request:** Application submits `POST /api/v1/consent/requests` with requested data categories/items, duration, and purpose.
2. **Grant:** User reviews on `/consent`; client unwraps DEKs locally and re-wraps with application-specific grant key ($K_{\text{grant}}$) via `POST /api/v1/consent/grants`.
3. **App Access:** Application authenticates with API key + grant ID via `POST /api/v1/consent/app/token` $\rightarrow$ retrieves permitted encrypted blobs and re-wrapped DEKs via `GET /api/v1/consent/app/data/{data_id}`.
4. **Instant Revocation:** User calls `DELETE /api/v1/consent/grants/{id}` $\rightarrow$ immediately marks consent revoked and destroys grant token; subsequent app requests return `403 FORBIDDEN`.

---

## ADR-022 — Requested account and consent-based FL completion

**Status:** Accepted for the local demonstration; explicitly requested in chat on 11 December 2026.

**Decision:** Consenting, signed-in vault users automatically join an active live
Head session through one-use account-bound tickets. First participation starts a
round; successful file actions trigger subsequent rounds. Withdrawal disconnects
the participant. This extends the teaching simulation with the user's own metadata
rows alongside synthetic base rows; it does not claim real organisation federation.
One participant is allowed for the protocol demonstration, with an explicit UI limit;
multi-party FedAvg still requires multiple connected participants. Head controls and
raw logs remain admin-only. This request supersedes the older synthetic-only scope
for this specific opt-in vault-node flow.

TOTP signup renders a local QR with a manual-secret fallback. SMTP replaces API OTP
disclosure; MailHog captures local verification/reset messages. MFA-enabled password
reset requires an emailed OTP plus one unused MFA backup code. A logged-in password
change requires the current password. Both operations invalidate prior sessions.
Backup codes and the separate vault Recovery Key retain distinct responsibilities.

Transfer logs include exact canonical body strings alongside entries. Verifiers
compare parsed fields and recompute hashes from those bytes, preserving Python float
spelling across browser JSON parsing/downloads. The chain algorithm remains unchanged.

**Evidence and limits:** `docs/FINALISATION_RUNBOOK.md` and
`docs/plans/2026-12-11-finalisation.md`. No deployment, commit or document-template
rewrite was requested for this implementation.

## Spec gaps (patch ARCHITECTURE/PRD or resolve via ADR)

| ID | Gap | Resolution |
|---|---|---|
| G-01 | No token between `/verify-otp` and login, yet onboarding endpoints require Bearer | ADR-005 |
| G-02 | `/mfa/enroll`, `/mfa/verify` take `user_id` in body (IDOR) | ADR-005 |
| G-03 | `/refresh` takes token in body; token is an httpOnly cookie | ADR-015 |
| G-04 | Settings uses `PATCH /auth/me`; not in API spec | Add endpoint (T1.x) |
| G-05 | Recovery says "fetch all DEKs"; no bulk-DEK endpoint | Moot under ADR-003 |
| G-06 | Download flow needs a "return plaintext KEK" endpoint that is not specified | Moot under ADR-002 (A) |
| G-07 | Missing: account-erasure endpoint, identity-document upload, login-password reset | Add (T8.5, T8.4, T1.x) |
| G-08 | Recovery-key confirmation is client-only; server cannot enforce "blocking" | ADR-005 (`recovery_confirmed_at`) |
| G-09 | `score_risk` triggers only after classification; share create/revoke/expiry also change the score | Add triggers (T6.2) |
| G-10 | Checksum verified on "decrypted content" vs computed on ciphertext | ADR-017 |
| G-11 | Server "stores hash of share key" but never receives the key | ADR-008 |
| G-12 | F07 anomaly detection has no rules or design | T5.7 defines v1 rules; P2 |
| G-13 | PRD G2 mentions "immediately server-side-per-user" encryption; ARCH is client-only | Remove from PRD |
| G-14 | PRD §5.4 "consented sample data" vs ARCH synthetic data | ADR-013: synthetic only |
| G-15 | "Analyze" permission exists in consent UI, not in shares; unenforceable | ADR-009 |
| G-16 | ClamAV runs on ciphertext | ADR-007 |
| G-17 | "Decision tree" cannot be FedAvg'd | ADR-014 |
| G-18 | `BIGSERIAL` gaps vs "strict unbroken continuity" | ADR-011 |
| G-19 | Audit hash concatenation ambiguous | ADR-011 |
| G-20 | Vault dev mode is in-memory | ADR-004 |
| G-21 | §15 says audit log "signed"; no signing defined | ADR-011 |
| G-22 | Admin must view ID doc but cannot see plaintext | ADR-010 |
| G-23 | Enum values for `Data_Status`, `Identity_Status`, `Consent_Status` undefined | Define in T1.1 |
| G-24 | No backup/restore design; no threat model document | T0.4, T9.3 |
| G-25 | Security tests miss IDOR, JWT abuse, XSS/CSP, erasure completeness, Vault restart, expiry-without-cron | T9.2 adds SEC-09…SEC-15 |
