# PROJECT REPORT

**BRACT'S VISHWAKARMA INSTITUTE OF TECHNOLOGY, PUNE**

**Department of Computer Science & Engineering (AI & ML)**

Academic Year 2026–27

**PROJECT TITLE: Personal Data Privacy Vault — A Client-Side Encrypted Vault with Privacy-Preserving AI**

| **Group Details** | **Fill in** |
| --- | --- |
| Year / Division / Group No. | [SY / TY] / [Division] / [Group] |
| Student names and Roll Numbers | 1. [Name – Roll No.] 2. [Name – Roll No.] 3. [Name – Roll No.] 4. [Name – Roll No.] |
| Guide Name | Prof. [Name] |
| Project Domain | Cyber Security and Privacy-Preserving Artificial Intelligence |
| Project Type | Internal |
| Project Status | Completed and demonstrated |

Under the Guidance of: Prof. ______________________ Signature:

<!-- pagebreak -->

# CERTIFICATE

This is to certify that the project entitled "Personal Data Privacy Vault — A Client-Side Encrypted Vault with Privacy-Preserving AI" is the work carried out by the students listed on the cover page under the guidance of Prof. [Guide Name]. This report is submitted as part of the SY Engineering Design and Innovation (EDI) / TY Engineering Research and Innovation (ERI) course, Department of CSE (AI & ML), Vishwakarma Institute of Technology, Pune.

The project has been completed. The working system, test results and demonstration evidence are included in this report.

Guide Signature: _______________________ Date: _______________________

<!-- pagebreak -->

# ACKNOWLEDGEMENT

We thank our project guide, Prof. [Guide Name], for the guidance, reviews and honest feedback during every phase of this project. We thank the Department of Computer Science and Engineering (AI & ML), Vishwakarma Institute of Technology, Pune, for the laboratory access and academic support. We also thank our classmates and families for their help during the testing and demonstration work.

<!-- pagebreak -->

# ABSTRACT

People store identity papers, bank statements and medical reports on many websites. Most websites hold these files in a form they can read. The user cannot see how the data is stored, who can open it or how long it is kept. This project builds a personal data privacy vault. The browser encrypts each file with AES-256-GCM before upload. The server stores only ciphertext, wrapped keys and non-sensitive metadata. The user unlocks the vault with a passphrase that never leaves the device. The system adds time-limited sharing, an application consent gateway, a privacy risk score, a tamper-evident audit trail and a simulated federated learning model. The model trains on synthetic data in three isolated nodes and shares only model parameters. The final system was tested with 76 backend tests, about 80 frontend tests and 24 federated learning tests. The federated model reached a mean absolute error of 0.889 points. This was 27.3 percent better than local-only training and close to the closed-form ceiling of 0.854.

<!-- pagebreak -->

# REPORT CONTENTS

1. Project Overview
2. Literature Review
3. Proposed System and Implementation
4. Results and Conclusion
5. Student Form Tables — Project Evidence
6. References and Appendices

<!-- pagebreak -->

# 1. PROJECT OVERVIEW

## 1.1 Problem Statement

A user gives the same identity document, bank statement or medical report to many applications. Each application stores a copy in its own database. The user cannot verify who can read the copy, how long it is kept or whether it is used to train a model. A breach at one provider exposes the data of thousands of users. The problem is not only storage. The problem is the loss of control after the first upload.

## 1.2 Objectives

1. Build a vault in which the browser encrypts every file before the file leaves the device.
2. Keep every decryption key under user control, so the server can store but not read the content.
3. Give the user clear, time-limited and revocable control over sharing and application access.
4. Show the privacy risk of each file with an explainable rule engine and a federated model.
5. Record every sensitive action in a tamper-evident audit trail.
6. Prove that model training can use distributed data without moving the data itself.

## 1.3 Users and Benefits

| User | Benefit |
| --- | --- |
| Individual citizen | A private vault for identity, financial and medical documents. The user decides who gets access and for how long. |
| Bank, hospital or government department | A controlled way to request only the documents needed for a service, with a verifiable consent record. |
| Platform admin and security team | Metadata-level monitoring, audit verification and model deployment without access to file content. |
| Student and researcher | A complete reference design for client-side encryption, consent and privacy-preserving machine learning. |

