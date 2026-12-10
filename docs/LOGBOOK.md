# STUDENT PROJECT LOG BOOK

**Department:** CSE (AI & ML)

**Academic Year:** 2026–27

**Semester:** [Semester]

**Year, Class and Division:** [SY / TY] / [Division]

**Subject:** Engineering Design and Innovation (EDI) / Engineering Research and Innovation (ERI)

**Project Title:** Personal Data Privacy Vault — A Client-Side Encrypted Vault with Privacy-Preserving AI

**Project Area:** Cyber Security and Privacy-Preserving Artificial Intelligence

## Group Members Details

| **Sr. No.** | **Roll No.** | **G.R.No.** | **Name of Student** | **Contact No.** | **Email ID** |
| --- | --- | --- | --- | --- | --- |
| 1 | [Roll No.] | [G.R. No.] | [Name] | [Contact] | [Email] |
| 2 | [Roll No.] | [G.R. No.] | [Name] | [Contact] | [Email] |
| 3 | [Roll No.] | [G.R. No.] | [Name] | [Contact] | [Email] |
| 4 | [Roll No.] | [G.R. No.] | [Name] | [Contact] | [Email] |

**Guide Name:** Prof. [Name]

**Industry Mentor Name:** Not applicable

**Industry Name:** Not applicable

**Start Date:** [DD/MM/2026]

**Expected Completion Date:** [DD/MM/2026]

**Project Status:** Completed

# WEEKLY PLANNING SHEET

Academic Year: 2026–27 Group ID: [Group ID] Project Title: Personal Data Privacy Vault

| **Week No.** | **Activity Planned** | **Activity Completed Status** | **Student Signature** | **Guide Signature** |
| --- | --- | --- | --- | --- |
| Week 1 | Study the problem, the DPDP Act and existing vault products. Write the problem statement. | Completed |  |  |
| Week 2 | Write the PRD, user flows and scope. Fix the MVP cut line. | Completed |  |  |
| Week 3 | Design the architecture, key hierarchy and threat model. Record ADRs. | Completed |  |  |
| Week 4 | Set up the repository, FastAPI app and React app. Add health check and envelope. | Completed |  |  |
| Week 5 | Build registration, OTP, onboarding token and login flow. | Completed |  |  |
| Week 6 | Build the client crypto library and the six-step key ceremony. | Completed |  |  |
| Week 7 | Build encrypted upload, classification, file list and download. | Completed |  |  |
| Week 8 | Build link sharing, recipient page and revocation. | Completed |  |  |
| Week 9 | Build the risk rule engine, consent gateway and audit chain. | Completed |  |  |
| Week 10 | Build the synthetic data generator, linear model and Federated Averaging. | Completed |  |  |
| Week 11 | Build the admin console, FL lab, mobile layout and test suite. | Completed |  |  |
| Week 12 | Run the final test pass, demo rehearsal and report work. | Completed |  |  |

Guide Name and Signature: ______________________________

# WEEKLY PROJECT LOG

## Week 1

| **Week No.** | Week 1 | **Date of Guide Meeting** | [Date] | **Mode** | In person |
| --- | --- | --- | --- | --- | --- |
| **Group ID** | [Group ID] | **Present (Roll No.)** | [Roll Nos.] |  |  |

| **A. Work Planned (for this week)** |
| --- |
| 1. Study the project brief and the DPDP Act 2023. |
| 2. Review existing cloud storage and password manager security models. |
| 3. Write the first problem statement. |

| **B. Work Completed** |
| --- |
| 1. Read the Act and noted consent, purpose and erasure duties. |
| 2. Compared provider-held keys with client-held keys. |
| 3. Wrote a one-page problem statement and three user personas. |

| **C. Guide's Observations / Suggestions** |
| --- |
| Focus on one clear promise. Do not claim "zero-knowledge" until the key model proves it. |

| **D. Problem identified** | The first draft claimed the server cannot read data, but the design returned a plaintext key to the browser. |
| --- | --- |
| **Root cause** | The key custody model was copied from a server-assisted design. |
| **Solution / Action required / taken** | Rejected server-assisted custody. Chose a client-wrapped random KEK, so the server never receives a plaintext key. |

