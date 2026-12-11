# Project Status — Privacy Vault (whole project)

**Project title:** Personal Data Privacy Vault — client-side encrypted vault with a federated learning simulation  
**Status date:** 11 December 2026  
**Overall status:** Built and checked live on this PC. Real phone and real second-PC tests are not done yet.

> Simulated — separate devices on synthetic data. (This line is on every FL screen.)

This file is the one place that tells the full state of the project: what it is, how it looks, every page, how the vault works, how sharing works, how risk works, how FL works, how weights move, the measured scores, the test evidence, the gaps, and the next steps. It covers the whole Vault project, not only FL.

---

## 1. In one minute

The project has four parts:

1. **The vault (main product).** A user makes an account. The browser locks each file before upload. The server never gets a plain file and never gets a plain key. The user can share a file by link and can revoke the link at once.
2. **Risk scoring.** The server scores each file from 0 to 100 using five fixed factors. The score and its reasons appear in the app.
3. **Audit trail.** Every important action writes to a hash-chained log. A changed or deleted entry is detected.
4. **FL simulation (teaching model).** Four fake devices train one small model. Each device keeps its fake rows. Only six model numbers travel. The head PC averages the numbers. The shared model beats training on one device alone.

FL means Federated Learning. A weight is one model number. The model has 5 weights and 1 extra number (the bias). Six numbers travel in each message.

What is proved:

- File contents are locked in the browser before upload. The server stores locked bytes only.
- A wrong password cannot unlock the vault. Tampered locked bytes fail the check.
- Share links work without a receiver account. Revocation stops the next request at once.
- FL screens give each role only the data that role may see. The server enforces this by allow-list.
- Every FL weight transfer is written to a ledger. A changed ledger entry is detected.
- The averaged FL model beats local-only training on synthetic data.

What is not proved:

- Nothing about real people or real private data. All FL data is fake.
- Nothing about a real phone or a real second PC. Those tests are still open.

---

## 2. How does it look?

### 2.1 General look

- Dark theme. Lime green marks the global model and verified items. Amber marks warnings. Red marks errors.
- Font: Geist Sans for text, Geist Mono for numbers and hashes. Self-hosted font files ship with the build.
- Desktop: a narrow icon rail stands on the left. Each icon also has a written label for screen readers.
- Phone (under 720 px wide): the rail hides. A bottom tab bar shows five tabs: Home, Files, Sharing, Risk, More. A Head PC admin sees **FL Nodes** (`/fl/head`) and **FL Logs** (`/fl/logs`) in the rail and bottom bar; standard vault users never see these controls. The bar respects the phone safe-area inset.
- Tables become stacked cards on a phone. The upload box becomes a bottom sheet that slides up.
- A soft 3D background (three.js) runs on desktop only. It is off on touch devices, on screens under 720 px, with reduced motion, and with data-saver mode. A plain gradient shows instead.
- FL code loads on demand. The main bundle stays small and the FL pages load their own chunk. The node and audience pages never load vault crypto code. This is checked by tests.

### 2.2 Every page, and what it shows

| # | Page | Path | Who sees it | What it shows and does |
|---|---|---|---|---|
| 1 | Login | `/login` | Signed-out user only | Email and password. Then a second step: authenticator code or a backup code. A signed-in user is sent to `/vault`. |
| 2 | Sign up | `/signup` | Signed-out user only | Name, email, password. Then an email code (10-minute life, 5 tries, 15-minute lock). Then the key ceremony: vault keys, a Recovery Key shown once with forced confirmation, authenticator QR, backup codes. |
| 3 | Recover | `/recover` | Signed-out user | Password reset by email code, and passphrase-change (re-wrap) flow using the Recovery Key. |
| 4 | Dashboard | `/vault` | Signed-in user | Vault totals, file count by category, risk summary, recent files, quick actions. |
| 5 | Files | `/vault/files` | Signed-in user | File list: name (decrypted in browser), category, size, risk badge, date. Upload button, search, category filter. On a phone: camera option (`capture="environment"`) and a warning above 15 MB. Click a file for detail. |
| 6 | File detail | `/vault/files/:dataId` | File owner | One file: category, auto-category, mismatch flag if the user changed it, size, risk, share state, download, delete, change category. |
| 7 | Sharing | `/sharing` | Signed-in user | Share links the user made: shared file names, recipient label, opening device name, changeable access mode (one-time vs. all-time), expiry, permission (read/download), access count, revoke button. Create-share flow lives here. |
| 8 | Recipient share | `/share/:shareId` | Anyone with the link | File name (decrypted in the browser), device name field, access mode badge, download button. The key part of the link is read from the fragment and removed from the address bar at once. No account needed. |
| 9 | Risk | `/risk` | Signed-in user | Per-file risk score and the five factors behind it. Vault summary: overall score, counts by level, recommendations. Rescan button. |
| 10 | Audit | `/audit` | Signed-in user | Own audit trail: action, time, and chain status. |
| 11 | Alerts | `/alerts` | Signed-in user | Security alerts for the account. Mark read. |
| 12 | Settings | `/settings` | Signed-in user | Profile (name patch), password change, passphrase change, backup-code regenerate, account erase, sign out. |
| 13 | Vault Node | `/vault/learn` | Signed-in user | Opt-in browser FL node driven by own file metadata features (with explicit consent and receipts only). |
| 14 | **FL Nodes** | `/fl/head` | Head PC Admin only | Live FL simulation controls, join code/QR, simulated/rogue node triggers, network topology, and node cards. (`/admin/fl` and `/admin/fl/lab` redirect here.) |
| 15 | **FL Logs** | `/fl/logs` | Head PC Admin only | Dedicated transfer ledger & wire-logs view showing every weight received/sent per node and round, raw frames, and in-browser hash-chain verification. |
| 16 | Admin APIs | `/api/v1/admin/*` | Head PC Admin only | Headless admin REST endpoints (stats, users, audit integrity); the legacy `/admin`, `/admin/users`, `/admin/audit` UI routes are retired (FL-D36). |
| 17 | **Node page** | `/fl/node` | Anyone with a join code | Join form (code + profile picker), private-row sample, status line, receipt list and pop-ups. Decoded weight numbers never render. Bare page: no sidebar, no sign-in gate. |
| 18 | **Audience page** | `/fl/live` | Anyone with the audience link | Round, node count, model hash, global error/R²/accuracy, federated curve. Nothing else. Bare page. |
| 19 | KDF bench | `/dev/kdf-bench` | Developer only | Measures key-derivation time on the current device. Only in a build with `VITE_ENABLE_BENCH=1`. Off in normal builds. |
| 20 | Not found | `*` | Anyone | "Not Found" heading. |