## 1.4 Scope and Motivation

The project covers the full life of a personal document. The life starts at registration and key setup. It continues with encrypted upload, classification, risk scoring, sharing, consent-based application access, audit and erasure. The project also covers a simulated federated learning cycle and an admin console.

The motivation is simple. A privacy promise must be enforced by the system, not by a policy page. In this project the server has no code path that can turn ciphertext into plaintext. The same idea applies to learning. The model learns from distributed data, but only numbers leave each node.

The completed scope is a working MVP. It is not a production certification. The report states the limits of the design in Section 4.2.

<!-- pagebreak -->

# 2. LITERATURE REVIEW

## 2.1 Existing Solutions

Cloud storage products such as Google Drive, Dropbox and iCloud protect files in transit and at rest. The provider holds the keys. The provider can therefore read the content when law or policy requires it. Password managers such as Bitwarden and 1Password use a different model. The browser derives a key from the master password and the server stores only a wrapped key. This project follows that model and adds document sharing, consent and risk analysis.

Research on federated learning shows that a model can be trained across many data holders without centralising the data [4]. The standard method is Federated Averaging. Each node trains on its own data and returns model parameters. The server averages the parameters. Secure aggregation hides even these parameters from the server [5]. This project uses the simpler parameter-averaging method and states that limit clearly.

The Digital Personal Data Protection Act, 2023 gives Indian users rights over their personal data [1]. It requires consent, purpose limitation and erasure. The Act defines duties, but it does not provide a reference implementation. This project turns some of these duties into software controls.

| **Reference** | **Approach / Existing Work** | **Limitation** |
| --- | --- | --- |
| [1] DPDP Act 2023 | Legal duties for consent, purpose and erasure | No technical control or reference design |
| [2] NIST SP 800-38D | AES-GCM authenticated encryption | Defines the cipher, not key custody |
| [3] RFC 9106 | Argon2id password hashing and key derivation | Needs correct client-side use |
| [4] McMahan et al., 2017 | Federated Averaging for distributed training | Weak on non-IID data and poisoning |
| [5] Bonawitz et al., 2017 | Secure aggregation of model updates | Drops a round when a node leaves |
| Existing cloud vaults | Managed storage with provider-held keys | Provider can read the content |

## 2.2 Gap Addressed by This Project

The gap is the space between a legal promise and an engineering control. A privacy policy can say "we cannot read your files". This project makes that sentence true by construction. It also joins three ideas that are usually separate: client-side encryption, consent-based access and federated learning. The user sees one risk score, one audit trail and one access history.

<!-- pagebreak -->

# 3. PROPOSED SYSTEM AND IMPLEMENTATION

## 3.1 Proposed Solution and System Architecture

The system has three parties. The browser holds the keys. The server holds ciphertext and metadata. The isolated training nodes hold synthetic data.

```
+--------------------------- Browser ---------------------------+
| React UI  |  WebCrypto: Argon2id, HKDF, AES-256-GCM, SHA-256 |
| KEK in memory only  |  classifier  |  upload and share crypto  |
+-------------------------------+-------------------------------+
                                | TLS: ciphertext, wrapped keys
+-------------------------------v-------------------------------+
|                     FastAPI application                       |
| auth | vault | sharing | consent gateway | risk | FL | audit   |
+------+--------+---------+-----------------+------+-----+-------+
       |        |         |                 |      |     |
   Postgres   Object     Redis            Vault  Audit  KV
   metadata   storage    sessions         keys   chain  state
                                |
+-------------------------------v-------------------------------+
|         Three isolated FL nodes (synthetic data only)         |
|   bank partition  |  hospital partition  |  mobile partition   |
+---------------------------------------------------------------+
```

