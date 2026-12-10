# PRD — Personal Data Privacy Vault (VIT-IND-05)
**Cyber-Defense: Personal Data Privacy Vault using Privacy-Preserving AI & Encryption**

Status: Draft v1 · Scope: MVP intended for real build/demo · Compliance baseline: India DPDP Act 2023

---

## 1. Problem Statement

Users hand sensitive personal data (identity, financial, medical, location, communication) to dozens of apps with no control over storage, sharing, or reuse — including reuse in AI model training. The original project brief names this correctly but leaves the actual product underspecified: no ingestion flow, no defined key-ownership model, no onboarding, and a database design that contradicts itself on where files physically live (`Encrypted_Data BLOB` and `Storage_Location` fields coexist in the same table). This PRD resolves those gaps into a buildable MVP.

## 2. Goals

- G1: User can register, verify identity, and set up a client-side encrypted vault protected by a user-derived key that the database never stores in plaintext.
- G2: User can upload files/data, have them classified, encrypted client-side via envelope encryption (AES-256-GCM), and securely stored in object storage.
- G3: User can grant, manage, and revoke time-boxed, item-scoped access to specific data categories for registered applications through an automated consent execution gateway.
- G4: User can generate Zero-Knowledge attribute proofs (e.g., proving Age ≥ 18 without revealing Date of Birth or identity document details) for requesting applications.
- G5: Platform can run a **simulated** federated learning round across partitioned data without centralizing raw data, demonstrating "intelligence moves, data doesn't".
- G6: Every access, share, and admin action is captured in a tamper-evident audit trail.
- G7: MFA (TOTP) is mandatory before any data is stored or shared.

## 3. Non-Goals (MVP)

- NG1: Production blockchain ledger (Ethereum/Hyperledger). Deferred to Phase 2 — MVP uses a verifiable SHA-256 hash-chained local ledger.
- NG2: Full multi-circuit general SNARK proving system. MVP implements a concrete, demonstrable Zero-Knowledge attribute assertion protocol (range/commitment proof for age and eligibility claims) without requiring heavy zk-SNARK setup.
- NG3: Real multi-organization federated learning network (hospitals, banks as live nodes). MVP simulates nodes using partitioned sample data in isolated containers.
- NG4: Full automated KYC/government ID integration. MVP supports manual verification and ZK attribute assertions.

## 4. Target Users

| Persona | Need |
|---|---|
| Individual user (Citizen) | Store personal docs safely, control app access, generate ZK proofs, understand risk |
| Organization (Bank, Hospital, Govt dept) | Request scoped access / ZK claim verification from user, participate in federated model training without seeing raw records |
| Platform admin/security team | Monitor risk, deploy FL models, respond to alerts, run audits |

## 5. Core User Flows

### 5.1 Onboarding & Key Setup (Client-Side Encrypted Vault)
1. Register with email/mobile → OTP verification.
2. Set a master passphrase (client-side) — this derives the user's Key Encryption Key (KEK) locally via Argon2id (WASM); the passphrase itself is never transmitted or stored.
3. Client fetches Vault's transit public key (RSA-OAEP) and wraps the KEK before transmitting it. Server stores only the wrapped KEK ciphertext (`wrapped_kek_ciphertext`) in PostgreSQL. The database never stores or requires the plaintext KEK.
4. Client generates a random 256-bit **Recovery Key**, wraps a backup copy of the KEK with it (AES-256-GCM), and uploads the recovery-wrapped ciphertext. The Recovery Key is displayed once as a base58 string for the user to write down and is never stored anywhere on the platform.
5. Enroll MFA: scan QR into Google Authenticator (or any RFC 6238 TOTP app) → confirm one code → receive 10 one-time backup codes (shown once, hashed at rest).
6. Land on vault dashboard.

**Requirement:** steps 2–5 are mandatory and blocking. No data can be ingested until MFA is enrolled and recovery key is confirmed.

### 5.2 Data Ingestion & Envelope Encryption
1. User selects a file to upload.
2. Client-side validation checks file size (≤50MB for MVP) and MIME type.
3. Browser generates a fresh per-file Data Encryption Key (DEK) via WebCrypto (AES-256-GCM), encrypts the file locally in the browser, and computes a SHA-256 checksum of the ciphertext.
4. Browser wraps the DEK with the user's KEK (AES-256-GCM).
5. Browser uploads `{encrypted_blob, wrapped_dek, iv, checksum, metadata}` to the backend.
6. Backend receives ciphertext, stores the encrypted blob in MinIO object storage, and writes metadata + wrapped DEK to PostgreSQL.
7. System runs automated classification and risk scoring on metadata/MIME, flagging mismatches for user review. Plaintext file content never touches the backend during ingestion.