### 2.3 The Head Console (`FL Nodes` & `FL Logs`) in detail

The Head PC views at `/fl/head` (**FL Nodes**) and `/fl/logs` (**FL Logs**) share four live panels:

1. **Network (`/fl/head` default).** Simulation session controls (create, start, stop, run round now), join QR/code, simulated & rogue node triggers, moving topology diagram, and pop-up cards confirming each transfer ("Weights received", "Global model sent", "Aggregated").
2. **Ledger (`/fl/logs` default).** Every transfer as a row: direction, device, round, six numbers, sample count `n`, bytes, hash, checks. Buttons: "Verify chain" (recomputed in the browser) and "Download ledger".
3. **Accuracy.** Three curves: federated, local-only, centralised, plus the ceiling line. Weight bars for the global model and each device. Each number's path over rounds.
4. **Wire.** The raw messages, the FedAvg check (the browser re-averages and marks ✓ or ✗), node cards, the privacy panel, rogue demo buttons, masked-update view in masked mode, and the final result panel (artifact hashes and scores).

### 2.4 The node and audience pages

- **Node page (`/fl/node`).** A phone joins by scanning a QR code or typing the 8-character join code. A free profile is picked in the form. After join, the page shows: connection status, the device's own row sample, and receipts (round, direction, byte size, hash, verified mark). There is no field in the page state that can hold a weight number. A test renders the page with known weight values and checks none appear.
- **Audience page (`/fl/live`).** Shows the session headline, round scores, the federated curve, and the final artifact. The audience token sits in the URL fragment (`#t=...`), is read once, and is removed from the address bar. It is sent in the first WebSocket message, never in the URL path.

---

## 3. How does the vault work?

### 3.1 Accounts and sign-in

- **Sign up:** register → email one-time code (OTP) → onboarding token (30-minute life) → vault setup → recovery confirm → authenticator (TOTP) enroll and verify → login.
- **Two-credential Head PC vs. Standard Vault User model:**
  - **Head PC Admin (`role=admin`):** configured via `VAULT_ADMIN_EMAILS`, `python -m scripts.make_admin <email>`, or `python -m scripts.seed_dev_user`. Sees **FL Nodes** (`/fl/head`) and **FL Logs** (`/fl/logs`) in the sidebar to run simulations, inspect connected nodes, and view received/sent weights.
  - **Standard Vault User (`role=user`):** uses the vault normally (upload, sharing, risk, audit, alerts, settings) with **no** FL simulation button or FL logs access.
- **Login:** password, then authenticator code or a backup code. Access token lasts 15 minutes. Refresh token lasts 7 days (httpOnly cookie). Logout blacklists the token id.
- **Limits:** register 3/min per IP, verify 5/min, login 5/min, login-MFA 5/min. Ten failed logins lock the account for 15 minutes. OTP: 10-minute life, 5 tries, 15-minute lock after failure.
- **Password change, forgot/reset, passphrase change, backup-code regenerate, account erase** all exist as endpoints and pages.
- **Admin:** a user with role `admin` plus MFA-verified full token can use admin pages and the FL admin channel. Promotion is done by an admin on `/admin/users` or by the `make_admin` script.

### 3.2 Keys (the lock system)

The browser holds all keys. The server never receives a plain key.

- **PWK (passphrase key):** Argon2id from the passphrase. Current settings: memory 64 MiB, 3 passes, 1 lane, version 1 (`frontend/src/crypto/kdf.ts`). HKDF then derives the wrapping key.
- **KEK (key-encryption key):** a random 32-byte key made in the browser. It wraps every file key. The server stores two wrapped copies: wrapped by the PWK and wrapped by the Recovery Key.
- **Recovery Key:** a random key shown once as base58check text. The user must re-type it to confirm. Losing both passphrase and Recovery Key means the vault is lost — the UI says this clearly.
- **DEK (file key):** a fresh random key per file. It locks the file bytes and the file name (AES-GCM, separate IVs).
- **Keys in memory only.** A page reload locks the vault. There is no browser storage of keys. Unlock happens after login using the wrapped KEK blob fetched from `GET /api/v1/vault/keys`.
- **Token scopes:** onboarding (sign-up only), MFA-pending, full. Full requires MFA verified.

