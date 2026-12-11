# Federated Learning Simulation — Overview & Architecture

**Project:** Privacy Vault (VIT-IND-05) · **Module:** Simulated Federated Learning (FL)
**Version:** 1.1 · **Date:** 9 December 2026
**Place in repo:** `fl/FL_ARCHITECTURE.md` (keep this file, `FL_PHASES.md` and `FL_AGENT_PROMPTS.md` together in `fl/`)
**Authority:** This document **supersedes `PROJECT_HANDBOOK.md` §18** and the conflicting FL statements listed in §19. Handbook invariants **I1–I12**, error envelope, auth model and design tokens still apply in full.

**Changes in 1.1** (from your review and the second agent's critique, see `FL_CRITIQUE_RESPONSE.md`): head-PC-only weight visibility with **server-side role projection** (§3.3, §10); node **receipts** instead of numbers (§7, §10.4); **tamper-evident transfer ledger** (§8.5); update **bounds, replay guard, strict quorum** (§7.2, §8.4); **artifact HMAC** (§6.6); **age-feature cap fix** (§5.1); **secrets only in URL fragment** (§8.3); deterministic-hash rule (§5.2, §6.6); doc reconciliation list (§19).

---

## 1. Purpose, scope, framing

### 1.1 What this is
A **simulation built for project submission**. Two or three real devices (head PC, second PC, phone) each act as an organisation. Each device generates its own **fully synthetic** risk-event data locally, trains a tiny model on it, and sends **only model weights** to a coordinator. The coordinator averages the weights (FedAvg) and sends the improved model back.

**The head PC (admin) sees every transfer in both directions:** weights **received** from each device and weights **distributed** to each device, with pop-up notices and a ledger. **Child nodes see only receipts** that "model weights, and only model weights, were transferred." **The audience screen sees only round summaries.**

### 1.2 Success criteria
1. Works with **2–3 real devices** (PC + PC, PC + phone, or all three). In-process nodes give a one-laptop fallback.
2. **Admin-only visibility:** only the admin channel receives weight values, node identities, sample counts and raw frames. Nodes and the public channel receive nothing beyond §3.3, enforced **on the server**.
3. The admin can verify the FedAvg arithmetic and the transfer ledger's integrity.
4. **No real data anywhere.** Everything is generated from a seed.
5. **Light:** no ML framework, no Docker, no Celery, no new database tables, no chart library. A phone runs a node in a browser tab.
6. **Vault UI and FL UI both work on phone and PC.**

### 1.3 Non-goals
Real inter-organisation training · differential privacy · production secure aggregation · Docker/Kubernetes · PyTorch/TensorFlow · training on real vault data · deploying into live scoring (stretch, §16).

### 1.4 Honest framing (README, demo script, UI)
- The five features are **plaintext metadata the backend already holds**. FL does **not** protect vault contents. The simulation models **organisations that each hold their own access-risk telemetry and cannot pool it.**
- Synthetic data means the demo proves **the federated mechanics, the role-based visibility and the message restrictions**, not real-world detection quality.
- **What "hidden from nodes" means:** a node needs the global model to train, so its device necessarily holds those numbers. The node **screen** does not display them, and the server **never sends a node anyone else's weights**. A person with developer tools on that device can still read what that device received. Say this plainly in the UI and the demo.
- Banned in user-facing text: "zero-knowledge", "secure FL", "private AI", "the platform cannot read your data", "gradients". Use: **"Raw records are never sent; messages carry only 6 weights, a sample count and scalar metrics."**
- Permanent banner on every FL screen: **"Simulated — separate devices on synthetic data."**

---

## 2. Locked decisions (supersede handbook §18)

| ID | Decision | Replaces / reason |
|---|---|---|
| FL-D1 | **Linear regression**, NumPy (Python) and plain TypeScript (browser). 5 coefficients + intercept = **6 numbers**. JSON artifact. | Keeps ADR-014 / I10. PyTorch `.pt` is pickle-based. |
| FL-D2 | **Labels from org-specific risk policies**, not "rule score + noise". | §18.3 made the model copy the rule engine; all curves would coincide. |
| FL-D3 | **Custom JSON-over-WebSocket protocol.** No Flower. | The wire must be inspectable and schema-checkable. |
| FL-D4 | **Coordinator = asyncio service inside FastAPI.** No Celery. | `app/workers/` is empty. |
| FL-D5 | **Node kinds:** Python CLI, browser, in-process; one validator for all. | Phone support; one-laptop fallback. |
| FL-D6 | **Portable generator** (`mulberry32`, FNV-1a, simple distributions) with golden vectors. | Oracle reproduces any node's data exactly. |
| FL-D7 | **No new DB tables.** Sessions, artifacts and the transfer ledger live in KV; ledger head is anchored in the existing audit chain. | Keeps the app light. |
| FL-D8 | **Single origin** (SPA + API + WS on one port) and an **HTTPS tunnel** for phone use. | `crypto.subtle` needs HTTPS; avoids Wi-Fi client isolation. |
| FL-D9 | **Join code and audience token** in KV; **secrets only in the URL fragment**, scrubbed on load, sent in the first WebSocket message. Never in path or query. | Tokens in query strings reach logs and referrers. |
| FL-D10 | **No Docker.** Banner copy "container-isolated" retired. | Compose is not runnable. |
| FL-D11 | **DP out. SecAgg optional** (Phase 5). | Handbook §2.3. |
| FL-D12 | **Hand-rolled SVG charts**, lazy FL routes, tiny lazy QR library. | Weight budget (§12). |
| **FL-D13** | **Three channels with server-side projection**: admin, node, public. Each is built from an **allow-list** by a dedicated function. Clients never receive data they are meant to hide. Frontend uses **separate reducers and types per role.** | Hiding in the UI is not security; the first draft sent every update to every viewer. |
| **FL-D14** | **Receipts for nodes:** hash-verifiable notices that weights, and only weights, moved. No numbers. | Meets "nodes should know weights moved, not see them." |
| **FL-D15** | **Tamper-evident, admin-only transfer ledger**: hash-chained entries for every weights-in and weights-out, exportable and verifiable offline, head anchored in the audit chain. | Needed for "I receive a log". |
| **FL-D16** | **Artifact authenticity:** `content_sha256` + **HMAC-SHA256 with a server key**. Deploy verifies the HMAC. | A self-contained hash can be recomputed after editing. |
| **FL-D17** | **Update bounds, replay guard, strict quorum.** | Schema checks do not stop poisoning, replays or selective dropout. |

---

## 3. System architecture

### 3.1 Device topology and channels

```mermaid
flowchart LR
  subgraph HEAD["Head PC — admin"]
    ADM["Admin console\nweights IN + OUT, ledger, pop-ups, topology"]
    API["FastAPI :8000\nSPA + REST + WebSocket"]
    COORD["FL coordinator"]
    ORACLE["Oracle: test set + baselines\n(synthetic only)"]
    N1["Python node: Bank"]
  end
  subgraph PCB["PC B"]
    N2["Python node: Hospital\nreceipts only"]
  end
  subgraph PH["Phone browser"]
    N3["Browser node: Mobile app\nreceipts only"]
  end
  AUD["Audience screen\nround summary only"]
  TUN["HTTPS tunnel (optional)"]
  ADM -- "/ws/admin  full events" --> API
  N1 -- "/ws/node" --> API
  N2 -- "/ws/node" --> TUN
  N3 -- "/ws/node" --> TUN
  AUD -- "/ws/public" --> TUN
  TUN --> API
  API --- COORD --- ORACLE
```

### 3.2 One round

```mermaid
sequenceDiagram
  autonumber
  participant A as Admin console (head PC)
  participant C as Coordinator
  participant N as Node (any device)
  participant P as Audience
  A->>C: POST /fl/sessions
  C-->>A: session, join code (admin only)
  N->>C: hello {code, profile}
  C-->>N: welcome {node_id, profile params, seed, config}
  C-->>A: node_joined
  A->>C: POST start
  loop each round
    C->>C: ledger: weights_out per node
    C-->>A: weights_out (numbers, hash) + pop-up
    C->>N: round_start {global w, b, model_sha256}
    Note over N: verifies hash, shows receipt, trains on private rows
    N->>C: update {round, w, b, n, metrics}
    C->>C: validate: size, schema, round, replay, bounds
    C->>C: ledger: weights_in
    C-->>A: weights_in (numbers, hash, delta norm) + pop-up
    C-->>N: receipt {update_sha256, bytes, checks}
    Note over N: compares hash with its own sent bytes, shows receipt
    C->>C: FedAvg + evaluate
    C-->>A: aggregated, metrics, fedavg_check
    C-->>P: round_done {round, model_sha256, node_count, global MAE}
    C->>N: round_end {global MAE, model_sha256}
  end
  C-->>A: session_done, artifact (HMAC), ledger head
```

### 3.3 Visibility matrix (law; enforced server-side, tested)

| Data | Admin (head PC) | Node (its own device) | Other nodes | Audience |
|---|---|---|---|---|
| Global weights sent to node X | **Yes** (`weights_out`) | Held in memory to train; **screen shows receipt only** | No | No |
| Node X's update numbers | **Yes** (`weights_in`) | Knows its own; **screen shows receipt only** | No | No |
| Node X's sample count `n`, metrics | **Yes** | Own only | No | No |
| Node list, profiles, device kinds | **Yes** | Own profile only | No | Count only |
| Raw frames | **Yes** | No | No | No |
| Transfer ledger | **Yes** | No | No | No |
| Baselines, per-node metrics | **Yes** | Own local metric | No | No |
| Global metrics (MAE, R², accuracy) | Yes | Yes (`round_end`) | Yes | Yes |
| Model hash | Yes | Yes | Yes | Yes |
| Join code | **Yes** | Entered by the node owner | No | No |

### 3.4 Other trust boundaries
| Boundary | Crosses | Protection |
|---|---|---|
| Node → Coordinator | `hello`, `update` (6 floats, `n`, 2 scalar metrics) | Strict schema, 2 KB cap, `extra=forbid`, round check, replay guard, bounds |
| Coordinator → Node | `welcome`, `round_start`, `receipt`, `round_end`, `session_end` | Same schema; allow-list projection |
| Admin → Coordinator | REST + `/ws/admin` | `require_admin` **and** session owner (the admin who created the session) |
| Browser → API (vault) | Unchanged | Unchanged |

---

## 4. Repository layout (additions only)

```
fl/
  FL_ARCHITECTURE.md  FL_PHASES.md  FL_AGENT_PROMPTS.md  FL_CRITIQUE_RESPONSE.md
  FL_DECISIONS_LOG.md  FL_DEMO_SCRIPT.md      # created by the agent in the phase that cites them
  mini/                                        # throwaway prototype from the review; reference only, no dependency on it
  pyproject.toml   requirements.txt            # numpy, websockets (node CLI only), pytest
  privacyfl/
    prng.py  profiles.py  policy.py  generator.py
    model.py  fedavg.py  metrics.py  baselines.py
    protocol.py        # message models + validators (single source of truth)
    projection.py      # project_admin / project_node / project_public (allow-lists)
    ledger.py          # hash-chain build + verify; CLI: python -m privacyfl.ledger verify FILE
    artifact.py        # canonical JSON, content_sha256, HMAC
    sim.py  node.py  probe.py   secagg.py (optional)
  spec/golden.json
  tests/
backend/app/api/v1/fl.py
backend/app/services/fl/{coordinator,session,events,transport,localnode}.py
backend/app/store/kv_defaults.py            # + fl_* key builders
backend/scripts/make_admin.py
scripts/run_demo.sh  scripts/run_demo.ps1
frontend/src/features/fl/
  admin/{AdminConsole,LabPage,adminState,useAdminStream}.tsx|ts
  node/{NodePage,nodeState,useNodeStream}.tsx|ts   node/engine/{prng,policy,generator,trainer,protocol,sha256}.ts
  public/{LivePage,publicState,usePublicStream}.tsx|ts
  components/{TopologyView,WeightBars,Trajectories,ThreeCurves,WireInspector,TransferLedger,TransferToast,ReceiptList,PrivacyLedger}.tsx
frontend/src/features/dev/KdfBench.tsx
```

Routes: `/admin/fl` (console, admin) · `/admin/fl/lab` (checkpoint console, admin) · `/fl/live` (audience, public) · `/fl/node` (browser node, public). `AppShell` treats `/fl/live` and `/fl/node` as bare public routes. **These two routes and everything they import must not use WebCrypto** (hence the pure-JS `sha256.ts`), so they work over plain HTTP on a LAN.

**No shared reducer across roles.** `adminState`, `nodeState` and `publicState` have separate types, so a UI bug cannot display data the channel never received.

---

## 5. Simulated data specification

Everything is synthetic and deterministic from `session_seed` (default `42`).

### 5.1 The five features (fixed order = artifact `feature_order`)
| # | Feature | Derivation | Range |
|---|---|---|---|
| 0 | `category_sensitivity` | `W_cat`: Identity 1.0, Medical 1.0, Financial 0.85, Location 0.6, Communication 0.6 | [0.6, 1] |
| 1 | `active_shares_count` | `min(count, 5) / 5` | [0, 1] |
| 2 | `age_retention_ratio` | **`min(age_raw, 1.5)`** (was `1.0`; see below) | [0, 1.5] |
| 3 | `classification_mismatch` | Bernoulli | {0, 1} |
| 4 | `has_long_expiry_share` | `1` if any share is long-lived | {0, 1} |

**Fix in 1.1:** the label uses `A = min(age_raw, 1.5)`. Capping the *feature* at 1.0 made rows with `age_raw ∈ (1, 1.5]` unlearnable (up to ~5 points of irreducible error for those rows). The feature cap now equals the rule's cap. The vault's real feature builder must use the same 1.5 cap if a model is ever deployed (§16, §19).

### 5.2 Portable randomness (identical in Python and TypeScript)
- **`fnv1a32(str)`**: FNV-1a over UTF-8 bytes, offset `2166136261`, prime `16777619`, 32-bit wrap.
- **Stream seed:** `fnv1a32(f"{session_seed}|{profile}|{purpose}")`, purposes `data`, `test`, `train_r{round}`.
- **`mulberry32`**:
```js
function mulberry32(a){return function(){a=(a+0x6D2B79F5)>>>0;let t=a;
t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);
return((t^(t>>>14))>>>0)/4294967296;}}
```
- **Gaussian:** Box–Muller, `u1 = max(next(), 1e-12)`, `u2 = next()`, `z = sqrt(-2·ln u1)·cos(2π·u2)`.
- **Shuffle:** Fisher–Yates from the same PRNG.
- **Tolerances:** generated values 1e-9; one local training round 1e-8.
- **Determinism rule (1.1):** BLAS and summation order can change last bits across machines. Therefore: equality tests across implementations or machines use **tolerance**; **hashes are computed over weights rounded to 10 decimals** (§6.6), and only same-machine, same-seed runs are required to give identical hashes.

### 5.3 Row generation (fixed order, 7 draws per row, always consume all 7)
1. `u_cat` → category by cumulative `mix` in order `[Identity, Financial, Medical, Location, Communication]`
2. `u_share` → `share_count ∈ {0..5}` by cumulative `share_probs` (5 = "5 or more")
3. `u_age` → `age_raw = 1.5 · u_age^k`
4. `u_mis` → `mismatch = u_mis < p_mis`
5. `u_exp` → `long_expiry = (share_count > 0) and (u_exp < p_long)`
6. `u_n1`, `u_n2` → Gaussian `z`; noise = `z · σ`

### 5.4 Org profiles
| Profile | rows (train/val) | mix (Id, Fin, Med, Loc, Comm) | share_probs (0..5) | k | p_mis | p_long | σ |
|---|---|---|---|---|---|---|---|
| `bank` | 480 / 120 | .20 .60 .02 .08 .10 | .35 .30 .20 .08 .04 .03 | 1.5 | 0.05 | 0.15 | 4 |
| `hospital` | 320 / 80 | .10 .05 .75 .05 .05 | .55 .25 .12 .05 .02 .01 | 0.8 | 0.08 | 0.10 | 5 |
| `gov` | 240 / 60 | .70 .10 .05 .10 .05 | .20 .25 .25 .15 .08 .07 | 1.0 | 0.12 | 0.30 | 6 |
| `mobile` | 640 / 160 | .05 .10 .02 .43 .40 | .10 .15 .20 .20 .15 .20 | 2.0 | 0.20 | 0.40 | 8 |

| Profile | m_cat | m_shares | m_age | m_mis | m_exp | γ |
|---|---|---|---|---|---|---|
| `bank` | 1.0 | 0.9 | 1.1 | 1.2 | 1.0 | 4 |
| `hospital` | 1.2 | 1.0 | 0.9 | 1.0 | 1.3 | 2 |
| `gov` | 0.9 | 1.3 | 1.0 | 0.8 | 1.1 | 8 |
| `mobile` | 0.8 | 1.2 | 0.9 | 1.3 | 0.7 | 6 |

Multipliers stay within ±30%. These are **tunable knobs** (Gate G1); every change goes in `fl/FL_DECISIONS_LOG.md`.

### 5.5 Label (score 0–100; target = score / 100)
`S(count)`: 0→0, 1→0.5, 2–4→1.0, 5+→2.0 · `A = min(age_raw, 1.5)` · `C = mismatch` · `R = long_expiry`.
```
global_rule = min(100, 40·W + 15·S + 10·A + 15·C + 20·R)                  # handbook §17.2 reference
org_score   = clip(40·m_cat·W + 15·m_shares·S + 10·m_age·A
                   + 15·m_mis·C + 20·m_exp·R + γ·C·R + noise, 0, 100)     # the label
```

### 5.6 Splits
Per profile: `n_train + n_val` rows from stream `data`; first `n_train` train, rest validation. **Global test set:** 250 rows per participating profile from stream `test`, pooled; only the oracle holds it.

### 5.7 Golden vectors (`fl/spec/golden.json`)
Generated by Python, consumed by pytest and vitest: PRNG outputs for 3 seeds; `fnv1a32` for 5 strings; 5 rows per profile; `org_score` for 10 inputs; one local training round on `bank`; one artifact content hash; `sha256` test vectors (`""`, `"abc"`, a 1000-byte string) for the pure-JS hash.

---

## 6. Model, training, aggregation, metrics

### 6.1 Model
`ŷ = w·x + b`, initial `w = 0`, `b = 0`, Float64.

### 6.2 Local training
Defaults: `local_epochs = 2`, `lr = 0.1`, `batch = 32`, MSE, constant lr. Shuffle stream `train_r{round}`. Returns `(w_i, b_i, n_i, train_loss, global_mae_on_local_val)`; the last is the **received global model evaluated on the node's own validation rows before training**.

### 6.3 FedAvg
`w = Σ nᵢ·wᵢ / Σ nᵢ` over accepted updates in that round. Only updates that passed every check in §7.2 are included.

### 6.4 Metrics (oracle test set)
MAE in points · R² · **high-risk accuracy** (`score ≥ 60`).

### 6.5 Baselines (oracle only; "possible only because data is synthetic")
Federated · local-only (mean; per-node on demand) · centralised SGD · closed-form ceiling. **Admin-only** except the federated global curve, which the audience also sees.

### 6.6 Artifact (JSON, never pickle)
Weights are **rounded to 10 decimals** before hashing and storing.
```json
{
  "schema_version": 1,
  "model_type": "linear_regression",
  "feature_order": ["category_sensitivity","active_shares_count","age_retention_ratio","classification_mismatch","has_long_expiry_share"],
  "coef": [0,0,0,0,0],
  "intercept": 0.0,
  "version": "fl-2026-12-09-1",
  "trained_on": "synthetic-profiles:bank,hospital,mobile",
  "rounds": 15,
  "seed": 42,
  "metrics": {"mae_points": 0, "r2": 0, "high_risk_acc": 0},
  "content_sha256": "<sha256 of canonical JSON without content_sha256 and hmac>",
  "hmac": "<HMAC-SHA256(server FL key, canonical JSON without hmac), hex>"
}
```
- Canonical JSON: sorted keys, separators `(",", ":")`, UTF-8.
- Server key from env `FL_ARTIFACT_KEY`. If missing, generate an ephemeral key at startup and log a warning (never the key): artifacts will not verify after a restart.
- Loading verifies `feature_order`, `content_sha256` **and** `hmac`. A valid `content_sha256` alone is **not** accepted.
- **`model_sha256` (per round)** = SHA-256 of the ASCII string `"v1|" + ",".join(str(round(x·1e10)) for x in [w0..w4, b])` (integers, no floats formatted), so Python and the pure-JS node compute the same value.

---

## 7. Wire protocol

JSON text frames. **`fl/privacyfl/protocol.py` is the single source of truth**; the TypeScript types mirror it and are covered by tests.

### 7.1 Messages
| Dir | `type` | Fields |
|---|---|---|
| N→C | `hello` | `code`, `profile`, `client_kind`, `n_train`, `proto_version` |
| C→N | `welcome` | `node_id`, `profile_params` (public), `seed`, `config` |
| C→N | `round_start` | `round`, `w` (5), `b`, `model_sha256`, `hparams` |
| N→C | `update` | `round`, `w` (5), `b`, `n`, `metrics` {`train_loss`, `global_mae_on_local_val`} |
| C→N | `receipt` | `round`, `update_sha256` (SHA-256 of the exact frame bytes received), `bytes`, `n_floats` (6), `payload_class` (`"model_parameters"`), `checks` {`schema`, `round`, `replay`, `bounds`}, `accepted` |
| C→N | `round_end` | `round`, `model_sha256`, `global_mae`, `global_r2` |
| C→N | `session_end` | `status`, `artifact_content_sha256` |
| both | `error` | `code`, `message` (≤ 120 chars) |
| both | `ping`/`pong` | none |

A node never receives another node's `update`, `n`, profile, id or the node list.

### 7.2 Validation (every inbound and outbound frame)
1. Size ≤ **2048 bytes**, checked before parsing.
2. Pydantic, `extra="forbid"`, unknown `type` rejected.
3. `w`: exactly 5 finite numbers, `|x| ≤ 5`; `b` finite `|b| ≤ 5`; `n` int `1..100000`; strings ≤ 64 chars; `profile` in enum. (The bound 5 is far above honest values, which are ≈ ±1 in label units.)
4. **Round check:** `update.round` must equal the current round, else `STALE_ROUND`.
5. **Replay guard:** exactly one accepted `update` per (connection, round). Duplicate → `DUPLICATE_UPDATE`, ignored, event to admin. The node identity comes from the authenticated socket, never from a field in the frame.
6. **Delta bound:** `‖w_i − w_global‖₂ ≤ delta_max` (and the same for `b`). Out of bounds → `UPDATE_OUT_OF_BOUNDS`, excluded, event to admin. **`delta_max` default:** 3 × the largest honest delta norm measured in Phase 1 over all profiles and 3 seeds, rounded up, recorded in `FL_DECISIONS_LOG.md` [Guessing until measured].
7. Violations: first → `error`, node excluded for that round; second → disconnected. **The session continues.**
8. Logging: frame type, size, direction, session id only. Never bodies, codes or tokens.

### 7.3 What this does and does not prove (shown on the admin console)
- **Proves:** record-shaped payloads cannot pass; wrong-round, duplicate and wildly out-of-range updates cannot enter the aggregate.
- **Does not prove:** bounds limit poisoning, they do not prevent it. A node staying inside the bound can still nudge the model. Median or trimmed-mean aggregation needs ≥ 5 nodes and is out of scope.
- **Does not prove:** a node cannot encode information in 6 floats (tiny channel, not zero); a node's average risk level is visible in its intercept to the coordinator (SecAgg, §15, hides this).
- The admin is trusted. Weight trajectories and `n` could support inference about a node's data; that is why they are admin-only.

---

## 8. Coordinator and session lifecycle

### 8.1 States
`created → lobby → running → done | aborted`. Manual **Start** with `≥ min_nodes` connected.

### 8.2 Config
`rounds` (15, max 50) · `local_epochs` (2) · `lr` (0.1) · `batch` (32) · `min_nodes` (2) · `round_timeout_s` (20) · `seed` (42) · `quorum` (`"strict"` default | `"lenient"`) · `delta_max` · `secagg` (false).

### 8.3 Access and secrets
- **Ownership:** the session records `owner_id` (the admin who created it). `/ws/admin` and every admin session endpoint require `require_admin` **and** `owner_id == caller`.
- **Join code:** 8 characters from `ABCDEFGHJKMNPQRSTUVWXYZ23456789`, KV `fl_join:{code} → session_id`, TTL 30 min, rate-limited 10/min/IP, revocable (`POST …/revoke-codes`). Used only in the first WS message.
- **Audience token:** 128-bit random, KV `fl_view:{token}`, TTL 2 h, grants **public-channel only**.
- **Fragment rule (FL-D9):** any link or QR carries secrets **only in the URL fragment** (`#c=…` / `#t=…`). The page reads it, immediately scrubs it with `history.replaceState`, and sends it in the first WS message. Nothing secret appears in a path or query string, in server logs or in `Referer`. QR codes are shown **only on the admin console**.
- One node per profile (`PROFILE_TAKEN`); reconnect frees the slot.
- WS hardening: Origin check, 12 sockets/session, ping 15 s, idle close 60 s. Admin JWT is sent in the first message, never in the URL.

### 8.4 Failure behaviour
| Situation | Behaviour |
|---|---|
| Connected node misses timeout (`strict`) | Round **skipped**; `node_timeout` + `round_skipped` to admin; two consecutive skips abort |
| Connected node misses timeout (`lenient`) | Round proceeds if `≥ min_nodes` responded; admin sees a warning that withholding an update can bias the average |
| Node disconnects | `node_left`; removed from the connected set; later rounds use the remaining nodes if `≥ min_nodes` |
| Fewer than `min_nodes` connected | Round not started; session waits, then aborts after 60 s |
| Invalid / stale / duplicate / out-of-bounds update | §7.2 |
| Admin abort | `session_end{aborted}` to all |

### 8.5 Transfer ledger and persistence
Admin-only, hash-chained, one entry per transfer **before** aggregation uses it:
```json
{ "i": 12, "t": "2026-12-09T10:00:00Z", "dir": "in", "round": 4,
  "node_id": "n2", "profile": "hospital",
  "w": [0,0,0,0,0], "b": 0, "n": 320, "bytes": 158,
  "frame_sha256": "…", "delta_norm": 0.41,
  "checks": {"schema": true, "round": true, "replay": true, "bounds": true},
  "prev": "<previous entry hash, 64 zeros for i=0>",
  "hash": "<sha256(prev || canonical JSON of this entry without 'hash')>" }
```
`dir:"out"` entries record the global model sent to each node (no `n`, no `delta_norm`). Entry 0 commits to the session config hash.
- **Storage:** KV `fl_ledger:{id}` (TTL 30 days), `fl_session:{id}`, `fl_artifact:{id}`. Event ring buffer (500) in memory.
- **Anchoring:** at `session_done` / `aborted`, write to the existing audit chain: `fl.session.done` with `ledger_head`, `artifact_hmac`, `rounds`, `node_count`. Also audit `fl.session.created/started`, `fl.node.joined/left`, `fl.violation`. **Weights never enter the main audit chain**, only hashes.
- **Export / verify:** `GET …/transfer-log` (admin owner) returns entries + head; `python -m privacyfl.ledger verify FILE` recomputes the chain offline and reports the first broken index.
- **Honest limit:** until Postgres and Redis replace the in-memory store and KV, everything above lives only as long as the backend process. The **Download ledger** button is the durable copy; the chain head lets you verify it later.

---

## 9. Nodes

| Kind | Runs | Data lives | Notes |
|---|---|---|---|
| **Python node** | `python -m privacyfl.node --server URL --code CODE --profile bank` | Process memory | Prints private-data stats and **receipt lines only**. Dev flags: `--wire-log FILE` (writes exact outbound frames), `--dump-received` (prints every frame received, to prove nothing else arrives), `--rogue rows|poison`, `--replay-last`. Dev flags are labelled as such. |
| **Browser node** | `/fl/node` | Page memory | Shows receipts, not numbers (§10.4). Pure-JS SHA-256. Wake Lock when available. Main-thread training (≤ 640 rows, 6 numbers). |
| **In-process node** | Backend (`localnode.py`) | Backend memory | Same validator through an in-memory transport. Supports `rogue` modes. |

`Transport` is abstract (`send`, `recv`, `close`); the coordinator does not know which kind it talks to.

---

## 10. Channels, events and screens

### 10.1 Projection (server-side, allow-list)
`projection.py` has three pure functions: `project_admin(event)`, `project_node(event, node_id)`, `project_public(event)`. Each **builds a new dict from an explicit allow-list of fields per event type**. It never deletes fields from a full event. Unknown event types project to `None` (not sent).

| Channel | Endpoint | Auth (first message) | Events delivered |
|---|---|---|---|
| Admin | `/ws/admin` | admin JWT + session owner | everything in §10.2 |
| Node | `/ws/node` | `hello{code}` | `welcome`, `round_start`, `receipt`, `round_end`, `session_end`, `error` for **this node only** |
| Public | `/ws/public` | audience token | `session_started`, `round_done`, `session_done` |

`round_done` (public) = `{round, rounds_total, model_sha256, node_count, global:{mae, r2, acc}}`. No `w`, no `b`, no `n`, no node ids or profiles.

### 10.2 Admin event catalog
Envelope `{seq, t, type, data}`; replay with `since`.

| `type` | `data` |
|---|---|
| `session_created/started/done/aborted` | config, status, `ledger_head` (on end) |
| `node_joined` / `node_left` | `node_id`, `profile`, `client_kind`, `n_train` |
| `weights_out` | `round`, `node_id`, `w`, `b`, `model_sha256`, `bytes`, `ledger_i`, `raw` |
| `weights_in` | `round`, `node_id`, `w`, `b`, `n`, `metrics`, `bytes`, `frame_sha256`, `delta_norm`, `checks`, `ledger_i`, `raw` |
| `aggregated` | `round`, `w`, `b`, `contributors`, `model_sha256`, `fedavg_check` {recomputed, match} |
| `metrics` | `round`, `global`, `baselines`, `per_node`, `ceiling_weights` (first event) |
| `node_timeout` / `round_skipped` / `violation` | `round`, `node_id`, `code`, `bytes` (never the payload beyond 200 chars) |

### 10.3 Admin console (`/admin/fl`) — the head-PC screen
1. **Transfer pop-ups.** Toasts (bottom-right on desktop, top on phone, auto-dismiss 6 s, `aria-live="polite"`, mute toggle):
   - `⬇ Weights received — Hospital · round 4 · 6 weights · 158 B · #a3f9c2…`
   - `⬆ Global model sent — Hospital · round 5 · 6 weights · #c81e07…`
   - `Σ Aggregated 3/3 → model #c81e07…`
   - Click opens a **detail drawer**: all 6 numbers, `n`, hash, delta norm, checks (schema / round / replay / bounds), and "included in aggregate".
2. **Transfer ledger table:** every entry, direction arrow (⬇ in / ⬆ out), node, round, weights, `n`, bytes, hash, ✓/✗ checks; a "Verify chain" button runs the verification in the browser (pure-JS SHA-256); "Download ledger".
3. **Topology** (admin-only): packets travel in both directions carrying the real 6 numbers; aggregation pulse.
4. **Weight bars** (global + each node's latest update as ticks), **trajectories** with ceiling lines, **three curves**, **node cards** (`Private rows: N — stay on that device`, messages, bytes, last delta norm).
5. **FedAvg verifier** (browser recomputes `Σ nᵢwᵢ/Σ nᵢ` from `weights_in`; ✓/✗ vs coordinator).
6. **Wire inspector** (raw frames, filters, violations highlighted).
7. **Privacy ledger panel:** crossed the network vs stayed on devices, plus the §7.3 text and the §1.4 hidden-from-nodes statement.
8. **Rogue demos** (simulated misbehaving nodes): `rows` (record-shaped payload → `SCHEMA_VIOLATION`) and `poison` (×100 update → `UPDATE_OUT_OF_BOUNDS`).
9. **Final panel:** artifact JSON, content hash, HMAC status, final metrics, ledger head, session audit anchor.
10. **Join/QR panel:** join code and QR (fragment link), audience link/QR, "Revoke codes".

**Responsive:** ≥ 900 px two columns; < 900 px tab bar (**Network · Ledger · Accuracy · Wire**). Touch targets ≥ 44 px; no hover-only information; `prefers-reduced-motion` → instant state changes; pause animation when the tab is hidden.
**Colour:** lime = global/verified only; amber/red = violations/timeouts only; four muted `--series-1..4` tokens for nodes (also distinguished by label and marker shape).

### 10.4 Node screen (`/fl/node`, and the Python node's terminal)
- **Private data panel (own device):** row count, 5 sample rows. Labelled "never leaves this device".
- **Receipt pop-ups:**
  - `Model weights received · round 5 · 6 numbers · 158 B · model #c81e07… ✓ hash verified. Parameters only, no records.`
  - `Your update delivered · round 5 · 6 numbers · 158 B · receipt #a3f9c2… ✓ matches what you sent. Parameters only, no records.`
- **Receipt list:** round, direction, bytes, hash, ✓. **No numbers. No "last raw message". No other devices.** An info line explains: "This screen does not display model weights, and the server never sends you another device's weights. Your device needs the global weights to train, so it holds them in memory."
- The node verifies: (a) `model_sha256` from the numbers it received; (b) `receipt.update_sha256` equals SHA-256 of the exact bytes it sent.

### 10.5 Audience screen (`/fl/live`)
Round counter, model hash, node count, global MAE/R²/accuracy, the federated MAE curve. Nothing else. No QR, no codes, no node names.

---

## 11. Security posture

1. Invariants I1–I12 apply (I4 no browser storage; I7 identity from token; I8 no body logging; I10 JSON only; I12 no third-party scripts).
2. FL admin routes: `require_admin` + session ownership. Join/audience channels are scoped to one session.
3. FL code never touches `vault_file`. Nodes have no DB credentials.
4. Threat table:

| Threat | Mitigation | Residual |
|---|---|---|
| Viewer sees weights it shouldn't | Server-side allow-list projection, separate reducers, property tests (FL-D13) | A node's own device holds the global model |
| Leaked audience link/QR | Public channel carries no weights/ids; short TTL; revocable; QR only on admin | Outsider sees round summaries |
| Secret in URL | Fragment-only, scrubbed, first-message auth | Fragment exists in browser history until scrubbed |
| Forged artifact | `content_sha256` + HMAC with server key | Key in env; ephemeral key invalidates old artifacts |
| Tampered ledger | Hash chain, audit anchor, offline verify | In-memory store loses data on restart (download copy) |
| Replay / stale update | Round check, one update per (connection, round) | — |
| Poisoning | Norm/delta bounds, admin sees per-node delta | In-bound poisoning not detected |
| Selective dropout | `strict` quorum default | `lenient` mode can be biased by withholding |
| Record exfiltration via protocol | Schema, size cap, `extra=forbid` | Tiny covert channel in the floats |
| Admin token on untrusted device | Owner check, short-lived JWT | Admin on a phone sees everything the head PC sees |
| SecAgg key relay | Documented limitation (§15) | Coordinator could MITM key exchange |

---

## 12. Phone/PC compatibility and weight budget

### 12.1 FL module
No WebCrypto in node/audience routes; pure-JS SHA-256 (~1 KB). Hand-rolled SVG. Lazy routes. QR library lazy, admin chunk only. **Budget:** FL code ≤ **60 KB gzipped** [target; measure]; main bundle growth ≤ **5%**.

### 12.2 Vault UI on phones
| Area | Requirement |
|---|---|
| Shell | `< 720 px`: bottom tab bar (Vault, Files, Sharing, Consent, More); compact top bar; safe-area insets; `100dvh` |
| Tables | Stacked cards under 720 px |
| Modals | Upload as bottom sheet |
| Inputs | Font ≥ 16 px; touch targets ≥ 44 px; tap instead of hover tooltips |
| Upload | `capture="environment"` option; warn above 15 MB on coarse pointers |
| 3D background | Dynamic `import('three')`; disabled on `(pointer: coarse)`, width < 720 px, reduced motion, `saveData` |
| Argon2id | Benchmark on a real phone. If > 3 s or failing, add a lighter **versioned** parameter set (e.g. `m=19456, t=2, p=1`), keep decrypting old versions, record the decision. Never weaken silently |
| Lock | Unchanged; reload locks the vault (I4) |

### 12.3 Dependencies
Python: `numpy`, `websockets` (node CLI only). Frontend: one tiny QR library. Nothing else.

---

## 13. Demo deployment

### 13.1 Recommended: single origin + HTTPS tunnel
1. `npm run build`; FastAPI serves `frontend/dist` (`VAULT_SERVE_SPA=1`); `VAULT_COOKIE_SECURE=1` behind HTTPS.
2. `uvicorn app.main:app --host 0.0.0.0 --port 8000`.
3. Quick HTTPS tunnel to port 8000 (e.g. `cloudflared tunnel --url http://localhost:8000`). [Likely] no account needed; **verify the tool and terms yourself.**
4. **Roles in the room:** head PC = admin console; second PC and phone = nodes; any extra screen = audience view.

### 13.2 Same-LAN fallback
Works for node and audience pages (no WebCrypto), not for vault unlock on the phone. Needs Wi-Fi without client isolation; a phone hotspot is the usual fix.

### 13.3 One-laptop fallback
Admin console → "Add simulated node" ×3 → Start. Same events, same ledger.

### 13.4 Stretch: hosted deployment
Free-tier hosting could replace the tunnel. [Guessing] free tiers sleep and change terms; verify first.

---

## 14. API reference (new)

| Method | Path | Auth | Purpose |
|---|---|---|---|
| `POST` | `/api/v1/fl/sessions` | admin | Create → `{session_id, join_code, audience_token}` (owner = caller) |
| `GET` | `/api/v1/fl/sessions` | admin | List own sessions |
| `GET` | `/api/v1/fl/sessions/{id}` | admin owner | Detail |
| `POST` | `/api/v1/fl/sessions/{id}/start` · `/abort` · `/revoke-codes` | admin owner | Control |
| `POST` | `/api/v1/fl/sessions/{id}/local-nodes` | admin owner | `{profiles, rogue?: "rows"\|"poison"}` |
| `GET` | `/api/v1/fl/sessions/{id}/artifact` | admin owner | Artifact JSON (HMAC verified on read) |
| `GET` | `/api/v1/fl/sessions/{id}/transfer-log` | admin owner | Ledger entries + head |
| `POST` | `/api/v1/fl/join/check` | none, rate-limited | `{code}` → `{profiles_free}` |
| `GET` | `/api/v1/fl/profiles` | none | Public synthetic profile definitions |
| `WS` | `/api/v1/fl/ws/admin` | first message `auth{access_token}` | Admin events, `since` replay |
| `WS` | `/api/v1/fl/ws/node` | first message `hello{code}` | Node channel |
| `WS` | `/api/v1/fl/ws/public` | first message `auth{token}` | Audience channel |

Non-owner admin or non-admin → 403/404 per handbook (no existence leak).

---

## 15. Optional: secure aggregation (Phase 5)
Goal: the coordinator sees only the sum.
- `secagg=true`. Python and in-process nodes first; browser nodes only if WebCrypto X25519 exists **and** the page is on HTTPS.
- X25519 keys relayed through the coordinator → pairwise secret → HKDF → mask stream. Node `i` sends `nᵢ·wᵢ` in fixed point (scale 2¹⁶, modulus 2⁴⁸; BigInt in JS) plus pairwise masks that cancel in the sum. `nᵢ` is sent in the clear.
- With SecAgg on, **the admin console cannot show per-node weights in** (the coordinator never has them). It shows the masked vectors and the verified sum. The `weights_out` direction is unchanged. State this in the UI; it is the trade-off the admin chooses.
- **No dropout recovery:** any failure drops the round.
- **Limitation (not fixed):** keys are relayed unauthenticated, so a malicious coordinator could man-in-the-middle the exchange. This is a teaching simulation, labelled as such.

---

## 16. Stretch: deploy into scoring (outside submission scope)
Handbook §17.6 / §18.6: deploy artifact → `risk = 0.6·rule + 0.4·ml`. Requires Phase 6 rule engine, assessment record and share data.
- **Deploy gate (1.1):** before deploy, compute on the oracle test set the MAE of **rule-only** and of the **0.6/0.4 blend** against the org-policy labels. **Deploy only if blend MAE ≤ rule-only MAE**, and show both numbers to the admin. The blend is not guaranteed to help.
- Deploy verifies `hmac`, `feature_order`, and that the vault's feature builder uses the **1.5 age cap**.

---

## 17. Risks

| Risk | Likelihood | Mitigation |
|---|---|---|
| Wi-Fi client isolation blocks PC B / phone | High on campus networks [Guessing] | Tunnel, phone hotspot, one-laptop fallback |
| Phone screen locks, WebSocket dies | High | Wake Lock, rejoin, `strict` quorum skips cleanly |
| Strict quorum causes repeated skips with a flaky phone | Medium | Disconnected nodes are removed from the set; admin can switch to `lenient` |
| Python vs TypeScript drift | Medium | Golden vectors, tolerances, integer-based `model_sha256` |
| Federated curve not clearly better than local-only | Medium | Gate G1; tune knobs and log |
| Argon2id heavy on phone | Medium | Benchmark route, versioned lighter params |
| Role projection regression leaks weights | Medium | Property tests on every event type, separate reducers, review prompt |
| Overclaiming privacy | Medium | §1.4 phrases, §7.3 text, copy audit |
| Tunnel URL changes each run | Certain | `run_demo` prints URL and QR |

---

## 18. Testing strategy

| Layer | Tests |
|---|---|
| `privacyfl` (pytest) | PRNG/FNV/rows/`org_score`/local-round golden; FedAvg weighting; metrics; artifact: tamper, **recomputed-hash forgery rejected by HMAC**; `model_sha256` integer hashing; protocol rejection cases; **ledger chain build/verify, tamper detected at the right index**; `projection`: **property tests** that for every event type `project_node` and `project_public` output only allow-listed keys and never contain `w`, `b`, `n`, `node_id` (public), `raw`, `profile` (public), another node's id; unknown event types project to `None`; `sim` determinism |
| Backend (pytest) | Coordinator with in-process nodes equals `sim` (tolerance 1e-6); admin channel gets N `weights_in` and N `weights_out` per round; **node channel gets none of them**; **public channel payload has no `w`/`node_id`**; non-admin and non-owner admin rejected on `/ws/admin` and REST; stale round, duplicate update, out-of-bounds update, oversize, rogue rows; strict vs lenient quorum; code/token TTL and revoke; secrets in URL path/query rejected; no frame body, code or token in logs; audit anchor written; artifact HMAC verified on read |
| Frontend (vitest) | Browser engine golden parity; pure-JS SHA-256 vectors; `nodeState` cannot hold weight values (type-level + runtime test); admin reducer and FedAvg verifier; ledger "Verify chain"; toast content for in/out; fragment scrub (`history.replaceState` called, no secret in `location`); tab switching 390/1280 px; reduced motion; no browser storage; `/fl/live` and `/fl/node` import graph has no WebCrypto |
| Manual (you) | Checkpoint A and Final Rehearsal in `FL_PHASES.md` |
| Gates | `ruff`, `pytest`, `tsc --noEmit`, `eslint --max-warnings 0`, `vitest`, `vite build` green at every phase end |

---

## 19. Documents to amend (reconciliation)

These existing statements conflict with this architecture. Phase 0 amends them; the agent lists each change in `FL_DECISIONS_LOG.md`.

| Document | Statement | Change to |
|---|---|---|
| Handbook §18 | Flower, Docker nodes, scikit-learn, "container-isolated" banner | Pointer to this file; custom protocol, processes/browser nodes, NumPy; banner per §1.4 |
| Handbook §18.3 / ADR-013 | Label = rule score + noise | Org policies (FL-D2) |
| Handbook feature list | `age_retention_ratio = min(age/retention, 1.0)` | Cap 1.5 (§5.1) |
| TASKS T7.3 | Flower containers | Python/browser/in-process nodes |
| TASKS T7.7 | Tests only the 0.6/0.4 formula | Add deploy gate (§16) |
| PRD §5.6 / ARCH §6.6 | "Consented sample data" | Fully synthetic only (ADR-013) |
| ARCH §6.6 / §12 | "gradients", "weight deltas", joblib / decision tree | "model updates", JSON linear model |
| FL docs | Place in `CONTEXT/` | `fl/` |