| **E. Plan for the next week** |
| --- |
| Write the PRD, user flows and MVP scope. |

## Week 2

| **Week No.** | Week 2 | **Date of Guide Meeting** | [Date] | **Mode** | Online |
| --- | --- | --- | --- | --- | --- |
| **Group ID** | [Group ID] | **Present (Roll No.)** | [Roll Nos.] |  |  |

| **A. Work Planned (for this week)** |
| --- |
| 1. Write the product requirements document. |
| 2. Define the onboarding, upload, share and consent flows. |
| 3. Set the MVP cut line. |

| **B. Work Completed** |
| --- |
| 1. Wrote goals G1 to G7 and the non-goals. |
| 2. Drew five user flows with inputs and outputs. |
| 3. Marked sharing, audit and FL as demo-critical; marked ClamAV and signed checkpoints as cut-first. |

| **C. Guide's Observations / Suggestions** |
| --- |
| Keep the first release small. A working encrypted vault is better than five half-built features. |

| **D. Problem identified** | The scope grew to include a blockchain ledger and full zk-SNARK circuits. |
| --- | --- |
| **Root cause** | The brief listed advanced ideas without a size limit. |
| **Solution / Action required / taken** | Replaced the blockchain with a hash-chained audit log. Limited the proof feature to a planned module. |

| **E. Plan for the next week** |
| --- |
| Design the architecture, key hierarchy and threat model. |

## Week 3

| **Week No.** | Week 3 | **Date of Guide Meeting** | [Date] | **Mode** | In person |
| --- | --- | --- | --- | --- | --- |
| **Group ID** | [Group ID] | **Present (Roll No.)** | [Roll Nos.] |  |  |

| **A. Work Planned (for this week)** |
| --- |
| 1. Design the system architecture and trust boundaries. |
| 2. Write the key hierarchy and the threat model. |
| 3. Record the main architecture decisions. |

| **B. Work Completed** |
| --- |
| 1. Drew the browser, API, data layer and FL node diagram. |
| 2. Wrote the four-level key hierarchy: passphrase key, KEK, DEK, Recovery Key. |
| 3. Wrote a "who can decrypt what" table for eight attackers. |
| 4. Recorded 21 architecture decisions. |

| **C. Guide's Observations / Suggestions** |
| --- |
| Add a test for each threat row. A table without a test is only a claim. |

| **D. Problem identified** | The specification said "gradients" and "weight deltas" for the same message. |
| --- | --- |
| **Root cause** | Three documents described the FL design at different times. |
| **Solution / Action required / taken** | Fixed the wording to "model parameters". The FL design now uses parameter averaging only. |

| **E. Plan for the next week** |
| --- |
| Set up the repository and the base application. |

## Week 4

| **Week No.** | Week 4 | **Date of Guide Meeting** | [Date] | **Mode** | Online |
| --- | --- | --- | --- | --- | --- |
| **Group ID** | [Group ID] | **Present (Roll No.)** | [Roll Nos.] |  |  |

| **A. Work Planned (for this week)** |
| --- |
| 1. Create the project repository and folder layout. |
| 2. Build the FastAPI base app with a health check. |
| 3. Build the React base app and the design tokens. |

| **B. Work Completed** |
| --- |
| 1. Repository created with backend, frontend and infrastructure folders. |
| 2. API returns a fixed envelope and handles errors in one place. |
| 3. React app runs with routing, shell and a dark theme. |
| 4. Logging middleware records method, path, status and time only. |

| **C. Guide's Observations / Suggestions** |
| --- |
| Make the error format stable now. Every later module will depend on it. |

| **D. Problem identified** | Request bodies appeared in the development log during an auth test. |
| --- | --- |
| **Root cause** | The default logger printed the full request. |
| **Solution / Action required / taken** | Added structural redaction for auth and vault routes. A test checks that a fake secret never appears in the log. |

| **E. Plan for the next week** |
| --- |
| Build registration, OTP, onboarding token and login. |

## Week 5

| **Week No.** | Week 5 | **Date of Guide Meeting** | [Date] | **Mode** | In person |
| --- | --- | --- | --- | --- | --- |
| **Group ID** | [Group ID] | **Present (Roll No.)** | [Roll Nos.] |  |  |