### 3.3 Upload and download

1. The user picks a file. The browser reads it and classifies it (Section 3.4).
2. The browser locks the file bytes and the file name with the file's DEK (AES-GCM). It sends: client-made file id (`dat_` + 16 hex), locked bytes, locked name blob, wrapped DEK, category, byte counts, and a SHA-256 checksum header.
3. The server checks the checksum of the received bytes, checks size (max 50 MB) and type (image, text, PDF content sniffing), writes the blob first, then the record. Duplicate ids are rejected.
4. Download reverses this: server sends locked bytes; browser checks the checksum, then unlocks. A wrong checksum or tampered bytes fails loudly.

### 3.4 File categories

Five categories: Identity, Financial, Medical, Location, Communication. Plus Other as fallback.

The browser classifier (`frontend/src/crypto/classifier.ts`) uses, in order:

- File-name tokens: "aadhaar"/"pan" → Identity, "bank" → Financial, "medical"/"report" → Medical, "travel"/"trip"/"gps" → Location, "chat" → Communication.
- Content patterns: Aadhaar shape + Verhoeff check digit, PAN pattern, IFSC pattern.
- Magic-byte sniffing for PDFs and images.
- PDFs and images skip content rules and fall back to Communication at low confidence (0.3) unless the name gave a stronger hit.

The user can reclassify a file. That sets a mismatch flag, which raises the risk score (Section 5).

### 3.5 What the server stores

Per file: id, owner id, category, auto-category, mismatch flag, risk score, wrapped DEK, encrypted name blob, byte counts, checksum, status, timestamps. Blob storage holds locked bytes only. The server can list, count and hash files. It cannot read names or contents.

### 3.6 Sharing

1. Owner picks files, permission (read or download), and expiry (1 to 720 hours).
2. The browser mints a Share Key (random). It builds a link: page address + `#` + the key in base58. The fragment never reaches the server. The page removes it from the address bar at once.
3. The browser sends the server only: share id (`shr_` + 16 hex), a SHA-256 hash of the Share Key, and each selected file's DEK re-wrapped under the Share Key.
4. A recipient opens the link, the page reads the key from the fragment, strips it, and asks `GET /api/v1/shares/{id}/access` with header `X-Share-Proof` = SHA-256(key) hex. A wrong or missing proof gets the same 404 as a dead link — no information leaks.
5. Download uses the same header on `/download/{data_id}`. The browser unwraps the file key with the Share Key and unlocks locally.
6. **Revoke** is checked on every request. Revoked or expired links die at once. A file already downloaded cannot be called back — the UI copy says so.

### 3.7 Audit trail and alerts

- Every notable action (login, upload, share, revoke, FL anchor, admin change) writes one audit row through a single writer with an advisory lock, so sequence numbers stay contiguous even under load.
- Each row stores the previous row's HMAC and its own HMAC (key from server config, outside the database rows). A verifier walks the chain and names the first broken sequence. Prove it: `GET /api/v1/admin/audit/integrity`.
- Alerts are raised for security events and shown on `/alerts`. An admin sees all alerts on `/admin/audit`.
- Writes use a transactional outbox. Nothing is audited twice; nothing is audited silently after the fact.

### 3.8 Vault API (all under `/api/v1`)

| Area | Endpoints |
|---|---|
| Auth (`/auth`) | `POST register`, `POST verify-otp`, `POST register-kek`, `POST register-recovery`, `POST recovery/confirm`, `GET recovery-backup`, `POST recover-vault`, `POST mfa/enroll`, `POST mfa/verify`, `POST login`, `POST login/mfa`, `POST refresh`, `POST logout`, `GET me`, `PATCH me`, `POST password/change`, `POST password/forgot`, `POST password/reset`, `POST passphrase/change`, `POST mfa/backup-codes/regenerate`, `POST account/erase` |
| Vault (`/vault`) | `GET keys`, `POST upload`, `GET files`, `GET files/{id}`, `GET files/{id}/download`, `DELETE files/{id}`, `PATCH files/{id}/classification`, `GET categories`, `GET stats` |
| Shares (`/shares`) | `POST`, `GET` (own list), `GET {id}`, `PATCH {id}` (revoke/extend), `DELETE {id}`, `GET {id}/access`, `GET {id}/download/{data_id}` |
| Risk (`/risk`) | `GET summary`, `GET scores`, `GET scores/{data_id}`, `POST rescan` |
| Audit (`/audit`) | `GET trail`, `GET trail/{id}`, `GET alerts`, `PATCH alerts/{id}` |
| Admin (`/admin`) | `GET stats`, `GET users`, `PATCH users/{id}`, `GET audit/trail`, `GET audit/integrity`, `GET audit/export`, `GET alerts`, `PATCH alerts/{id}` |
| FL (`/fl`) | `GET profiles`, `POST join/check`, `POST sessions`, `GET sessions/{id}`, `POST sessions/{id}/start`, `POST sessions/{id}/abort`, `POST sessions/{id}/revoke-codes`, `POST sessions/{id}/local-nodes`, `GET sessions/{id}/artifact`, `GET sessions/{id}/transfer-log`, `WS ws/admin`, `WS ws/public`, `WS ws/node` |

Every REST response uses one envelope: `{status, data, error}`. Errors have one place. Logs never print secrets or request bodies on auth/vault routes.

### 3.9 Limits and settings

