# FL v1.2 — Head PC, Vault-Driven Nodes, No Admin Pages

**Place in repo:** `fl/FL_V12_PLAN.md` · **Prompts:** `fl/FL_V12_PROMPTS.md`
**Read after:** `fl/FL_ARCHITECTURE.md` (v1.1) and `PROJECT_STATUS.md` (11 Dec 2026). Where this file and v1.1 differ, **this file wins**. Decisions continue the numbering of `fl/FL_DECISIONS_LOG.md` (34 so far) as **FL-D35 to FL-D41**.

---

## 1. What you asked for

| Device | Role | What you do on it | What it shows |
|---|---|---|---|
| **Head PC** (your PC) | Hosts the server and the **Head console** | Create a live session, watch, press "Run round now" | Every weight **received** and **sent**, with pop-ups, the ledger, and **what changed in the global model** |
| **PC 2** | **Vault node** | Sign in, upload / share / reclassify / revoke a file | A receipt-only status ("weights sent, only weights"), never numbers |
| **Phone** | **Vault node** (signed in) or synthetic node (`/fl/node`) | Upload a photo, or just join | Receipts only |

**Dropped:** the admin overview, admin users and admin audit **pages**.

```mermaid
sequenceDiagram
  autonumber
  participant P2 as PC 2 (vault node)
  participant H as Head PC (server + Head console)
  participant PH as Phone (node)
  P2->>P2: user uploads / shares a file
  P2->>H: data_event {kind}   (no file id, no name, no category)
  H-->>H: debounce, start a live round
  H->>P2: round_start (global model)
  H->>PH: round_start
  P2->>P2: refetch own file metadata, train locally
  PH->>PH: train locally
  P2->>H: update (6 numbers, n, scores)
  PH->>H: update
  H-->>H: validate, ledger, FedAvg
  H->>P2: receipt + round_end
  H->>PH: receipt + round_end
  Note over H: Head console: pop-ups for every weight in and out, before-and-after table, biggest mover
```

---

## 2. Honest framing (put these in the UI and the demo script)

1. **Uploads will not make the model learn anything new about risk.** [Certain] The training label for a vault row is this organisation's risk policy applied to the file's metadata. It is a formula, not an observed outcome. What the demo proves is that **a vault action triggers a federated round and the weights move**. It does not prove better detection.
2. **FL here protects nothing the server does not already hold.** [Certain] The five features are metadata the backend already stores (category, shares, age, mismatch, expiry). Say: "This demonstrates the mechanism. The vault server already holds this metadata."
3. **The "no real data" claim changes.** The synthetic-only rule (ADR-013) is **amended, not deleted**: vault nodes use **metadata-derived features of the signed-in user's own files**. Never file names, contents, keys, wrapped keys or checksums. The banner on vault-node screens becomes: **"Simulated learning — features come from your own file metadata; only 6 weights leave this device."**
4. **The head sees activity timing.** A `data_event` tells the head "an upload happened on node X at time T". That is a new side channel, visible to the head only.

---

## 3. Decisions

| ID | Decision | Reason |
|---|---|---|
| FL-D35 | **Head console** at `/fl/head` replaces `/admin/fl` and `/admin/fl/lab`. Lab controls become a collapsible strip on the same page. Old URLs redirect. Access: `role=admin` + session owner (unchanged). | One screen for the head PC. |
| FL-D36 | **Drop the admin pages** `/admin`, `/admin/users`, `/admin/audit` (routes, nav, tab-bar entries). **Keep** the `/api/v1/admin/*` endpoints and `make_admin` (API only, documented). | You see no use for the pages; deleting endpoints adds risk for no gain. Audit integrity stays checkable by API. |
| FL-D37 | **Vault node:** a signed-in page/dock where the user's own browser is the FL node. Only the signed-in session can feed it. It reuses the TypeScript engine. | PC 2 and the phone need real vault actions to drive weights. |
| FL-D38 | **Live mode** (`mode: "live"`): rounds start on `data_event` or "Run round now", not on a fixed schedule. | "Upload, then weights update." |
| FL-D39 | **`data_event {kind}`** node→coordinator frame, kinds `upload`, `share`, `revoke`, `reclassify`, `delete`. No other fields. Rate-limited. | Minimal trigger, no content. |
| FL-D40 | **`GET /api/v1/fl/vault-rows`**: returns the **caller's own** per-file feature vectors `x[5]` only. Requires prior **consent** (KV, 2 h) recorded in the **audit chain**. | Consent and ownership are enforced on the server, not only in the UI. |
| FL-D41 | **Live-mode baselines use the nodes' synthetic base rows only** and are labelled so. Accuracy curves are context; the evidence is the weight movement and the ledger. | The oracle must not read vault rows. |