| **A. Work Planned (for this week)** |
| --- |
| 1. Build register and email OTP. |
| 2. Add the onboarding-scope token. |
| 3. Build two-step login with TOTP and backup codes. |

| **B. Work Completed** |
| --- |
| 1. Register, verify and resume for an abandoned signup. |
| 2. OTP has a 10-minute life, five attempts and a 15-minute lock. |
| 3. Login uses password, then TOTP or a backup code. |
| 4. Access token lasts 15 minutes; refresh token is an httpOnly cookie. |
| 5. Logout blacklists the token id. |

| **C. Guide's Observations / Suggestions** |
| --- |
| Test the failure path. Most demos show only the happy path. |

| **D. Problem identified** | The fifth normal TOTP login locked the account. |
| --- | --- |
| **Root cause** | The attempt counter was increased but cleared only on the OTP path. |
| **Solution / Action required / taken** | Clear the counter on every success. A regression test runs seven logins in a row. |

| **E. Plan for the next week** |
| --- |
| Build the client crypto library and the key ceremony. |

## Week 6

| **Week No.** | Week 6 | **Date of Guide Meeting** | [Date] | **Mode** | Online |
| --- | --- | --- | --- | --- | --- |
| **Group ID** | [Group ID] | **Present (Roll No.)** | [Roll Nos.] |  |  |

| **A. Work Planned (for this week)** |
| --- |
| 1. Build the crypto library: Argon2id, HKDF, AES-GCM, SHA-256 and base58. |
| 2. Build the key hierarchy and memory-only key holder. |
| 3. Build the six-step onboarding ceremony. |

| **B. Work Completed** |
| --- |
| 1. Crypto library with typed errors and known-answer tests. |
| 2. Random KEK wrapped by the passphrase key and by the Recovery Key. |
| 3. Recovery Key shown once as base58check with a forced confirmation. |
| 4. TOTP QR, backup codes and one-time secrets overlay. |
| 5. Keys live in module memory only; reload locks the vault. |

| **C. Guide's Observations / Suggestions** |
| --- |
| Measure Argon2id on a phone. A desktop timing is not enough. |

| **D. Problem identified** | Recovery Key login always failed after a passphrase re-wrap. |
| --- | --- |
| **Root cause** | The IV was counted twice when the server sent a separate IV field. |
| **Solution / Action required / taken** | Strip the embedded IV when a separate IV is present. Both blob shapes are tested. |

| **E. Plan for the next week** |
| --- |
| Build encrypted upload, classification and download. |

## Week 7

| **Week No.** | Week 7 | **Date of Guide Meeting** | [Date] | **Mode** | In person |
| --- | --- | --- | --- | --- | --- |
| **Group ID** | [Group ID] | **Present (Roll No.)** | [Roll Nos.] |  |  |

| **A. Work Planned (for this week)** |
| --- |
| 1. Build the browser classifier. |
| 2. Build the encrypted upload pipeline. |
| 3. Build the file list, detail and download. |

| **B. Work Completed** |
| --- |
| 1. Classifier reads magic bytes, filename rules and Aadhaar, PAN and IFSC patterns. |
| 2. Upload encrypts locally, checks the checksum and sends ciphertext. |
| 3. Server verifies the checksum and writes the blob before metadata. |
| 4. Files page decrypts names in the browser and filters by category. |
| 5. Download verifies the checksum before decryption. |

| **C. Guide's Observations / Suggestions** |
| --- |
| Prove the wire is ciphertext. Do not only say it. |

| **D. Problem identified** | Every download failed GCM authentication. |
| --- | --- |
| **Root cause** | The server replaced the client file id, so the associated data did not match. |
| **Solution / Action required / taken** | The server now adopts the client id and rejects duplicates. Added a full upload-list-download test and a wire scan for plaintext. |

| **E. Plan for the next week** |
| --- |
| Build link sharing and revocation. |

## Week 8

| **Week No.** | Week 8 | **Date of Guide Meeting** | [Date] | **Mode** | Online |
| --- | --- | --- | --- | --- | --- |
| **Group ID** | [Group ID] | **Present (Roll No.)** | [Roll Nos.] |  |  |

