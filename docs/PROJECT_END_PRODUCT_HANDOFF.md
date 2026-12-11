# Personal Data Privacy Vault End Product Handoff

Personal Data Privacy Vault is a secure document application for identity records, financial files, medical reports, location records and communications. Users encrypt documents on their own device, organise them in a private vault, grant time-limited access, inspect privacy risk and review an accountable history of sensitive actions. A federated learning laboratory demonstrates how a shared risk model learns across separate synthetic datasets while those datasets stay with their nodes.

This handoff defines the finished product, its appearance, user experience, architecture and model-training design. The first chapters provide the product walkthrough; the engineering reference that follows specifies the interfaces, data model, security boundaries, numerical contracts and acceptance behaviour in detail.

## Contents

1. [Project identity](#1-project-identity)
2. [The finished experience](#2-the-finished-experience)
3. [Screens and their purpose](#3-screens-and-their-purpose)
4. [Registration and vault unlocking](#4-registration-and-vault-unlocking)
5. [Encryption and key ownership](#5-encryption-and-key-ownership)
6. [Upload classification and download](#6-upload-classification-and-download)
7. [Sharing and application consent](#7-sharing-and-application-consent)
8. [Privacy risk scoring](#8-privacy-risk-scoring)
9. [The federated model](#9-the-federated-model)
10. [Training data and node profiles](#10-training-data-and-node-profiles)
11. [How federated training runs](#11-how-federated-training-runs)
12. [What the FL Lab looks like](#12-what-the-fl-lab-looks-like)
13. [Evaluation and how to read the numbers](#13-evaluation-and-how-to-read-the-numbers)
14. [Model deployment and scoring](#14-model-deployment-and-scoring)
15. [Audit trail alerts and erasure](#15-audit-trail-alerts-and-erasure)
16. [Architecture and techniques](#16-architecture-and-techniques)
17. [A complete demonstration journey](#17-a-complete-demonstration-journey)
18. [Architecture and service responsibilities](#18-architecture-and-service-responsibilities)
19. [Deployment topology and execution modes](#19-deployment-topology-and-execution-modes)
20. [Trust boundaries and threat model](#20-trust-boundaries-and-threat-model)
21. [Security invariants and claim discipline](#21-security-invariants-and-claim-discipline)
22. [Repository and module responsibility map](#22-repository-and-module-responsibility-map)
23. [Authentication state machine and credential lifecycle](#23-authentication-state-machine-and-credential-lifecycle)
24. [Cryptographic parameters formats and associated data](#24-cryptographic-parameters-formats-and-associated-data)
25. [Recovery passphrase replacement and password reset](#25-recovery-passphrase-replacement-and-password-reset)
26. [Upload transaction download integrity and local classification](#26-upload-transaction-download-integrity-and-local-classification)
27. [Share capabilities and recipient cryptography](#27-share-capabilities-and-recipient-cryptography)
28. [Consent key delivery and application assurance](#28-consent-key-delivery-and-application-assurance)
29. [Attribute assertions and proof assurance contract](#29-attribute-assertions-and-proof-assurance-contract)
30. [Policy scoring and experiment scoring contracts](#30-policy-scoring-and-experiment-scoring-contracts)
31. [Synthetic distributions and deterministic generator design](#31-synthetic-distributions-and-deterministic-generator-design)
32. [Local optimiser and aggregation mathematics](#32-local-optimiser-and-aggregation-mathematics)
33. [FL lifecycle and failure states](#33-fl-lifecycle-and-failure-states)
34. [Wire protocol authentication bounds and abuse controls](#34-wire-protocol-authentication-bounds-and-abuse-controls)
35. [Server-side evidence projection and event replay](#35-server-side-evidence-projection-and-event-replay)
36. [Poisoning controls and optional masked aggregation](#36-poisoning-controls-and-optional-masked-aggregation)
37. [Evaluation budgets parity and artifact provenance](#37-evaluation-budgets-parity-and-artifact-provenance)
38. [Complete route and message interface catalogue](#38-complete-route-and-message-interface-catalogue)
39. [Detailed screen component inventory](#39-detailed-screen-component-inventory)
40. [Logical data dictionary and storage relationships](#40-logical-data-dictionary-and-storage-relationships)
41. [Audit atomicity chain construction and checkpoints](#41-audit-atomicity-chain-construction-and-checkpoints)
42. [Retention erasure and product job contracts](#42-retention-erasure-and-product-job-contracts)
43. [Design tokens components and interaction details](#43-design-tokens-components-and-interaction-details)
44. [Error contracts request identity and limits](#44-error-contracts-request-identity-and-limits)
45. [Deployment configuration and external interfaces](#45-deployment-configuration-and-external-interfaces)
46. [Performance and service quality targets](#46-performance-and-service-quality-targets)
47. [Functional and adversarial acceptance matrix](#47-functional-and-adversarial-acceptance-matrix)
48. [Failure and recovery experience](#48-failure-and-recovery-experience)
49. [Ethics privacy principles and academic alignment](#49-ethics-privacy-principles-and-academic-alignment)
50. [Demonstration and handoff evidence package](#50-demonstration-and-handoff-evidence-package)
51. [Functional requirement and goal coverage](#51-functional-requirement-and-goal-coverage)
52. [Architecture decision reference](#52-architecture-decision-reference)
53. [Extended glossary](#53-extended-glossary)
54. [Source documentation map](#54-source-documentation-map)
55. [Complete reference visual token definitions](#55-complete-reference-visual-token-definitions)

## 1 Project identity

| Detail | Value |
| --- | --- |
| Presentation name | Cyber Defense Privacy Vault |
| Report name | Personal Data Privacy Vault — A Client-Side Encrypted Vault with Privacy-Preserving AI |
| Institute | Vishwakarma Institute of Technology, Pune |
| Department | CSE (AI & ML) |
| Division and group | AIML F, Group 12 |
| Guide | Dr. Jyoti Kanjalkar |
| Members | Vansh Singh — 16; Prathamesh Surwase — 26; Shubhankar Parsewar — 8; Swara Mesharam — 32 |

## 2 The finished experience

The product feels like a private vault operated through a clear productivity dashboard. The desktop interface has a black or charcoal sidebar, a soft off-white workspace and white panels with subtle borders. Geist Sans provides the main interface typography; Geist Mono presents recovery codes, checksums, model parameters and audit hashes.

Lime green means protected, verified or healthy. Amber indicates attention or approaching expiry. Orange and red identify higher risk and destructive actions. Colour always has a text label or icon alongside it. Tables use consistent columns, readable text and aligned numbers.

The top bar shows the user identity, a prominent locked or unlocked indicator, notifications and account controls. The lock indicator describes whether the browser holds the vault keys. Account authentication and vault unlocking are separate steps.

The dashboard foregrounds total files, storage used, high-risk files, active sharing and recent activity. A recent-files table shows locally decrypted filenames, category, size, date and risk. Upload, lock and review-access actions are easy to find. A locked view conceals decrypted names and content.

The phone interface preserves the same visual language. Bottom navigation replaces the desktop sidebar; wide tables become readable cards or focused detail views. Upload and sharing use full-width sheets. Cryptographic ceremonies have a focused layout with large, readable inputs and one primary action. Ambient movement is restrained and respects reduced-motion settings.

## 3 Screens and their purpose

| Screen | What the user sees and does |
| --- | --- |
| Registration | Creates an account and verifies an email OTP. |
| Key ceremony | Sets a vault passphrase, saves the Recovery Key, enrols an authenticator and saves MFA backup codes. |
| Login and unlock | Completes password and MFA authentication, then unlocks locally with the vault passphrase. |
| Dashboard | Reviews file totals, risk distribution, recent files, sharing exposure and activity. |
| File browser | Searches, filters and sorts documents by decrypted name, category, size and date. |
| Upload panel | Selects a file, reviews a locally suggested category and follows encryption/upload progress. |
| File detail | Reviews metadata, rule/model scores, recommendations, active access and file-specific history. |
| Sharing | Creates expiring links, sees active links and revokes access. |
| Consent inbox | Reviews who requested which documents, the purpose and duration; approves selected items or rejects a request. |
| Risk dashboard | Sees low, medium, high and critical files and the factors contributing to their scores. |
| Audit trail | Reviews sensitive actions and chain-integrity information. |
| Alerts | Reviews authentication, access and integrity alerts. |
| Settings and recovery | Locks the vault, changes the passphrase, manages MFA and uses the Recovery Key. |
| Admin console | Reviews operational metadata, users, applications, alerts, audit integrity and model versions. |
| FL Lab | Runs and inspects federated training sessions, parameters, aggregation, metrics and deployment. |
| FL node | Joins a training session, displays local synthetic-data information and reports its own training activity. |
| FL spectator | Follows aggregate training progress without receiving individual node updates. |

## 4 Registration and vault unlocking

Registration begins with the account name, email and login password. An email OTP confirms control of the address. The key ceremony then establishes the vault passphrase, creates the encryption-key hierarchy, displays the Recovery Key for the user to save, and sets up mandatory TOTP authentication with single-use backup codes.

The login password protects the account. The vault passphrase protects access to the file-encryption keys. MFA backup codes replace an unavailable authenticator code. The Recovery Key restores access to the vault-key hierarchy when the passphrase is forgotten. These are four separate credentials with different purposes.

A returning user enters the account password, completes TOTP or uses a backup code, and then supplies the vault passphrase. The browser derives the wrapping key and unlocks the vault locally. A wrong vault passphrase fails cryptographic authentication on the device.

Access tokens and usable vault keys stay in memory. The refresh token uses an httpOnly cookie. Locking or reloading clears the usable vault keys; the user must unlock again to decrypt documents.

## 5 Encryption and key ownership

The application uses client-side envelope encryption. Each file gets its own random 256-bit Data Encryption Key, or DEK. The DEK encrypts the file with AES-256-GCM and is wrapped by a random 256-bit Key Encryption Key, or KEK. The server stores the wrapped DEK alongside the encrypted file's metadata.

The vault passphrase passes through Argon2id and HKDF to derive a Passphrase Wrapping Key. That key wraps the KEK. A separate random 256-bit Recovery Key wraps a second copy of the same KEK. The Recovery Key is displayed in a readable Base58Check format with a checksum.

```text
Vault passphrase
  └─ Argon2id and HKDF
       └─ Passphrase Wrapping Key
            └─ wrapped KEK
                 └─ wrapped DEK for each document
                      └─ encrypted document and filename

Recovery Key
  └─ independently wrapped backup of the same KEK
```

AES-GCM uses a fresh random 96-bit IV for each encryption and authenticates the ciphertext. Associated data binds encrypted values to their file identity. The wrapped-key design lets a passphrase change re-wrap the KEK rather than re-encrypt every document.

The backend receives ciphertext, wrapped keys and operational metadata. It does not receive the vault passphrase, usable KEK, usable DEKs or Recovery Key. Category, size and timestamps remain available to the service; filenames and document contents are encrypted.

The browser application and device are part of the trust boundary. Client-side encryption protects stored document content from a storage-only compromise; a compromised device or malicious application code can expose data while the user has unlocked it.

## 6 Upload classification and download

An upload follows a clear sequence:

1. The browser checks file size and type.
2. Local rules inspect magic bytes, filename patterns and supported content patterns to suggest a category. Identity-related patterns can include Aadhaar, PAN and IFSC formats.
3. The user reviews the suggestion and can select a different category. A disagreement is recorded as a classification-mismatch factor.
4. The browser creates a fresh DEK and encrypts the document and filename locally.
5. It wraps the DEK under the KEK and computes a SHA-256 checksum of the ciphertext.
6. The server verifies the ciphertext checksum, stores the encrypted blob and records its metadata and wrapped key.
7. The file appears in the vault and receives a risk assessment.

The document-category classifier and the federated risk model perform different jobs. Classification suggests what kind of document was selected. The risk model estimates a numerical privacy-risk score from five metadata-derived factors.

For a download, the server returns authorised ciphertext and wrapped-key material. The browser checks the checksum, unwraps the DEK and decrypts the file. GCM authentication rejects a modified ciphertext, incorrect key or mismatched associated data. The server does not decrypt the file during delivery.

## 7 Sharing and application consent

For link sharing, the owner selects specific files and an expiry. The browser generates a fresh Share Key and re-wraps the selected DEKs under it. The Share Key travels in the URL fragment after `#`, which is not included in the HTTP request sent to the server. The recipient page reads the fragment, removes it from the displayed address/history and decrypts locally.

The sharing page lists the files covered by each link, creation time, expiry and active/revoked state. Every access request checks expiry and revocation. Revocation stops subsequent authorised retrieval; it cannot erase a plaintext copy already downloaded by a recipient. Read and download labels communicate intended use rather than promising to prevent copying after decryption.

Application consent follows a separate, explicit flow. A registered application requests named items or categories and supplies a purpose, scope and duration. The user reviews the request and chooses the exact files to approve. The browser re-wraps the approved DEKs under an application-specific grant key.

The application authenticates using its API key and grant information to obtain a short-lived scoped token. The gateway serves only the approved encrypted objects and wrapped keys. Plaintext grant keys stay outside the vault backend's usable key material. Every request checks the grant's status, permitted items and expiry and emits an audit event.

The consent page lets the user inspect and revoke grants. Deregistering an application invalidates its grants. Grant revocation blocks subsequent requests immediately at the access check.

## 8 Privacy risk scoring

Every file receives an explainable score on a 0–100 scale. Five factors contribute:

| Factor | What it represents | Reference policy weight |
| --- | --- | --- |
| Category sensitivity | Sensitivity associated with the document category | 40 |
| Active sharing | Exposure through non-expired, non-revoked shares | 15 |
| Age relative to retention | How old the file is relative to its category's retention period | 10 |
| Classification mismatch | Disagreement between the suggested and chosen category | 15 |
| Long-expiry sharing | An active share with a long or indefinite lifetime | 20 |

The file detail page exposes the factors so the score has a practical explanation. Recommendations direct the user toward actions such as revoking unused links, shortening access duration or reviewing retained documents. Risk is recalculated when relevant metadata or sharing changes.

| Score | Label | Interface meaning |
| --- | --- | --- |
| Below 30 | Low | Healthy posture; no immediate action indicated |
| 30 to below 60 | Medium | Review sharing and retention |
| 60 to below 80 | High | Reduce unnecessary exposure |
| 80 to 100 | Critical | Promptly review sensitive files and open access |

The deterministic policy supplies the rule score. A deployed FL model supplies a learned estimate on the same scale. The combined score is:

```text
ML score = clamp(model prediction × 100, 0, 100)
Combined score = 0.60 × rule score + 0.40 × ML score
```

The interface shows rule, model and combined scores separately and identifies the model version. When no eligible model is active, the score uses the rule policy alone. The learned score imitates the policy labels; it is not a calibrated probability that a breach will occur.

## 9 The federated model

The model is a lightweight linear regressor with five coefficients and one intercept:

```text
prediction = w1×x1 + w2×x2 + w3×x3 + w4×x4 + w5×x5 + bias
```

Its training target is the policy risk score divided by 100. Linear regression fits a numerical score and provides compatible parameters that can be averaged across nodes. NumPy implements the deterministic training and aggregation calculations; mini-batch stochastic gradient descent minimises mean squared error.

The feature order is fixed in both training and inference:

| Position | Feature | Reference training encoding |
| --- | --- | --- |
| 1 | Category sensitivity | Value between 0 and 1 |
| 2 | Active share count | `min(count, 5) / 5` |
| 3 | Age-to-retention ratio | `min(age / retention, 1.0)` |
| 4 | Classification mismatch | 0 or 1 |
| 5 | Long-expiry share | 0 or 1 |

The reference label policy uses the age term `min(age / retention, 1.5) / 1.5`. The feature therefore compresses the oldest-file information more strongly than the label policy. The feature order, encodings and policy version accompany model interpretation; changing an encoding defines a different training experiment.

## 10 Training data and node profiles

The FL demonstration uses synthetic records rather than users' documents. Each record consists of the five features and a generated risk label. No real bank, hospital or mobile dataset is required, and the profile names describe simulated distributions rather than participating institutions.

Three deliberately different profiles make the partitions non-IID, meaning their data is distributed differently:

| Node profile | Typical synthetic pattern | Training rows |
| --- | --- | --- |
| Bank | High sensitivity, fewer shares and younger files | 500 |
| Hospital | High sensitivity, older records and some long-lived shares | 500 |
| Mobile | Lower average sensitivity, more sharing, older files and more mismatches | 500 |

Together the nodes hold 1,500 training rows. A separate held-out set contains 250 rows per profile, or 750 rows in total. Deterministic streams keyed by profile and split make the generated datasets repeatable.

The label generator evaluates a reference policy:

```text
clean risk = clamp(40×sensitivity
                 + 15×normalised shares
                 + 10×normalised age
                 + 15×mismatch
                 + 20×long-expiry flag, 0, 100)
```

Training labels add Gaussian noise with a standard deviation of five score points and are clipped to 0–100 before normalisation. Evaluation compares predictions against the clean rule labels. This makes the experiment a test of distributed learning and policy approximation rather than independent discovery of real-world privacy threats.

## 11 How federated training runs

The admin creates a session with profiles, seed and training parameters. Nodes join the session and hold their own synthetic partitions. A node can be represented by a Python training client, an in-process simulation participant or a browser training participant. The FL Lab displays each participant's type and connection state.

A training round follows this sequence:

1. The coordinator distributes one shared global parameter vector and intercept.
2. Every participating node starts from those same global parameters.
3. Each node shuffles its own rows and trains locally for the configured number of epochs.
4. It sends updated model parameters and its sample count. Raw rows and labels stay at the node.
5. The coordinator validates the update's type, size, dimensions, numeric values, session and round.
6. Sample-weighted Federated Averaging combines accepted updates into the next global model.
7. The evaluator records the global model's held-out metrics and publishes the appropriate role-specific progress events.
8. The next round repeats from the new global model.

For node sample counts `n1 … nk`, total `N`, and parameter vectors `θ1 … θk`:

```text
global parameters = Σ ((ni / N) × θi)
```

The averaging applies to the coefficients and intercept. With three 500-row partitions, each node contributes one third of the aggregate. Nodes do not send individual training examples or raw gradient histories.

The reference training recipe uses 15 communication rounds, 8 local epochs per round, batch size 32, learning rate 0.08 and training seed base 42. Local-only comparisons train each node independently for the corresponding total number of epochs.

The session lifecycle includes a lobby, training rounds, completion and explicit abort. Nodes can reconnect using their session identity. A timed-out or rejected participant is excluded from that round; participation rules determine whether the coordinator can aggregate the remaining updates or must skip the round. Invalid or record-shaped payloads are rejected rather than silently accepted.

## 12 What the FL Lab looks like

The Lab makes the training mechanism inspectable rather than showing only a final accuracy number.

| Lab area | Information shown |
| --- | --- |
| Session controls | Profiles, join code, seed, rounds, start and abort controls |
| Topology | Coordinator and participating nodes, connection state and active round |
| Round strip | Round number, completed rounds, waiting nodes and timeouts |
| Learning chart | Federated MAE, local-only comparison and pooled comparison |
| Node cards | Participant type, profile, sample count and own progress |
| Parameter view | Coefficients and aggregation arithmetic for authorised admin inspection |
| Wire inspector | Message type, round, byte count, permitted fields and digest |
| Privacy ledger | What stays local and what crosses the training boundary |
| Final model panel | Feature order, model version, coefficients, checksum and deployment control |

The Lab identifies the exercise as simulated training on synthetic data. The admin can inspect individual parameter updates. A participant receives its own receipt rather than another participant's update. The public spectator receives round-level aggregates and model/metric summaries.

The application-frame limit is 2,048 bytes. A displayed 158-byte sample update illustrates a particular encoded frame, not a fixed size for every message or a measurement of total network traffic. Message dimensions, finite-value checks and strict allowed fields make the wire contract inspectable.

Parameter sharing still exposes information about local training distributions to a coordinator that can inspect individual updates. The standard demonstration makes this visibility explicit. It does not label ordinary parameter averaging as secure aggregation or differential privacy.

## 13 Evaluation and how to read the numbers

All comparison models use the same held-out set. Local-only MAE is the average error of three independently trained local models. Federated MAE measures the aggregated model. The pooled baseline combines all 1,500 synthetic training rows centrally and fits a least-squares comparison model. Pooling is an evaluation comparison; the federated training flow keeps its partitions separate.

MAE is reported in risk-score points on the 0–100 scale:

```text
MAE = mean(abs(predicted normalised score − clean target)) × 100
```

R-squared describes fit to the held-out target values. High-risk classification accuracy measures agreement after thresholding both the predicted and reference scores at 60. It is distinct from MAE and does not mean the regressor is a separately trained classification model.

The reference experiment is described with the following figures:

| Metric | Value and meaning |
| --- | --- |
| Mean local-only MAE | 1.223 risk-score points |
| Federated MAE | 0.889 risk-score points |
| Pooled baseline MAE | 0.854 risk-score points |
| MAE reduction versus local-only | 27.32% |
| MAE above the pooled baseline | 4.11% |
| Held-out R-squared | 0.9929 |
| High-risk accuracy | 98.27%, or 737 out of 750 rows |

An MAE of 0.889 means an average absolute difference of less than one point on the 100-point scale. The product uses the phrase “4.11% higher MAE than the pooled baseline” rather than presenting an unexplained “104.11%”. The pooled least-squares baseline is a useful comparison, not a guarantee of the lowest possible error on unseen data.

## 14 Model deployment and scoring

A completed training session produces a JSON model artifact containing a schema version, fixed feature order, preprocessing/policy identifiers, five coefficients, intercept, model version and a SHA-256 digest for the defined canonical payload. JSON avoids executable pickle-based model deserialisation.

The deployment action validates the artifact, checks numerical values and schema compatibility, evaluates the model against the comparison policy and activates an eligible model version. A checksum detects a mismatch with an expected digest; trusted artifact metadata and authorised deployment establish which model is permitted to run.

The risk engine converts each document's permitted metadata into the same ordered feature vector, computes the learned score, rescales and clamps it to 0–100, and combines it with the deterministic rule score. Deployment triggers re-scoring so the dashboard and file-detail views identify the active model consistently.

Model eligibility includes the intended quality of the final combined score. Predicting rule labels more accurately than local-only training does not by itself prove that a rule/model blend improves on the rule policy. Rule-only scoring remains the defined fallback when a model is absent or unsuitable.

## 15 Audit trail alerts and erasure

Sensitive actions emit audit events: account activity, file upload and retrieval, access grants and revocations, risk assessments, model deployment and erasure. A transactional outbox keeps the business action and its audit event together. A single writer orders entries and appends them to an HMAC-linked chain.

Each entry includes its sequence, event fields, previous digest and its own HMAC. The HMAC secret stays outside the audit database. The integrity verifier recomputes the chain and identifies the first broken link; the admin view associates integrity failures with critical alerts. This is tamper evidence, not a promise that an administrator can never modify storage.

The user audit view is limited to that user's activity. The admin audit view supports authorised operational review without exposing document plaintext. Logs omit request bodies and usable secrets on sensitive routes.

Deleting a document removes its metadata, wrapped file key and encrypted object. Account erasure removes associated vault keys, files, grants and sessions while preserving the deliberately minimal audit record. Retention policies govern automatic deletion. Backup copies have their own deletion window, so cryptographic erasure is described with that boundary.

## 16 Architecture and techniques

```text
User browser or phone
  React and TypeScript interface
  WebCrypto and Argon2id
  Local classification and decryption
             │
             │ HTTPS: ciphertext, wrapped keys, permitted metadata
             ▼
FastAPI application
  Authentication and MFA
  Vault and sharing services
  Consent gateway
  Rule and model scoring
  Audit pipeline and admin controls
       │          │          │          │
       ▼          ▼          ▼          ▼
 PostgreSQL    Object      Redis     Protected
 metadata      storage     sessions  service secrets
                           and jobs
             │
             ▼
FL coordinator and evaluator
  ↔ Bank synthetic-data node
  ↔ Hospital synthetic-data node
  ↔ Mobile synthetic-data node
```

| Layer or concern | Technique and purpose |
| --- | --- |
| Interface | React 18, TypeScript and Vite; responsive user and admin screens |
| Client cryptography | WebCrypto AES-256-GCM, HKDF and SHA-256; hash-wasm Argon2id |
| Account security | Hashed login passwords, scoped JWTs, TOTP, single-use backup codes and rate limiting |
| API | FastAPI and Pydantic; explicit authentication, validated requests and consistent error envelopes |
| Ownership | Token-derived user identity and owner-scoped resource queries |
| Structured storage | PostgreSQL for accounts, metadata, wrapped keys, permissions, audit and model records |
| Blob storage | Supabase Storage or MinIO for ciphertext objects and JSON model artifacts |
| Ephemeral state | Redis for sessions, rate limits, expiring tokens and job coordination |
| Background work | Celery-compatible jobs for audit processing, risk re-scoring, retention and alerts |
| Server secrets | Protected service-secret configuration, including externally held audit HMAC material |
| Federated learning | NumPy linear regression, mini-batch SGD and sample-weighted FedAvg |
| Training transport | Strict JSON messages, WebSocket sessions and an equivalent in-process transport |
| Edge protection | HTTPS, restrictive CSP, secure cookies and appropriate security headers |
| Verification | pytest and Vitest; cryptographic round trips, tamper rejection, ownership, model arithmetic and wire-contract checks |

The account store never substitutes a server-held usable vault key for client ownership. Content classification happens before encryption on the user's device; a storage service receiving ciphertext cannot scan the hidden plaintext. The privacy model operates on defined metadata-derived features rather than opening stored documents.

## 17 A complete demonstration journey

A viewer watches a user register, complete the key ceremony and unlock the vault. The user uploads a document, sees its suggested category and risk factors, and downloads the same file through client-side decryption. Next, the user creates an expiring share and approves a scoped application request, then revokes access and observes the next request being denied.

The audit screen ties those actions together. The admin opens the FL Lab, introduces the bank, hospital and mobile profiles, and starts a 15-round session. The display follows local training, parameter exchange and sample-weighted aggregation while the learning curves compare the three approaches. The wire inspector shows the allowed update fields, and the spectator view demonstrates its narrower visibility.

Finally, an eligible JSON model is activated. The user opens a file's risk detail to see the rule score, learned score, combined score, explanation and model version. The demonstration closes by locking the vault, making the distinction between a signed-in account and available decryption keys visible.

## 18 Architecture and service responsibilities

The finished application is a responsive web product, accessed through ordinary desktop and mobile browsers. It does not require a browser extension or native application. Its core architecture separates the browser holding usable encryption keys, the service authorising access to encrypted objects, and the training participants holding synthetic training rows.

The account service establishes authentication; the browser establishes possession of vault keys; the consent service establishes a recipient's allowed item set and time window. These are separate checks. An administrator can inspect operational metadata without becoming a document recipient. A recipient holding a decryption key can still be denied subsequent retrieval when the server-side grant expires.

```mermaid
flowchart TB
    subgraph Device[User browser or phone]
        UI[React interface]
        MEMORY[Memory-only key holder]
        CRYPTO[Argon2id HKDF AES-GCM SHA-256]
        CLASSIFIER[Local document classifier]
        ASSERTCLIENT[Attribute assertion client]
        UI --> MEMORY
        MEMORY --> CRYPTO
        UI --> CLASSIFIER
        UI --> ASSERTCLIENT
    end
    EDGE[Nginx HTTPS boundary]
    subgraph Services[FastAPI application]
        AUTH[Authentication and MFA]
        VAULT[Vault ingestion and retrieval]
        SHARES[Share access]
        CONSENT[Application consent gateway]
        RISK[Policy and model scoring]
        FL[FL coordinator and evaluator]
        ASSERT[Assertion verifier]
        ADMIN[Administrative controls]
        OUTBOX[Transactional audit outbox]
    end
    subgraph Data[Private service network]
        PG[(PostgreSQL)]
        OBJ[(Ciphertext object store)]
        REDIS[(Redis state and broker)]
        SECRETS[Protected service secrets]
    end
    WORKERS[Audit scoring retention and notification workers]
    APPS[Registered recipient applications]
    NODES[Synthetic-data training nodes]
    UI --> EDGE
    APPS --> EDGE
    EDGE --> AUTH
    EDGE --> VAULT
    EDGE --> SHARES
    EDGE --> CONSENT
    EDGE --> ASSERT
    EDGE --> ADMIN
    EDGE --> FL
    VAULT --> PG
    VAULT --> OBJ
    SHARES --> PG
    SHARES --> OBJ
    CONSENT --> PG
    CONSENT --> OBJ
    AUTH --> REDIS
    AUTH --> PG
    AUTH --> SECRETS
    ASSERT --> PG
    ADMIN --> PG
    VAULT --> OUTBOX
    SHARES --> OUTBOX
    CONSENT --> OUTBOX
    ADMIN --> OUTBOX
    FL --> OUTBOX
    OUTBOX --> PG
    WORKERS --> PG
    WORKERS --> OBJ
    WORKERS --> REDIS
    WORKERS --> SECRETS
    RISK --> PG
    VAULT --> RISK
    SHARES --> RISK
    CONSENT --> RISK
    RISK --> REDIS
    FL --> REDIS
    FL --> OBJ
    FL <--> NODES
```

Arrows represent authorised responsibilities, not unrestricted network access. Nodes receive session messages and generate synthetic data; they do not receive database credentials, object-storage service keys or a user's document-download rights. Applications reach ciphertext through the consent gateway, not by connecting to the private bucket or database.

FastAPI contains modules with explicit responsibilities rather than requiring a separate microservice per feature. Multiple HTTP workers can serve requests while one logical audit writer serialises the chain. The coordinator's session ownership must also be explicit so two workers cannot aggregate the same round independently.

| Boundary | Functions | Forbidden shortcut |
| --- | --- | --- |
| Browser | Derivation, usable keys, plaintext classification, encryption, decryption, recipient wrapping | Sending the passphrase or usable keys to the vault API |
| API | Authentication, owner/scope checks, ciphertext delivery, metadata and job initiation | Decrypting documents to classify, preview or score them |
| Metadata database | Accounts, wrapped keys, category metadata, scopes, models, audit references | Plaintext document BLOBs or plaintext filenames |
| Object storage | Private encrypted objects and validated JSON artifacts | Public object listing or unrestricted direct-recipient bucket access |
| Redis | Expiring challenges, sessions, limits, broker and bounded event replay | Treating ephemeral state as the only durable audit history |
| Service secret store | JWT/TOTP protection and audit/artifact authentication material | Holding a universal user-vault decryption key |
| FL participant | Synthetic generation and local optimisation | Reading real vault documents or database records |
| Recipient application | Explicitly granted ciphertext and recipient-side decryption | Treating an API key as access to every user's documents |

## 19 Deployment topology and execution modes

```mermaid
flowchart LR
    B[Browsers] -->|HTTPS 443| EDGE[Nginx]
    APPS[Recipient apps] -->|HTTPS 443| EDGE
    EDGE --> STATIC[Built frontend assets]
    EDGE --> API[FastAPI workers]
    EDGE -->|WSS| COORD[Session coordinator]
    API --> PG[(PostgreSQL 15)]
    API --> REDIS[(Redis 7)]
    API --> OBJ[(Private MinIO or Supabase Storage)]
    API --> SECRET[Persistent service-secret store]
    WORK[Background workers] --> PG
    WORK --> REDIS
    WORK --> OBJ
    WORK --> SECRET
    COORD <--> PY[Python node]
    COORD <--> WEB[Browser node]
    COORD <--> LOCAL[In-process node]
```

Nginx serves the frontend and forwards `/api/v1`, health checks and approved WebSocket upgrades. Data services remain private. Shared deployments use valid HTTPS, TLS 1.3 at the documented edge, HSTS, Secure cookies, restricted Origins and persistent secret storage. Readiness for database/object/secret dependencies is distinct from process liveness.

The reference interactive FL engine is NumPy with interchangeable in-process and WebSocket transports. The same trainer, wire validator and aggregation rules apply to both. The in-process option provides the single-machine simulation; Python and browser participants provide an explicit device-based simulation. Each screen identifies its actual topology and synthetic-data source.

A container/Flower orchestration mode is a separate deployment variant. Three node containers mount separate synthetic datasets and have no route to PostgreSQL or the vault bucket. Flower is an orchestration/transport choice, not a different definition of the linear model or FedAvg. Background vault jobs can use Celery and Redis independently of the selected FL transport.

Supabase provides an alternate PostgreSQL/private-storage adapter. Backend-only service-role credentials may bypass provider row policies, so owner-scoped queries remain mandatory. Object-store provider changes do not change key ownership or grant semantics. A private bucket and least-privilege credentials are required for either provider.

## 20 Trust boundaries and threat model

| Threat | Expected protection | Remaining exposure |
| --- | --- | --- |
| Database theft | Wrapped keys do not disclose usable vault keys | Account hashes, categories, sizes, timestamps and access relationships |
| Bucket theft | Stored objects are encrypted | Sizes and storage identifiers |
| Database plus bucket theft | Still requires a user wrapping secret | Offline passphrase guessing remains possible; Argon2id increases its expense |
| Network observer | HTTPS and application-level document encryption | Endpoints, timing and transfer volume |
| Another ordinary user | Owner-scoped operations and grant checks | Their own authorised copies |
| Share recipient | Item scope and request-time expiry/revocation | Plaintext already downloaded can be retained or redistributed |
| Administrator using the product | Metadata-only management and audited actions | Can affect availability and account status |
| Compromised application server | Stored files remain client-encrypted | Malicious first-party code delivered to an unlocked browser can steal plaintext/keys |
| XSS, malicious extension or compromised device | CSP, no third-party scripts and memory-only state reduce exposure | Code executing in the unlocked origin/device can access data |
| Lost device | Lock/reload removes memory-only keys | An unlocked device can expose plaintext before locking |
| Ordinary FedAvg coordinator | Approved frames contain no raw rows | Individual updates can still permit statistical inference |
| Audit DB attacker without HMAC key | Cannot forge valid replacement entries | Can corrupt/delete data; independent verification/checkpoints detect inconsistency |

Client-side encryption does not imply that a malicious first-party website is unable to steal keys while a user unlocks it. A static CSP prevents some injection paths but cannot make deliberately malicious application code trustworthy. The product states confidentiality, authorisation, availability and statistical privacy as separate properties.

## 21 Security invariants and claim discipline

| ID | Contract |
| --- | --- |
| I1 | Vault plaintext, passphrase, PWK, usable KEK/DEKs, Share Keys and Recovery Keys are excluded from vault-backend payloads, stores and logs. |
| I2 | Backend cryptography handles account authentication, tokens, protected TOTP secrets, service HMAC/signatures and checksums, not user-key unwrapping. |
| I3 | Document bytes live in object storage; the database contains pointers, wrapped keys and metadata. |
| I4 | Access tokens and usable client keys live in memory, never localStorage, sessionStorage, IndexedDB or persisted state. The refresh token is an explicit httpOnly-cookie exception. |
| I5 | Share Keys travel in the URL fragment and memory; the recipient strips the fragment after reading it. |
| I6 | Sensitive actions emit through the transactional audit pipeline, not arbitrary direct chain writes. |
| I7 | Ownership derives from verified claims and scoped queries, not a caller-supplied user ID. Non-owned resources return 404. |
| I8 | Logging structurally excludes sensitive bodies and credential material. |
| I9 | Vetted crypto, authenticated encryption, random IVs and domain separation are mandatory. |
| I10 | Models use validated JSON, never executable pickle/joblib. |
| I11 | Expiry/revocation is enforced at request time, not only by a scheduled job. |
| I12 | Sensitive routes exclude third-party scripts and unsafe HTML injection and use restrictive CSP. |

The login password is necessarily presented to the authentication service over TLS; only its salted hash is retained. The vault passphrase is never submitted. A checksum protects against accidental mismatch, while trusted HMAC/signatures protect service records against forgery. An unkeyed digest does not authenticate an object if an attacker can rewrite both it and its digest.

## 22 Repository and module responsibility map

| Area | Responsibility |
| --- | --- |
| `frontend/src/crypto` | Framework-independent KDF, encodings, AEAD, wrapping, checksums and memory-only key holder |
| Auth and ceremony features | Registration, scoped credential transitions, login, recovery and one-time-secret interfaces |
| Vault features | Local classification, encrypted upload/download, decrypted-name presentation and locked degradation |
| Sharing and consent features | Exact item selection, client wrapping, recipient delivery and revocation |
| Risk and audit features | Versioned scores, recommendations, scoped history and integrity presentation |
| Admin features | Account/application metadata, alerts, audit checks and authorised model operations |
| FL feature | Lab, node, spectator, event reducer and reference browser trainer |
| `backend/app/api/v1` | Thin validated route layer with explicit guards and stable envelopes |
| `backend/app/services` | Transactional business rules and ownership/lifecycle enforcement |
| `backend/app/store` | User, key, file, object and expiring-state adapter protocols |
| `backend/app/core` | Security, configuration, errors, database wiring and redacted correlation logs |
| `backend/app/workers` | Idempotent audit, scoring, retention and notification jobs |
| `backend/migrations` | Versioned relational schema and role/constraint changes |
| `fl` | Synthetic generator, policy, model, trainer, aggregation, metrics, protocol, artifacts and transports |
| `infra` | Edge, private networks, service topology and secret-store bootstrap |
| `docs` and `CONTEXT` | Product, architecture, visual language, assurance and evaluation contracts |

Store protocols make provider choice replaceable. Their contracts include owner-scoped reads, explicit transaction boundaries, atomic token consumption and TTL behaviour. Sorting is allow-listed; adapter tests do not rely on arbitrary provider response shapes. Shared configuration is validated before serving rather than silently falling back to a development secret.

An optional server-side pepper wrapper can encrypt the already client-wrapped KEK blob before database storage. Removing that outer service layer returns only PWK-wrapped ciphertext to the browser. It never returns a usable KEK and does not change the user's passphrase requirement. Its availability/recovery policy is explicit because losing the service pepper can make even a correct user passphrase insufficient to retrieve the inner wrapper.

## 23 Authentication state machine and credential lifecycle

```mermaid
stateDiagram-v2
    [*] --> Unregistered
    Unregistered --> EmailPending: register
    EmailPending --> KeySetup: verify OTP and issue onboarding token
    KeySetup --> RecoverySaved: store opaque wrappers and confirm saved key
    RecoverySaved --> MFAPending: enrol authenticator
    MFAPending --> Ready: verify code and save backup codes
    Ready --> SignedOut: logout
    SignedOut --> MFAChallenge: password accepted
    MFAChallenge --> SignedInLocked: TOTP or backup code accepted
    SignedInLocked --> Unlocked: local passphrase unwrap
    Unlocked --> SignedInLocked: lock or reload
    Unlocked --> SignedOut: logout or authentication expiry
    SignedInLocked --> SignedOut: logout or authentication expiry
```

Email addresses are normalised and unique case-insensitively. Verified accounts cannot be silently overwritten through registration. An abandoned unverified signup can resume through a renewed verification flow. OTP delivery uses the configured email channel; ordinary responses do not disclose the OTP.

The documented login-password target is at least 12 characters and a breach-password check using a k-anonymity prefix interface with an explicit offline/error policy. Password hashes use the configured vetted password-hashing implementation. Tests mock the external checking service. Neither password strength nor MFA substitutes for possession of the vault passphrase.

Onboarding completion requires a KEK wrapper, a recovery wrapper, recovery acknowledgement and active MFA. The server records that the user acknowledged saving a key; it cannot prove the user physically wrote it down. A scoped token cannot upload or share documents before these gates are satisfied.

| Artifact | Lifetime | Location and consumption |
| --- | --- | --- |
| Onboarding JWT | 30 minutes | Separate browser-memory credential restricted to ceremony endpoints |
| Full access JWT | 15 minutes | Browser memory; issuer, subject, role, scope, MFA claim, expiry and `jti` verified |
| MFA session token | 5 minutes | Expiring server challenge, consumed exactly once after success |
| Refresh token | 7 days | Secure httpOnly SameSite=Strict cookie scoped to auth; server retains a hash and rotates it on use |
| Email OTP | 10 minutes | Expiring single-use challenge with attempt counter |
| Pending TOTP secret | Until enrolment completion/expiry | Protected pending service record and sensitive enrolment screen |
| Active TOTP secret | Until replaced/revoked | Authenticator copy and encrypted service-side verification copy |
| Ten MFA backup codes | Until used/regenerated | Shown once; only hashes retained; atomic single-use consumption |
| KEK and document keys | Unlocked browser lifetime | Memory only; cleared on lock/logout/reload |
| Recovery Key | Until recovery wrapping is replaced | User-held secret; usable copy absent from server |

JWT verification pins issuer and algorithm; `alg:none`, wrong issuer/scope, expiry and a blacklisted token ID fail. Admin checks require the admin role together with full-scope/MFA-complete authentication. An ordinary profile edit cannot elevate roles.

TOTP verification tracks the accepted time counter and rejects reuse of an accepted or older counter. Failed code attempts leave a valid challenge available for bounded retries; they do not grant unlimited retries. Successful verification consumes the challenge and clears the applicable failure count. Backup-code removal is atomic so concurrent submissions cannot spend a code twice.

Refresh atomically consumes the old token hash and replaces it. Logout invalidates refresh state, blacklists the access-token ID for its remaining lifetime, expires the cookie and clears browser keys. Cookie-authenticated actions use the configured CSRF defence and Origin checks in addition to SameSite. Incomplete onboarding and a full login keep distinct client credential slots so resuming a ceremony does not accidentally use the wrong scope.

## 24 Cryptographic parameters formats and associated data

The baseline KDF is Argon2id with memory 65,536 KiB, three iterations, parallelism one and a fresh 16-byte salt. Its output enters HKDF-SHA256 with the `vault/pwk/v1` purpose label to derive a 32-byte PWK. The parameters and their version travel with the wrapper; unlocking reads those stored values rather than applying a newer default to an older vault.

AES-256-GCM uses 32-byte keys, a fresh random 12-byte IV and a 16-byte authentication tag. Every encryption, including wrapping and filename encryption, gets a new IV from a cryptographically secure random source. Domain separation and associated data bind operations to their intended purpose and resource identity.

| Operation | Key | Associated-data context | Stored values |
| --- | --- | --- | --- |
| PWK wraps KEK | PWK | `vault/pwk/v1` | IV plus authenticated KEK ciphertext |
| Recovery wraps KEK | Recovery Key | `vault/meta/v1` | Recovery IV plus authenticated KEK ciphertext |
| KEK wraps DEK | KEK | `vault/dek/v1:{data_id}` | Opaque wrapped-DEK blob |
| File bytes | DEK | `vault/meta/v1:{data_id}` | File IV plus ciphertext/tag |
| Filename | DEK | `vault/meta/v1:name:{data_id}` | Filename IV plus ciphertext/tag |
| Human-share DEK wrap | Share Key | `vault/share/v1:{share_id}:{data_id}` | Base64 of IV followed by authenticated wrapped DEK |
| Application-recipient DEK wrap | Grant/recipient key | Versioned context binding grant, recipient and file | Opaque recipient wrapper; no usable grant key at vault server |

The client creates the file identity before encrypting. The server validates and adopts it and rejects duplicate IDs without overwriting an existing object. Changing the ID after encryption would change AAD and fail decryption. UUID-based logical IDs and the compact reference `dat_` plus 16 lower-case hexadecimal characters are versioned identifier representations; a deployed flow uses one consistent representation end to end.

Binary transport fields use explicit Base64 encoding. Wrapped blobs can contain `IV || ciphertext || tag`. A compatibility decoder receiving an additional separate IV recognises whether the prefix is already embedded and strips it exactly once. Invalid encodings, IV lengths and inconsistent formats fail validation rather than being guessed into a usable value.

Base58Check Recovery Keys carry a checksum validated before GCM unwrapping. Display grouping and accepted whitespace are normalised without changing key bytes. Non-extractable CryptoKey handles are used where required wrapping/export operations allow them. Plaintext buffers are kept short-lived, without claiming guaranteed physical zeroisation of JavaScript memory.

The client uses typed failures: `WrongPassphrase`, `TamperedCiphertext` and `ChecksumMismatch`. Authentication failure never turns into a plaintext fallback. Decrypted filenames, keys and passphrases are excluded from persistent app state, query caches, telemetry and crash-report payloads.

## 25 Recovery passphrase replacement and password reset

Recovery starts in an authorised account/recovery context. The browser fetches the opaque recovery wrapper, validates the entered Recovery Key and decrypts the original random KEK locally. It derives a new PWK from a new passphrase/salt, re-wraps the same KEK and creates a fresh recovery wrapper. Replacement metadata commits atomically. Existing DEKs remain unchanged when the KEK is unchanged, preserving document access.

The new Recovery Key is displayed in a new one-time ceremony. Replacing stored wrappers prevents normal retrieval of old wrappers; it does not invalidate an old Recovery Key against an encrypted KEK backup already copied elsewhere. Strong revocation of copied KEK wrappers requires KEK rotation and re-wrapping all document keys under an explicit transactional migration design. Passphrase replacement does not retrospectively destroy previously exported key material.

Account-password change/reset updates authentication credentials only. It never decrypts the vault or creates a substitute usable KEK. Losing both the vault passphrase and Recovery Key leaves no server-side decryption recovery route. The UI clearly distinguishes account reset, MFA recovery and vault recovery.

## 26 Upload transaction download integrity and local classification

The documented upload policy is at most 50 MB, checked by browser, edge and API. Its configuration defines plaintext/ciphertext limits and multipart/tag overhead consistently so a boundary-size allowed file is not rejected by a contradictory downstream limit. Coarse-pointer devices receive an additional warning above 15 MB; that warning does not pretend to measure every phone's memory capacity.

Classification runs before encryption. It uses magic bytes, filename rules and text-extractable patterns including PAN, IFSC, account numbers and Aadhaar with a Verhoeff check. It returns category/confidence without sending extracted text away. Unsupported document formats use available local signals and do not receive fabricated content-analysis results. The user explicitly chooses Keep mine or Use suggestion when categories disagree.

Document/KDF work uses a worker-backed interface so UI progress corresponds to actual validation, derivation, encryption and upload. A separate small-data browser FL trainer can yield between epochs on the main thread. These scheduling policies are not interchangeable merely because both run in a browser.

The upload payload contains ciphertext, client file ID, wrapped DEK, file/name IVs, ciphertext checksum, encrypted name and approved coarse metadata. The API streams through a size counter and SHA-256 calculation. It rejects malformed identities, invalid metadata, duplicate IDs and digest mismatch before accepting a visible file record.

The object is stored before the metadata record becomes visible. If metadata insertion fails, compensation removes the object; an orphan sweep covers interrupted compensation. Blob keys are write-once unique owner/subject-scoped names. Retries use an explicit operation identity rather than accidentally replacing an unrelated object.

Lists expose encrypted filename/key fields needed by the owner browser. Name search is local; the interface identifies whether it searches loaded pages or all locally available names. Server sorting is limited to an allow-list such as upload time, size and risk. Arbitrary sort text never becomes a SQL identifier.

Download fetches authorised active ciphertext, verifies SHA-256, unwraps the DEK with the correct file AAD and authenticates/decrypts the file locally before saving. A checksum detects a mismatch; GCM provides keyed integrity. A server-side scanner cannot inspect the hidden original document by scanning AES-GCM ciphertext. Best-effort scan labels never claim a file is malware-free.

## 27 Share capabilities and recipient cryptography

A share names 1–50 owned active items, advisory permission and bounded expiry. Presets are one hour, 24 hours and seven days; custom expiry is capped at 720 hours in the reference contract. The browser mints share identity before share-context wrapping, generates a fresh 256-bit Share Key and re-wraps selected DEKs with share/file-bound AAD.

The backend stores a SHA-256-derived proof hash and opaque recipient wrappers, not the key. `X-Share-Proof` is a retrieval capability derived by the recipient browser. It is not the decryption key, but it is sensitive authorisation material and must not appear in ordinary logs. Comparison is constant time. The compact reference share ID is `shr_` plus 16 lower-case hexadecimal characters; a collision returns a conflict rather than overwriting a recipient package.

The recipient reads and validates the fragment, strips it from history, derives its proof, obtains active-share metadata and decrypts names locally. No third-party script, analytics or referrer receives the key. Per-file download/decrypt requires an explicit user action.

```mermaid
sequenceDiagram
    participant O as Owner browser
    participant S as Share service
    participant R as Recipient browser
    O->>O: Generate Share Key and wrap selected DEKs
    O->>S: Share metadata proof hash and opaque wrappers
    S-->>O: Share identity and expiry
    O-->>R: User-delivered full link with fragment key
    R->>R: Read fragment then strip history
    R->>S: Access using derived proof
    S->>S: Check active state expiry and item membership
    S-->>R: Ciphertext metadata and wrapped DEKs
    R->>R: Decrypt on explicit action
    O->>S: Revoke
    R->>S: Next retrieval
    S-->>R: Generic unavailable response
```

Request-time queries check revoked state, expiry and membership together. Display-expiry jobs do not enforce security. Invalid, expired and revoked links share a neutral unavailable result. A hash cannot reconstruct the full link after the browser loses the key, so management screens do not promise to redisplay it after reload. Read/Download labels are advisory; recipients can retain plaintext already received.

## 28 Consent key delivery and application assurance

An application record contains name, organisation, security rating, redirect URI, active state and a hashed API key shown once at registration. The displayed rating is a registry attribute, not a guarantee. A request binds the requester, authorised destination-user context, purpose, items/categories, permission and duration. Approval chooses an exact item set and cannot silently include future category uploads.

The reference human-assisted integration creates a consent record and encrypted recipient package whose secret the user delivers out of band, like a share link. A backend application cannot automatically read a browser URL fragment or fetch a usable grant key from the vault server.

Recipient-public-key delivery is a distinct integration mode: the registry binds a verified encryption public key/version to the application; the user's browser encrypts the grant key or DEKs for that recipient. The application holds the private key. Algorithm, authenticated key provenance and rotation are part of the selected mode. Neither integration gives the vault API a decryption secret.

An app API key authenticates an application, not permission to read arbitrary user records. A grant token binds one app, grant, expiry and item scope. Every listing/stream checks registration, active/unexpired/unrevoked grant, correct application, active file and membership. Revocation updates authoritative state and invalidates cached credentials; a still-unexpired token does not override a revoked grant. Deregistration revokes associated grants.

```mermaid
sequenceDiagram
    participant A as Recipient application
    participant G as Consent gateway
    participant U as Owner browser
    participant D as Grant store
    A->>G: Request purpose scope and duration
    G->>D: Record pending request
    U->>G: Review inbox
    G-->>U: Requester and exact scope
    U->>U: Choose items and wrap recipient keys
    U->>G: Approve with opaque wrappers
    G->>D: Store grant and history
    A->>G: App credential plus grant identity
    G-->>A: Scoped short-lived token
    A->>G: Retrieve permitted encrypted item
    G->>D: Recheck scope expiry and revocation
    G-->>A: Ciphertext and recipient-wrapped key
    U->>G: Revoke
    G->>D: Mark revoked and invalidate token state
    A->>G: Subsequent retrieval
    G-->>A: Denied
```

Authorisation is checked before streaming starts. Already-delivered ciphertext/plaintext and an already-running stream have a documented boundary; revocation cannot recall bytes a recipient possesses. Request and history records preserve who granted what, to whom, for which purpose and until when.

## 29 Attribute assertions and proof assurance contract

An attribute request asks for a predicate such as age above a threshold or income eligibility, rather than the full source document. It binds application, purpose, threshold, request nonce and expiry. The user reviews exactly what will be disclosed. Result tokens bind issuer, pseudonymous subject, audience, claim, request/assertion IDs, assurance method and expiry.

A signed assertion authenticates an issuer/client statement; a signature alone does not verify the underlying fact. Cryptographic proof mode requires a vetted range/predicate-proof scheme, fixed statement/encoding, verifier parameters and proof-size bounds. A hash/HMAC commitment plus a client boolean is not a zero-knowledge proof.

Proofs bind nonce, audience, commitment and issuer-backed credential where a real-world fact is claimed. Proving a user-chosen number exceeds 18 does not establish an authentic DOB. The witness, raw document, exact DOB and identity numbers remain on the prover device. Public inputs include only the selected predicate, commitment, proof and required issuer/request context.

The documented `/api/v1/zk` route namespace can serve these contracts, while the interface names the actual assurance mode. Expired assertions, wrong audience, unsupported scheme, invalid proof and replayed request contexts are rejected without echoing the private witness. Manual identity review receives only a specifically shared recipient package and never a universal admin plaintext path.

## 30 Policy scoring and experiment scoring contracts

The product policy and reference training experiment use different documented normalisations. Their identities travel with score records and artifacts; they must not be conflated merely because both have five inputs.

The product policy is `clamp(40W + 15S + 10A + 15C + 20L, 0, 100)`. Category weights W are Medical/Identity 1.0, Financial 0.85, Location/Communication 0.6 and Other 0.3. Share tiers S are 0.0 for none, 0.5 for one, 1.0 for two through four and 2.0 for five or more. A is age/retention capped at 1.5; C is the category-mismatch flag and L indicates an active share longer than 30 days or indefinite. S and A can exceed one, making the final cap important.

The reference synthetic label policy instead uses `min(shares,5)/5` and `min(age_ratio,1.5)/1.5`. Its model-input age feature is capped at 1.0. Those exact choices produce the reference MAEs in the overview. They are not measured outcomes for a different tiered policy. An artifact trained for a product policy must match its versioned labels, preprocessing and inference contract.

Re-scoring follows upload/classification, category override, share create/revoke/expiry, relevant consent changes, daily age progression, explicit rescan and model activation/rollback. Jobs identify queued/running/finished/failed states. Each assessment retains file, policy, model, rule/model/combined scores, band, recommendation and time.

The four bands are below 30 Low, 30 to below 60 Medium, 60 to below 80 High and 80–100 Critical. Boundary tests include 29.9/30, 59.9/60 and 79.9/80. Recommendations name concrete exposure controls, not an alleged probability of a future breach.

## 31 Synthetic distributions and deterministic generator design

The reference generator derives NumPy streams from SHA-256 of profile and split names. Sensitivity is Gaussian with standard deviation 0.12, clipped to 0–1. Shares are Poisson draws clipped to 0–12. Age ratios are Gamma draws with shape twice the profile mean and scale 0.5, clipped to 0–3. Mismatch and long-expiry flags are Bernoulli draws.

| Profile | Sensitivity mean | Mean shares | Mean age ratio | Mismatch probability | Long-expiry probability |
| --- | --- | --- | --- | --- | --- |
| bank | 0.82 | 0.6 | 0.25 | 0.10 | 0.05 |
| hospital | 0.74 | 1.1 | 0.95 | 0.15 | 0.25 |
| mobile | 0.34 | 3.4 | 1.30 | 0.30 | 0.45 |

Each contributes 500 training rows and 250 independent test rows. The clean target is the reference rule divided by 100; training adds Gaussian noise of standard deviation 0.05 on that normalised scale, then clips to 0–1. Evaluation uses the clean target. No document, name, real financial/medical row or personal identifier enters the generator.

An extended session can define a separate local training/validation split. Its node diagnostic evaluates the incoming global model on local validation before that round's optimisation. The split and its counts belong to the generator/session version; local validation is not the 750-row shared held-out benchmark, and its examples are not reused to report a falsely independent test result.

A cross-language engine is a distinct versioned generator. It defines 32-bit FNV-1a seed derivation, Mulberry32 integer masking, Fisher–Yates shuffle, Box–Muller Gaussian draws with the uniform value clamped away from zero, and a fixed draw order. Golden vectors cover PRNG values, rows, policy outputs and a local training round. Matching seed labels do not make NumPy's PRNG bit-identical to this engine.

An extended profile interface can include a government preset and organisation-specific policy multipliers. Every preset must specify its complete distributions, row count, label rule, generator version and vectors. A profile name alone does not establish invented parameter values or benchmark results.

Reproducibility metadata records profile order, generator/feature/policy version, seed derivation, train/test dataset hashes, optimisation settings and runtime fingerprint. Same-environment determinism and cross-runtime tolerance are different tests; neither is silently substituted for the other.

## 32 Local optimiser and aggregation mathematics

The model has a five-element coefficient vector and scalar intercept. For a batch of m rows, `prediction = Xw+b`, `error = prediction−target` and MSE is the mean of squared errors. Local updates subtract learning rate times `2/m × Xᵀerror` from w and `2 × mean(error)` from b. These gradients remain local; the transport sends trained parameters.

Reference settings are 15 rounds, eight local epochs each, batch size 32, learning rate 0.08 and training seed base 42. Every round begins from one shared global model. Shuffling uses a reproducible profile/round stream. Independent local-only comparisons train for the matching total epoch budget.

FedAvg weights each entire parameter vector, including the intercept, by the accepted participant's sample count. With 100 and 300 samples, weights are 0.25 and 0.75; coefficients 1 and 3 average to 2.5 and intercepts 2 and 6 average to 5. One participant is the identity case. Empty sets and non-positive sample totals are errors.

The coordinator validates the count against the participant's assigned synthetic data contract rather than letting a node invent a huge n to dominate. Partial rounds use only accepted counts, subject to minimum count and participation ratio. The declared participant population and accepted set remain visible to the admin evidence contract.

## 33 FL lifecycle and failure states

```mermaid
stateDiagram-v2
    [*] --> Created
    Created --> Lobby: config validated
    Lobby --> Running: start with eligible nodes
    Running --> Collecting: broadcast global model
    Collecting --> Validating: frames or round timeout
    Validating --> Aggregating: sufficient accepted updates
    Validating --> Skipped: insufficient participation
    Aggregating --> Evaluating: weighted model
    Evaluating --> Running: next round
    Evaluating --> Done: final round
    Skipped --> Running: skip budget remains
    Skipped --> Aborted: consecutive skip limit
    Lobby --> Aborted: admin abort
    Running --> Aborted: admin abort
    Collecting --> Aborted: admin abort
    Done --> [*]
    Aborted --> [*]
```

A session binds identity, dataset configuration, profiles, rounds, local epochs, optimiser, minimum participation, timeout and transport/aggregation mode. One authorised identity occupies a profile slot. Reconnection resumes that identity using its credential; an unrelated device cannot evict it by claiming the same profile name.

Updates bind session, node and round. At most one is accepted for each tuple. Old, future, duplicate, cross-session and late-after-finalisation frames are rejected. A session-scoped device credential/signature supports identity and replay resistance and never appears in a URL.

Ordinary timeout excludes a missing node for that round. Below `min_nodes` produces `round_skipped`; two consecutive insufficient-participation skips abort the reference session. Abort reaches all roles and emits an audit event. No late update silently revises an already published model.

The interface distinguishes waiting, training, accepted, rejected, disconnected, timed out, skipped, completed and aborted. A phone is asked to keep its node tab foregrounded. Wake Lock is best effort and is not a guarantee against timer throttling or background suspension.

## 34 Wire protocol authentication bounds and abuse controls

In-process queues and WebSockets pass through the same encode/decode contract. Nodes authenticate in the first `/ws/node` message; viewers authenticate in the first `/ws/view` message. Admin JWTs receive the head-console projection; one-time tickets receive aggregate spectator scope. Join codes/tickets are excluded from paths, query strings and QR content. The QR opens a page that asks for the secret separately.

Spectator tickets are admin-minted, single-use and valid ten minutes. The server validates Origin. Reference limits include ten join attempts per minute per IP, 12 session sockets, 15-second pings and 60-second idle closure. Per-socket frame/byte limits and total session budgets remain in force after authentication.

| Message family | Meaning | Role boundary |
| --- | --- | --- |
| `hello` | Session/profile identity and join authentication | Node channel only |
| `welcome` | Assigned participant and public configuration | No other node credentials |
| `round_start` | Global coefficients/intercept and round | Needed by authenticated trainers |
| `update` | Own local coefficients/intercept and count | Coordinator ingestion, never public broadcast |
| `receipt` | Actual-frame digest and acceptance | Sending node only |
| `round_done` | Aggregate model digest, metrics and participant count | Spectator-safe projection |
| `fedavg_check` | Independent aggregate recomputation | Admin only |
| Lifecycle/errors | Timeout, rejection, skip, abort and completion | Sanitised role-specific context |

Application frames are UTF-8 JSON objects no larger than 2,048 bytes, checked before parsing. Unknown types, undeclared fields, invalid UTF-8, wrong container types and record-shaped fields are rejected. Weights contain exactly five finite numbers; the intercept is separately finite. The reference absolute bound is 1,000. Counts are true integers from 1 to 100,000, not booleans. Round values must match the authorised positive round; strings/profile enums have fixed limits.

Logs contain type, direction, time, size, permitted session context and digest, not complete frames, codes, tokens or usable secrets. A record-shaped rogue example demonstrates schema enforcement; a well-formed poisoned vector is handled by a separate statistical validation policy.

## 35 Server-side evidence projection and event replay

```mermaid
flowchart LR
    E[Internal coordinator event] --> P[Server role projection]
    P --> A[Admin individual updates and verifier]
    P --> N[Node own receipt]
    P --> V[Spectator aggregate round summary]
```

Projection occurs before serialising onto each socket. A React visibility toggle is not isolation. Public payloads have no local sample count, node identifier or individual parameter vector. A participant receives its own receipt, not another node's receipt or update. Global parameters supplied for training are a data-plane requirement, distinct from private update evidence.

Admin update evidence contains round, node/profile, w, b, n, size, received-frame digest and receive time. A node receipt contains its own round and server-derived actual-frame digest. Public summaries contain aggregate MAE, model digest, accepted-node count and permitted total bytes.

The independent FedAvg check uses accepted submissions. Only the admin can re-average private vectors in its browser. Spectators verify consistency with published aggregate/artifact digests; they cannot independently prove the private aggregate's arithmetic from withheld inputs.

The server transfer log is append-only with sequence, time, direction, node context, round, byte count, hash, validation/norm and accepted state. A previous-entry digest exposes editing. Routine logs retain sizes/hashes instead of duplicating raw vectors; authorised parameter inspection has its own access-controlled surface.

Events have sequence, time, type and data. A last-500-event ring buffer supports `since` replay. Reconnect supplies a snapshot and available events; an older gap is explicit. Slow viewers have bounded queues and receive a lagged/resynchronise result instead of holding up training or accumulating unbounded memory.

Temporary `fl_session` and `fl_artifact` cache entries can use seven-day TTLs. Durable deployment provenance and privileged-action audit records have separate persistence contracts. A cache expiry does not erase the audit history of who activated a model.

## 36 Poisoning controls and optional masked aggregation

Strict schemas do not stop valid-looking malicious vectors. The session publishes per-update delta/norm bounds, an outlier policy, sample-count eligibility and minimum participation. Rejections identify the policy and round. The service does not tune bounds silently to force a chart to improve.

The optional secure-aggregation teaching mode uses X25519 pairwise agreement, HKDF-SHA256 mask streams, fixed-point scale `2^16` and modulus `2^48`. Nodes mask their sample-weighted coefficients/intercept: one side adds each pair mask and the other subtracts it. The sum cancels all pair masks; division by total n yields the weighted average within fixed-point tolerance. Counts remain clear under this documented mode.

Numeric bounds define fixed-point overflow, signed decoding and compatible session parameters. The coordinator stores masked vectors only and emits no alternate plaintext update. If any required node misses a submission, the entire masked round is dropped; this construction has no dropout recovery. Browser participation requires the supported X25519 capability and secure context.

Participant public keys and key-transcript hashes must be authenticated/bound to prevent an active coordinator substituting keys. Without that property, the mode is explicitly protection against a passive coordinator. Masking does not automatically provide differential privacy, defeat poisoned training or prove institutional identity.

Acceptance compares aggregates within `1e-4` over the declared seed set and verifies no plain individual update reaches cache/logs/events in masked mode. Correlation checks on mask appearances are diagnostics, not cryptographic proofs. Ordinary and masked modes expose different admin evidence; the interface labels the selected mode.

## 37 Evaluation budgets parity and artifact provenance

Comparisons identify mean local-only models, pooled SGD and pooled least squares where computed, with the same held-out set and explicit training budgets. Least squares minimises its training objective, not a guaranteed minimum error on every unseen test set. High-risk agreement thresholds both prediction and clean reference at 0.60; it is not a separately trained classification model.

For normalised predictions `p_i` and clean targets `y_i`, score-point MAE is `100 × mean(abs(p_i−y_i))`. R-squared is `1−sum((y_i−p_i)^2)/sum((y_i−mean(y))^2)`, with an explicit constant-target convention. High-risk agreement is the fraction for which `(p_i >= 0.60)` equals `(y_i >= 0.60)`. Relative local-only improvement is `100 × (1−MAE_fed/MAE_local)`; pooled error gap is `100 × (MAE_fed/MAE_pooled−1)`. Division-by-zero baseline cases have a defined non-percentage display instead of an infinite or misleading percentage.

The learning targets include round-15 MAE at most 0.8 times mean local-only MAE and at most 1.15 times the pooled closed-form reference, with the documented two-percent stability allowance after early rounds. These are acceptance criteria rather than claimed outcomes for every generator/policy. Gates cannot be met by quietly changing labels or easing thresholds.

Parity targets include generated values within `1e-9`, one local training round within `1e-8` and coordinator/transport equivalence within `1e-6`. Golden data is regenerated from the defined Python engine and checked by TypeScript in the same verification flow. Thread/BLAS/accumulation order and canonical rounding matter for exact hashes; cross-runtime comparisons retain explicit tolerances.

Artifact JSON binds schema/version, session, profiles, generator, dataset hashes, feature order/preprocessing, label policy, w/b, hyperparameters, metrics and time. SHA-256 covers a defined canonical payload excluding its own digest field. Trusted HMAC/signature metadata or an independently protected expected digest authenticates provenance; rewriting both weights and checksum cannot authorise deployment.

Activation validates schema, provenance, finite values, feature/policy compatibility and held-out acceptance, then atomically deactivates the previous version and activates the eligible one. Rollback selects a previously authorised artifact, records the action and re-scores affected files. Views show model and source-session identity, not only an AI-enabled badge.

If the target is the exact rule score, rule-only imitation error can be zero. A noisy learned regressor beating local-only SGD does not establish that blending it improves the exact oracle. The deployment gate evaluates the final blend under the intended product target and retains rule-only authority when the blend is ineligible.

## 38 Complete route and message interface catalogue

REST routes use the documented versioned namespace. Body/response concepts below define the client-custody, encrypted-filename and role-projection contracts. Object-delivery responses can stream ciphertext while using structured error envelopes before streaming starts.

| Method | Full path | Authorisation | Input | Output | Behaviour |
| --- | --- | --- | --- | --- | --- |
| POST | /api/v1/auth/register | Public challenge; rate limited | `{email, password, name, mobile?}` | `201 {user_id, message: "OTP sent"}` | Password hashed (bcrypt), OTP to email. Rate: 3/min/IP |
| POST | /api/v1/auth/verify-otp | Public challenge; rate limited | `{email, otp_code}` | Verified flag and 30-minute onboarding-scoped JWT | OTP valid 10 min, max 5 attempts then lockout 15 min |
| POST | /api/v1/auth/register-kek | Onboarding scope | `{wrapped_kek_b64, salt_b64, kdf_params}` | `200 {kek_id}` | Stores opaque client PWK-wrapped random KEK; never unwraps it |
| POST | /api/v1/auth/register-recovery | Onboarding scope | `{wrapped_kek_b64, iv_b64}` | `200 {backup_id}` | Opaque Recovery-Key-wrapped KEK backup only |
| GET | /api/v1/auth/recovery-backup | Onboarding scope | `—` | `200 {recovery_wrapped_kek, iv}` | Returns the recovery-wrapped KEK backup for client-side unwrapping during vault recovery |
| POST | /api/v1/auth/recover-vault | Onboarding scope | New opaque passphrase/recovery KEK wrappers, salt, KDF version and acknowledgement | `200` | Atomic replacement; unchanged KEK preserves existing DEKs |
| POST | /api/v1/auth/mfa/enroll | Onboarding scope | Enrolment context and TOTP where required; user derived from token | `200 {qr_uri, secret, issuer}` | TOTP secret encrypted at rest |
| POST | /api/v1/auth/mfa/verify | Onboarding scope | Enrolment context and TOTP where required; user derived from token | `200 {backup_codes: string[10]}` | Confirms enrollment, backup codes shown once (hashed at rest). These are MFA backup codes, not vault recovery keys |
| POST | /api/v1/auth/login | Public challenge; rate limited | `{email, password}` | `200 {mfa_required: true, session_token}` | Step 1 of login — password check only |
| POST | /api/v1/auth/login/mfa | Expiring MFA session | `{session_token, totp_code}` | 15-minute access token and Secure httpOnly rotated refresh cookie | Step 2 — TOTP check, issues JWT pair |
| POST | /api/v1/auth/login/mfa/backup | Expiring MFA session | `{session_token, backup_code}` | 15-minute access token and Secure httpOnly rotated refresh cookie | Alternate MFA with one-time backup code |
| POST | /api/v1/auth/refresh | Refresh cookie and CSRF/Origin checks | httpOnly refresh cookie; no refresh-token JSON field | Rotated refresh cookie and memory access token | Refresh token rotation — old token invalidated |
| POST | /api/v1/auth/logout | Authenticated account; full scope where required | `—` (Bearer token) | `200` | Blacklists token in Redis |
| POST | /api/v1/auth/password/change | Authenticated account; full scope where required | `{old_password, new_password}` | `200` | Changes login password only. Does NOT affect vault passphrase or KEK |
| GET | /api/v1/auth/me | Authenticated account; full scope where required | `—` | `200 {user profile}` | Current user info |
| POST | /api/v1/vault/upload | Full user; owner scope | Multipart ciphertext, client data_id, wrapped DEK, file/name IVs, encrypted filename, checksum and coarse category metadata | `201 {data_id, object_key, auto_category, mismatch_flag}` | Client validates file type/size pre-encryption. Backend stores blob in MinIO, never decrypts. |
| GET | /api/v1/vault/files | Full user; owner scope | `?page=&limit=&category=&status=&sort=` | Structured result: {files: [typed item records], total, page} | Paginated file listing with filters; owner query and encrypted filename metadata, locally searched names |
| GET | /api/v1/vault/files/{data_id} | Full user; owner scope | `—` | `200 {metadata, risk_score, classification, sharing_status}` | File detail (metadata only, not the blob) |
| GET | /api/v1/vault/files/{data_id}/download | Full user; owner scope | `—` | `200 {encrypted_blob, wrapped_dek, iv, checksum}` | Returns encrypted blob + wrapped DEK. Client unwraps DEK via KEK, then decrypts file in browser |
| DELETE | /api/v1/vault/files/{data_id} | Full user; owner scope | `—` | `200 {deleted: true}` | Deletes blob from MinIO + voids DEK + retains audit stub |
| GET | /api/v1/vault/categories | Full user; owner scope | `—` | Structured result: {categories: [typed item records]} | List all data categories with sensitivity levels |
| GET | /api/v1/vault/stats | Full user; owner scope | `—` | `200 {total_files, by_category, total_size, risk_summary}` | Dashboard summary stats |
| PATCH | /api/v1/vault/files/{data_id}/classification | Full user; owner scope | `{user_category}` | `200 {updated_classification}` | User overrides auto-classification |
| POST | /api/v1/shares | Full user; owner scope | Owned item IDs, expiry, advisory permission, proof hash, recipient-wrapped DEKs and share context | Share identity, expiry and metadata; browser assembles fragment-key link | Client generates temp share key, re-wraps DEKs, sends re-wrapped DEKs. Key in hash fragment (client-side only) |
| GET | /api/v1/shares | Full user; owner scope | `?status=&page=&limit=` | Structured result: {shares: [typed item records], total} | List user's outgoing share links |
| GET | /api/v1/shares/{share_id} | Full user; owner scope | `—` | `200 {share detail + files + access_count}` | Share detail with list of included files |
| DELETE | /api/v1/shares/{share_id} | Full user; owner scope | `—` | `200 {revoked: true}` | Immediate revocation — share record invalidated, link returns 404 |
| GET | /api/v1/shares/{share_id}/access | Share proof capability; active unexpired item scope | X-Share-Proof capability and URL resource identities; no Share Key | Structured result: {files: [{data_id, encrypted filename fields, content_type, size, rewrapped_dek}typed item records], expires_at} | Generic 404 for invalid/revoked/expired; no usable Share Key sent to backend |
| GET | /api/v1/shares/{share_id}/download/{data_id} | Share proof capability; active unexpired item scope | X-Share-Proof capability and URL resource identities; no Share Key | `200` binary stream | Generic 404 for invalid/revoked/expired; no usable Share Key sent to backend |
| POST | /api/v1/consent/requests | Registered application and authorised destination-user context | `{application_id, data_category, requested_items[], permission_type, purpose, expiry_days}` | `201 {request_id, status: "pending"}` | Application submits data access request |
| GET | /api/v1/consent/requests | Full user; owner scope | `?status=pending&page=` | Structured result: {requests: [typed item records]} | User views incoming access requests needing approval |
| POST | /api/v1/consent/grants | Full user; owner scope | `{request_id, application_id, data_ids[], rewrapped_deks[], expiry_date}` | `201 {grant_id, grant_token, expires_at}` | User approves request; client re-wraps DEKs with app grant key |
| GET | /api/v1/consent/grants | Full user; owner scope | `?status=active&page=&limit=` | Structured result: {grants: [typed item records], total} | List user's active consent grants |
| DELETE | /api/v1/consent/grants/{grant_id} | Full user; owner scope | `—` | `200 {revoked: true}` | User revokes consent; immediately invalidates grant token and blocks app access |
| POST | /api/v1/consent/app/token | Application API credential plus active matching grant | `{application_id, api_key, grant_id}` | `200 {grant_token, expires_in}` | App authenticates and obtains scoped access token for active grant |
| GET | /api/v1/consent/app/data | Application-bound grant token; expiry/revocation/item checks | Header: `Authorization: Bearer <grant_token>` | `200 {items: [{data_id, encrypted name fields, category, rewrapped_dek, content_type}]}` | App fetches list of permitted files and re-wrapped DEKs |
| GET | /api/v1/consent/app/data/{data_id} | Application-bound grant token; expiry/revocation/item checks | Header: `Authorization: Bearer <grant_token>` | `200` binary stream | App streams permitted encrypted blob. Backend verifies active consent before streaming |
| GET | /api/v1/consent/applications | Full user; owner scope | `?search=` | Structured result: {apps: [typed item records]} | List registered recipient applications |
| GET | /api/v1/consent/history | Full user; owner scope | `?page=&limit=` | Structured result: {history: [typed item records]} | Full consent change history for the user |
| GET | /api/v1/risk/scores | Full user; owner scope | `?category=&min_score=&max_score=&page=` | Structured result: {assessments: [typed item records]} | All risk assessments for user's files |
| GET | /api/v1/risk/scores/{data_id} | Full user; owner scope | `—` | `200 {risk_score, rule_score, ml_score, risk_category, scoring_mode, recommendation, model_info}` | Per-file risk detail. `scoring_mode`: `rule_only` or `dual`. |
| POST | /api/v1/risk/rescan | Full user; owner scope | `{data_id?}` | `202 {job_id}` | Trigger re-scoring (single file or all). Async via Celery |
| GET | /api/v1/risk/summary | Full user; owner scope | `—` | `200 {overall_score, high_risk_count, recommendations[]}` | Aggregated risk dashboard data |
| GET | /api/v1/fl/models | Admin role plus full scope and MFA | `—` | Structured result: {models: [typed item records]} | List all FL models |
| POST | /api/v1/fl/sessions | Admin role plus full scope and MFA | Profiles, dataset/policy/feature versions, rounds, epochs, optimiser, seed, timeout, participation and mode | Session ID and validated lobby configuration | Start a new FL training session |
| GET | /api/v1/fl/sessions | Admin role plus full scope and MFA | `?status=&page=` | Structured result: {sessions: [typed item records]} | List training sessions |
| GET | /api/v1/fl/sessions/{session_id} | Admin role plus full scope and MFA | `—` | `200 {session detail + per-node metrics + admin-scoped transfer evidence}` | Full configuration, per-node diagnostics and evidence; not public |
| GET | /api/v1/fl/nodes | Admin role plus full scope and MFA | `—` | Structured result: {nodes: [typed item records]} | List federated nodes (simulated containers) |
| GET | /api/v1/fl/sessions/{session_id}/logs | Admin role plus full scope and MFA | `—` | Structured result: {transfer_log: [typed item records]} | Network transfer log showing validated-model-parameters-only traffic |
| POST | /api/v1/fl/models/{model_id}/deploy | Admin role plus full scope and MFA | `{source_session_id}` | `200 {deployed: true, model_version, scoring_mode: "dual"}` | Deploy trained FL model to risk engine |
| GET | /api/v1/audit/trail | Full user; owner scope | `?action=&resource=&start_date=&end_date=&page=&limit=` | Structured result: {entries: [typed item records], total} | User's own audit trail (paginated, filterable) |
| GET | /api/v1/audit/trail/{audit_id} | Full user; owner scope | `—` | `200 {entry + hash_chain_valid: bool}` | Single entry with chain integrity check |
| GET | /api/v1/audit/alerts | Full user; owner scope | `?severity=&status=&page=` | Structured result: {alerts: [typed item records]} | User's security alerts |
| PATCH | /api/v1/audit/alerts/{alert_id} | Full user; owner scope | `{status: "acknowledged"}` | `200` | User acknowledges an alert |
| GET | /api/v1/admin/users | Admin role plus full scope and MFA | `?search=&status=&page=&limit=` | Structured result: {users: [typed item records], total} | List/search all users |
| GET | /api/v1/admin/users/{user_id} | Admin role plus full scope and MFA | `—` | `200 {user detail + stats}` | User detail (metadata only) |
| PATCH | /api/v1/admin/users/{user_id} | Admin role plus full scope and MFA | `{identity_status?, user_type?}` | `200` | Update user status |
| GET | /api/v1/admin/audit/trail | Admin role plus full scope and MFA | `?user_id=&action=&page=` | Structured result: {entries: [typed item records]} | System-wide audit trail (admin view) |
| GET | /api/v1/admin/audit/integrity | Admin role plus full scope and MFA | `—` | `200 {chain_valid: bool, last_verified, broken_at?}` | Run hash-chain integrity check |
| GET | /api/v1/admin/alerts | Admin role plus full scope and MFA | `?severity=&status=&page=` | Structured result: {alerts: [typed item records]} | System-wide security alerts |
| PATCH | /api/v1/admin/alerts/{alert_id} | Admin role plus full scope and MFA | `{status, resolution_note}` | `200` | Triage / resolve alerts |
| GET | /api/v1/admin/stats | Admin role plus full scope and MFA | `—` | `200 {system_stats}` | Platform-wide metrics |
| GET | /api/v1/admin/applications | Admin role plus full scope and MFA | `?page=` | Structured result: {apps: [typed item records]} | Manage registered applications |
| POST | /api/v1/admin/applications | Admin role plus full scope and MFA | `{app_name, org_name, security_rating, redirect_uri}` | `201 {application_id, api_key}` | Register a new recipient application |
| DELETE | /api/v1/admin/applications/{app_id} | Admin role plus full scope and MFA | `—` | `200` | Deregister an application |
| POST | /api/v1/zk/requests | Requesting application or scoped claimant according to action | `{application_id, claim_type, threshold_params, purpose}` | `201 {zk_request_id, status: "pending"}` | Application requests attribute proof (e.g. `AGE_GE_18`); assurance mode names signed assertion or vetted proof scheme explicitly |
| GET | /api/v1/zk/requests | Requesting application or scoped claimant according to action | `?status=pending` | Structured result: {zk_requests: [typed item records]} | User views incoming attribute verification requests; assurance mode names signed assertion or vetted proof scheme explicitly |
| POST | /api/v1/zk/prove | Requesting application or scoped claimant according to action | `{zk_request_id, proof_payload, commitment}` | `200 {assertion_id, verified: true, assertion_token}` | Client submits cryptographic proof generated from local vault witness; verifier validates and signs assertion; assurance mode names signed assertion or vetted proof scheme explicitly |
| GET | /api/v1/zk/assertions/{assertion_id} | Requesting application or scoped claimant according to action | Header: `Authorization: Bearer <app_api_key>` | Audience-bound signed assertion ID, pseudonymous subject, claim, result, assurance method, issued/expiry times | Requesting application retrieves verified attribute assertion; assurance mode names signed assertion or vetted proof scheme explicitly |
| POST | /api/v1/auth/recovery/confirm | Onboarding | Recovery saved acknowledgement | Confirmed state | Requires recovery wrapper |
| PATCH | /api/v1/auth/me | Full user | Permitted profile fields | Updated profile | No ordinary role elevation |
| GET | /api/v1/vault/keys | Full user | None | Own opaque key wrappers and KDF metadata | No server-side unwrap |
| GET | /api/v1/admin/audit/export | Admin plus MFA | Date range and permitted filters | Sanitised CSV | Pseudonymous data and spreadsheet-safe fields |
| POST | /api/v1/admin/identity/verify/{identity_id} | Authorised admin reviewer | Scoped decision | Recorded decision | Plaintext only through explicit recipient package |
| POST | /api/v1/fl/sessions/{session_id}/view-ticket | Admin plus MFA | Session ID | Single-use ten-minute ticket | Credential never placed in URL |
| GET | /api/v1/fl/sessions/{session_id}/summary | Scoped spectator | Session ID | Aggregates only | No per-node vector, identity or local sample count |
| POST | /api/v1/fl/join/check | Bounded join credential | Body contains session join context | Available eligible profiles | Rate-limited; no credential in URL |
| WS | /ws/node | First-message node authentication | Validated node frames | Global model and own receipt | Origin, round, size, replay and rate checks |
| WS | /ws/view | First-message admin JWT or spectator ticket | Auth and replay cursor | Server-projected events | Reject node token as viewer/admin credential |
| GET | /health | Deployment health policy | None | Minimal health envelope | No account metadata or service secrets |

Account-password reset, account erasure, backup-code regeneration, FL start/abort/add-node and model rollback are also product operations. Their exact route spellings and request schemas belong to the deployed versioned OpenAPI contract. They retain the authentication, replay, transactional and auditing rules in the relevant chapters; a source placeholder is not treated as a separate guaranteed endpoint.

The client-custody contract has no platform public-wrapping-key or usable-user-key-unwrapping endpoint. Recipient-public-key delivery belongs to the application integration mode and is unrelated to server custody of a user KEK.

## 39 Detailed screen component inventory

This inventory specifies the fields, controls and feedback surfaces for the finished screens. Every data-bearing screen obeys owner scope, local decryption and role projection even when a component description is brief. The FL evidence tables are admin-only; spectator/node views use the narrower contracts.


### Page: `/login`

| Element | Type | Action |
|---|---|---|
| Email input | text field | User enters email |
| Password input | password field | User enters password |
| "Log In" button | primary button | `POST /auth/login` → if success, navigate to MFA step |
| "Create Account" link | link | Navigate to `/register` |
| "Forgot Password" link | link | Password reset flow (login password only — does not reset vault passphrase) |
| "Lost Vault Passphrase?" link | link | Navigate to `/recover` (requires login credentials + recovery key) |

### Page: `/login/mfa`

| Element | Type | Action |
|---|---|---|
| TOTP code input | 6-digit input | User enters code from authenticator app |
| "Verify" button | primary button | Complete MFA; prompt for passphrase; derive PWK locally and unwrap the random KEK into memory; open the vault |
| "Use backup code" link | link | Toggle to backup code input + `POST /auth/login/mfa/backup` |

### Page: `/register`

| Element | Type | Action |
|---|---|---|
| Name input | text field | Full name |
| Email input | text field | Email address |
| Mobile input (optional) | text field | Mobile number |
| Password input | password field | Account password (must pass strength check) |
| Confirm password input | password field | Must match |
| "Register" button | primary button | `POST /auth/register` → navigate to `/register/verify` |

### Page: `/register/verify`

| Element | Type | Action |
|---|---|---|
| OTP input | 6-digit input | Enter OTP received via email |
| "Verify" button | primary button | `POST /auth/verify-otp` → navigate to `/register/passphrase` |
| "Resend OTP" button | secondary button | `POST /auth/register` again (rate limited) |

### Page: `/register/passphrase`

| Element | Type | Action |
|---|---|---|
| Master passphrase input | password field | The vault encryption passphrase (separate from login password) |
| Confirm passphrase input | password field | Must match |
| Strength meter | visual indicator | Real-time passphrase strength feedback |
| Warning text | static text | "This passphrase encrypts your vault. If lost, your vault can ONLY be recovered using your Recovery Key." |
| "Set Passphrase & Continue" button | primary button | Derive PWK; generate random KEK; wrap KEK under PWK; generate Recovery Key and recovery wrapper; store opaque wrappers; open one-time Recovery Key ceremony |
| Recovery Key Modal | modal dialog | Displays base58 Recovery Key. "I have written down and securely stored my Recovery Key" confirmation checkbox required before navigating to `/register/mfa` |

### Page: `/register/mfa`

| Element | Type | Action |
|---|---|---|
| QR code display | image | Generated from `qr_uri` returned by `POST /auth/mfa/enroll` |
| Manual entry key | copyable text | TOTP secret for manual entry |
| TOTP code input | 6-digit input | User enters first code from authenticator |
| "Verify & Complete" button | primary button | `POST /auth/mfa/verify` → display backup codes modal → navigate to `/vault` |
| Backup codes modal | modal dialog | Shows 10 one-time codes. "I've saved these codes" checkbox required before dismissal (these are MFA backup codes, distinct from Vault Recovery Key) |

### Page: `/share/{share_id}` (Public Share Recipient Access)

| Element | Type | Action |
|---|---|---|
| Share header | display card | Shows shared items count, expiry timer, permissions |
| Files list | data table | List of files in this share (Name, Size, Type, Download action) |
| Per-file "Download & Decrypt" button | primary button | Fragment already read/validated/stripped on entry; send derived retrieval proof; fetch authorised ciphertext and wrapped DEK; verify checksum and decrypt locally only after user action |
| Expired / Revoked banner | alert | Displayed if share link is invalid, expired, or revoked |

### Page: `/recover` (Vault Recovery)

| Element | Type | Action |
|---|---|---|
| Recovery key input | text field / textarea | User enters base58 Recovery Key |
| New vault passphrase input | password field | Set a new master passphrase |
| Confirm new passphrase input | password field | Must match |
| "Recover & Reset Vault" button | primary button | Fetch opaque recovery backup; validate Recovery Key; unwrap the same KEK locally; derive new PWK and re-wrap KEK; atomically replace wrappers; display fresh Recovery Key |

### Page: `/vault` (Dashboard — main landing page)

| Element | Type | Action |
|---|---|---|
| Stats cards | display cards | Total files, storage used, active shares, overall risk score (from `GET /vault/stats`) |
| Risk summary chart | chart/visual | Breakdown of files by risk category (low/medium/high/critical) |
| Recent files list | table/list | Last 10 uploaded files with name, category, risk score, date |
| Quick upload button | primary button | Opens upload modal |
| Category filter tabs | tab bar | Filter dashboard view by data category (All / Identity / Financial / Medical / Location / Communication) |
| "View All Files" link | link | Navigate to `/vault/files` |
| Notification bell | icon button | Shows unread security alerts count, opens alert dropdown |

### Page: `/vault/files` (File Browser)

| Element | Type | Action |
|---|---|---|
| File table | data table | Columns: Name, Category, Size, Risk Score, Status, Uploaded Date, Actions |
| Search bar | text input | Filter files by name |
| Category filter | dropdown | Filter by data category |
| Sort controls | dropdown | Sort by date, size, risk score |
| Pagination | controls | Page through file list (`GET /vault/files?page=&limit=`) |
| "Upload" button | primary button | Opens upload modal |
| Per-row "View" button | icon button | Navigate to `/vault/files/{data_id}` |
| Per-row "Download" button | icon button | Retrieve authorised ciphertext and opaque wrapped DEK; verify checksum; unwrap DEK under memory KEK; authenticate/decrypt locally; offer user-initiated save |
| Per-row "Delete" button | icon button (danger) | Confirmation dialog → `DELETE /vault/files/{data_id}` |
| Per-row "Share" button | icon button | Opens Share Link Creation modal for this file |

### Upload Modal (appears over `/vault` or `/vault/files`)

| Element | Type | Action |
|---|---|---|
| File dropzone | drag-and-drop area | Select file(s) for upload |
| Category selector | dropdown | User picks data category (Identity / Financial / Medical / Location / Communication) |
| Upload progress bar | progress indicator | Shows client encryption progress → upload progress |
| "Upload" button | primary button | Client: generate fresh DEK (WebCrypto) → encrypt file → calculate SHA-256 checksum → wrap DEK with KEK → `POST /vault/upload` |
| Auto-classification result | info banner | Browser suggests category before encryption; mismatch offers Keep mine or Use suggestion; confirmed result is stored with upload |

### Share Link Creation Modal

| Element | Type | Action |
|---|---|---|
| File selector | multi-select list | Select specific items to share |
| Expiry selector | dropdown | 1 hour / 24 hours / 7 days / Custom |
| Permission type | labelled controls | Read / Download; any enabled Analyze label is explicitly advisory and does not cause server plaintext analysis |
| "Generate Share Link" button | primary button | 1. Client generates random AES-256 Share Key<br/>2. Client unwraps selected files' DEKs using user KEK<br/>3. Client re-wraps DEKs using Share Key<br/>4. `POST /shares` with re-wrapped DEKs, expiry, and permission<br/>5. Server returns `share_id`<br/>6. Client constructs URL: `https://vault.example/share/{share_id}#key={base58_share_key}`<br/>7. Shows copyable share URL (Key never touches server) |

### Page: `/vault/files/{data_id}` (File Detail)

| Element | Type | Action |
|---|---|---|
| File metadata | display fields | Locally decrypted name, category, content type, size, upload date, source, retention period |
| Classification info | display card | Auto-category, user-category, confidence, mismatch flag |
| Risk assessment | display card | Risk score (gauge/color), risk category, recommendation text, scoring mode badge. When dual mode active: shows rule score, ML score, and combined score side by side with visual comparison |
| Sharing status | display section | List of active share links containing this file with expiry and [Revoke] button |
| "Download" button | primary button | Download + decrypt in browser |
| "Delete" button | danger button | Confirmation → delete file + DEK + blob |
| "Re-scan Risk" button | secondary button | `POST /risk/rescan {data_id}` → async re-score |
| "Override Category" button | secondary button | Opens category picker → `PATCH /vault/files/{data_id}/classification` |
| Audit history section | collapsible list | Actions performed on this file (from audit trail, filtered by resource) |

### Page: `/consent` (Consent Management)

| Element | Type | Action |
|---|---|---|
| Active grants table | data table | Columns: Application, Specific Items Shared, Permission, Granted Date, Expiry, Status, Actions |
| "Create Application Grant" button | primary button | Opens Application Consent Creation modal |
| Per-row "View" button | icon button | Navigate to `/consent/{consent_id}` detail page |
| Per-row "Revoke" button | danger button | Revoke the grant and cached credentials; invalidate a tied recipient package if that integration created one |
| Expired/revoked toggle | tab bar | Switch between Active / Expired / Revoked grants |
| Consent history timeline | collapsible section | `GET /consent/history` — chronological log of all grant/revoke actions |

### Application Consent Creation Modal

| Element | Type | Action |
|---|---|---|
| Application selector | searchable dropdown | Pick from registered apps (`GET /consent/applications`) |
| Item selector | multi-select list | Specific vault items to include in consent scope |
| Permission type | labelled controls | Read / Download; any enabled Analyze label is explicitly advisory and does not cause server plaintext analysis |
| Expiry date picker | date input | When the grant auto-expires |
| "Grant Access" button | primary button | Generates application-scoped share link with re-wrapped DEKs → `POST /consent/grants` |

### Page: `/consent/{consent_id}` (Grant Detail)

| Element | Type | Action |
|---|---|---|
| Grant info | display fields | Application, item list, permission, created, expiry, status |
| Change history | timeline | All changes to this grant (created, modified, revoked) from `TBL_CONSENT_HISTORY` |
| "Revoke" button | danger button | `DELETE /consent/grants/{consent_id}` |

### Page: `/risk` (Privacy Risk Dashboard)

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

### Page: `/audit` (Audit Trail)

| Element | Type | Action |
|---|---|---|
| Audit log table | data table | Sequence, UTC time, action, resource identifier, HMAC-derived IP reference and integrity status |
| Date range filter | date pickers | Filter by start/end date |
| Action type filter | dropdown | Filter by action (Upload, Download, Share, Revoke, Delete, Login, etc.) |
| Search | text input | Search permitted resource IDs and action metadata, not server plaintext filenames |
| Pagination | controls | `GET /audit/trail?page=&limit=` |
| Per-row "Details" button | icon button | Expand row to show full entry + cryptographic hash validation |

### Page: `/settings` (User Settings)

| Element | Type | Action |
|---|---|---|
| Profile section | form fields | Name, email, mobile (read-only email) |
| "Update Profile" button | primary button | `PATCH /auth/me` |
| Change password section | password fields | Old password + new password + confirm (login password only) |
| "Change Password" button | primary button | `POST /auth/password/change` |
| MFA section | display | MFA status, enrolled date |
| "Regenerate MFA Backup Codes" button | warning button | Invalidates old TOTP backup codes, shows new 10 codes once |
| Change vault passphrase section | password fields | Old passphrase + new passphrase |
| "Change Vault Passphrase" button | danger button | Derive a fresh PWK and re-wrap the same random KEK locally; replace opaque wrapper metadata without re-wrapping every DEK |
| "Delete Account" button | danger button | Confirmation (type "DELETE") → purge all data, blobs, keys. Retain minimal audit stub |

### Page: `/alerts` (Security Alerts)

| Element | Type | Action |
|---|---|---|
| Alerts list | card list | Each alert: type, severity badge, description, timestamp |
| Severity filter | tab bar | All / Critical / High / Medium / Low |
| Status filter | toggle | Unread / Acknowledged |
| Per-alert "Acknowledge" button | secondary button | `PATCH /audit/alerts/{alert_id} {status: "acknowledged"}` |

### Page: `/admin` (Admin Dashboard)

| Element | Type | Action |
|---|---|---|
| System stats cards | display cards | Total users, total files, total storage, active shares, pending verifications (`GET /admin/stats`) |
| Recent alerts | list | Last 10 security alerts system-wide |
| Quick links | button group | Navigate to Users, Alerts, FL, Applications, Audit |

### Page: `/admin/users`

| Element | Type | Action |
|---|---|---|
| User table | data table | Columns: Name, Email, Status, User Type, Files Count, Registered Date |
| Search bar | text input | Search by name/email |
| Status filter | dropdown | Active / Suspended / Pending |
| Per-row "View" button | icon button | Navigate to `/admin/users/{user_id}` |
| Per-row "Suspend" / "Activate" button | toggle button | `PATCH /admin/users/{user_id} {identity_status}` |

### Page: `/admin/users/{user_id}` (User Detail — Admin View)

| Element | Type | Action |
|---|---|---|
| User info | display fields | Profile, status, MFA enrolled, registered date, last login |
| Stats | display cards | Total files, total shares, risk score average |
| Identity verification section | form | For pending verifications: view uploaded ID doc metadata, "Approve" / "Reject" buttons → `POST /admin/identity/verify/{identity_id}` |
| "Suspend User" / "Activate User" button | warning button | `PATCH /admin/users/{user_id}` |
| User audit trail | table | Admin can view this user's audit entries (action/time only, not file content) |

### Page: `/admin/alerts`

| Element | Type | Action |
|---|---|---|
| System-wide alerts table | data table | Columns: User, Type, Severity, Description, Time, Status |
| Severity filter | tab bar | All / Critical / High / Medium / Low |
| Status filter | dropdown | Open / Acknowledged / Resolved |
| Per-alert "Resolve" button | primary button | `PATCH /admin/alerts/{alert_id} {status: "resolved", resolution_note}` |
| Resolution note input | text area | Appears when resolving — admin writes what was done |

### Page: `/admin/fl` (Federated Learning Management)

| Element | Type | Action |
|---|---|---|
| Models table | data table | List of FL models (`GET /fl/models`) |
| Sessions table | data table | All training sessions with status, accuracy, dates |
| "Start Training" button | primary button | Opens modal: select model, nodes, epochs, data category → `POST /fl/sessions` |
| Per-session "View" button | icon button | Navigate to `/admin/fl/sessions/{session_id}` |
| Nodes list | card list | Simulated nodes with status (`GET /fl/nodes`) |

### Page: `/admin/fl/sessions/{session_id}` (Training Session Detail)

| Element | Type | Action |
|---|---|---|
| Session info | display fields | Model, status, start/end time, epochs |
| Simulation Notice | persistent info banner | Synthetic data; explicitly names in-process, separate-device or container transport according to the selected session mode |
| Per-node metrics | admin-only table | Assigned profile, participant kind, local diagnostic metrics, rounds and connection/acceptance state |
| Comparison chart | line chart | Held-out MAE over rounds for federated and defined local/pooled comparisons; R-squared and high-risk agreement have separate labels |
| Parameter transfer evidence | admin-only log viewer | Received frame types, round, bytes, digests and validation/acceptance; no raw records or credentials in ordinary logs |
| Protocol evidence badge | status indicator | Confirms approved observed frames passed the schema contract; does not claim unseen channels or inference attacks are impossible |
| "Deploy to Risk Engine" button | primary button | Completed eligible session only; validate authenticated JSON artifact and policy compatibility; activate version atomically; re-score; show model/session provenance |
| Active model badge | status badge | Shows "✓ Active Model" if this session's model is the active risk scoring model |

### Page: `/admin/applications` (Application Management)

| Element | Type | Action |
|---|---|---|
| Applications table | data table | Columns: Name, Organization, Security Rating, Active Grants Count |
| "Register Application" button | primary button | Modal: app name, org name, security rating → `POST /admin/applications` → shows API key once |
| Per-row "Delete" button | danger button | `DELETE /admin/applications/{app_id}` — revokes all grants |

### Page: `/admin/audit`

| Element | Type | Action |
|---|---|---|
| System-wide audit table | data table | Same as user audit but unfiltered — all users, all actions |
| "Run Integrity Check" button | warning button | `GET /admin/audit/integrity` → displays result (chain valid / broken at record X) |
| Integrity status banner | alert banner | Shows last integrity check result + timestamp |
| Export button | secondary button | Download audit log as CSV (filtered by date range) |

## 40 Logical data dictionary and storage relationships

The dictionary describes logical entities whether the adapter uses `TBL_*` names or compact lower-case tables. Migrations define primary/foreign keys, uniqueness, indexes, status checks and UTC-aware timestamps. Adapter folding does not remove a logical ownership or lifecycle constraint.

| Entity | Key fields | Constraints and storage meaning |
| --- | --- | --- |
| User master | User ID, normalised email, display name, mobile, password hash, registration time, identity state, role, email/MFA/onboarding state | Case-insensitive email uniqueness; ordinary profile editing cannot change role |
| MFA enrolment | Enrolment/user ID, encrypted TOTP secret, pending/active state, enrolment time, backup-code hashes, accepted counter | Separate pending and active lifecycles; atomic one-use backup codes |
| Digital identity | Identity/user ID, type, encrypted object reference, verification state/time, issuing-authority metadata | Reviewer only receives explicitly granted recipient package |
| Subject mapping | Account ID and separate random subject reference | Deleted on account erasure without changing chain rows |
| Category master | Category ID/name, sensitivity, description, default retention, policy version | Unique name and bounded sensitivity/retention values |
| Vault file | File/owner/category IDs, private object key, encrypted filename/IV, coarse content type, size, ciphertext checksum, creation time, state | No plaintext filename, no document BLOB; owner predicate on access |
| Data metadata | File ID, approved source, collection/upload time, retention interval/version, explicit hold context | Retention decision stays attributable to policy/user choice |
| Classification | File ID, auto/user categories, mismatch flag, confidence, classifier version | Local suggestion retained separately from user choice |
| User KEK wrapper | User ID, opaque PWK-wrapped KEK, wrapping version, salt, KDF JSON, creation/update time | Unique active owner wrapper; no usable KEK |
| Recovery wrapper | User ID, opaque Recovery-Key-wrapped KEK, IV/format, acknowledgement, replacement time | Usable Recovery Key absent; compatibility IV representation explicit |
| File DEK wrapper | File ID, opaque KEK-wrapped DEK, IV/context version and time | Bound to file AAD; may be physically folded into file row |
| Encryption operation metadata | Event/file/user reference, operation, time | No plaintext operands, key bytes or passphrase; audit pipeline supplies integrity |
| Application master | App ID/name, organisation, rating, API-key hash, redirect URI, active state, creation time, integration mode | Key shown once; optional recipient public-key algorithm/version is authenticated |
| File share | Share/owner IDs, proof hash, expiry, permission label, creation/revocation time, access count | No usable Share Key; proof hash treated as authorisation material |
| Share item | Share/file IDs, recipient-wrapped DEK, IV/context and encrypted-name reference | Unique share/file membership |
| Consent request | Request/app/user-context IDs, purpose, requested scope, permission, duration, state, time | Pending/approved/denied/expired transitions; no accidental category-wide future scope |
| Consent grant | Grant/request/app/user IDs, exact scope, start/expiry, revoked time, status, token metadata | App-bound, expiring and immediately revocable |
| Grant item | Grant/file membership, recipient-wrapped DEK and wrapper context | Composite uniqueness and request-time membership checks |
| Consent history | History ID, request/grant reference, action, actor, time | Approval/rejection/revocation/expiry timeline |
| Model master | Model ID/name, algorithm, framework, version, artifact key, trusted digest/signature, active flag, deployment time, session/policy/schema/dataset IDs | At most one active model for the same scoring contract |
| Risk assessment | Assessment/file/model IDs, rule/model/combined scores, mode, band, recommendation, policy version, time | Explicit 0–100 scale and provenance; ML score nullable in rule-only mode |
| FL node | Node identity, synthetic profile, client kind, declared display organisation, session assignment, state | Display name is not evidence of real institutional identity |
| Training session | Session/model IDs, configuration JSON, start/end, state, generator/data/transport/aggregation identifiers and metric summary | Validated state transitions and authorised controls |
| Session-node membership | Session/node IDs, assigned profile, sample-count contract, completed rounds, connection state | One active identity per assigned profile |
| Round/update evidence | Session/round, accepted nodes, frame digests, bytes, validation/norm results, aggregate digest/metrics | One accepted update per session/node/round; private/admin projection |
| Audit outbox | Event ID, subject, action, resource, IP hash, canonical allowed payload, created/processed time | Written in same transaction as action; unique event for idempotency |
| Audit trail | Contiguous sequence, audit ID, subject, action, resource, time, IP hash, previous/current HMAC | Insert-only chain; no destructive account cascade |
| Integrity flag | Flag ID, suspect sequence range, reason, detection time | Side record rather than mutation of audit entries |
| Security alert | Alert/user reference, type, severity, description, creation/state, resolver/note/time | Scoped open/acknowledged/resolved workflow |
| Assertion request | Request/app/subject, predicate, thresholds, purpose, nonce, expiry, assurance scheme and state | Audience/request binding and bounded proof input |
| Signed assertion | Assertion/request identity, audience, claim/result, assurance method, issue/expiry, token/proof reference | No private witness/DOB stored as the proof result |
| Expiring KV | Namespaced key, value, expiry | OTPs, sessions, hashes, counters, tickets and bounded replay state; TTL not durable audit policy |

The original logical naming maps these to `TBL_USER_MASTER`, `TBL_MFA_ENROLLMENT`, `TBL_DIGITAL_IDENTITY_MASTER`, `TBL_DATA_CATEGORY_MASTER`, `TBL_PERSONAL_DATA_VAULT`, `TBL_DATA_METADATA`, `TBL_FILE_CLASSIFICATION`, `TBL_USER_KEK`, `TBL_VAULT_RECOVERY_BACKUP`, `TBL_FILE_DEK`, `TBL_ENCRYPTION_TRANSACTION_LOG`, `TBL_APPLICATION_MASTER`, `TBL_FILE_SHARE`, `TBL_SHARE_ITEM`, `TBL_DATA_ACCESS_CONSENT`, `TBL_CONSENT_HISTORY`, `TBL_AI_MODEL_MASTER`, `TBL_PRIVACY_RISK_ASSESSMENT`, `TBL_FEDERATED_NODE_MASTER`, `TBL_FEDERATED_TRAINING_SESSION`, `TBL_FL_SESSION_NODE`, `TBL_AUDIT_TRAIL` and `TBL_SECURITY_ALERT`. Request/grant-item/outbox/integrity/subject entities make their separate security relationships explicit.

```mermaid
erDiagram
    USER ||--o{ FILE : owns
    USER ||--|| KEK_WRAPPER : has
    USER ||--|| RECOVERY_WRAPPER : has
    CATEGORY ||--o{ FILE : classifies
    FILE ||--|| DEK_WRAPPER : uses
    USER ||--o{ SHARE : creates
    SHARE ||--|{ SHARE_ITEM : contains
    FILE ||--o{ SHARE_ITEM : shared_as
    APPLICATION ||--o{ CONSENT_REQUEST : requests
    CONSENT_REQUEST ||--o| CONSENT_GRANT : approved_as
    CONSENT_GRANT ||--|{ GRANT_ITEM : permits
    FILE ||--o{ GRANT_ITEM : authorised_as
    FILE ||--o{ ASSESSMENT : assessed_by
    MODEL ||--o{ ASSESSMENT : used_for
    TRAINING_SESSION ||--o{ SESSION_NODE : includes
    TRAINING_SESSION ||--o{ ROUND_RESULT : records
    TRAINING_SESSION ||--o| MODEL : produces
```

Indexes include normalised email, owner/active-file/upload-time, share ID plus revoke/expiry, app/grant/item membership, inbox state, active model contract, session membership/round, audit sequence/time and alert scope/status. Globally unique resource IDs do not remove owner predicates. Status fields have check constraints; sorting uses allow-lists and parameterised queries.

Compact adapters can use `app_user`, `kek_blob`, `recovery_blob`, `recovery_confirmation`, `vault_file` and `kv_entry`, with logically separate attributes folded into these records. That is a physical representation, not permission to discard grant/history/audit relationships. PostgreSQL pooler settings, pre-ping/recycle and statement-cache choices match the selected connection mode. Retrying an uncertain mutation requires idempotency, not blind execution after an unknown commit.

KV `set` assigns an explicit expiry or deliberately removes one; `get` treats expired values as missing; `pop` atomically consumes; `incr` opens its expiry window on the first hit and preserves it on later hits. An expired counter restarts at one. Namespaces include `otp`, `otp_attempts`, `lockout`, `login_fail`, `mfa_session`, `refresh`, `bl`, `totp_attempts`, `totp_last_counter`, `fl_session` and `fl_artifact`. Raw token-like values are excluded from logs even if used internally as keys.

## 41 Audit atomicity chain construction and checkpoints

```mermaid
sequenceDiagram
    participant S as Business service
    participant D as PostgreSQL
    participant W as Single audit writer
    participant K as Protected HMAC service
    participant V as Verifier
    S->>D: Business mutation and outbox event in one transaction
    D-->>S: Commit both or neither
    W->>D: Claim event and read head under writer lock
    W->>K: Authenticate canonical entry
    W->>D: Append next sequence and mark outbox processed atomically
    V->>D: Walk entries in sequence
    V->>K: Recompute expected HMAC
    V-->>S: Valid result or first broken sequence
```

A failed outbox insert prevents the sensitive mutation. Redis is not the only durable copy of an unappended event. One logical writer holds an advisory lock/lease and assigns `previous_seq+1` inside the append transaction. A rollback does not consume a serial number. Unique outbox identity prevents duplicate chain rows on retry.

Canonical input is sorted-key compact UTF-8 JSON or a defined length-prefixed encoding containing sequence, pseudonymous subject, action, resource ID, UTC time, HMAC-derived IP reference, previous digest and approved payload. This avoids ambiguous string concatenation. Genesis uses 64 zero hex characters as the previous digest.

The HMAC key stays outside PostgreSQL and is available only to authorised writer/verifier operations. Writer SQL permissions allow INSERT, not UPDATE/DELETE on the chain. Integrity flags live separately. The verifier reports corruption rather than rewriting history to make it green.

Externally stored signed head checkpoints anchor a verified sequence/digest outside the chain database. Without an independent expected head, a local verifier cannot infer that an attacker cleanly removed an entire final suffix. Checkpoint-aware verification exposes the anchored range and mismatch rather than claiming a bare chain proves completeness.

The minimum action vocabulary includes `auth.register`, `auth.verify_otp`, `auth.kek_registered`, `auth.recovery_registered`, `auth.recovery_confirmed`, `auth.mfa_enrolled`, `auth.login`, `auth.login_failed`, `auth.logout`, `vault.upload`, `vault.download`, `vault.delete`, `vault.category_override`, `share.create`, `share.access`, `share.revoke`, `consent.request`, `consent.grant`, `consent.revoke`, `risk.rescan`, FL session start/finish/abort, model deploy/rollback, admin suspension/alert resolution and account erasure.

Resources/payloads contain IDs and sanitised structured facts, not filenames, raw IPs, document text, passphrases or usable keys. User views are scoped; authorised admin CSV exports contain permitted pseudonymous metadata and escape spreadsheet-formula content. A failed verifier is different from a successful verifier finding a broken chain.

## 42 Retention erasure and product job contracts

| Category | Default | Lifecycle |
| --- | --- | --- |
| Identity | 365 days | Renewal/purge warning 30 days before expiry |
| Financial | 730 days | Delete at retention unless an explicit authorised hold applies |
| Medical | 1,825 days | Retention and annual reconfirmation reminder |
| Location | 90 days | Scheduled purge through standard erasure path |
| Communication | 180 days | Scheduled purge through standard erasure path |

Each file records the applied retention-policy version. A hold has reason, authority, duration and user visibility; a hidden indefinite hold cannot coexist with a clear erasure promise. Changing category defaults does not silently rewrite past choices.

Deleting first prevents active access, removes applicable wrapped-key/grant/share material and removes or schedules deletion of the encrypted object. Account erasure also removes KEK/recovery wrappers and acknowledgement, authentication/refresh/MFA state, backup hashes, identity recipient packages and subject mapping. Retries are idempotent and never re-enable revoked access.

The chain keeps its original pseudonymous references and remains verifiable after the mapping is deleted. This is not a claim that all pseudonymous activity is mathematically anonymous. PostgreSQL zero-overwrites do not guarantee scrubbing of MVCC, WAL, replicas or backups. Best-effort cryptographic erasure publishes the configured residual-copy window; exported recipient copies remain outside recall.

Erasable object buckets are private, non-versioned and without Object Lock/WORM. If a deliberately different archive mode retains versions, deletion explicitly enumerates all retained versions and states its changed retention boundary. Signed audit checkpoints have a separate storage policy from user document objects.

| Job | Trigger | Consistency rule |
| --- | --- | --- |
| Outbox drain | Continuous/short interval | Ordered idempotent append |
| Chain verification | Daily and admin action | Exact first break, critical alert and checkpoint context |
| Signed checkpoint | Configured chain interval | External authenticated head |
| Risk scoring | Classification/access-policy changes | Explicit policy/model provenance |
| Age re-scoring | Daily | Updated exposure with same policy semantics |
| Activation/rollback re-score | Authorised model change | Consistent model version in affected views |
| Retention enforcement | Daily | Reuse idempotent erasure path |
| Share/consent display expiry | Hourly | UI labels/reminders only; access query remains authoritative |
| Orphan cleanup | Daily | Remove unattached blobs and incomplete parts |
| Notification | Approved event | Sanitised bounded-retry delivery |
| FL coordinator | Authorised session | Bounded accepted-only round loop |
| Synthetic generation | Training configuration | Never read real vault data |

Notifications include affected-user/admin security alerts, consent reminders seven days and one day before expiry, retention warnings 30 days before long-retention purge and admin FL-completion summaries. Share-access notices are optional and rate-limited. Messages contain no recovery secret, fragment key, full grant token or document plaintext.

Anomaly rules include configured download bursts, repeated MFA failures, many network origins accessing a share and new-origin login. Thresholds are configuration and fixtures, not invented fraud-detection accuracy. Alerts have severity, open/acknowledged/resolved status, timestamps and resolution actor/note.

## 43 Design tokens components and interaction details

| Variable | Reference value or rule |
| --- | --- |
| Canvas/surfaces | `#F7F6F3`, `#FFFFFF`, warm `#FCFCFA` |
| Sidebar | `#111111` with light foreground |
| Ceremony | `#0E0E0E` with warm-light text |
| Main/soft text | `#151515`, `#2F3437` |
| Muted/faint | `#777777`, `#8A8A8A`, adjusted where required for actual contrast |
| Borders | `#E8E8E5`, stronger `#D8D8D4` |
| Protected/healthy accent | `#7EDB3A`; strong `#6CCB2E`; tint `#EEFBE7` |
| Medium/high/critical | `#F2B33D`, `#F07A2F`, `#E5484D` |
| Informational | `#5B8DEF` for meaningful informational distinction |
| Radius | 6, 10, 16, 20 px |
| Spacing | 4, 8, 12, 16, 24, 32, 48, 64 px |
| Motion | 120 ms quick; 180 ms normal; `cubic-bezier(0.22,1,0.36,1)` |
| Fonts | Self-hosted Geist Sans and Geist Mono with defined local/system fallbacks |
| Type scale | 0.75, 0.8125, 0.9375, 1.125, 1.375, 1.75 and 2.25 rem by semantic role |

Metric cards present a large tabular value and meaningful label; a trend appears only when supported by data. StatusChip and RiskChip are separate primitives. Buttons cover normal, hover, focus, active, disabled and loading states without arbitrary width shifts. Cards, tabs, modals, sheets, QR panels, strength meters, six-digit inputs, copy controls, hash glyphs and confirmation dialogs reuse tokens.

One-time-secret ceremonies suppress unrelated navigation and show recovery/backup secrets only where required. Cryptographic material is readable monospace, generally at least 14 px, with adjacent copy controls and explicit saved-key acknowledgement. A key or hash is not decorative content. Actual Encrypting/Uploading/Preparing keys states replace fabricated timers.

The sidebar groups Dashboard, Files, Sharing, Consent, Risk, Audit, Alerts and Settings; admin navigation adds Overview, Users, FL and Trust Operations. Active route, role and locked/unlocked state remain visible. Empty states provide one useful next action. Onboarding-incomplete, session-expired, invalid share, revoked grant, broken chain and unavailable dependency states have dedicated copy rather than an unexplained blank screen.

Below 720 px the shell uses Vault/Files/Sharing/Consent/More bottom tabs, safe-area spacing, compact top bar and viewport-height handling. Wide file tables become cards; upload becomes a bottom sheet. Inputs use at least 16 px text and targets at least 44 px. Hover-only information has tap/keyboard access. The Lab has its own approximately 900 px panel/tab transition.

Focus is visible, labels are programmatic, dialogs trap and return focus, errors identify fields and meaningful asynchronous outcomes are announced. Colour is never the only status signal. Semantic headings/tables and predictable keyboard order support assistive use. Copy confirmation announces success without echoing the secret into a public toast payload.

Ambient Three.js motion is lazy, restrained and behind content. It is disabled or static for reduced motion, coarse pointers, small screens or data saving and remains optional when WebGL fails. Protection/isolation motifs replace surveillance imagery, particle storms and distracting gradients. The vault remains functional without 3D.

Permitted visual motifs include a slowly rotating wireframe vault cylinder, layered translucent cubes, faint chain-like nodes, nested envelopes and an abstract folded surface. They use black/white/translucent grey with rare lime highlights. Pre-auth/ceremony surfaces can show slightly more ambient structure while the working dashboard keeps it nearly imperceptible. No scene shifts layout or sacrifices text contrast.

The documented FL lazy-chunk budget is 60 KB gzip with at most five-percent agreed main-bundle growth. These are budgets, not invented measurements. Small browser FL partitions yield between epochs; document/KDF operations use their separate worker policy. No runtime third-party font or analytics request is required on a sensitive route.

## 44 Error contracts request identity and limits

REST responses use `status`, `data` and `error`; an error object has stable `code` and human-readable `message`. Successful binary streaming has a defined metadata/content contract and sends structured errors before starting an unauthorised stream. A JSON body alone is not proof of success.

Request models reject undeclared fields. Every route declares its auth guard. Filters/sorts are allow-listed and data values parameterised. Pagination names total/page/limit consistently. UTC comparisons use server time; clients cannot extend expiry by submitting a later clock. Request correlation IDs exclude sensitive payloads.

| Status | Code | Meaning |
| --- | --- | --- |
| 400 | `VALIDATION_ERROR` | Malformed input |
| 401 | `TOKEN_EXPIRED` | Refresh only through the authorised rotation path |
| 401 | `TOKEN_INVALID` | Missing/malformed/revoked credential |
| Route-defined 401/403 | `MFA_REQUIRED` | Authentication strength incomplete |
| 403 | `FORBIDDEN` | Valid caller lacks role or scope |
| 404 | `NOT_FOUND` | Missing or non-owned resource without existence disclosure |
| 409 | `ALREADY_EXISTS` | Unique identity/resource/operation conflict |
| 413 | `FILE_TOO_LARGE` | Upload policy exceeded |
| 422 where used | `CLASSIFICATION_MISMATCH` | Explicit category confirmation needed |
| 429 | `RATE_LIMITED` | Includes `Retry-After` |
| 500 | `INTERNAL_ERROR` | Sanitised unexpected error with correlation |

Consent/proof-specific reasons are available only in an appropriately authenticated context. Public share failures remain neutral. Local wrong-passphrase failure does not reveal a service-side passphrase oracle.

| Operation | Reference limit | Additional rule |
| --- | --- | --- |
| Register | 3/min/IP | Verification and duplicate-account policy |
| Login | 5/min/IP | Ten failed passwords cause 15-minute account lock |
| OTP verify | 5/min/IP/context | Five failures cause 15-minute lock |
| Login MFA | 5/min/IP | Bounded attempts, expiring challenge, counter replay check |
| Upload | 20/min/user | Byte and concurrent-work limits |
| Owner download | 30/min/user | Owner/active checks |
| Consent | 30/min/user | App routes additionally keyed by application |
| FL administration | 10/min/admin | Privileged-action audit |
| FL join | 10/min/IP | Credential expiry, profile ownership and socket budgets |
| Share create | 10/min/user | Item and expiry bounds |
| Share recipient | 60/min/IP/proof context | Capability and active-scope checks |
| Other authenticated | 60/min/user | Shared Redis window across workers |

## 45 Deployment configuration and external interfaces

Service configuration separates public frontend settings from backend credentials. `VAULT_JWT_SECRET` is backend-only; `VAULT_DB_BACKEND` and `VAULT_BLOB_BACKEND` select the documented adapters; `DATABASE_URL` identifies the metadata database. `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` and `SUPABASE_STORAGE_BUCKET` are server/provider settings, not browser secrets. `POSTGRES_*`, `MINIO_*` and `REDIS_URL` configure private service connectivity.

`VAULT_COOKIE_SECURE` follows HTTPS deployment, and `VAULT_SERVE_SPA` selects a single-origin application-serving mode with SPA fallback excluding `/api` and `/health`. Feature/benchmark flags do not turn a test screen into a public privileged API. Environment values override local configuration files. Committed examples contain placeholders, never live secrets. Tests use isolated configuration and fake email/storage/clock dependencies.

The frontend uses a same-origin HTTP client with scoped bearer headers and cookie refresh rules. A fetch-based client and an Axios-based client are implementation options behind the same contract; neither changes key ownership. React Context or another non-persisted state container holds presentation/auth state while the cryptographic module remains the authority for unlock state.

The native local ports are API 8000 and Vite 5173 in a development topology; the user-facing deployment presents one HTTPS origin. LAN/tunnel access exposes only the intended app surface and WebSocket route, never database, object-admin or secret-store consoles. A phone vault requires the supported secure browser context. Tunnel and QR output do not embed auth secrets.

Docker Compose can group core edge/API/frontend/database/Redis/object/secret services and additional workers/scheduler/email sandbox/container training services. A deployment profile declares what it starts. Persistent service secrets use persistent storage and an explicit initialisation/unseal flow; a development-mode secret-store reset is not an acceptable shared-product bootstrap.

## 46 Performance and service quality targets

The documented upload target is encryption plus upload of a file up to 10 MB within three seconds under stated device/browser/broadband conditions. It is not an unconditional promise for every connection. The acceptance definition records whether KDF unlock time is included, warm/cold setup and payload-size accounting. A 50 MB desktop flow and phone memory behaviour are separate checks.

Argon2id targets roughly 0.5–1 second on the chosen reference device, with an explicit phone-interaction budget used for comparison. Alternate device parameter sets are versioned and security-assessed; the UI never silently weakens an existing vault's KDF. Old parameter versions remain decryptable through their stored metadata.

The availability design target is 99.5% within the defined service window. Readiness covers required dependencies separately from process liveness. Resource figures identify what was measured: CPU-only linear training needs no GPU; document storage depends on encrypted byte volume/retention; frame size excludes transport overhead. Six learned scalars do not determine the full provenance-bearing artifact size.

## 47 Functional and adversarial acceptance matrix

| Area | Required successful outcome | Required failure cases |
| --- | --- | --- |
| Registration | Verified identity reaches scoped onboarding | Duplicate verified account, abandoned signup, expired/reused OTP, resend/lockout |
| Gating | Wrapped keys, acknowledgement and active MFA precede vault use | Onboarding token cannot access full-user/admin routes |
| Authentication | Password plus TOTP/backup creates scoped session | Wrong password, replayed TOTP, concurrent/reused backup code, expired challenge |
| JWT/cookie | Valid rotation and logout | `alg:none`, wrong issuer/scope, expired/blacklisted ID, refresh replay and CSRF |
| Crypto | Known-answer and file/name round trips | One-bit tamper, wrong key, AAD swap, invalid IV/Base64 and checksum |
| IVs | Fresh random 96-bit values | 10,000-encryption uniqueness regression and no deterministic nonce shortcut |
| Recovery | Same KEK preserves old documents under new wrappers | Bad Base58Check, IV-prefix variants, interrupted replacement and copied-wrapper semantics |
| Ingestion | Stored object and visible metadata agree | Oversize, checksum, duplicate ID, failed blob/metadata writes and retry |
| Ownership | Owner reaches own active files | Other-user IDs return 404 across all resource operations |
| Classification | Supported local patterns and explicit override | Positive/negative patterns, unsupported extraction, mismatch confirmation |
| Share | Selected recipient decrypts selected files | Wrong proof, expiry/revoke without cron, unshared item and context swap |
| Consent | Correct app retrieves exact approved scope | Wrong app/key, stale/revoked/expired grant, out-of-scope file, deregistration |
| Audit action | Mutation and outbox commit together | Forced outbox failure prevents action; retry remains idempotent |
| Audit chain | Contiguous authenticated order | Edit/delete/insert/reorder, forged HMAC, 100 concurrent actions, checkpoint mismatch |
| Erasure | Active rows/objects/sessions removed | Enumerate database/bucket/KV residue; preserve chain after subject-map deletion |
| Retention | Policy expiry uses normal erasure path | Time boundaries, hold visibility and expiry enforcement without display cron |
| FL arithmetic | Unequal-count average and single-node identity | Empty/zero count, wrong dimensions, non-finite values |
| FL protocol | Same validation in every transport | Oversize before parse, extra keys, unknown type, raw rows and invalid UTF-8 |
| FL identity | One bound accepted update per round | Duplicate, old/future/cross-session frame, slot hijack and forged identity |
| FL role privacy | Admin details, node own receipt, public aggregate | Full-session wire payload lacks forbidden other-node fields |
| FL lifecycle | Complete/replay consistent run | Timeout, skipped rounds, abort, reconnect, old ticket, slow viewer, role expiry |
| FL masking | Equivalent aggregate within tolerance | Missing node drops round; plaintext individual update absent everywhere |
| Model quality | Reproducible labelled benchmark and eligible activation | Policy/schema mismatch, poisoned update, invalid provenance and ineligible blend |
| Attribute assurance | Correct bound assertion/proof | Wrong audience/nonce, expired/replayed token, invalid proof and unauthenticated witness provenance |
| Interface | Responsive, keyboard-usable and truthful | Reduced motion, WebGL failure, secret-persistence scan and malformed server errors |
| Secret hygiene | Protected config and redacted logs | Fake secret in sensitive body absent from logs/traces/URLs |

The security scenario labels identify client-key isolation (SEC-01), ciphertext-only upload (SEC-02), share-key isolation (SEC-03), recovery (SEC-04), audit tamper (SEC-05), concurrent chain order (SEC-06), FL data boundary (SEC-07), immediate share revocation (SEC-08), assertion/proof soundness (SEC-09), app consent (SEC-10) and ownership (SEC-11). JWT abuse, XSS/CSP, erasure, persistent-service restart, rate limits and request-time expiry have separate scenarios even where another source reuses a test number.

Quality checks include pytest, async/integration fixtures, strict TypeScript, Vitest/Testing Library, ruff, ESLint, Semgrep and dependency auditing with pip-audit/npm audit. Build, security, device and performance outcomes remain distinct; one passing unit suite is not system certification. Crypto-folder coverage has a documented minimum 95% acceptance target, alongside semantic negative tests.

## 48 Failure and recovery experience

| Situation | Product response |
| --- | --- |
| Reload while signed in | Restore permitted account context via refresh, keep decryption locked |
| Abandoned MFA | Resume/restart pending enrolment, continue to gate uploads/shares |
| Wrong passphrase | Local typed error; no server plaintext fallback |
| Both vault secrets lost | Clear unrecoverable-vault explanation |
| Interrupted upload | No false success; compensation/orphan path |
| Failed name decryption | Error/locked placeholder, not ciphertext presented as a real filename |
| Missing share fragment after reload | Full secret-bearing link cannot be reconstructed from server hash |
| Expiry before streaming | Authoritative deny at request start |
| Existing recipient copy | Explain the future-access boundary |
| Admin role revoked | Stop privileged evidence/control rights |
| Phone backgrounded | Timeout/rejoin guidance, no background-training promise |
| Node missing | Published participation/skip policy |
| Viewer behind replay buffer | Snapshot plus explicit gap/resynchronisation |
| Malformed or poisoned update | Distinct schema/statistical-policy rejection |
| Correct checksum but untrusted artifact | Reject activation |
| Broken chain | Exact first bad sequence and critical alert |
| Verifier unavailable | Unknown/check-failed state, not green |
| Secret store unavailable | Fail affected sensitive operation, no plaintext fallback |
| Lost response after commit | Idempotency resolves retry |
| WebCrypto/secure context absent | Explain unsupported encryption before accepting a document |
| WebGL absent | Static visuals with full functionality |

## 49 Ethics privacy principles and academic alignment

The engineering mapping covers explicit consent, purpose/scope/duration, request-time revocation, minimised metadata, user deletion/retention and accountable access history. It is technical privacy support, not legal certification or a claim that software alone establishes all organisational compliance obligations.

SDG 16 maps to Governance & Justice through accountable access and tamper-evident records. SDG 9 concerns privacy-oriented infrastructure; SDG 3 concerns user-controlled medical documents; SDG 4 covers reproducible synthetic learning and documentation; SDG 10 covers accessible desktop/phone operation. These are reasoned project contributions, not measured societal impact percentages.

The scope does not require cameras, biometric recognition or surveillance. Synthetic training and specimen demonstration files avoid real personal records. Dependencies, reused techniques and source material are attributed. AI-assisted documentation is disclosed where relevant. Institutional plagiarism clearance, guide signatures, attendance, surveys and verified individual contributions are not invented.

The methods draw on AES-GCM as defined in NIST SP 800-38D, Argon2 as described in RFC 9106, Federated Averaging research by McMahan and colleagues, secure aggregation research by Bonawitz and colleagues, WebCrypto, FastAPI and OWASP guidance. These references describe methods; the product does not claim to invent the underlying algorithms.

## 50 Demonstration and handoff evidence package

Use visibly synthetic/specimen files with no accidental real-person identifiers. The screenshot set covers registration/ceremony with safe specimen values, locked/unlocked vault, classification/upload, files/detail, sharing/recipient, consent/revocation, risk explanation, audit integrity, admin controls, Lab and phone node.

A five-minute FL script can allocate 30 seconds to scope; 60 seconds to three participants; 90 seconds to rounds, parameters, local-data panels and wire inspection; 45 seconds to comparison curves; 30 seconds to a record-shaped rogue payload; and 45 seconds to mobile behaviour. These are script allocations, not claimed rehearsal timings. The main vault demonstration adds complete key ownership, upload/download, sharing, app request, revoke-next-request denial, audit evidence and scoring provenance.

The evidence bundle records configuration, generator/dataset/policy versions, model artifact, transfer-log schema, commands and observable outcomes. A codec test is not described as a live packet capture. A failed or omitted phone scenario is not replaced with a success claim. One-machine fallback explicitly identifies its in-process topology.

The report, logbook, PPT and handoff share names, group/guide, terminology, model recipe and score units. Signatures and institutional attestations remain for the responsible people. This handoff expresses the finished product contract and acceptance behaviour, not development progress or a retrospective feature checklist.

## 51 Functional requirement and goal coverage

| Requirement | Finished-product meaning |
| --- | --- |
| G1 | Verified account and client-owned encrypted vault with a user-derived wrapping key |
| G2 | Local validation/classification, per-file encryption and private object storage |
| G3 | Item-scoped time-limited revocable application access with real retrieval enforcement |
| G4 | Attribute-request and assertion workflow that explicitly identifies its proof/issuer assurance |
| G5 | Repeatable synthetic federated training with local rows and validated parameter exchange |
| G6 | Sensitive actions recorded through an authenticated ordered audit pipeline |
| G7 | Mandatory MFA and key/recovery ceremony before data ingestion or sharing |
| F01 | AES-GCM envelope-encrypted vault with metadata/object separation |
| F02 | Consent inbox, exact grants, gateway and immediate subsequent-request revocation |
| F03 | Explainable deterministic risk and an eligible versioned model/dual-mode option |
| F04 | Synthetic non-IID FL nodes, complete parameter averaging and explicit transport labels |
| F05 | Private attribute disclosure with audience-bound assertions or vetted proof verification |
| F06 | Transactional outbox, single writer, HMAC chain and integrity evidence |
| F07 | Defined anomaly/security alerts with acknowledgement and admin triage |
| F08 | TOTP enrolment/login, backup codes, replay resistance and bounded attempts |
| F09 | Local Argon2id/HKDF derivation and one-time user-held Recovery Key |
| F10 | Local suggested category, confidence, user override and mismatch explanation |
| F11 | Human item sharing with fragment-held keys and scoped recipient retrieval |
| F12 | Explicit erasure/retention lifecycle, pseudonymous audit preservation and residual-copy boundary |

Success measures include blocked unauthorised requests, share/grant revocation and expiry outcomes, attribute verifications performed without source-document disclosure, model agreement under the stated benchmark and privacy-control coverage. Each metric records its denominator and scenario. Targets are not silently presented as measured service or organisational outcomes.

## 52 Architecture decision reference

| Decision family | End-product contract |
| --- | --- |
| ADR-001 | Browser envelope encryption; per-file DEKs and authenticated content |
| ADR-002 | Client custody; no server-side user-key unwrapping exception |
| ADR-003 | Random KEK wrapped by PWK and Recovery Key; constant-wrapper passphrase replacement |
| ADR-004 | Persistent protected service secrets for TOTP/audit/auth, separate from user vault keys |
| ADR-005 | Restricted onboarding scope and explicit full/MFA-complete guards |
| ADR-006 | Encrypted filenames; documented coarse metadata visibility |
| ADR-007 | Plaintext classification happens locally; server malware claims remain bounded |
| ADR-008 | Fragment-held Share Key, proof capability and item-level recipient package |
| ADR-009 | Read/Download/Analyze labels describe intended use and do not prevent copying after decryption |
| ADR-010 | App-specific grants and explicit recipient key delivery; identity review has no hidden plaintext path |
| ADR-011 | Outbox, contiguous single-writer HMAC chain, pseudonymous references and independent checkpoints |
| ADR-012 | Erasure-compatible object policy; remove keys/objects and state residual-copy limits |
| ADR-013 | Synthetic FL with explicit topology and parameter-only protocol wording |
| ADR-014 | Linear score regression, same-unit scoring, fixed features and non-executable JSON artifact |
| ADR-015 | Vetted JWT/TOTP/password/KDF tooling, secure token handling and parameter versions |
| ADR-016 | Declared deployment profiles and interchangeable service adapters |
| ADR-017 | Ciphertext checksum and file/purpose-bound AAD with client-created identity |
| ADR-018 | Clear product boundaries and separately labelled optional assurance/deployment modes |
| ADR-019 | Engineering privacy controls without claiming legal certification |
| ADR-021 | End-to-end application request, approval, token, ciphertext delivery and revocation gateway |

The assertion/proof distinction and interactive/container FL variants are deliberately separate contracts. A different orchestration library does not turn regression into a decision tree; an issuer signature does not by itself become a zero-knowledge range proof. A change to the policy or preprocessing identifies a new experiment, not a new label on old benchmark numbers.

## 53 Extended glossary

| Term | Meaning |
| --- | --- |
| AEAD | Authenticated encryption with associated data |
| AAD | Non-secret authenticated context binding an encrypted value to purpose/resource |
| AES-GCM | Authenticated cipher used for file and key-wrapper encryption |
| Argon2id | Memory-hard passphrase derivation stage |
| HKDF | Labelled key-derivation expansion/domain-separation stage |
| PWK | Passphrase Wrapping Key |
| KEK | Random Key Encryption Key wrapping file keys |
| DEK | Random per-document Data Encryption Key |
| IV | Fresh encryption nonce/initialisation value |
| Recovery Key | User-held random key opening the recovery KEK wrapper |
| MFA backup code | Single-use account fallback, not a vault key |
| Capability | Secret-bearing authorisation value such as a share proof |
| Consent grant | App/item/purpose/time-bound permission record |
| Signed assertion | Authenticated statement with audience, expiry and assurance provenance |
| Proof witness | Private value used by a proof, kept on the prover device |
| Non-IID | Different participant data distributions |
| Local epoch | Pass through one participant's training records |
| Communication round | Broadcast, local optimisation, accepted updates and aggregation |
| FedAvg | Sample-weighted mean of compatible learned parameters |
| Pooled comparison | Model fitted on combined synthetic training partitions |
| MAE point | Average absolute error unit on the 0–100 score scale |
| R-squared | Regression-fit measure against held-out target variation |
| High-risk agreement | Thresholded prediction/reference agreement at score 60 |
| Secure aggregation | Specific masking/protocol mode hiding individual updates under named assumptions |
| Differential privacy | Separate formal statistical guarantee not implied by ordinary FL |
| Transactional outbox | Durable event committed with a business mutation |
| HMAC | Key-authenticated digest, distinct from an unkeyed checksum |
| Checkpoint | Independently stored authenticated chain-head reference |
| Pseudonymisation | Replacement with a distinct reference while an association may exist |
| Crypto-shredding | Removal of key access and encrypted objects within a stated residual-copy lifecycle |
| IDOR | Unauthorised access through another owner's resource identifier |
| CSP | Browser content security policy restricting executable/resource sources |
| CSRF | Cross-site request forgery, addressed for cookie-authenticated actions |
| WSS | TLS-protected WebSocket transport |
| Golden vector | Versioned expected numerical result for cross-implementation parity |

## 54 Source documentation map

The handoff incorporates substantive product requirements, interface details, data contracts, UX specifications, security rules and acceptance conditions from the following repository documents. Agent execution instructions and development chronology are not runtime product features. Cost analytics and support schedules are outside the requested handoff scope.

| Source | Incorporated material |
| --- | --- |
| `CONTEXT/PRD (2).md` | Personas, goals, F01–F12, user journeys, non-functional targets and scope |
| `CONTEXT/ARCHITECTURE (1).md` | System layers, complete REST catalogue, pages/components, logical schema, retention, scoring and recipient/assertion workflows |
| `CONTEXT/DECISION.md` | Key custody, wrapping hierarchy, metadata, classification, advisory permissions, audit, erasure, FL semantics and consent decisions |
| `CONTEXT/DESIGN.md` | Visual direction, all screen roles, navigation, component vocabulary, one-time secrets and security copy |
| `CONTEXT/plans/2026-09-23-design-system-scaffold.md` | Exact tokens, primitive states, shell, ambient background, typography and security tests |
| `PROJECT_HANDBOOK.md` | Exact crypto/auth formats, store semantics, transaction flow, recipient key delivery, operational interfaces, assurance boundaries and glossary |
| `AGENT.md` and `CONTEXT/AGENT.md` | Twelve invariants, credential vocabulary, module boundaries and quality contracts |
| `CONTEXT/TASKS.md` | Functional acceptance, negative tests, triggers, concurrency, lifecycle and hardening conditions |
| `CONTEXT/PHASES.md` | Integrated component responsibilities, product journeys and end-to-end acceptance scope |
| `fl/FL_PHASES.md` | Session lifecycle, participating clients, comparison targets, Lab, optional masking and demonstration cases |
| `fl/FL_AGENT_PROMPTS.md` | Deterministic cross-language engine, transports, protocol bounds, browser scheduling, event replay and mobile budgets |
| `fl/PLAN_ADMIN_ONLY_EVIDENCE.md` | Server-side role projection, own receipts, head-console verifier, tickets and append-only transfer evidence |
| `fl/CRITIQUE.md` | Artifact authenticity, replay, poisoning, participation, active-coordinator, backpressure and measurement safeguards |
| `fl/mini/mini_fl.py` and tests | Exact three-profile reference recipe, SGD/FedAvg, metrics, frame validation and role projection semantics |
| `docs/FINAL_REPORT.md` | Academic problem/objectives, product narrative, evaluation interpretation, ethics, SDG and reference methods |
| `docs/LOGBOOK.md` | Academic identity, product activities, final evidence categories, privacy/safety and SDG themes |

The reference methods include the DPDP Act 2023 as the project's named privacy context; NIST SP 800-38D for GCM; RFC 9106 for Argon2; McMahan and colleagues' Federated Averaging research; Bonawitz and colleagues' secure-aggregation research; OWASP security guidance; WebCrypto documentation; and FastAPI documentation. These are method/context references, not independent certification of this product.

## 55 Complete reference visual token definitions

The shared token layer defines semantic visual values. Components consume these values rather than hardcoding their own palette, spacing or timings. Accessibility contrast requirements still apply to every actual foreground/background pairing.

```css
/* Single source of truth for every visual value in the app.
   Source: CONTEXT/DESIGN.md — do not hardcode these values elsewhere. */
:root {
  /* Canvas & surfaces */
  --color-canvas: #F7F6F3;
  --color-surface: #FFFFFF;
  --color-surface-warm: #FCFCFA;

  /* Sidebar & ceremony */
  --color-sidebar: #111111;
  --color-sidebar-ink: #F5F5F4;
  --color-ceremony: #0E0E0E;
  --color-ceremony-ink: #F5F1E8;

  /* Text */
  --color-ink: #151515;
  --color-ink-soft: #2F3437;
  --color-ink-muted: #777777;
  --color-ink-faint: #8A8A8A;

  /* Lines */
  --color-border: #E8E8E5;
  --color-border-strong: #D8D8D4;

  /* Accent — "protected, verified, healthy" only */
  --color-accent: #7EDB3A;
  --color-accent-strong: #6CCB2E;
  --color-accent-tint: #EEFBE7;
  --color-accent-ink: #2E5A0E;

  /* Risk scale (chips, gauge, charts — same values everywhere) */
  --color-risk-low: #7EDB3A;
  --color-risk-medium: #F2B33D;
  --color-risk-high: #F07A2F;
  --color-risk-critical: #E5484D;
  --color-risk-medium-tint: #FDF4E3;
  --color-risk-high-tint: #FDEEE3;
  --color-risk-critical-tint: #FCE9EA;
  --color-info: #5B8DEF;

  /* Radii */
  --radius-sm: 6px;
  --radius-md: 10px;
  --radius-lg: 16px;
  --radius-xl: 20px;

  /* Spacing (4px base) */
  --space-1: 4px;
  --space-2: 8px;
  --space-3: 12px;
  --space-4: 16px;
  --space-5: 24px;
  --space-6: 32px;
  --space-7: 48px;
  --space-8: 64px;

  /* Shadows — subtle, ambient, per DESIGN.md */
  --shadow-card: 0 1px 2px rgba(21, 21, 21, 0.04), 0 4px 16px rgba(21, 21, 21, 0.05);
  --shadow-pop: 0 8px 32px rgba(21, 21, 21, 0.14);

  /* Motion — Operate mode: fast, purposeful */
  --duration-fast: 120ms;
  --duration: 180ms;
  --ease-out: cubic-bezier(0.22, 1, 0.36, 1);

  /* Type scale — fixed rem, ratio ~1.2 (no fluid clamps in product UI) */
  --font-sans: 'Geist Sans', 'Manrope', 'Plus Jakarta Sans', system-ui, sans-serif;
  --font-mono: 'Geist Mono', 'JetBrains Mono', 'IBM Plex Mono', ui-monospace, monospace;
  --text-xs: 0.75rem;
  --text-sm: 0.8125rem;
  --text-md: 0.9375rem;
  --text-lg: 1.125rem;
  --text-xl: 1.375rem;
  --text-2xl: 1.75rem;
  --text-metric: 2.25rem;
}
```