---

## 4. Architecture

### 4.1 Vault node (frontend `features/fl/vault/`)
- **`VaultNodeProvider`** mounted once in the signed-in shell (lazy chunk, loaded only after the user opts in). Holds the WebSocket, the engine and the global model **in memory, outside React state**. A page reload locks the vault and ends the node (state this on screen).
- **`/vault/learn` page:** join code (typed or from the URL fragment, then scrubbed), profile picker (free profiles), the **consent text**, a status line, live counters (`files seen`, `new since last round`, `last trigger: upload 3 s ago`) and the receipt list. **No weight numbers anywhere** (same test as the node page).
- **Shell status chip:** `Learning · round 12` while connected, so the effect of an upload is visible on the Files page.
- **Event hooks:** after a **successful** upload, share create, share revoke, reclassify or delete, the existing flows call `notifyVaultEvent(kind)`. The provider sends `data_event{kind}`. No file id, name or category is passed.
- **Per round:** on `round_start` the node verifies `model_sha256`, calls `GET /fl/vault-rows`, builds its training set, trains, sends `update`, and shows a receipt.

### 4.2 Training set and labels
- **Rows:** `base_rows` synthetic rows from the chosen profile (default **60**, config 0–200) **plus one row per current vault file** (`x` from the server, snapshot at round time).
- **Label for a vault row:** `org_score(profile, x)` from the profile policy, **σ = 0** (no noise, so labels do not flicker between rounds), divided by 100.
- **Live-row weight:** `live_weight` (default **10**) as a per-sample weight in local SGD, so a handful of files can move the model. `n` reported = `base_rows + live_count` (unweighted), so one upload cannot dominate FedAvg.
- **Engine change:** add `sample_weight` to the TypeScript trainer only. With all weights = 1 it must equal the existing golden round (parity test unchanged).
- [Guessing] the defaults are enough to make one upload visible. **Gate C2 measures it; the agent tunes `live_weight` and `base_rows`, never fakes the effect.**

### 4.3 Live mode and the new frame
- Session config adds `mode: "rounds" | "live"` (default `rounds`), `min_round_interval_s` (5), `event_debounce_s` (3), `max_rounds` (200).
- `data_event` is accepted **only** in live mode, from a joined node, schema `{type:"data_event", kind}`, ≤ 6 per minute per node (`RATE_LIMITED` event to the head, frame ignored).
- Coordinator: coalesce events in the debounce window, respect `min_round_interval_s`, then run a normal round (`round_start` → updates → validate → ledger → FedAvg → `round_done`). **"Run round now"** on the Head console does the same. `round_start.trigger` (`data_event` / `manual`) and the triggering node go **to the head only**.
- Everything else is unchanged: strict quorum, bounds (`delta_max`), replay guard, receipts, ledger, signed artifact (built when the head presses **Stop**; adds `mode`, `live_events`, `vault_nodes`).
- New: `POST /fl/sessions/{id}/join-code` regenerates the join code (owner only); old code revoked.