| **A. Work Planned (for this week)** |
| --- |
| 1. Build share creation with a fresh Share Key. |
| 2. Build the recipient page. |
| 3. Add expiry and immediate revocation. |

| **B. Work Completed** |
| --- |
| 1. Share Key is generated in the browser and stays in the URL fragment. |
| 2. Selected DEKs are re-wrapped under the Share Key. |
| 3. Recipient page reads the fragment, strips it and decrypts locally. |
| 4. Revocation is checked in the query on every request. |
| 5. Share management page lists active links and revokes them. |

| **C. Guide's Observations / Suggestions** |
| --- |
| State clearly that revocation cannot recall a file that was already downloaded. |

| **D. Problem identified** | The join link put a secret code in the URL path. |
| --- | --- |
| **Root cause** | The first design copied a common demo pattern. |
| **Solution / Action required / taken** | Moved secrets out of URLs. The page asks for the code, and the QR encodes only the page address. |

| **E. Plan for the next week** |
| --- |
| Build the risk engine, consent gateway and audit chain. |

## Week 9

| **Week No.** | Week 9 | **Date of Guide Meeting** | [Date] | **Mode** | In person |
| --- | --- | --- | --- | --- | --- |
| **Group ID** | [Group ID] | **Present (Roll No.)** | [Roll Nos.] |  |  |

| **A. Work Planned (for this week)** |
| --- |
| 1. Build the risk rule engine and the risk page. |
| 2. Build the application consent gateway. |
| 3. Build the hash-chained audit trail. |

| **B. Work Completed** |
| --- |
| 1. Risk score uses five factors with a cap at 100 and boundary tests. |
| 2. Consent request, approval, grant token and revocation work end to end. |
| 3. Audit events use a transactional outbox and one writer. |
| 4. Each audit row stores the previous HMAC and its own HMAC. |
| 5. A verifier reports the first broken sequence. |

| **C. Guide's Observations / Suggestions** |
| --- |
| A hash chain in the same database is not enough. Keep the HMAC key outside the database. |

| **D. Problem identified** | Two concurrent audit writers produced a duplicate sequence number. |
| --- | --- |
| **Root cause** | The sequence came from a database counter, not from the previous row. |
| **Solution / Action required / taken** | Added an advisory lock and a single writer. A test runs 100 concurrent actions and checks for a contiguous chain. |

| **E. Plan for the next week** |
| --- |
| Build the synthetic data generator and federated learning model. |

## Week 10

| **Week No.** | Week 10 | **Date of Guide Meeting** | [Date] | **Mode** | Online |
| --- | --- | --- | --- | --- | --- |
| **Group ID** | [Group ID] | **Present (Roll No.)** | [Roll Nos.] |  |  |

| **A. Work Planned (for this week)** |
| --- |
| 1. Write a deterministic synthetic data generator. |
| 2. Build the linear model and Federated Averaging. |
| 3. Compare federated, local-only and pooled models. |

| **B. Work Completed** |
| --- |
| 1. Three non-IID partitions with 500 rows each. |
| 2. Sample-weighted FedAvg with a strict JSON message format. |
| 3. Local-only and closed-form baselines on the same held-out set. |
| 4. 15 rounds, seed 42. Federated MAE 0.889, local-only 1.223, ceiling 0.854. |
| 5. Update frame is 158 bytes against a 2048-byte cap. |

| **C. Guide's Observations / Suggestions** |
| --- |
| Say clearly that the model imitates the rule. Do not present the result as better detection. |

| **D. Problem identified** | The feature caps the age ratio at 1.0, but the rule caps it at 1.5. |
| --- | --- |
| **Root cause** | The feature and the label were written from different sections of the design. |
| **Solution / Action required / taken** | Recorded the mismatch as a known defect. A test measures the gap. The planned fix is to use 1.5 in the feature. |

| **E. Plan for the next week** |
| --- |
| Build the admin console, FL lab, mobile layout and full test suite. |

## Week 11