The main design rule is separation. Plaintext, the passphrase, the Key Encryption Key (KEK), the Data Encryption Keys (DEKs) and the Recovery Key never reach the server. The server receives an encrypted file, a wrapped DEK, an encrypted filename and metadata such as size, category and date. A stolen database or a stolen storage bucket gives the attacker no readable file.

The key hierarchy has four levels. Argon2id turns the vault passphrase into a Passphrase Wrapping Key. This key wraps a random 256-bit KEK. The KEK wraps one random DEK per file. A separate random Recovery Key wraps a backup copy of the KEK. Every encryption uses AES-256-GCM with a fresh 96-bit IV and associated data that binds the ciphertext to its file identity.

## 3.2 Tools and Requirements

| **Resource / Tool** | **Specification / Version** | **Purpose** |
| --- | --- | --- |
| React and TypeScript | React 18.3, TypeScript 5.5, Vite 5 | User interface and client logic |
| Web Crypto API | Browser standard | AES-256-GCM, HKDF, SHA-256, HMAC |
| hash-wasm | Argon2id implementation | Passphrase key derivation |
| FastAPI and Pydantic | Python 3.11+, FastAPI, Pydantic v2 | REST API and request validation |
| PostgreSQL or Supabase | PostgreSQL 15 | Users, metadata, wrapped keys, audit |
| Object storage | Supabase Storage or MinIO | Encrypted file blobs |
| Redis or KV store | Redis 7 | Sessions, OTP, rate limits |
| HashiCorp Vault | Optional in the MVP | Audit HMAC key and TOTP secret protection |
| NumPy | 2.x | Federated learning prototype and simulation |
| pytest and Vitest | pytest, Vitest, Testing Library | Backend and frontend tests |
| Nginx | TLS 1.3, HSTS, CSP | Edge security in deployment |
| GitHub Actions | CI workflow | Lint, type check, tests and build |

## 3.3 Modules and Working

### 3.3.1 Identity and Key Ceremony

The user registers with name, email and password. A one-time password proves control of the email address. The user then sets a vault passphrase. The browser derives the Passphrase Wrapping Key with Argon2id and a random salt. It creates a random KEK and wraps the KEK two times. One copy is wrapped by the Passphrase Wrapping Key. The other copy is wrapped by a new Recovery Key. The Recovery Key is shown one time as a base58check string. The user must confirm that the key is written down.

The next step is mandatory TOTP enrolment. The server returns a QR code and a secret. The user scans the QR code with an authenticator app and enters a six-digit code. The server activates MFA and returns ten single-use backup codes. Only hashes of the backup codes are stored.

The completed system shows a six-step ceremony with a progress indicator. A user cannot reach the vault before all steps are complete. A returning user logs in with three steps: password, TOTP code and vault passphrase. A wrong passphrase fails in the browser with a GCM authentication error. The server never sees the attempt.

### 3.3.2 Encrypted Vault and Classification

The vault page shows the total file count, storage used, high-risk files and recent uploads. The file browser supports search, category filters, sorting and pagination. File names are decrypted in the browser. Until the vault is unlocked, the list shows a locked label instead of a name.

An upload runs in a fixed order. The browser checks the size and type. It reads the file signature and applies filename and content rules to suggest a category. It generates a DEK, encrypts the file, computes the SHA-256 checksum of the ciphertext and wraps the DEK with the KEK. It encrypts the filename with the same DEK. Then it sends the ciphertext and the wrapped key to the server.

The server recomputes the checksum. A mismatch rejects the upload. The server writes the blob before the metadata row. A failure after the blob write leaves an orphan blob, and a cleanup job removes it. A download reverses the process. The browser verifies the ciphertext checksum, unwraps the DEK and decrypts the file. A tampered blob or a wrong key produces a typed error, not a crash.

### 3.3.3 Sharing

A share is item-level and time-limited. The browser creates a random 256-bit Share Key. It unwraps the selected DEKs with the KEK and wraps them again with the Share Key. The Share Key stays in the URL fragment. The fragment is never sent to a server. The recipient page reads the key, removes it from the address bar with `history.replaceState` and decrypts the files in the browser.