### 4.4 `GET /api/v1/fl/vault-rows` and consent
- `POST /api/v1/fl/vault-consent` (full user token): writes audit action `fl.vault_node.consent` (user id, profile, time; **no codes, no weights**) and sets KV `fl_vault_consent:{user_id}` TTL 2 h.
- `GET /api/v1/fl/vault-rows`: requires the KV consent, **owner-scoped** (the caller's files only), max 500 rows, 30/min per user. Returns `{rows:[{data_id, x:[5]}], generated_at}`. **No names, categories as text, sizes, checksums, wrapped keys.**
- Features come from **one shared function** in `services/risk.py` (extract it if needed): `category_sensitivity`, `min(shares,5)/5`, `min(age/retention,1.5)`, mismatch, long-expiry. **Consistency test:** the rule score recomputed from `x` equals the stored rule score within 1e-6 (the share count is recoverable from `x[1]·5`).
- Audit anchor on leave/stop: `fl.vault_node.left` (user id, counts only).

### 4.5 Visibility matrix (additions to v1.1 §3.3)

| Data | Head | Vault/phone node | Audience |
|---|---|---|---|
| `data_event` kind, node, time | **Yes** | Own only (what it sent) | No |
| Trigger of a round | **Yes** | No | No |
| Vault feature rows `x` | **No, never** | Own device only | No |
| File names, contents, keys | No | Own vault only (as today) | No |
| Weights in and out | **Yes** | Not displayed | No |

Projection allow-lists (`projection.py`): add `data_event` to `project_admin` only; `project_node` and `project_public` return `None` for it. Property tests extended.

### 4.6 Head console (`/fl/head`)
One page, the four existing views plus:
1. **Session strip (from the old Lab):** create (mode live/rounds), add simulated nodes, rogue demos, **Run round now**, **Stop**, new join code, revoke, QR panel (head only).
2. **Activity feed:** `⬆ upload on bank (vault)` → `⬇ weights received` → `⬆ model sent` → `Σ aggregated`, as pop-ups and as a timeline.
3. **What changed:** after every round a table of the 6 numbers: previous global, new global, **Δ** (arrow up/down), and **biggest mover**. Per node: contribution `n_i/Σn · (w_i − w_prev)`. Computed in the browser from `weights_in` and `aggregated`.
4. Existing: ledger with Verify and Download, weight bars, trajectories, FedAvg verifier, wire inspector, privacy panel, masked view, final panel.
Phone layout: tabs Network · Ledger · Changes · Wire.

### 4.7 Dropped admin pages (exact list)
- Remove routes, components, nav items and tab-bar entries for `/admin`, `/admin/users`, `/admin/audit`. Admin tab-bar item "FL Lab" → **"Head"** → `/fl/head`.
- Redirect `/admin/fl` and `/admin/fl/lab` → `/fl/head`.
- Keep: `/api/v1/admin/*`, `make_admin`, the `role` field, `/alerts` (user page).
- Tests for the removed pages are deleted; add tests that the old routes return Not Found and the redirects work.
- UI copy: "Admin console" → "Head console".

### 4.8 Baselines (FL-D41)
In live sessions the oracle's local-only and centralised curves use each node's **synthetic base rows only** and are labelled "excludes live vault rows". The global test set stays synthetic. The audience page is unchanged.

### 4.9 Limits
Max 4 nodes (one per profile). Vault nodes need a signed-in full-token session and consent. Reload locks the vault and drops the node. Masked mode: vault nodes cannot join (no X25519 in the browser engine), same as other browser nodes.

---

## 5. Phases and gates

| Phase | Name | Size | Ends with |
|---|---|---|---|
| A | Safety net + hygiene | S | Gate A |
| B | Drop admin pages, Head console | M | Gate B |
| C | Live mode + `data_event` (backend + core) | M | Gate C |
| D | Vault node + `vault-rows` + consent | L | Gate D → **CHECKPOINT V** |
| E | Head "what changed" views + polish | M | Gate E |
| F | Docs, demo script, 3-device rehearsal | S | **FINAL REHEARSAL** |

**Phase A.** Commit the current working tree to a branch and tag it (G9: 18 modified files are uncommitted). Fix G7: ruff on the two live scripts, stop `pytest` collecting them, the whitespace lint error. Record baseline counts. **Gate A:** backend 119, `fl/tests` 92, frontend 132 passed; ruff and `tsc` clean; frontend lint clean.

**Phase B.** §4.7 and §4.6 items 1 and 4 (no new panels yet). **Gate B:** old admin routes Not Found; FL redirects work; head console loads for admin and is denied for others; all gates green; bundle budget (FL chunks ≤ 60 KB compressed) holds.

**Phase C.** `mode: live`, `data_event` frame, debounce and rate limits, `Run round now`, `Stop`, `join-code`, projection and property tests, Python node dev flag `--emit-event upload` for terminal testing. **Gate C:**
- C1 coordinator in live mode with in-process nodes: an event starts exactly one round; 10 events in 1 s start at most one; `min_round_interval_s` honoured.
- C2 **effect test:** the node update with one extra live row differs from the update without it by `‖Δw‖₂ ≥ 0.002` [Guessing, agent measures and reports the real value and tunes defaults].
- C3 `data_event` never reaches node or audience channels (property test); rate limit produces `RATE_LIMITED` to the head only.
- C4 existing 92 + 13 FL tests still pass; golden parity unchanged.

**Phase D.** §4.1–§4.4. **Gate D:**
- D1 `vault-rows`: owner-only (user B never sees user A rows), 401 without token, 403/consent-required without consent, 429 over limit.
- D2 rule-from-features consistency test passes.
- D3 `sample_weight=1` equals the golden round; weighted round tested.
- D4 DOM test: render the vault node page through a full simulated session; **no weight value appears**; no file name appears in any sent frame.
- D5 consent and leave audit rows written; chain verifies.
- D6 shell chip and hooks fire on upload, share, revoke, reclassify, delete (component tests with mocked API).
- D7 no WebCrypto import added to `/fl/node` and `/fl/live` graphs (existing test stays green).

**Phase E.** §4.6 items 2 and 3. **Gate E:** unit tests for delta and contribution math (hand-computed fixtures); phone tab layout test; reduced-motion test; copy audit (banned phrases, plus the new banner).

**Phase F.** Update `PROJECT_STATUS.md`, `README`, `FL_DEMO_SCRIPT.md`, `FL_DECISIONS_LOG.md`, `FL_ARCHITECTURE.md` pointers; screenshots; rehearsal.

---

## 6. CHECKPOINT V — "Upload on PC 2, weights move on the head PC" (after Phase D, you run it)

Three devices on one HTTPS URL (tunnel) or LAN for the non-vault parts. Head PC account is `admin` (via `make_admin`). PC 2 and phone use ordinary accounts. Demo files from `demo-files/`.

| # | Do this | You should see | If not |
|---|---|---|---|
| V1 | Head PC: sign in, open `/fl/head`, create a **live** session | Join code and QR **only here** | Report the error |
| V2 | PC 2: sign in, unlock, open `/vault/learn`, read the consent text, accept, enter code, pick `bank` | Status "connected"; head shows `node_joined` with kind `vault` | |
| V3 | Phone: either `/fl/node` as `mobile`, or sign in and repeat V2 as `mobile` | Third node on the head | |
| V4 | Head: **Run round now** | Pop-ups `⬆ sent` and `⬇ received` per node; ledger rows with 6 numbers; "What changed" table | |
| V5 | PC 2: upload `medical-report.txt` | Within about 10 s: head pop-up `⬆ upload on bank`, then `⬇ weights received`, `⬆ model sent`, `Σ aggregated`; the changes table shows Δ on at least one number; PC 2 and phone show **receipts only** | **No round = bug** |
| V6 | PC 2: share that file for 24 h | New round; bank's update differs from V5 (the share feature changed) | |
| V7 | PC 2: change its category | New round | |
| V8 | PC 2: revoke the share | New round | |
| V9 | Phone (vault node): upload a camera photo | New round, phone shows receipt | |
| V10 | Head: copy the first number of one `weights_in`. PC 2: browser Find on that number | **Not found on PC 2** | **Found = leak bug** |
| V11 | Head: Wire view; search for the uploaded file's name and "medical" | **Not found** in any frame | **Found = leak bug** |
| V12 | PC 2: upload 8 files in quick succession | At most one round per 5 s; `RATE_LIMITED` events on the head only; no crash | |
| V13 | PC 2: reload the page | Vault locked; head shows `node_left`; rejoin works after unlock | |
| V14 | A normal user opens `/fl/head`; anyone opens `/admin`, `/admin/users`, `/admin/audit` | Denied / Not Found | |
| V15 | PC 2 as user B calls `GET /fl/vault-rows` without consenting | Refused | |
| V16 | Head: Verify chain, Download ledger, `python -m privacyfl.ledger verify FILE`; edit one number and verify again | OK, then FAIL at that entry | |
| V17 | Head: Stop | Artifact with HMAC; `mode: live`; audit anchor written | |
| V18 | `GET /api/v1/admin/audit/integrity` as admin | Chain OK, `fl.vault_node.consent` rows present | |

**Do not start Phase E until V4–V11 and V14–V15 pass.**

**FINAL REHEARSAL (after Phase F):** the full demo on three real devices, twice: V1–V9, V16–V17 and the updated five-minute script, with the one-laptop fallback (simulated nodes plus one browser vault node) rehearsed once.

---

## 7. Risks

| Risk | Likelihood | Mitigation |
|---|---|---|
| One upload barely moves the weights | Medium [Guessing] | Gate C2 measures it; tune `live_weight` and `base_rows`; the Δ table shows exact numbers |
| Viewers read the demo as "the model learns from your files" | High | §2 wording on every vault-node screen and in the script |
| `vault-rows` leaks across users | Low, severe | Owner-scoped query, IDOR tests D1, review prompt |
| Event spam triggers round storms | Medium | Debounce, min interval, per-node rate limit |
| Phone sleeps, node drops, strict quorum skips | High | Wake Lock where available; `node_left` handling; head can Run round now after rejoin |
| Access token expiry (15 min) mid-session | Medium | Use the existing refresh helper; on failure the node pauses and shows "sign in again" |
| Removing admin pages breaks tests or nav | Medium | Gate B counts and route tests |
| Forgetting the reload locks the vault | Medium | Say so on `/vault/learn` and in the script |

---

## 8. Docs to amend (Phase F)
`PROJECT_STATUS.md` (§2.2 page table, §3.1 admin line, §5 node kinds, §10 gaps), `README` roles table, `fl/FL_ARCHITECTURE.md` (§3.3 matrix, §10 screens), ADR-013 (amended as in §2 item 3), `fl/FL_DEMO_SCRIPT.md`, `fl/FL_DECISIONS_LOG.md` (FL-D35 to D41).