### 5.3 Link-Based Item Sharing
1. User selects specific files (item-level) from their vault to share.
2. User selects recipient name/email, permission type (Read/Download), and expiry duration.
3. Client browser generates a fresh temporary AES-256 **Share Key**, unwraps selected files' DEKs with the user's KEK, and re-wraps each DEK with the Share Key.
4. Client sends re-wrapped DEKs and expiry parameters to the backend.
5. Backend creates a share record (`TBL_FILE_SHARE`) and returns a `share_id`.
6. Client formats the share URL with the Share Key in the hash fragment: `https://.../share/{share_id}#key={base58_share_key}`. The share key remains purely client-side and is never sent across the network to the backend.
7. Recipient opens link, downloads encrypted blobs + re-wrapped DEKs, and the recipient's browser decrypts them client-side using the hash-fragment key.
8. User can revoke the share at any time (`DELETE /shares/{share_id}`), instantly invalidating the link and blocking future downloads.

### 5.4 Consent & Application Data Access Execution
1. **Request Initiation:** A registered application (e.g., Banking or Healthcare app) submits an access request via API (`POST /api/v1/consent/requests`) specifying requested data categories/items, purpose, requested permission (`Read` or `Download`), and expiration.
2. **User Authorization:** User views pending requests on `/consent`, selects specific vault items to grant, and approves.
3. **Key Provisioning:** Client browser unwraps selected DEKs with user KEK, re-wraps DEKs with an application-specific grant key, and submits the grant (`POST /api/v1/consent/grants`). Server issues a time-bounded `grant_token`.
4. **Application Data Retrieval:** 
   - Application sends `GET /api/v1/consent/app/data/{data_id}` with `Authorization: Bearer <grant_token>`.
   - Backend verifies active consent record (checks expiry, status, item scope in `TBL_DATA_ACCESS_CONSENT`).
   - If valid, returns encrypted blob and re-wrapped DEK. Application decrypts using grant key.
5. **Revocation:** User revokes consent (`DELETE /api/v1/consent/grants/{grant_id}`). Backend immediately marks consent revoked and destroys grant tokens. Subsequent application access attempts receive `403 FORBIDDEN`.