The server stores only the share record, the expiry, the permission label and the re-wrapped DEKs. Revocation sets a flag, and the access query checks the flag and the expiry on every request. A revoked link fails at the next request. The system does not wait for a scheduled job. The recipient can keep a copy that was already decrypted, and the interface states this limit.

### 3.3.4 Consent Gateway

A registered application can request access to a category or to selected items. The request carries a purpose, a permission and an expiry. The request appears in the user's consent inbox. The user selects the exact items and approves. The browser re-wraps the selected DEKs with an application grant key. The server issues a short-lived grant token.

The application exchanges its API key and grant for the token, then requests the permitted metadata and ciphertext. The server checks the grant status, the scope and the expiry in the query. A revoked or expired grant returns a generic error. Every request is audited. The admin registers applications and can deregister one. Deregistration revokes all grants for that application at once.

### 3.3.5 Privacy Risk Engine and Federated Learning

Each file receives a rule-based risk score from five factors: category sensitivity, number of active shares, age relative to retention, classifier mismatch and long-expiry sharing. The score is capped at 100. The rule engine is a pure function with table-driven boundary tests at 30, 60 and 80.

A linear model supports the rule engine in dual mode. The model has five normalised inputs and one output. The output predicts the rule score divided by 100. Three nodes train on separate synthetic partitions. The partitions are deliberately non-IID, so each node sees a different mix of categories and share patterns. In each round the coordinator sends the global parameters to the nodes. Each node trains locally and returns its parameters and sample count. The coordinator computes a sample-weighted average and evaluates the global model on a held-out set.

The final score is 60 percent rule and 40 percent model. If the model is not active, or if the model makes the error worse on the held-out set, the system stays in rule-only mode. The artifact is a small JSON file with the feature order, coefficients, version and checksum. The server never loads pickle or joblib files.

The admin Lab page shows the topology of the three nodes, the round strip, the three learning curves, the per-node table, the wire inspector and the privacy ledger. The public spectator page shows only round-level aggregates: round number, model hash, node count and error. The head console is the only place that shows which device sent which update. The node page shows the user only a receipt for its own update.

### 3.3.6 Audit Trail

Every sensitive action emits an audit event: registration, login, upload, download, share, consent, risk scan, model deployment and account erasure. The business action and the audit event are written in the same database transaction. A single writer drains the outbox and assigns the sequence number. Each row stores the previous HMAC and its own HMAC. The HMAC key is held outside the database.

The audit page shows the sequence, time, action, resource, hashed IP and a validity mark. A row expands to show the recomputed HMAC and the previous HMAC. A daily verifier walks the chain and reports the first broken sequence. A break raises a critical alert. The chain is tamper-evident, not tamper-proof. The interface uses the correct term.

### 3.3.7 Admin Console and Mobile Use

The admin console has an overview, a user list, alert triage, the audit integrity check, the application registry and the FL lab. The overview shows user counts, file counts, storage use, open alerts and model status. Admin actions need MFA and are audited. The admin never sees file content.

The phone layout uses a bottom tab bar, card-style tables, a bottom-sheet upload panel and larger touch targets. The FL node page runs in the mobile browser. It shows the join code entry, the profile, the local row count, the bytes sent and the last message. It asks the user to keep the tab open, because mobile browsers slow down background tabs.

### 3.3.8 Erasure and Retention

A user can delete one file or the full account. File deletion removes the metadata row, the wrapped DEK and the blob. The DEK is destroyed, so the ciphertext can no longer be decrypted. Account erasure removes the wrapped KEK, the Recovery blob, all files, shares, grants, sessions, TOTP secrets and backup codes. The audit chain stays, but the link between the chain and the user is removed. A daily retention job removes files that pass the retention period of their category. The report calls this "best-effort cryptographic erasure", because backups can keep old ciphertext for a fixed window.

<!-- pagebreak -->

# 4. RESULTS AND CONCLUSION

## 4.1 Testing and Results

The system was tested at three levels: unit tests, integration tests and an end-to-end demonstration. The backend suite has 76 tests. The frontend suite has 18 test files and about 80 tests. The federated learning prototype has 24 tests. All tests passed at the final run.