| **Week No.** | Week 11 | **Date of Guide Meeting** | [Date] | **Mode** | In person |
| --- | --- | --- | --- | --- | --- |
| **Group ID** | [Group ID] | **Present (Roll Nos.)** | [Roll Nos.] |  |  |

| **A. Work Planned (for this week)** |
| --- |
| 1. Build the admin console and the FL lab. |
| 2. Add the mobile layout. |
| 3. Run the full test suite and fix failures. |

| **B. Work Completed** |
| --- |
| 1. Admin overview, users, alerts, audit and application registry. |
| 2. FL lab with three curves, topology, node cards, wire inspector and privacy ledger. |
| 3. Per-device weights are visible on the head console only. |
| 4. Phone layout with bottom tabs and a mobile node page. |
| 5. 76 backend tests and about 80 frontend tests pass. |

| **C. Guide's Observations / Suggestions** |
| --- |
| The demo must show the privacy property, not only the accuracy chart. |

| **D. Problem identified** | The spectator page received every node's weights. |
| --- | --- |
| **Root cause** | The viewer stream had one payload shape for all roles. |
| **Solution / Action required / taken** | Moved the projection to the server. Admin gets weights, a node gets its own receipt, the public gets round aggregates. Tests check the wire payload. |

| **E. Plan for the next week** |
| --- |
| Final test pass, demo rehearsal and report. |

## Week 12

| **Week No.** | Week 12 | **Date of Guide Meeting** | [Date] | **Mode** | In person |
| --- | --- | --- | --- | --- | --- |
| **Group ID** | [Group ID] | **Present (Roll No.)** | [Roll Nos.] |  |  |

| **A. Work Planned (for this week)** |
| --- |
| 1. Run the final test pass on a clean setup. |
| 2. Rehearse the five-minute demo. |
| 3. Complete the report and evidence folder. |

| **B. Work Completed** |
| --- |
| 1. Clean install, build and test run completed. |
| 2. Demo rehearsed on one laptop and on two devices. |
| 3. Report, logbook, screenshots and test evidence collected. |
| 4. Limitations page checked against the report. |

| **C. Guide's Observations / Suggestions** |
| --- |
| Keep the limitation statements in the final presentation. They make the work credible. |

| **D. Problem identified** | The first demo script ran over eight minutes. |
| --- | --- |
| **Root cause** | Too many optional screens were included. |
| **Solution / Action required / taken** | Cut the script to one path: upload, share, consent, audit, FL, deploy. The rehearsal now finishes in under five minutes. |

| **E. Plan for the next week** |
| --- |
| Project complete. Submit the report and present the demo. |

# PROJECT COMPLETION LOG

**Project Start Date:** [DD/MM/2026]
**Project Completion Date:** [DD/MM/2026]
**Project Status:** Completed

## Sustainability

- **Resource consumption:** Software only. One server process, one database and one object store for the demo. The FL demo uses three local processes.
- **Energy efficiency:** No GPU. A full demo uses under 0.01 kWh.
- **Scalability:** The store layer uses protocols. PostgreSQL, Redis and MinIO can replace the in-memory stores without call-site changes. The API is stateless.
- **Reusability:** The crypto library, audit chain and FL codec are separate modules with tests. They can be reused in other privacy projects.
- **Environmental impact:** No hardware was produced. The only physical waste is the printed report.

## Maintenance Plan

| **Component** | **Maintenance Activity** | **Frequency** |
| --- | --- | --- |
| Dependencies | Update npm and Python packages, run tests | Monthly |
| Secrets | Rotate JWT secret, Vault token and storage keys | Quarterly |
| Audit chain | Run the integrity verifier and review alerts | Daily |
| Database | Backup, restore drill and index review | Weekly / quarterly |
| Object storage | Check orphan blobs and retention jobs | Weekly |
| FL model | Retrain when the rule set changes; compare with the rule-only baseline | Each rule change |
| Documentation | Update README, limitations page and API docs | Each release |
| Security | Run the SEC test suite and dependency audit | Each release |

## Security Check

