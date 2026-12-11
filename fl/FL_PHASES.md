# Federated Learning Simulation — Phases, Gates & Checkpoints

**Version 1.1 · Place in repo:** `fl/FL_PHASES.md` · **Companions:** `fl/FL_ARCHITECTURE.md` (section numbers below refer to it), `fl/FL_AGENT_PROMPTS.md`, `fl/FL_CRITIQUE_RESPONSE.md`

Effort sizes are relative [Guessing]: **S** small, **M** medium, **L** large.

**Roles used in every test below**
- **Head PC** = admin console (`/admin/fl`, `/admin/fl/lab`). Sees weights in and out.
- **Child nodes** = Python node on PC B, browser node on the phone, in-process nodes. See receipts only.
- **Audience** = `/fl/live` on any extra screen. Sees round summaries only.

---

## 1. Plan at a glance

| Phase | Name | Size | Depends on | Ends with |
|---|---|---|---|---|
| 0 | Groundwork + doc reconciliation | S | none | Gate G0 |
| 1 | FL core, headless | M | 0 | **Gate G1** |
| 2 | Network, role channels, ledger, Lab console | L | 1 | **CHECKPOINT A** |
| 3 | Admin console, node receipts UI, audience view | L | 2 | Gate G3 |
| 4 | Browser node + vault on phone | M | 2 (parallel with 3) | Gate G4 |
| 5 | Secure aggregation (optional) | M | 2 | Gate G5 |
| 6 | Demo packaging + final rehearsal | S | 3, 4 | **FINAL REHEARSAL** |

```
0 → 1 → 2 ═▶ CHECKPOINT A ═▶ 3 ─┐
               └──────────▶ 4 ─┼─▶ 6 ═▶ FINAL REHEARSAL
               └──────────▶ 5 (optional) ┘
```

**Cut line:** drop Phase 5 first; then trim Phase 3 visuals (keep transfer pop-ups, ledger, weight bars, three curves, wire inspector); then reduce Phase 4 vault work to shell + bottom nav + cards. **Never cut** Gate G1, the projection tests, Checkpoint A or the Final Rehearsal.

**An agent cannot hold your phone.** Every phase ends with automated gates **and** "You test" steps.

---

## 2. Phase 0 — Groundwork + doc reconciliation (S)

**Deliverables**
1. `backend/requirements.txt` fixed (handbook D20); clean venv installs and boots.
2. Env flags `VAULT_COOKIE_SECURE`, `VAULT_SERVE_SPA` (+ tests).
3. `backend/scripts/make_admin.py <email>`.
4. `scripts/run_demo.sh` / `.ps1`: build, serve on `0.0.0.0:8000`, print URLs, tunnel instructions.
5. `/dev/kdf-bench` (only with `VITE_ENABLE_BENCH=1`).
6. `AppShell`: `/fl/live` and `/fl/node` as bare public routes with placeholder pages and a test that they import nothing using WebCrypto.
7. **Doc reconciliation:** apply every change in architecture §19 to the handbook, TASKS, PRD and ARCH; list each edit in `fl/FL_DECISIONS_LOG.md`. Verify no document still says Flower, Docker nodes, scikit-learn, joblib, "gradients", "weight deltas" or "consented sample data" for FL.
8. Confirm `fl/FL_ARCHITECTURE.md`, `FL_PHASES.md`, `FL_AGENT_PROMPTS.md`, `FL_CRITIQUE_RESPONSE.md` are all present in `fl/` and that no doc links to a file that does not exist (files the agent will create later are named as "created in Phase N").

**Gate G0:** existing tests pass; clean-venv install works; SPA served on one port; `make_admin` test passes; link check passes.

**You test:** open the app on your phone through the tunnel; run `/dev/kdf-bench` on the phone and note the three timings.

---

## 3. Phase 1 — FL core, headless (M)

**Deliverables:** `fl/privacyfl` package per architecture §4–§7 and §8.5: PRNG, profiles, policy, generator (**age feature capped at 1.5**), model, FedAvg, metrics, baselines, `protocol.py` (incl. `receipt`, bounds), `projection.py`, `ledger.py` (+ `python -m privacyfl.ledger verify`), `artifact.py` (**HMAC**, `model_sha256` integer hashing), `sim` CLI, `spec/golden.json`, tests. Measure the honest **delta norm** distribution to set `delta_max`.

**Gate G1 (agent measures and reports actual numbers)**
1. Same seed, same machine ⇒ identical weights and hash. Cross-implementation equality only within tolerance.
2. Round-15 federated test MAE **≤ 0.8 ×** mean local-only MAE.
3. Round-15 federated test MAE **≤ 1.15 ×** the closed-form ceiling.
4. Federated MAE non-increasing after round 3 except noise ≤ 2% [Guessing on tolerance].
5. **Age-cap regression test:** for rows with `age_raw > 1`, the ceiling model's mean absolute error is within 0.5 points of its error on rows with `age_raw ≤ 1`.
6. `delta_max` recorded = 3 × max honest delta norm (3 seeds × all profiles).
7. Projection property tests and ledger tamper tests pass.
8. Golden vectors committed; pytest green.
9. If 2–4 fail the agent may tune profile knobs (§5.4) but must log each change. **It may not relax the gate.**