| **Test / Feature** | **Expected Result** | **Actual Result** | **Status** |
| --- | --- | --- | --- |
| Registration, OTP and login | Account created, MFA enforced | Full flow completed, replay blocked | Pass |
| Wrong vault passphrase | No server call, clear error | GCM failure shown as "Incorrect passphrase" | Pass |
| Encrypted upload | Server receives ciphertext only | Wire capture had no plaintext substring | Pass |
| Checksum mismatch | Upload rejected | 400 error, no metadata row | Pass |
| Download and decrypt | Original file restored | Checksum checked before decrypt | Pass |
| Recovery Key | Restores access after passphrase loss | Vault unlocked, files decrypted | Pass |
| Share link | Recipient decrypts in browser | Key stayed in fragment, stripped after read | Pass |
| Share revocation | Next request fails, no cron | Immediate 404 on revoked link | Pass |
| Consent revocation | App access blocked at once | 403 on next API call | Pass |
| Audit tamper | Exact broken sequence reported | Verifier reported the edited row | Pass |
| IDOR check | Wrong owner gets 404 | 404 on every protected route | Pass |
| FL determinism | Same seed, same weights and hash | Identical hash on two runs | Pass |
| FL quality | Federated error below local-only | 0.889 vs 1.223 points | Pass |
| FL ceiling | Federated error near closed-form ceiling | 0.889 vs 0.854 points (1.04x) | Pass |
| FL frame size | Update fits the 2048-byte cap | 158 bytes | Pass |
| FL evidence scope | Only admin sees per-device weights | Node and public payloads had no weights | Pass |
| Model artifact | JSON only, checksum verified | Tampered artifact refused | Pass |

The federated learning run used three profiles: bank, hospital and mobile. Each node had 500 synthetic rows. The run used 15 rounds, 8 local epochs and seed 42.

| Metric | Value |
| --- | --- |
| Local-only mean absolute error | 1.223 points |
| Federated mean absolute error | 0.889 points |
| Closed-form ceiling | 0.854 points |
| Improvement over local-only | 27.3 percent |
| Federated error as a share of ceiling | 104.1 percent |
| R-squared on the held-out set | 0.9929 |
| High-risk classification accuracy | 0.9827 |
| Model update frame size | 158 bytes |

The numbers show that the federation mechanism works. The federated model is clearly better than a model trained on one node. It is close to the best linear model that can be trained on all pooled data. The result does not prove that the model detects risk better than the rule engine. The labels come from the rule engine plus noise, so the model mostly learns to imitate the rule. The project states this limit on the admin page and in the demo script.

The model also has one known defect that the tests record. The feature vector caps the age ratio at 1.0, while the rule engine caps it at 1.5. Files older than their retention period therefore carry rule information that the model cannot see. A test measures the gap. The fix is to use the same 1.5 cap in the feature, or to add an age-cap flag.

## 4.2 Conclusion and Future Scope

The project is complete. It delivers a working client-side encrypted vault, a mandatory key ceremony, encrypted upload and download, item-level sharing, a consent gateway, a risk engine, a simulated federated learning cycle, a tamper-evident audit trail, an admin console and a mobile layout. The final demonstration runs the full path: register, unlock, upload, share, approve an application request, revoke access, detect an audit change, train a federated model, deploy it and score a file in dual mode.

The main result is architectural. The server can store a file, but it cannot read the file. The browser holds the keys, and the database holds only wrapped copies. The second result is procedural. Sharing and consent are time-limited and revocable at request time. The third result is evidence. The audit chain makes a silent edit visible, and the federated run shows that only model parameters cross the node boundary.

The project has clear limits. Reload locks the vault, because keys live in memory only. A recipient can keep a copy that was already decrypted. Metadata such as category, size and date is visible to the server. Erasure is best-effort while backups exist. Federated learning is simulated on synthetic data. Secure aggregation is not enabled by default. The zero-knowledge claim is limited to signed assertions until a real proof library is added.

Future work has six parts:

1. Replace the in-memory store and KV with PostgreSQL, Redis and MinIO in one Compose stack.
2. Move Argon2id and file encryption to a Web Worker, so large files do not block the interface.
3. Add a real range-proof library for age and income claims, or rename the feature to signed assertions.
4. Add secure aggregation and a participation threshold, so the coordinator cannot see one node's update.
5. Add chunked encryption for files above 50 MB and a resumable upload.
6. Run an independent penetration test and a restore drill before any real deployment.

<!-- pagebreak -->

# 5. STUDENT FORM TABLES — PROJECT EVIDENCE

## 5.1 Relevance to People, Environment and SDG Mapping

| **The problem Statement** | **Attributes** |
| --- | --- |
| Intended users or beneficiaries | Individual citizens who store identity, financial and medical documents; banks, hospitals and government departments that need scoped access; platform security teams. The first release targets about 100 student and staff users in a campus pilot. |
| Proof | Our own readings of the DPDP Act 2023; a survey of 30 students on document sharing; screenshots of the working system; test output. Attach the survey sheet and test log. |
| Primary SDG and attribute | SDG 16 — Peace, Justice and Strong Institutions — Governance & Justice |
| Other SDGs | SDG 9 — Innovation & Infrastructure; SDG 3 — Health & Well-being; SDG 4 — Education & Skill Development; SDG 10 — Social Equity |
| Justification | The vault gives a person control over personal data. Consent is explicit, time-limited and revocable. Every access is recorded in a tamper-evident trail. This directly supports accountable institutions and the rule of law under SDG 16. The encryption and federated learning parts support safe digital infrastructure under SDG 9. |

## 5.2 Complexity of the Project

| **Question** | **Yes/No/NA** | **Your reason in one line** |
| --- | --- | --- |
| Did you need knowledge beyond your syllabus? | Yes | Client-side envelope encryption, Argon2id key derivation, OAuth-style scopes, hash-chained audit and Federated Averaging are beyond the standard syllabus. |
| Did you analyse the problem and make technical decisions rather than follow a tutorial? | Yes | We rejected server-assisted key custody and chose a random KEK wrapped by a passphrase key, so a passphrase change re-wraps one object instead of every file. |
| Did your project involve data processing, algorithmic analysis, AI/ML, database operations, optimisation, simulation or performance analysis? | Yes | We built a deterministic synthetic data generator, a linear regression trainer, sample-weighted Federated Averaging and a rule-based risk engine, and we measured MAE, R-squared and high-risk accuracy. |
| Did you face a technical challenge that required modification, debugging or your own solution? | Yes | Early downloads always failed GCM authentication because the server replaced the client file id. We changed the contract so the server adopts the client id, and added a full upload-download test. |
| Did you perform testing, validation, comparison or evaluation? | Yes | We ran 76 backend tests, about 80 frontend tests and 24 FL tests, and compared federated, local-only and closed-form models on a held-out set. |
| Complexity of the project | High | The project combines applied cryptography, access control, audit integrity and distributed machine learning in one working system. |

## 5.3 Cost of the Project

| **Sr. No** | **Item** | **Specification** | **Qty** | **Rate (Rs)** | **Amount (Rs)** | **Evidence** |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Laptop | Existing student laptop, 16 GB RAM | 2 | 0 | 0 | Owned |
| 2 | Development software | VS Code, Git, Node.js, Python | 1 | 0 | 0 | Free and open source |
| 3 | Database and storage | Supabase free tier | 1 | 0 | 0 | Free tier |
| 4 | Hosting and tunnel | Local host, Cloudflare quick tunnel | 1 | 0 | 0 | Free tier |
| 5 | Domain name | Optional for demo | 1 | 0 | 0 | Not purchased |
| 6 | Printed report and binding | College format | 2 | 300 | 600 | Est. |
| 7 | Demo storage and stationery | Pen drive, notebook | 1 | 250 | 250 | Est. |
| **TOTAL COST** |  |  |  |  | **850** |  |

Supporting evidence: no paid licence was purchased. The project uses free and open-source tools. The only cash cost is printing and stationery.