### 5.5 Zero-Knowledge Attribute Verification Flow
1. **Verification Request:** Application requests verification of a claim (e.g., "Prove Age ≥ 18" or "Prove Income Bracket ≥ Threshold") via `POST /api/v1/zk/verify-request`.
2. **ZK Proof Generation:** 
   - User client/prover evaluates the vault item (e.g. Identity Document / Date of Birth).
   - Prover computes a cryptographic commitment and range proof: $\pi = \text{ZK-Proof}(\text{DOB} \le \text{Today} - 18\text{y})$.
   - The private witness (the user's exact DOB or raw document) remains client-side.
3. **Proof Verification:** Platform ZK verifier checks the mathematical validity of $\pi$ against the public condition without learning the DOB.
4. **Assertion Issuance:** Server generates a signed, time-limited assertion token: `{ user_id, claim: "AGE_GE_18", verified: true, assertion_id, expires_at }`.
5. **Consumption:** Application receives the assertion confirming the condition is met. No raw identity numbers or birthdates are transmitted.

### 5.6 Federated Learning (MVP-scoped)
1. Admin defines a training task (e.g., privacy-risk classifier) and target data category.
2. Platform partitions available consented sample data across 2–3 simulated nodes (isolated Docker containers).
3. Each node trains locally; only model weight updates and gradient deltas are sent to the central coordinator (FedAvg).
4. Coordinator aggregates weights and updates the global model; accuracy/version logged.
5. No raw user data leaves its originating node container at any point — this property is visibly demonstrated via network transfer logs showing gradients-only traffic.

### 5.7 Revocation & Deletion (DPDP Right to Erasure)
- User can request full erasure ("right to erasure" under DPDP 2023).
- System executes **Crypto-Shredding**: immediately deletes and zeroes the DEK in PostgreSQL and deletes all associated share records. Without the DEK, existing storage blobs are permanently unrecoverable.
- MinIO object blob is asynchronously purged.
- An immutable, minimal audit stub (timestamp, action, anonymized user reference) is retained in the hash chain for statutory compliance.

## 6. Functional Requirements

| ID | Requirement |
|---|---|
| F01 | Client-side encrypted personal data vault (MinIO object storage + metadata DB, envelope encryption) |
| F02 | User-controlled, time-boxed, revocable consent and application data access execution gateway |
| F03 | Automated privacy risk scoring per stored item: deterministic rule engine (baseline) + ML classifier trained via federated learning (dual-mode scoring when FL model deployed) |
| F04 | Simulated federated learning pipeline (container-isolated nodes, gradients-only transfer) |
| F05 | Zero-Knowledge Attribute Claim Verification (cryptographic proof of Age/Eligibility without revealing raw DOB or documents) |
| F06 | Tamper-evident, hash-chained audit log with dedicated single-writer sequential queue |
| F07 | Data leakage / anomalous-access alerts |
| F08 | Mandatory TOTP-based MFA enrollment and login |
| F09 | Onboarding flow with client-side key derivation (Argon2id WASM) and one-time Recovery Key |
| F10 | Automated + manual file classification with mismatch detection |
| F11 | Link-based item-level sharing with client-side hash fragment keys and instant revocation |
| F12 | Right-to-erasure workflow with crypto-shredding (DPDP compliance) |

## 7. Non-Functional Requirements

- **Security:** Client-side envelope encryption ensures the platform database never holds plaintext KEKs or unencrypted file bytes. Plaintext KEKs are unwrapped only in-memory via Vault transit engine upon authorized client request.
- **Compliance:** Baseline technical alignment with India's DPDP Act 2023 (consent gating, purpose limitation, right to erasure, breach alerting).
- **Availability:** Target 99.5% for MVP demonstration.
- **Auditability:** Every sensitive action sequentially hash-chained via SHA-256 with verifiable mathematical integrity.
- **Performance:** Client-side encryption and upload round trip under 3s for files ≤10MB on modern broadband.

## 8. Success Metrics

| Outcome | KPI |
|---|---|
| Reduced data leakage | # of blocked unauthorized access attempts |
| Real consent control | % of shares actively revoked vs expired |
| ZK verification privacy | % of identity verifications completed without transmitting raw documents |
| FL demo credibility | Model accuracy achieved with verifiable zero raw data network transfer |
| Security posture | # of critical findings in pre-launch pen test (target: 0 open at launch) |
| Compliance readiness | DPDP technical control checklist completion % |

## 9. Phase 2 (explicitly out of MVP scope)

- Full blockchain audit ledger (Hyperledger/Ethereum) replacing the hash-chained log
- Generalized multi-statement zk-SNARK circuits with recursive proof aggregation
- Live multi-organization federated learning network with real external nodes
- Full automated KYC/government ID verification integration
- Structured data source connectors / import (API integrations, schema mapping, sync)
- Hardware security key (FIDO2) support as MFA alternative to TOTP

## 10. Architectural Decisions & Risk Mitigations

- **Client-Side Encrypted Vault with Server-Assisted Envelope Encryption:** Client derives KEK via Argon2id WASM, wraps it with Vault's transit public key before transmission. Server stores ciphertext and cannot decrypt without Vault transit token. Server forwards KEK to client over TLS upon authorized download requests. The database is architecturally incapable of exposing plaintext data.
- **Zero-Knowledge Attribute Assertions:** To satisfy the ZK verification requirement without prohibitive circuit complexity, MVP implements a cryptographic range/commitment proof for attribute assertions (e.g. Age ≥ 18). Prover evaluates DOB locally; verifier checks mathematical proof and delivers a signed boolean assertion to the application, eliminating raw document transmission.
- **Consent Execution Pipeline:** Bridges the gap between database consent records and data delivery. Applications authenticate with scoped grant tokens, which are verified at request time by the consent engine before releasing re-wrapped encrypted blobs. Revocation terminates access instantly.
- **Vault Recovery Mechanism:** Random 256-bit Recovery Key generated client-side at onboarding, wraps KEK backup stored on server. Recovery key displayed once as base58 string. Enables complete vault passphrase reset without server backdoor.
- **Privacy Risk AI — Dual Mode:** Risk scoring uses a deterministic rule engine as the baseline. When an FL-trained classifier is deployed by admin, scoring switches to dual mode: rule score + ML score combined (60/40 weighted). The ML model is trained on synthetic data via FedAvg across simulated nodes, producing the project's concrete "Privacy-Preserving AI" demonstration.