**You test:** run `python -m privacyfl.sim --profiles bank,hospital,mobile --rounds 15 --seed 42`; confirm federated sits clearly below local-only and near the ceiling; run `python -m privacyfl.ledger verify` on the sample ledger it writes, edit one number, confirm it fails.

---

## 4. Phase 2 — Network, role channels, ledger, Lab console (L) → CHECKPOINT A

**Deliverables:** coordinator, session lifecycle, transports, **three WebSocket channels with server-side projection**, receipts, **transfer ledger + audit anchor**, bounds / replay / stale-round checks, **strict quorum**, owner binding, fragment-only secrets (join code, audience token), Python node CLI with dev flags (`--wire-log`, `--dump-received`, `--rogue`, `--replay-last`), `probe` tool for the public channel, **admin-only Lab console** (`/admin/fl/lab`), minimal audience page.

**Gate G2:** all automated gates green; coordinator with in-process nodes equals `sim` (tolerance 1e-6); projection property tests pass for every event type; non-admin and non-owner admin rejected; no body/code/token in logs.

### CHECKPOINT A — "Weights on the wire, visible only to the head PC"

Prerequisites: Phase 0 done; admin user exists; at least two devices (head PC + PC B, or head PC + a second terminal). The phone is the **audience** here (browser node arrives in Phase 4).

| # | Do this | You should see | If not |
|---|---|---|---|
| A1 | Head PC: log in as admin, open `/admin/fl/lab`, create a session | Join code, audience link, session in `lobby`. Code appears **only here** | Report the error envelope |
| A2 | Head PC terminal: `python -m privacyfl.node --server http://localhost:8000 --code <CODE> --profile bank --wire-log bank.log --dump-received` | Node prints private-data stats; Lab shows `node_joined` | Report terminal output |
| A3 | PC B (tunnel URL or LAN): same with `--profile hospital --wire-log hospital.log --dump-received` | Second node appears | Likely network isolation; use tunnel or hotspot |
| A4 | Lab → "Add simulated node" → `mobile` | Third node, kind `inproc` | |
| A5 | Phone (or any extra screen): open the audience link | Round counter only; no node names, no numbers | Report what appears |
| A6 | Lab → **Start** | For **every round and every node** the head PC shows a pop-up `⬆ Global model sent` and `⬇ Weights received`, plus ledger rows with the 6 numbers, bytes, hash, ✓ checks | **Missing in/out rows = bug** |
| A7 | Look at the PC B and head-PC node terminals | Only **receipt lines**: `model weights received … ✓ hash verified`, `update delivered … ✓ receipt matches`. **No weight numbers printed** | **Any weight value shown = bug** |
| A8 | Compare the 8-character hashes: node terminal vs head-PC ledger for the same round | They match (model hash in, update hash out) | Report round and values |
| A9 | `--dump-received` output on bank | Only `welcome`, `round_start`, `receipt`, `round_end`. **No other node's data, no node list** | **Any other node's data = bug** |
| A10 | `python -m privacyfl.probe --role public --server … --token <audience token>` | Frames contain only `round`, `model_sha256`, `node_count`, global metrics. **No `w`, `b`, `n`, `node_id`, `profile`** | **Any of those = bug** |
| A11 | Admin verifier on the Lab page for 3 rounds | FedAvg recomputed in the browser equals coordinator value, all ✓ | **Any ✗ = bug** |
| A12 | Open `bank.log` and `hospital.log` | Only schema frames; no rows, no feature lists | **Any record-shaped line = bug** |
| A13 | Download the ledger; `python -m privacyfl.ledger verify ledger.json` → OK. Edit one number; verify again | OK, then FAIL naming the first broken index | |
| A14 | Compare final artifact with `python -m privacyfl.sim` (same profiles, seed) | Weights equal within 1e-6; HMAC valid | Report both outputs |
| A15 | New session: run a node with `--rogue rows`, then `--rogue poison` | `SCHEMA_VIOLATION` and `UPDATE_OUT_OF_BOUNDS` events on the head PC; session continues | |
| A16 | New session: node with `--replay-last` | `DUPLICATE_UPDATE` event; aggregate unchanged | |
| A17 | Kill PC B's node during round 4 | `node_left`; later rounds continue with remaining nodes if ≥ `min_nodes`. For a **hang without disconnect**: `node_timeout` + `round_skipped` (strict) | |
| A18 | Log in as an ordinary (non-admin) user, try `/admin/fl/lab` and `/ws/admin` | Denied | **Access = bug** |
| A19 | Reload the head-PC console mid-session | Events replay; ledger consistent | |
| A20 | Abort a session | `session_aborted` everywhere; audit anchor written | |