- Upload max 50 MB. Allowed content: images, text, PDFs (sniffed, not trusted from the name).
- Upload 20/min per user. Download 30/min. Share create 10/min. Share access 60/min per IP. Default 60/min.
- Access token 15 minutes. Onboarding token 30 minutes. Refresh 7 days. MFA-pending session 5 minutes.
- JWT secret and audit HMAC key come from the environment. Dev defaults exist but must be replaced outside local tests.

---

## 4. How does risk scoring work?

The server scores each file 0–100 from five factors (`backend/app/services/risk.py`):

| Factor | Points | Rule |
|---|---|---|
| Category sensitivity | up to 40 | Identity 1.0, Medical 1.0, Financial 0.85, Location 0.6, Communication 0.6, Other 0.3 — times 40 |
| Active shares | up to 30 | 0 shares → 0; 1 → 0.5; 2–4 → 1.0; 5+ → 2.0 — times 15 |
| Age vs retention | up to 15 | Age in days ÷ retention days, capped at 1.5 — times 10. Retention: Identity 365, Financial 730, Medical 1825, Location 90, Communication 180 days |
| Category mismatch | 15 | User changed the auto category |
| Long-expiry share | 20 | Any live share expiring more than 30 days out |

Levels: under 30 low, 30–59 medium, 60–79 high, 80+ critical. Each level has a fixed recommendation sentence. `POST /risk/rescan` recomputes and stores scores.

**Dual mode (demo):** a preview linear model blends in: final = 0.6 × rule + 0.4 × model. The preview model is a fixed demo model (`fl-demo-preview-v1`), labelled as a preview. It is not the trained live FL artifact. Real file rows always use rule-only scoring.

---

## 5. How does the FL simulation work?

### 5.1 The four fake devices

| Profile | Fake device | Train rows | Used in test scoring |
|---|---|---|---|
| `bank` | A bank branch | 480 | Yes |
| `hospital` | A hospital | 320 | Yes |
| `gov` | A government office | 240 | Live smoke only |
| `mobile` | A phone | 640 | Yes |

Each device makes its own rows from the shared session seed. The rows differ by profile, so no single device carries the full pattern. Row shape: category, share count, age ratio, mismatch flag, long-expiry flag, and a target score made by the policy rule plus noise. The age feature is capped at 1.5, on both the feature side and the label side.

The rows never leave the device. Real vault files are never read by FL code. The browser node, the Python node and the in-process node all generate rows the same way (parity-tested, Section 9).

Node kinds:

- **Browser node** (`/fl/node`): trains in the phone/computer browser with the TypeScript engine. Cannot join masked mode.
- **Python node** (`python -m privacyfl.node`): a terminal program for a second PC. Receipt lines only by default. Dev flags exist (`--wire-log`, `--dump-received`, `--rogue rows|poison`, `--replay-last`) and are off by default.
- **In-process node:** server-side simulated node for tests and the lab "add local nodes" buttons.

### 5.2 One round, step by step

1. The admin creates a session on the head PC. The server makes a join code (8 characters, alphabet without look-alike letters, 30-minute life) and an audience token (128-bit hex, 2-hour life).
2. Each device joins with the code and picks a free profile. One device per profile. A taken profile is refused.
3. The admin presses Start.
4. The server writes a ledger entry `out` for each device and sends `round_start`: the six global numbers plus `model_sha256`, a hash of those numbers over scaled integers.
5. The device recomputes the hash from the numbers it received. If the hash fails, it refuses to train and says so.
6. The device trains on its own rows: 2 passes, step size 0.3, batches of 32. It computes two scores on its own rows: mean absolute error (MAE, average miss in points) and R² (how much of the variation the model explains; 1.0 is perfect, 0 means no better than the average).
7. The device sends an `update`: six numbers, its row count `n`, and the two scores. Frame size is about 158 bytes. Cap is 2048.
8. The server checks the update in order: shape and ranges → round number → repeated update → distance from the global model (delta_max: w 1.2468, b 0.7254). A bad update gets a named rejection code (Section 7.3), is logged as a violation, and never enters the average. Two violations disconnect a node.
9. The server writes the accepted update to the ledger **before** averaging. It sends the device a receipt: status, byte size, hash of the exact bytes received, and the check results. The device compares the receipt hash with the hash of the bytes it sent. Mismatch is flagged.
10. When all joined devices answer (or the 20-second timeout passes), the server averages: each update counts in proportion to its `n`. It scores the new model on a held-out test set that no device trains on.
11. The server publishes `metrics` (global scores, per-device local scores, baselines, ceiling weights), `round_done`, and `round_end`. The next round starts at step 4 with the new global model.
12. Strict quorum: a device that misses a round is skipped once. Two missed rounds in a row end the session as aborted.
13. After the last round, the server builds the signed artifact: final six numbers, scores, per-device baselines, wire-frame count, model hash, content hash, HMAC signature. It anchors the ledger head hash into the main audit chain.

Defaults: 15 rounds (max 50), 2 local passes, step size 0.3, batch 32, minimum 2 devices, 20-second round timeout, seed 42, strict quorum, masked mode off.

**Logged deviation:** the spec default step size was 0.1. At 0.1 the model does not reach the accuracy gates in 15 rounds (125.8% of ceiling vs the 115% gate). At 0.3 the accuracy gates pass but the smoothness gate fails (two single-round rises above 2%). Both facts are recorded in `fl/FL_DECISIONS_LOG.md` (decisions 3–4). No threshold was relaxed.

### 5.3 How the weights are transferred