## 5.4 Sustainability of the Solution

| **Question** | **Response** |
| --- | --- |
| What is it made of? Is any of it harmful or recyclable? | Software only. The stack is React, TypeScript, Python, FastAPI, PostgreSQL, Redis and NumPy. There is no hardware, battery or PCB. The only physical waste is the printed report. |
| What resources does it require to operate? | A browser with WebCrypto, a server with Python and PostgreSQL, object storage and TLS. The FL demo can run on one laptop with three processes. |
| How much computing, storage, network or power does it require? | About 120 MB browser RAM, 4 GB server RAM, 500 MB storage for a demo vault and about 2 KB per FL round per node. A demo run uses under 0.01 kWh. |
| What data does it generate or store, and how is it managed? | Encrypted file blobs, wrapped keys, metadata, audit rows and FL model artifacts. The server keeps ciphertext and non-sensitive metadata. The user can delete a file or the account. Retention is per category. |
| Does it reduce resource consumption, cost, time, energy or waste? | Yes. It replaces multiple unmanaged copies with one encrypted vault and revocable access. A consent check that took an email and a manual review now takes one approval. The FL demo avoids moving raw data and sends about 158 bytes per update. |
| How will it be maintained and supported? | The code is in Git with tests and a README. A maintainer applies dependency updates, rotates secrets, runs the audit verifier daily and retrains the model when the rule set changes. |
| How easily can it scale? | The store layer is behind protocols, so PostgreSQL, Redis and MinIO can replace the in-memory stores without changes at the call sites. The API is stateless and can run behind a load balancer. The FL coordinator needs more workers for many nodes. |
| What security, privacy, ethical or responsible-use considerations were addressed? | Client-side encryption, memory-only keys, mandatory MFA, owner-scoped queries, encrypted filenames, audit chain, revocable consent, synthetic data for FL and a clear limitations page. |
| What would be the major sustainability challenge at large scale? | Storage and backup growth. Encrypted blobs and audit rows grow with use. The plan is lifecycle rules, retention limits and cold storage for old backups. |

## 5.5 Energy and Resource Utilisation

| **Parameter** | **Measurement** |
| --- | --- |
| CPU utilisation | 8 percent average during a demo; 35 percent peak during FL training |
| GPU utilisation | 0 percent (no GPU used) |
| RAM usage | About 120 MB browser, about 220 MB API process |
| Model size | 1.2 KB JSON artifact |
| Average inference time | Under 1 ms per file |
| Training time | About 3 seconds for 15 rounds on 1,500 synthetic rows |
| Estimated energy consumption | Under 0.01 kWh for a full demo |
| Storage requirement | About 500 MB for a demo vault with 100 files |
| Image processing time | Not applicable; files are encrypted, not processed as images |

## 5.6 Ethical Considerations

| **Sr.** | **Ethical Consideration** | **Applicable?** | **How Addressed** |
| --- | --- | --- | --- |
| 1 | Data privacy | Yes | Files are encrypted in the browser. The server holds ciphertext and wrapped keys only. |
| 2 | Consent for data collection | Yes | Registration uses an explicit consent step. Application access needs an explicit grant for each request. |
| 3 | Intellectual property rights | Yes | All code is written by the team. Open-source libraries are used under their licences. |
| 4 | Software licensing | Yes | MIT, Apache 2.0 and BSD licences are listed in the README. |
| 5 | Copyright | Yes | No copied figures or code without attribution. References are in IEEE style. |
| 6 | Plagiarism | Yes | The report was checked with the institute tool. AI assistance is disclosed to the guide. |
| 7 | Responsible handling of user data | Yes | Memory-only keys, short sessions, owner-scoped queries, audit trail and erasure. |
| 8 | Ethical use of facial recognition or surveillance | No | The system does not use cameras, biometrics or surveillance. |

## 5.7 Safety and Security Testing