**Checkpoint A passes** when A1–A20 pass. Failures go to Prompt CP. **Do not start Phase 3 until A6–A10 and A13 pass**, because the visibility contract is what everything else builds on.

---

## 5. Phase 3 — Admin console, receipts UI, audience view (L)

**Deliverables:** architecture §10.3–§10.5: admin console (pop-ups, detail drawer, ledger table with in-browser chain verify, topology, weight bars, trajectories, three curves, node cards, FedAvg verifier, wire inspector, privacy panel, rogue demos, final panel, join/QR panel, revoke codes), receipt pop-ups and receipt list for nodes, minimal audience page. **Separate state modules per role.**

**Gate G3:** all gates green; `nodeState` and `publicState` types cannot hold weight values (type-level and runtime tests); FL chunk ≤ 60 KB gz and main bundle growth ≤ 5% (report numbers); fragment scrub test; copy audit against §1.4.

**You test:** full session on the head PC (check every panel and pop-up); the phone/extra screen in audience mode (nothing sensitive); PC B terminal (receipts only).

---

## 6. Phase 4 — Browser node + vault on phone (M)

**Deliverables**
- Browser engine (PRNG, policy, generator, trainer, protocol, **pure-JS sha256**) passing golden vectors.
- `/fl/node`: code from URL fragment (scrubbed) or typed, profile picker, private-data panel, **receipt pop-ups and list (no numbers, no last raw message)**, hash verification of model and receipt, Wake Lock, rejoin.
- Vault mobile pass (architecture §12.2): bottom tab bar, card tables, bottom sheet, input sizing, 3D gating, camera capture, upload warning, Argon2id decision from the benchmark.

**Gate G4:** golden parity tests; SHA-256 vectors; shell tests at 390/1280 px; existing vault flows pass; bundle budgets hold.

**You test**
1. Phone joins as `mobile` through the tunnel; the screen shows receipts, **never numbers**; lock/unlock mid-session and rejoin.
2. Head PC shows `client_kind: browser`, ledger rows for the phone, verifier ✓.
3. Phone: register/login, unlock, upload, download, lock.
4. Report how heavy it feels.

---

## 7. Phase 5 — Secure aggregation (optional, M)

**Deliverables:** architecture §15. **Gate G5:** aggregate equals plain FedAvg within fixed-point tolerance; with `secagg=true` the coordinator, ledger and events hold **no individual plain update**; masked vectors uncorrelated with true updates; one failing node drops the round; admin UI states that per-node weights are unavailable in this mode.

**You test:** one plain and one SecAgg session, same seed; compare final weights; show the masked view; confirm the ledger has no per-node `w` in SecAgg mode.

---

## 8. Phase 6 — Demo packaging + final rehearsal (S)

**Deliverables:** fake-and-watermarked vault sample files, polished `run_demo`, `fl/FL_DEMO_SCRIPT.md` (5 minutes, with the head-PC-only narrative and the honest "what hidden means" line), README section "What this proves / does not prove", claims audit, one-laptop path verified, screenshots if a tool exists.

### FINAL REHEARSAL (you run it, ideally twice)

| # | Check | Pass |
|---|---|---|
| F1 | Cold start from a clean clone using only README commands | Boots; admin login works |
| F2 | Head PC (admin) + PC B (node) + phone (browser node), 15 rounds | Completes; verifier all ✓ |
| F3 | During F2: head PC pop-ups for **every** ⬇ in and ⬆ out | Yes |
| F4 | During F2: PC B terminal and phone screen | Receipts only, no numbers |
| F5 | Audience screen during F2 | Round summary only |
| F6 | One-laptop mode with three simulated nodes | Completes; same UI |
| F7 | Phone vault: unlock, upload, download, lock | Works |
| F8 | Rogue rows and poison buttons | Both rejections visible; session survives |
| F9 | Ledger download + offline verify; tamper one number | OK, then FAIL |
| F10 | Every on-screen string vs banned phrases (§1.4) | None present |
| F11 | Stopwatch run of the script | ≤ 5 minutes |
| F12 | Drop Wi-Fi mid-session | `node_left` shown; recovery path works |
| F13 | Tunnel URL changed since last run | Script prints new URL and QR; all works |

---

## 9. Definition of done
1. Final Rehearsal F1–F13 pass.
2. All automated gates green in one clean run.
3. `fl/FL_DECISIONS_LOG.md` lists every deviation and every doc amended.
4. README and the admin console carry the "does / does not prove" and "what hidden means" statements.
5. Handbook §18 points to `fl/FL_ARCHITECTURE.md` as authoritative.