- **Channels:** one WebSocket per role: `/ws/admin`, `/ws/node`, `/ws/public`.
- **Secrets:** the join code, audience token and admin token travel in the first message only. A secret in the URL is rejected (close code 4403). At most 12 sockets per session.
- **Message rules:** 2048-byte cap checked before parsing. Extra fields rejected. Weight values must be finite and within ±5. Frames are canonical JSON (sorted keys), so hashes match across implementations.
- **Who sees what (enforced on the server by allow-list projection, `fl/privacyfl/projection.py`):**

| Data | Admin | Node device | Audience |
|---|---|---|---|
| Weight numbers in and out | Yes | Own update only, in memory, never shown | No |
| Row count `n`, device id, raw frame | Yes | No (others' data is never sent) | No |
| Ledger rows | Yes | No | No |
| Masked updates (masked mode) | Yes, masked values only | Own key list only | No |
| Round, model hash, device count, global scores | Yes | Round-end summary | Yes |
| Receipts (hash, bytes, checks) | Yes | Yes, own only | No |

- **Admin replay:** the admin channel keeps a 500-frame ring. On reconnect, `since` replays missed frames, already projected for the admin role.
- **The ledger:** every `in` and `out` transfer is one entry with the six numbers (or masked values), `n`, byte size, frame hash, checks, and the hash of the entry before it. Verify offline: `python -m privacyfl.ledger verify FILE`. The browser verifier recomputes the same chain. Any changed entry breaks the chain at that entry.
- **Storage keys (KV):** `fl_join:{code}`, `fl_view:{token}`, `fl_session:{id}`, `fl_artifact:{id}`, `fl_ledger:{id}`. Join codes 30 minutes, audience tokens 2 hours, sessions/ledgers/artifacts 30 days.

### 5.4 Can you see the weights?

- **Admin on the head PC: yes.** Every number, both directions, with the raw frame, `n`, and the ledger.
- **The server: yes, in normal mode.** It must hold the numbers to average them. In masked mode it never holds a plain per-node update.
- **A node screen or terminal: no numbers.** Receipts only: round, byte size, hash, checks, and score lines (a score is not a weight). But the device holds the global model and its own update in memory to train. The UIs say this plainly. A node never receives another node's numbers.
- **The audience screen: no.** Round, hash, count, global scores only.

### 5.5 Rogue demos (bad-device tests)

- **`rows` rogue:** sends record-shaped rows instead of six numbers → rejected as `SCHEMA_VIOLATION`.
- **`poison` rogue:** sends numbers ×100 → rejected as `UPDATE_OUT_OF_BOUNDS` (also trips the ±5 rule).
- **Replay:** sends last round's update again → rejected as `DUPLICATE_UPDATE`.
- **Stale:** sends an old round number → rejected as `STALE_ROUND`.
- None of these enter the average. Rejections appear as violations in the console and the ledger.

### 5.6 Masked mode (optional, teaching simulation)

Turn on with `"secagg": true` at session creation.

1. On welcome, each node makes an X25519 keypair (pure Python, RFC 7748, in `fl/privacyfl/secagg.py` — no new package) and sends its public key.
2. The coordinator sends every node the full sorted key list.
3. Each node builds a shared secret with each peer (HKDF-SHA256), expands secrets into mask streams, and sends a masked update: fixed-point integers (scale 2¹⁶, modulus 2⁴⁸), about 150 bytes.
4. Masks cancel in the total. The coordinator sums modulo 2⁴⁸ and decodes one correct average. Per-node numbers never reach the server events or ledger. Ledger `in` entries hold masked values, `masked_sha256`, `n`, bytes, and checks — no `w`/`b`.
5. The admin gets `masked_in` events only. Node and audience get nothing extra. The console shows a masked view: "per-node weights are unavailable".
6. If any device misses a masked update, the round is dropped (`round_dropped_secagg`). Two dropped rounds in a row abort the session.
7. Browser nodes cannot join masked mode (they have no X25519 without WebCrypto, which these pages ban). Python and in-process nodes can.

**Stated limit:** keys relay through the coordinator with no identity check. A hostile coordinator could swap keys and undo the masking. The UI labels this a teaching simulation.

Measured: masked average equals plain average within 0.0001 over 20 rounds. Masked vs true values correlate at |r| < 0.2 (no usable signal). Keypair generation 0.002 s.

---

## 6. What are the scores?

### 6.1 Main result (15 rounds, seed 42, bank + hospital + mobile)

Lower error is better. Error is in points on the 0–100 risk-score scale.

| Model | Error (points) | Notes |
|---|---|---|
| Federated (ours) | **5.9432** | R² 0.7503, high-risk accuracy 83.33% |
| Local-only mean | 7.5230 | Federated is 79.0% of this (gate: ≤ 80%) ✓ |
| Centralised SGD | 5.4219 | Reference only; rows were never pooled in the live path |
| Closed-form ceiling | 5.2635 | Federated is 112.9% of this (gate: ≤ 115%) ✓ |

Gate record (G1): G1.2 pass, G1.3 pass, **G1.4 fail** (curve smoothness at step size 0.3). Recorded, not hidden. See Section 5.2 note.

### 6.2 Live runs measured

| Run | Setup | Result |
|---|---|---|
| One-laptop smoke (`fl/fl_smoke.py`) | Real server, 3 rounds, 3 WebSocket nodes, 1 audience probe | Error 6.848387 points, R² 0.682681, high-risk accuracy 80.5333%. Ledger 18 entries, chain OK. Audience frames 5, leaks none. |
| Second simulated PC (`fl/second_pc.py`) | PC 1: real account, upload, admin, share. PC 2 (separate OS process): own account, download of shared file, own upload, FL join as `mobile` | 13/13 live checks passed. Same FL scores. Ledger verified offline. Artifact HMAC verified. Revoke made join/check read invalid. |
| Masked mode tests | 20 rounds, 4 devices; missing-node case | Masked == plain within 1e-4 PASS. Missing node drops the round; no plain per-node update in ledger PASS. |

Final artifact from the smoke run: weights `[0.2593272068, 0.2638170979, 0.1010096179, 0.19122068, 0.1905113855]`, bias `0.1305634173`.

### 6.3 Test and check evidence (measured 11 Dec 2026, this session)

| Check | Command | Result |
|---|---|---|
| Backend tests | `pytest backend/tests` | **119 passed** |
| FL core tests | `pytest fl/tests` | **92 passed** (see gap G7 below — the earlier "116" count came from a different working directory) |
| Frontend tests | `npm test` | **132 passed** (25 files) |
| Python lint | `ruff check backend/app backend/tests` | Clean |
| Python lint | `ruff check fl/privacyfl fl/tests` | Clean |
| Type check | `tsc --noEmit` | Clean |
| Production build | `vite build` | Passes. FL chunks ≈38 KB compressed total (limit 60 KB) |
| Live smoke | `fl/fl_smoke.py` | PASS (Section 6.2) |
| Second-PC live test | `fl/second_pc.py` | PASS, 13/13 (Section 6.2) |
| Browser ↔ Python math parity | Golden tests | Values within 1e-9; one training round within 1e-8; model hashes match exactly |

Test files: backend `backend/tests/` (16 files + `integration/`, `security/`, `unit/` folders); FL `fl/tests/` (7 files: artifact, core, golden, ledger, projection, protocol, secagg); frontend `frontend/src/test/` (25 files) plus colocated tests under `features/auth/`.

---

## 7. What is done, phase by phase

| Phase | Done | Evidence |
|---|---|---|
| 0 — Groundwork | Pinned Python dependencies, demo run scripts, admin promotion script, SPA fallback on the API port (404s `/api` and `/health` paths), memory-store defaults for the demo | Clean-venv install works; uvicorn boots |
| 1 — FL core | Deterministic generator, linear model, FedAvg, baselines, metrics, strict protocol, projection allow-lists, hash ledger, signed artifact, simulator, golden vectors | `fl/privacyfl/` (17 modules), Gate G1 in Section 6.1 |
| 2 — Live backend | Coordinator, three WebSocket channels, Hub replay ring, session/join logic, REST API, KV storage, audit anchors | Coordinator equals simulator within 1e-6; live smoke PASS |
| 3 — Admin console | Network diagram with pop-ups, ledger view with browser verify, three curves, weight bars, trajectories, FedAvg verifier, wire inspector, privacy panel, rogue buttons, final panel, QR join, revoke | Bundle budget met; receipt-only node UI and audience page |
| 4 — Browser node + phone vault | TypeScript engine with Python parity; real browser training; receipt-only state (weights never enter React state); bottom tab bar; card tables; bottom-sheet upload; camera capture; gated 3D background | 8 parity/DOM tests pass; phone layout done |
| 5 — Masked mode | Pure-Python X25519, masked protocol frames, coordinator exchange and aggregation, masked admin view, drop-round handling | Equality, correlation and no-leak tests pass |
| 6 — Demo pack | 9 fake demo files with specimen banners, 5-minute spoken demo script, README section, banned-phrase audit clean | `demo-files/`, `fl/FL_DEMO_SCRIPT.md`, `README.md` |
| Live check | Two simulated PCs with real accounts, vault upload, share download with proof header, FL run, ledger/artifact verification, revoke | 13/13 checks passed |

Vault-side history (from `docs/LOGBOOK.md`, 12 weekly entries): problem study and law reading → PRD and flows → architecture and key hierarchy → repo and base app → auth and OTP → crypto library and key ceremony → encrypted upload/download → sharing and revocation → risk engine, consent, audit chain → FL core → admin console, lab, phone layout → final test pass and rehearsal. The logbook already marks the project complete at Week 12; this status file is the code-backed version of that claim.

---

## 8. Code map (where things live)

### 8.1 Backend (`backend/app/`, 46 Python files)

| Area | Files | Role |
|---|---|---|
| Entry | `main.py`, `core/config.py`, `core/db.py`, `core/envelope.py`, `core/errors.py`, `core/logging.py`, `core/ratelimit.py`, `core/security.py` | App boot, settings from env, response envelope, error format, redacted logs, rate limits, JWT/TOTP helpers |
| Auth API | `api/v1/auth.py` (21 routes) | Register, OTP, key setup, recovery, MFA, login, refresh, password/passphrase, erase |
| Vault API | `api/v1/vault.py` (9 routes) | Keys fetch, upload, list, detail, download, delete, reclassify, categories, stats |
| Shares API | `api/v1/shares.py` (7 routes) + `schemas_shares.py` | Create, list, detail, patch, delete, proof-gated access and download |
| Risk API + engine | `api/v1/risk.py` (4 routes), `services/risk.py` | Summary, scores, rescan; the five-factor rule and demo blend (Section 4) |
| Audit | `api/v1/audit.py` (4 routes), `services/audit.py`, `store/audit_helpers.py` | Trail, alerts, HMAC chain helpers |
| Admin API | `api/v1/admin.py` (8 routes) | Stats, users and roles, audit trail/integrity/export, alerts |
| FL API | `api/v1/fl.py` (9 REST + 3 WS) | Profiles, join check (rate-limited 10/min/IP), sessions, start/abort/revoke, local nodes, artifact, transfer log, three WebSocket channels |
| FL services | `services/fl/transport.py`, `events.py`, `session.py`, `coordinator.py`, `localnode.py` | Transport pair, replay Hub (ring 500), config sanitize, round loop, in-process nodes with rogue modes |
| Stores | `store/base.py`, `memory.py`, `container.py`, `kv_defaults.py`, `supabase/` | Protocol stores; in-memory and Supabase (Postgres + Storage) backends behind one seam; FL KV keys |
| Schemas/deps | `api/schemas.py`, `schemas_vault.py`, `api/deps.py` | Request/response shapes, auth dependencies |
| Workers | `workers/__init__.py` | Reserved; empty |

### 8.2 FL core (`fl/privacyfl/`, 17 modules)

`prng.py` (seeded random), `policy.py` (the target-score rule), `profiles.py` (4 device profiles), `generator.py` (rows), `model.py` (linear model + train), `fedavg.py` (averaging), `baselines.py` (local-only, centralised, ceiling), `metrics.py` (MAE, R², accuracy), `protocol.py` (wire frames, validation, `check_update`, masked frames), `projection.py` (per-role allow-lists), `ledger.py` (hash chain + verifier CLI), `artifact.py` (signed result), `secagg.py` (X25519 + masking), `node.py` (terminal node), `probe.py` (audience printer), `sim.py` (headless simulator + CLI), `__init__.py`.

Support: `fl/spec/golden.json` (parity vectors), `fl/tests/` (7 test files), `fl/mini/` (small standalone demo), `fl/fl_smoke.py`, `fl/second_pc.py`.

### 8.3 Frontend (`frontend/src/`)

| Area | Files | Role |
|---|---|---|
| Shell | `shell/AppShell.tsx`, `shell/Sidebar.tsx`, `shell/shell.css`, `components/AmbientBackground.tsx` | Layout, icon rail, phone tab bar, gated 3D background |
| Crypto | `crypto/aes.ts`, `kdf.ts`, `vault-keys.ts`, `share.ts`, `classifier.ts`, `base58.ts`, `totp.ts`, `sha2.ts`, `errors.ts`, `labels.ts`, `session-internal.ts` | AES-GCM, Argon2id + HKDF, key hierarchy, share keys, file classifier, encodings, TOTP, typed errors |
| Auth | `features/auth/` (Login, Signup, RecoverPage, ceremony overlay, api, session, unlock) | Sign-in/up flows and key ceremony screens |
| Vault | `features/vault/` (FilesPage, FileDetailPage, upload pipeline, wire) | File list, detail, upload/download |
| Sharing | `features/sharing/` (SharingPage, CreateShareModal, RecipientSharePage, api) | Share management and recipient page |
| Risk/Audit/Admin | `features/risk/`, `features/audit/`, `features/admin/`, `features/dashboard/`, `features/settings/` | Risk page, audit and alerts, admin pages, dashboard, settings |
| FL screens | `features/fl/admin/` (AdminConsole, LabPage, JoinQrPanel, adminState, useAdminStream), `features/fl/node/` (NodePage, useNodeStream, nodeState), `features/fl/public/` (LivePage, usePublicStream, publicState), `features/fl/components/` (TopologyView, TransferToast, TransferLedger, PrivacyLedger, ThreeCurves, WeightBars, Trajectories, FedAvgVerifier, WireInspector, NodeCards, MaskedView, ReceiptList, format) | Console, lab, node and audience pages |
| FL engine (TS) | `features/fl/engine/` (prng, policy, profiles, generator, trainer, protocol, sha256) | Browser-side copy of the Python engine; same math, parity-tested |

Dependencies (frontend): react 18, react-router 6, three (lazy), hash-wasm (Argon2id), qrcode-generator (lazy, admin only), Geist fonts. No other runtime packages.

### 8.4 Scripts, infra, demo data

| Item | Role |
|---|---|
| `scripts/run_demo.ps1` / `run_demo.sh` | Build frontend if stale, then serve app + API on one port with memory stores. Prints local and LAN URLs and a tunnel hint. |
| `scripts/make_demo_files.py` | Writes 9 watermarked fake files to `demo-files/` |
| `demo-files/` (9 files) | Fake Aadhaar card (check digit invalid on purpose), PAN card, bank statement, IFSC note, medical reports (txt + pdf), travel log, chat export, invoice CSV. Every file is marked SYNTHETIC SPECIMEN. Values cannot belong to a real person. |
| `fl/fl_smoke.py` | One-laptop live evidence: real server + 3 WebSocket nodes + probe |
| `fl/second_pc.py` | Two-process live test: real accounts, vault, sharing, FL (Section 6.2) |
| `infra/docker-compose.yml` | Postgres 15, Redis 7, MinIO profiles (`core`, `full`) for a self-hosted stack |
| `infra/nginx/`, `infra/scripts/`, `infra/vault/` | Empty folders — planned, not filled |
| `migrations/` | Holds the same 9 synthetic specimen files (note: folder name is misleading; it is not a database migration) |

---

## 9. Security and privacy notes (plain words)

- **Keys never leave the browser in plain form.** The server stores wrapped keys and locked files only.
- **Secrets never sit in a URL path.** Share keys and FL tokens live in the URL fragment (`#...`), are read once, and are removed from the address bar. They go to the server only as a hash header or a first message.
- **Wrong proof looks like a dead link.** Share access with a bad key returns the same 404 as a revoked link.
- **The audit chain is tamper-evident, not tamper-proof.** A changed row breaks the HMAC chain and is named. The HMAC key lives in server config, outside the rows.
- **FL visibility is server-enforced.** The audience really cannot receive weights — the projection drops them before sending. Tests check the wire payload, not only the screen.
- **Masked mode is a teaching simulation.** Keys relay through the coordinator unauthenticated (Section 5.6).
- **Banned claims are kept out.** The project does not use the phrases "zero-knowledge", "secure FL", "private AI", or "the platform cannot read your data" in user-facing text. A grep audit was run clean.
- **Logs are redacted.** Auth and vault request bodies never reach the log. A test checks that a fake secret never appears in logs.

## 10. Known gaps (honest list)

| # | Gap | Detail |
|---|---|---|
| G1 | No real phone or second-PC test yet | PC 2 was a separate OS process on this machine. Checkpoint items on real devices are still open. |
| G2 | Phone key timing not decided | No phone timings were pasted. Argon2id settings `{m:65536, t:3, p:1, version:1}` are kept. The bench page exists at `/dev/kdf-bench`. Never weaken silently. |
| G3 | Masked mode limits | Keys pass through the coordinator with no identity check. Browser nodes cannot join masked mode. |
| G4 | Artifact key | Without `FL_ARTIFACT_KEY`, artifacts verify only inside that process (ephemeral key + warning). |
| G5 | Storage scale | FL sessions/ledgers live in KV with 30-day TTL. Postgres/Redis replacement is planned, not done. Infra nginx/scripts/vault folders are empty. |
| G6 | No screenshots | `docs/screenshots/` does not exist yet. This file describes the look from code, not from viewed screens. |
| G7 | One lint/test hygiene issue found 11 Dec | (a) `fl/second_pc.py`, `fl/fl_smoke.py` have 31 ruff errors (style only). (b) A plain `pytest` run inside `fl/` fails collection because it picks up `second_pc.py`; the correct count is `pytest fl/tests` = 92 passed. (c) Frontend lint has 1 error: irregular whitespace at `FilesPage.tsx:270`. None of these change behaviour. Numbers in earlier reports that say "116 FL tests" used a different directory; the honest count now is 92 in `fl/tests` plus the backend FL tests (13) — see Section 6.3. |
| G8 | Smoothness gate G1.4 fail | Recorded in Section 6.1. The step size 0.3 deviates from spec 0.1; reasons logged. |
| G9 | Uncommitted work | All FL Phase 2–6 changes plus this file are uncommitted in the working tree (18 modified files + new files). Nothing is pushed. |

## 11. What is planned next

| Step | Task | How |
|---|---|---|
| 1 | Fix the small hygiene items | Run ruff `--fix` + format on the two live scripts; stop pytest collecting them (rename or config); fix the one whitespace lint error |
| 2 | Test on a real second PC and a real phone | Run `scripts/run_demo.ps1`, share the tunnel/LAN URL, join as `mobile` on the phone, confirm receipts only; lock/unlock mid-session and rejoin |
| 3 | Decide phone key settings | Open `/dev/kdf-bench` on the phone, paste the three timings, then set a versioned parameter set if needed |
| 4 | Set the artifact key | Set `FL_ARTIFACT_KEY` in the environment for durable artifacts |
| 5 | Capture screenshots | Admin console, node screen, audience screen, phone vault — into `docs/screenshots/` |
| 6 | Final rehearsal | Run `fl/FL_DEMO_SCRIPT.md` end to end in under 5 minutes, fallback lines ready |
| 7 | Commit the work | Stage the FL files and this status file; write one commit message that says why |
| 8 | Later if needed | Postgres/Redis stores behind the same seam; browser masked-mode join over HTTPS; fill the infra folders |

## 12. How to run it

```powershell
# Whole app (Windows): builds the frontend if needed, serves app + API on one port
scripts/run_demo.ps1

# POSIX equivalent
bash scripts/run_demo.sh

# Fake demo files for upload tests
python scripts/make_demo_files.py demo-files

# One-laptop FL smoke (server + 3 nodes + audience probe)
./backend/venv/Scripts/python.exe fl/fl_smoke.py

# Second simulated PC test (real accounts, sharing, FL) — full evidence run
./backend/venv/Scripts/python.exe fl/second_pc.py

# A node from a terminal on another machine
python -m privacyfl.node --server ws://HOST:8000 --code CODE --profile mobile

# Tests
./backend/venv/Scripts/python.exe -m pytest backend/tests -q
./backend/venv/Scripts/python.exe -m pytest fl/tests -q
npm test --prefix frontend
```

Key documents: `fl/FL_ARCHITECTURE.md` (design law), `fl/FL_DECISIONS_LOG.md` (every deviation, 34 decisions), `fl/FL_DEMO_SCRIPT.md` (spoken demo script), `fl/FL_PHASES.md` (phases and gates), `PROJECT_HANDBOOK.md` (whole-project handbook), `docs/LOGBOOK.md` (weekly student logbook), `README.md` (run commands and FL roles table).