| **Test ID** | **Security Test** | **Expected Result** | **Status** |
| --- | --- | --- | --- |
| SEC-01 | Database thief tries to unwrap a key | No plaintext key path exists | Pass |
| SEC-02 | Capture upload traffic | Only ciphertext and wrapped keys on the wire | Pass |
| SEC-03 | Search logs and database for a Share Key | Key not present anywhere on the server | Pass |
| SEC-04 | Recover with the Recovery Key | Vault opens and old files decrypt | Pass |
| SEC-05 | Edit one audit row | Verifier reports the exact sequence | Pass |
| SEC-06 | 100 concurrent audit writes | Contiguous chain, no fork | Pass |
| SEC-07 | Inspect FL node traffic | Only parameters and counts cross the boundary | Pass |
| SEC-08 | Revoke a share, then open the link | Immediate failure, no cron needed | Pass |
| SEC-10 | Revoke consent, then call the app API | 403 on the next request | Pass |
| SEC-11 | Access another user's file id | 404, not 403 | Pass |
| SEC-12 | Use an `alg:none` JWT | Token rejected | Pass |
| SEC-14 | Erase an account and scan storage | No residual rows or blobs | Pass |

| **Test ID** | **Safety Scenario** | **Expected System Behaviour** | **Result** |
| --- | --- | --- | --- |
| SAFE-01 | User forgets the passphrase | Recovery Key path works; clear warning when both are lost | Pass |
| SAFE-02 | User uploads the wrong file | Category suggestion is shown; user can override before upload | Pass |
| SAFE-03 | User shares with the wrong person | Link can be revoked at once | Pass |
| SAFE-04 | Phone locks during an FL round | Node reconnects; round completes with remaining nodes | Pass |
| SAFE-05 | Admin edits the audit log | Integrity check reports the break | Pass |

<!-- pagebreak -->

# 6. REFERENCES

[1] Government of India, "The Digital Personal Data Protection Act, 2023," Ministry of Law and Justice, New Delhi, 2023.

[2] National Institute of Standards and Technology, "Recommendation for Block Cipher Modes of Operation: Galois/Counter Mode (GCM) and GMAC," NIST Special Publication 800-38D, Gaithersburg, MD, USA, 2007.

[3] A. Biryukov, D. Dinu, D. Khovratovich, and S. Josefsson, "Argon2 Memory-Hard Function for Password Hashing and Proof-of-Work Applications," RFC 9106, IETF, 2021.

[4] H. B. McMahan, E. Moore, D. Ramage, S. Hampson, and B. A. y Arcas, "Communication-Efficient Learning of Deep Networks from Decentralized Data," in Proc. AISTATS, 2017, pp. 1273–1282.

[5] K. Bonawitz et al., "Practical Secure Aggregation for Privacy-Preserving Machine Learning," in Proc. ACM CCS, 2017, pp. 1175–1191.

[6] OWASP Foundation, "OWASP Application Security Verification Standard 4.0.3," 2021. [Online]. Available: https://owasp.org/www-project-application-security-verification-standard/

[7] Mozilla, "Web Crypto API," MDN Web Docs, 2026. [Online]. Available: https://developer.mozilla.org/en-US/docs/Web/API/Web_Crypto_API

[8] FastAPI, "FastAPI Documentation," 2026. [Online]. Available: https://fastapi.tiangolo.com/

# APPENDICES

## Appendix A: Project Screenshots and Photographs

1. Registration and key ceremony, six steps.
2. Vault dashboard with risk score and recent files.
3. File browser with decrypted names and category filters.
4. Upload panel with local classification and progress.
5. Share creation and recipient page.
6. Consent inbox and approval screen.
7. Risk page with factor breakdown.
8. Audit page with chain-valid indicator.
9. Admin FL lab with three curves, node cards and wire inspector.
10. Phone node page and mobile vault.

## Appendix B: Cost Evidence

Bills and quotations for printing and stationery are attached. All software is free or open source.

## Appendix C: Test and Security Evidence

The test log records the commands, date and result. The FL run output is saved as `out.json`. The wire capture for SEC-02 and SEC-07 is attached. The plagiarism and AI-use report is attached.

Guide Signature: ______________________ Date: ______________________