| **Check** | **Status** | **Evidence** |
| --- | --- | --- |
| Files encrypted before upload | Done | SEC-02 wire capture |
| Server cannot unwrap keys | Done | SEC-01 code path review and test |
| Share Key absent from server | Done | SEC-03 log and database scan |
| Consent checked on every request | Done | SEC-10 test |
| Audit chain tamper detection | Done | SEC-05 test |
| Owner-scoped queries | Done | SEC-11 IDOR route test |
| MFA mandatory before vault use | Done | Auth flow test |
| Secrets kept out of URLs | Done | Route and log review |
| Rate limits on auth and vault routes | Done | SEC-16 test |
| Security headers and CSP | Done in deployment config | Nginx config review |

## Safety Check

| **Check** | **Status** | **Evidence** |
| --- | --- | --- |
| Recovery path works when the passphrase is lost | Done | SEC-04 test |
| Clear warning when both passphrase and Recovery Key are lost | Done | UI copy review |
| User can revoke a share at once | Done | SEC-08 test |
| User can erase a file and an account | Done | SEC-14 test |
| Phone node recovers after a screen lock | Done | Manual test |
| Upload size limit and clear error | Done | API test |
| No camera, biometrics or surveillance use | Done | Scope review |

## Ethics and Privacy Log

| **Question** | **Yes/No/N/A** | **Evidence/Justification** |
| --- | --- | --- |
| Is user consent required? | Yes | Consent step at registration and for each application request. |
| Is personal data collected? | Yes | Account details and user-uploaded documents. Files are encrypted in the browser. |
| Is sensitive data collected? | Yes | The user may store identity, financial and medical documents. The server sees ciphertext and metadata only. |
| Is data anonymised? | Yes, for FL | FL uses synthetic data only. Audit rows use a pseudonymous subject reference. |
| Are copyright issues addressed? | Yes | All figures and code are original or attributed. |
| Are software licenses documented? | Yes | Licence list in the README. |
| Is plagiarism checked? | Yes | Institute tool report attached. |
| Is AI assistance disclosed? | Yes | Disclosed to the guide and recorded in the report. |

## Cost Analysis

| **Component** | **Estimated Cost (Rs)** | **Actual Cost (Rs)** |
| --- | --- | --- |
| Laptop (owned) | 0 | 0 |
| Software and libraries | 0 | 0 |
| Supabase free tier | 0 | 0 |
| Hosting and tunnel | 0 | 0 |
| Printing and binding | 600 | 600 |
| Stationery and pen drive | 250 | 250 |
| **Total** | **850** | **850** |

**Cost-saving strategy:** Use free and open-source tools, the Supabase free tier and a local demo server. Avoid paid cloud services until a real pilot needs them.

## Sustainable Development Goals (SDG) Contribution Log

| **SDG** | **Environment** | **Sustainability** | **Safety** | **Security** | **Ethics** | **Cost** |
| --- | --- | --- | --- | --- | --- | --- |
| SDG 3 | No physical waste | Runs on existing devices | Medical reports stay private | Encryption and MFA | User controls health data | No extra hardware |
| SDG 4 | Low energy | Reusable code and documentation | Safe demo with synthetic data | Test suite and audit | AI use disclosed | Free tools |
| SDG 9 | No hardware production | Stateless API can scale | Clear failure handling | Client-side encryption | Privacy by design | Open-source stack |
| SDG 10 | Low resource use | Works on a mid-range phone | Simple language in the UI | Equal protection for every user | Accessible design | Free for the user |
| SDG 16 | Minimal footprint | Long-term audit records | Revocable consent | Tamper-evident audit | Consent and purpose limits | Low operating cost |

## Project Evidence and Documentation Checklist

| **Sr.** | **Document / Evidence** | **Uploaded** | **Date** | **Guide Sign** |
| --- | --- | --- | --- | --- |
| 1 | Scanned copy of FF180 | Yes | [Date] |  |
| 2 | Project PPT (final presentation) | Yes | [Date] |  |
| 3 | Geo-tagged photos of MSE | Yes | [Date] |  |
| 4 | Geo-tagged photos of ESE | Yes | [Date] |  |
| 5 | Video of project demo | Yes | [Date] |  |
| 6 | Industry offer or completion certificate | Not applicable | — |  |
| 7 | Report | Yes | [Date] |  |

Student Representative Signature: ______________________
Guide Signature: ______________________
