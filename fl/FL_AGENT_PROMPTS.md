# Federated Learning Simulation — Agent Prompts

**Version 1.1 · Place in repo:** `fl/FL_AGENT_PROMPTS.md` · **Companions:** `fl/FL_ARCHITECTURE.md`, `fl/FL_PHASES.md`, `fl/FL_CRITIQUE_RESPONSE.md`

## How to use
1. Fresh agent session **per phase**.
2. Paste **Prompt 00 (Standing Rules)** first, then the phase prompt.
3. Check the agent's gate list yourself, then run the "You test" steps from `FL_PHASES.md`.
4. On any failure paste **Prompt CP (Fix Loop)**.
5. Run **Prompt R (Review)** in a separate session after Phases 2, 3 and 6.

Do not merge phases. Do not skip Checkpoint A.

---

## Prompt 00 — Standing Rules (paste first, every session)

```text
You are implementing the Federated Learning (FL) simulation for the Privacy Vault project.

READ FIRST, IN THIS ORDER (do not skim):
1. AGENT.md
2. PROJECT_HANDBOOK.md sections 2, 7, 12, 14, 17.2, 18, 22, 23
3. fl/FL_ARCHITECTURE.md (entire file, version 1.1) - AUTHORITATIVE; supersedes handbook section 18 and the conflicts listed in its section 19
4. fl/FL_PHASES.md - the section for the phase you are working on
5. fl/FL_CRITIQUE_RESPONSE.md - so you know why the visibility, ledger and bounds rules exist
If fl/mini/ exists it is a throwaway prototype from a review. You may read it for ideas. Do not import from it or depend on it.

HEAD RULES
- THE VISIBILITY MATRIX (architecture 3.3) IS LAW. Only the admin channel receives weight values, node ids, sample counts, raw frames, baselines or the ledger. Node channel: this node's own messages only (welcome, round_start, receipt, round_end, session_end, error). Public channel: round summaries only.
- Enforce visibility ON THE SERVER with allow-list projection functions (project_admin / project_node / project_public) that BUILD new dicts from explicit field lists. Never remove fields from a full event. Unknown event types are not sent.
- Frontend: separate state modules and types per role (adminState, nodeState, publicState). No shared reducer. nodeState and publicState must be unable to hold weight values.
- Node screens and terminals show RECEIPTS (hashes, sizes, checks), never weight numbers, never "last raw message", never other devices. Be honest in UI copy: the device holds the global model in memory to train.
- Secrets (join code, audience token) appear only in the URL FRAGMENT, are scrubbed with history.replaceState on load, and are sent in the first WebSocket message. Never in path or query. QR codes only on the admin console.

OTHER RULES
- Scope: ONLY the phase I name. No extra features, no refactors outside needed files.
- Handbook invariants I1-I12, error envelope, auth model, design tokens still apply.
- Everything is SYNTHETIC. Never touch real vault data or the vault_file table from FL code.
- Dependencies: numpy and websockets (Python, FL node only) and one tiny lazy QR library (frontend, admin chunk). Anything else: stop and ask me. No PyTorch, no pickle, no Flower, no Celery, no Docker, no chart or animation library.
- No localStorage/sessionStorage/IndexedDB. No third-party scripts or fonts at runtime. FL node and audience routes must not use WebCrypto (use the pure-JS sha256).
- Never log message bodies, join codes or tokens. Log frame type, size, direction, session id only.
- Copy: never write "zero-knowledge", "secure FL", "private AI", "the platform cannot read your data", "gradients". Every FL screen carries "Simulated - separate devices on synthetic data."
- Python: type hints, ruff, pytest. TypeScript: strict, eslint --max-warnings 0, vitest. Use the exact commands from handbook 23.2.
- Small commits, clear messages, no history rewrites.
- Ambiguity: choose the simplest option consistent with the architecture, log it in fl/FL_DECISIONS_LOG.md (date, decision, reason), continue. Stop and ask only if blocked.
- You cannot test on my phone or second PC. For anything needing a real device, write precise manual steps; do not claim it works.
- Run ALL gates the phase touches: ruff, pytest, tsc --noEmit, eslint, vitest, vite build.

REPORT FORMAT (end of every phase)
1. Files created/changed (grouped)
2. Commands run and actual results (counts and key output)
3. Gate checklist for this phase: each item PASS/FAIL with the measured number
4. Deviations from FL_ARCHITECTURE.md (also in FL_DECISIONS_LOG.md)
5. "You test" steps for me (exact commands, URLs, expected result)
6. Known gaps and risks. Be blunt; do not round up.
```

---

## Prompt 0 — Phase 0: Groundwork + doc reconciliation

```text
PHASE 0 - Groundwork + doc reconciliation. Follow fl/FL_PHASES.md section 2.

1. backend/requirements.txt: fix handbook D20. Build the list from the working venv (pip freeze filtered to direct runtime deps), pin versions, remove stray comments. Prove it with a clean venv: install, run backend tests, boot uvicorn.
2. Settings flags: VAULT_COOKIE_SECURE (bool, default false) controls the refresh cookie `secure` attribute (keep SameSite=Strict, HttpOnly, existing path). VAULT_SERVE_SPA (bool, default false): when true and frontend/dist exists, mount StaticFiles at "/" with SPA fallback to index.html for any path NOT starting with /api or /health. API behaviour must not change when false. Tests for both.
3. backend/scripts/make_admin.py <email>: set role='admin' for an existing user through the store layer. Refuse unknown emails, print the result, never create users or touch keys. Test with the in-memory store.
4. scripts/run_demo.sh and scripts/run_demo.ps1: build the frontend if dist is missing or older than src, set VAULT_SERVE_SPA=1, start uvicorn on 0.0.0.0:8000, print http://localhost:8000 and LAN IPv4 URLs, print tunnel instructions, and if `cloudflared` is on PATH offer `cloudflared tunnel --url http://localhost:8000`. Install nothing automatically.
5. frontend/src/features/dev/KdfBench.tsx at /dev/kdf-bench, registered only when import.meta.env.VITE_ENABLE_BENCH === "1". Run the existing Argon2id derive for three parameter sets (current default; m=19456,t=2,p=1; m=32768,t=3,p=1); show milliseconds and PASS if < 3000. No storage, no network.
6. AppShell: /fl/live and /fl/node are bare public routes (no sidebar, no auth redirect) with placeholder pages showing the banner. They must not import any module that touches crypto.subtle. Add a test enforcing that (import-graph or grep).
7. DOC RECONCILIATION: apply every change in fl/FL_ARCHITECTURE.md section 19 to PROJECT_HANDBOOK.md, TASKS, PRD and ARCH. Afterwards grep all project docs for: Flower, "Docker" near FL nodes, scikit-learn, joblib, "decision tree", "gradient", "weight delta", "consented sample data", "container-isolated", "CONTEXT/" (for the FL docs). Fix or justify every hit. Record each edit in fl/FL_DECISIONS_LOG.md.
8. Link check: every file referenced by the FL docs either exists or is explicitly labelled "created in Phase N". List any dangling reference.

GATE G0: existing tests pass; clean-venv install works; SPA served on one port; make_admin test passes; bench route absent in a normal build and present with VITE_ENABLE_BENCH=1; doc grep clean; link check clean.

Report in the standard format. In "You test" tell me exactly how to open the app and the bench on my phone through a tunnel.
```

---

## Prompt 1 — Phase 1: FL core, headless

```text
PHASE 1 - FL core, headless. Follow fl/FL_PHASES.md section 3 and fl/FL_ARCHITECTURE.md sections 4, 5, 6, 7, 8.5 (ledger.py only) and 10.1 (projection.py only).

Create the `fl/` Python package as in architecture section 4. Install editable: `pip install -e fl`. Use exact formulas, tables and draw order from the architecture.

1. prng.py: fnv1a32, mulberry32 (Python reproduction with 32-bit masking and an imul helper), Fisher-Yates shuffle, Box-Muller gaussian (u1 clamped >= 1e-12, one z per call).
2. profiles.py: the four profiles with every number from 5.4 (frozen dataclass) plus a public dict.
3. policy.py: W map, S(count), global_rule (reference), org_score with multipliers and gamma, clip 0..100.
4. generator.py: 7-draw rows, features per 5.1 (AGE FEATURE CAP IS 1.5, not 1.0), label = org_score/100, split per 5.6, test set 250 rows/profile from stream "test".
5. model.py: LinearModel, local_train (shuffle stream train_r{round}, MSE, constant lr) returning w, b, n, train_loss, global_mae_on_local_val (evaluated BEFORE training).
6. fedavg.py: weighted_average over ACCEPTED updates; run_federated in-process loop recording per-round weights and metrics.
7. metrics.py, baselines.py: MAE in points, R2, high-risk accuracy at >= 60; local-only, centralised SGD, closed-form ceiling.
8. protocol.py: Pydantic models for every message in 7.1 (including `receipt` and `round_start.model_sha256`) and validation rules in 7.2: 2048-byte check BEFORE parsing, extra=forbid, |w|,|b| <= 5, finite, n int 1..100000, string caps, profile enum. Provide encode/decode. Provide helper `check_update(update, current_round, w_global, delta_max, seen)` that returns accepted + per-check booleans (schema, round, replay, bounds) and an error code (STALE_ROUND, DUPLICATE_UPDATE, UPDATE_OUT_OF_BOUNDS, SCHEMA_VIOLATION).
9. projection.py: project_admin, project_node(event, node_id), project_public, each BUILDING a new dict from an explicit allow-list per event type (architecture 10.1, 10.2). Unknown types -> None.
10. ledger.py: hash-chain entries per 8.5 (genesis commits to the config hash), append, verify (returns first broken index), CLI `python -m privacyfl.ledger verify FILE`.
11. artifact.py: canonical JSON, weights rounded to 10 decimals, content_sha256 AND HMAC-SHA256 (key from env FL_ARTIFACT_KEY, ephemeral key + warning if missing, never print the key), `model_sha256` per 6.6 using integers round(x*1e10) joined as "v1|..." . Loading must verify feature_order, content_sha256 and hmac; a valid content_sha256 alone must be rejected.
12. sim.py: `python -m privacyfl.sim --profiles bank,hospital,mobile --rounds 15 --seed 42 --json out.json`: per-round table (federated / local-only / centralised MAE, R2, high-risk accuracy), ceiling, final weights, artifact hashes, and it writes a sample ledger for the verify tool.
13. spec/golden.json via fl/scripts/make_golden.py per 5.7 (include SHA-256 test vectors for the later pure-JS implementation).
14. Measure the honest delta norm ||w_i - w_global|| for every profile, 3 seeds, 15 rounds. Set the default delta_max = 3 x the maximum, rounded up. Log the measured max and the chosen value.

TESTS: golden checks; FedAvg with unequal n and a single node; metrics on known inputs; artifact tamper AND "recompute content_sha256 after editing weights" must fail on HMAC; protocol rejection cases (oversize, extra field, wrong w length, NaN, inf, unknown type, stale round, duplicate, out of bounds); ledger build/verify and tamper at index k reports k; PROJECTION PROPERTY TESTS: for every event type, project_node and project_public outputs contain only allow-listed keys and never contain w, b, n, raw, profile (public), node_id (public), or another node's id; sim determinism (two runs, same machine, identical hash).

GATE G1 (measure and report; do not guess):
a) same seed, same machine -> identical weights and hash
b) round-15 federated test MAE <= 0.8 x mean local-only MAE
c) round-15 federated test MAE <= 1.15 x closed-form ceiling
d) federated MAE non-increasing after round 3 except noise <= 2%
e) age-cap regression: on rows with age_raw > 1 the ceiling model's MAE is within 0.5 points of its MAE on rows with age_raw <= 1
f) delta_max recorded
If b-d fail you MAY tune profile numbers: multipliers stay within +/-30%, probabilities sum to 1, row counts unchanged. Log every change with before/after numbers. You may NOT relax a gate or change formulas.

Report in the standard format with the full sim table for seed 42, profiles bank,hospital,mobile.
```

---

## Prompt 2 — Phase 2: Network, role channels, ledger, Lab console

```text
PHASE 2 - Network, role channels, ledger, Lab console. Follow fl/FL_PHASES.md section 4 and fl/FL_ARCHITECTURE.md sections 3, 7, 8, 9, 10.1, 10.2, 14, 18.

BACKEND (backend/app/services/fl/*, backend/app/api/v1/fl.py, kv_defaults additions)
1. Depend on `privacyfl` (editable install or documented step). protocol.py, projection.py, ledger.py, artifact.py are the ONLY definitions; the backend imports them.
2. transport.py: abstract Transport; WebSocketTransport and InProcTransport; both pass frames through protocol encode/decode.
3. session.py: states created->lobby->running->done|aborted; config 8.2 with bounds; owner_id = creating admin; one node per profile (PROFILE_TAKEN); reconnect frees the slot; quorum strict|lenient.
4. coordinator.py: round loop per 3.2. For each round: write a ledger entry `out` per node and emit weights_out; send round_start with model_sha256; for each update run check_update (size, schema, round, replay, bounds); on accept write ledger entry `in` BEFORE aggregation, emit weights_in, send the node a `receipt`; FedAvg over accepted updates; evaluate on the oracle test set; baselines; emit aggregated (with fedavg_check), metrics, round_done (public), round_end (node). Strict quorum: a connected node that misses the timeout -> node_timeout + round_skipped; two consecutive skips abort. Lenient: proceed if >= min_nodes. At the end: build the artifact (HMAC), write fl_artifact, anchor to the existing audit chain (fl.session.done with ledger_head, artifact_hmac, rounds, node_count); also audit fl.session.created/started, fl.node.joined/left, fl.violation. Weights NEVER go into the main audit chain.
5. events.py: envelope {seq,t,type,data}; ring buffer 500; `since` replay for admin; every outgoing event goes through the channel's projection function. There must be no code path that sends a raw internal event to any socket.
6. localnode.py: in-process node using the same training code; `rogue` = "rows" (record-shaped payload) or "poison" (update x100).
7. fl.py: endpoints per section 14. Admin endpoints: require_admin AND owner check (non-owner -> 404 style per handbook, no existence leak). Three WebSocket endpoints (/ws/admin, /ws/node, /ws/public) with first-message auth only; reject any secret in path or query; Origin check; per-IP rate limit 10/min on join attempts; max 12 sockets/session; ping 15 s; idle close 60 s. Join code: KV with TTL 30 min, revocable. Audience token: KV TTL 2 h, public channel only. Transfer-log endpoint returns entries + head.
8. Persistence in KV only: fl_session, fl_artifact, fl_ledger (TTL 30 days). No new tables, no Alembic. Add a clear comment that data is process-lifetime until Postgres/Redis land.
9. Logging: frame type, size, direction, session id only.

PYTHON NODE (fl/privacyfl/node.py)
`python -m privacyfl.node --server URL --code CODE --profile NAME [--wire-log FILE] [--dump-received] [--rogue rows|poison] [--replay-last]`
- Accept http(s) or ws(s) URL. Print private-data stats on start.
- Print RECEIPT LINES ONLY by default: "model weights received round r, 6 numbers, N bytes, model #xxxxxxxx hash verified" and "update delivered round r, 6 numbers, N bytes, receipt #xxxxxxxx matches what I sent". Verify model_sha256 from the numbers received and compare receipt.update_sha256 with SHA-256 of the exact frame bytes sent. NEVER print weight values by default.
- Dev flags are labelled "dev tool": --wire-log writes exact outbound frames; --dump-received prints every received frame; --rogue and --replay-last misbehave on purpose.
- privacyfl/probe.py: `python -m privacyfl.probe --role public --server URL --token T` connects to the public channel and prints each frame.

FRONTEND (frontend/src/features/fl/admin and public; the node page waits for Phase 4)
- adminState.ts and useAdminStream.ts (first-message auth with the access token, reconnect with `since`), publicState.ts and usePublicStream.ts. SEPARATE reducers and types.
- LabPage.tsx at /admin/fl/lab (admin only): create session, join code and fragment link, Add simulated node (profile, rogue mode), Start/Abort/Revoke, node list, RAW MESSAGE LOG, WEIGHTS TABLE with in/out direction, FEDAWG VERIFIER (recompute in the browser from weights_in; ✓/✗), ledger table with "Verify chain" (pure-JS sha256) and "Download ledger", metrics table, artifact with hash/HMAC status. Plain styling with existing tokens. Banner.
- Minimal /fl/live: round counter, model hash, node count, global metrics. Scrub the fragment on load.

TESTS (backend): coordinator with 3 in-process nodes equals privacyfl.sim (tolerance 1e-6); admin channel receives N weights_in and N weights_out per round; NODE CHANNEL RECEIVES NEITHER; PUBLIC CHANNEL PAYLOAD HAS NO w/b/n/node_id/profile; non-admin and non-owner admin rejected on REST and /ws/admin; stale round, duplicate, out-of-bounds, oversize, rogue rows; strict vs lenient quorum; code and token TTL and revoke; secrets in path/query rejected; logs contain no body, code or token; audit anchor written; artifact HMAC verified on read; ledger written before aggregation.
TESTS (frontend): reducers; verifier; ledger verify; fragment scrub; no browser storage.

GATE G2: all gates green AND coordinator-vs-sim equality AND projection tests.

Then STOP. Report, and give the full CHECKPOINT A script (FL_PHASES.md section 4) with exact commands and URLs for this repo. Do not start Phase 3.
```

---

## Prompt CP — Fix loop (after any failed checkpoint or "You test" item)

```text
FIX LOOP for phase <N>, checkpoint step(s) <IDs>.

Failure notes from me (verbatim; facts, not guesses):
<what you did, expected, saw, terminal output, screenshots described>

Rules:
1. Reproduce first with an automated test or script. If you cannot, say so and list exactly what you need.
2. Find the root cause; state it in two sentences. No symptom patches.
3. Fix only that cause.
4. The new test must fail before the fix and pass after.
5. If the failure is a VISIBILITY LEAK (weights, ids, n, or raw frames reaching the node or public channel/screen), also add a projection property test covering that event type and grep for other code paths that send events without projection.
6. Re-run all gates for the phase and report numbers.
7. Update FL_DECISIONS_LOG.md if spec behaviour changed.
8. Give me exact manual steps to re-verify.
```

---

## Prompt 3 — Phase 3: Admin console, receipts UI, audience view

```text
PHASE 3 - Admin console, receipts UI, audience view. Follow fl/FL_PHASES.md section 5 and fl/FL_ARCHITECTURE.md sections 10.3, 10.4, 10.5, 11, 12.1. Precondition: Checkpoint A passed, especially A6-A10 and A13. Do not change the wire protocol, projection allow-lists or coordinator behaviour. If you need a new admin event field add it additively to project_admin only and log it.

ADMIN CONSOLE /admin/fl (admin only; separate from the node and public modules)
1. TransferToast: pop-ups exactly as architecture 10.3 item 1 ("Weights received", "Global model sent", "Aggregated"), bottom-right on desktop, top on phones, auto-dismiss 6 s, aria-live polite, mute toggle. Click opens a detail drawer: all 6 numbers, n, hash, delta norm, checks (schema/round/replay/bounds), "included in aggregate".
2. TransferLedger: every entry with direction arrow, node, round, weights, n, bytes, hash, checks; "Verify chain" runs in the browser (pure-JS sha256); "Download ledger".
3. TopologyView (admin only): packets travel BOTH directions carrying the real 6 numbers; aggregation pulse. Honour prefers-reduced-motion; pause when document.hidden.
4. WeightBars (global bars + each node's latest update as ticks), Trajectories (6 numbers + ceiling dashed), ThreeCurves (federated, local-only mean with per-node on tap, centralised, ceiling), NodeCards (Private rows: N stay on that device; messages; bytes; last delta norm), FedAvg verifier, WireInspector, PrivacyLedger panel (crossed vs stayed, architecture 7.3 text and the 1.4 "what hidden means" text), rogue demo buttons (rows, poison) labelled "simulated misbehaving node", final panel (artifact, hashes, HMAC status, metrics, ledger head), Join/QR panel with Revoke (qrcode-generator lazy-loaded in the admin chunk only).

NODE RECEIPTS UI (shared by the Phase 4 browser node page; build the components now)
5. ReceiptList and receipt pop-ups per architecture 10.4. They accept ONLY {round, direction, bytes, hash, verified}. No numbers, no raw message. nodeState must be structurally unable to store w or b.

AUDIENCE /fl/live
6. Round counter, model hash, node count, global MAE/R2/accuracy, federated MAE curve. Nothing else. No QR, no codes, no node names.

CONSTRAINTS: hand-rolled SVG only; React.lazy for FL routes; >= 900 px two columns, below 900 px tabs (Network, Ledger, Accuracy, Wire); touch targets >= 44 px; no hover-only information; add --series-1..4 tokens and update tokens.test.ts; nodes never distinguished by colour alone; lime only for global/verified, amber/red only for violations/timeouts. Banner everywhere. Copy audit against the banned phrases.

TESTS: adminState selectors; toast text for in/out/aggregate; ledger verify success and failure; fragment scrub; nodeState and publicState type/runtime tests proving they cannot hold weight values; tab switching at 390 and 1280 px; reduced motion; no browser storage; /fl/live and /fl/node import graphs contain no WebCrypto users.

GATE G3: all gates green; report gzip size of the FL chunk (target <= 60 KB) and main bundle change (target <= +5%). If missed, say so and propose the smallest fix.

Report in the standard format. "You test": full session on the head PC; audience screen; PC B terminal.
```

---

## Prompt 4 — Phase 4: Browser node + vault on phone

```text
PHASE 4 - Browser node + vault on phone. Follow fl/FL_PHASES.md section 6 and fl/FL_ARCHITECTURE.md sections 5, 6, 9, 10.4, 12.2.

PART A - Browser engine and node page
1. frontend/src/features/fl/node/engine/: prng.ts, policy.ts, generator.ts, trainer.ts, protocol.ts, sha256.ts (pure JS, no WebCrypto). Match fl/privacyfl exactly. Vitest loads fl/spec/golden.json: parity within 1e-9 (values) and 1e-8 (one training round); SHA-256 vectors for "", "abc" and the 1000-byte string. If parity fails fix the TypeScript unless Python is demonstrably wrong; then stop and tell me.
2. NodePage at /fl/node (public): code from the URL fragment (scrub it) or typed -> POST /fl/join/check -> pick a FREE profile -> WS on the same origin (wss on https; build from location) -> hello -> generate rows locally from welcome params -> on round_start verify model_sha256 (compute from the numbers received) -> train -> send update -> on receipt compare update_sha256 with SHA-256 of the exact bytes sent.
3. UI: "Your private data (never sent)" (row count, 5 sample rows); status pill; round counter; ReceiptList and receipt pop-ups from Phase 3 (NO NUMBERS, no last raw message, no other devices); info line "This screen does not display model weights, and the server never sends you another device's weights. Your device needs the global weights to train, so it holds them in memory."; rejoin button; Wake Lock when available (fail silently). Banner. No browser storage. No WebCrypto imports.
4. Train on the main thread (<= 640 rows, 6 numbers); yield between epochs.

PART B - Vault on phone (architecture 12.2). Measure baseline bundle and a 390 px render BEFORE changes; report them.
1. Below 720 px: bottom tab bar (Vault, Files, Sharing, Consent, More), compact top bar, safe-area insets, 100dvh.
2. Tables -> stacked cards below 720 px.
3. Upload modal -> bottom sheet; capture="environment" option; warn above 15 MB on coarse pointers.
4. Inputs font >= 16 px; touch targets >= 44 px; tap instead of hover tooltips.
5. AmbientBackground: dynamic import of three; disabled on (pointer: coarse), width < 720 px, prefers-reduced-motion, or saveData; static CSS gradient instead. Verify three is absent from the initial bundle on those paths.
6. Argon2id: use my benchmark result. If the default is > 3 s on my phone add a lighter versioned parameter set, bump the KDF version, keep decrypting old versions, test both, record the decision. Never weaken silently.
   Benchmark from my phone: <paste three timings before running this prompt>

TESTS: golden parity; sha256 vectors; node page shows receipts and contains no weight values in DOM (test by rendering a full simulated session and asserting no number from the weight vectors appears); shell at 390 and 1280 px; cards vs table; bottom sheet; three not loaded on coarse pointer; existing register/login/upload/download tests; no-storage test.

GATE G4: all gates green; Phase 3 bundle budgets still hold; report before/after numbers.

"You test": (1) join as `mobile` from the phone through the tunnel; confirm receipts only; lock/unlock mid-session and rejoin; (2) head PC shows client_kind browser, ledger rows for the phone, verifier ✓; (3) register/login, unlock, upload, download, lock on the phone.
```

---

## Prompt 5 — Phase 5: Secure aggregation (optional; only if I say so)

```text
PHASE 5 - Secure aggregation (OPTIONAL). Follow fl/FL_PHASES.md section 7 and fl/FL_ARCHITECTURE.md section 15. TEACHING SIMULATION: label it so everywhere.

1. fl/privacyfl/secagg.py: X25519 key agreement relayed through the coordinator, HKDF-SHA256 per pair, fixed point scale 2^16, modulus 2^48, node sends n_i*w_i and n_i*b_i masked with sum_{j>i} m_ij - sum_{j<i} m_ji; n_i in the clear. Use `cryptography` only if it is already a backend dependency; otherwise ask me first.
2. Protocol: additive message types in protocol.py with the same strict validation (log any size-cap change). With secagg=true the coordinator MUST NOT store or log any individual plain update; no per-node w in events, ledger or KV. Ledger `in` entries record only masked-vector hashes and byte sizes in this mode. `weights_out` is unchanged.
3. Failure: any missing masked update drops the round (event round_dropped_secagg). No dropout recovery.
4. Python and in-process nodes first. Browser nodes only if WebCrypto X25519 exists and the page is HTTPS; otherwise explain why they cannot join.
5. Admin UI: "Masked view" per node and a line showing the sum equals plain FedAvg within fixed-point tolerance; state clearly that per-node weights are unavailable in this mode and list the limitations (architecture 15).

TESTS: equality with plain FedAvg within 1e-4 over 20 seeds; masked vectors uncorrelated with true updates (|r| < 0.2, threshold is a guess; measure and report); one failing node drops the round; test proving no plain per-node update reaches logs, events, ledger or KV in secagg mode.

GATE G5: all gates green. Report equality and correlation numbers.
```

---

## Prompt 6 — Phase 6: Demo packaging

```text
PHASE 6 - Demo packaging. Follow fl/FL_PHASES.md section 8.

1. scripts/make_demo_files.py: 8-10 CLEARLY FAKE sample files for the vault demo (types the app supports) with a visible SYNTHETIC / SPECIMEN watermark. No real-person data. Read the backend classifier rules first and choose identifier-like values that cannot belong to real people; document the choice and the expected category per file.
2. run_demo.sh/.ps1 polish: print the current tunnel URL when cloudflared runs, the admin URL, and a terminal QR only if a tiny dependency-free way exists.
3. fl/FL_DEMO_SCRIPT.md: 5-minute spoken script with timings: (a) what this is and is not, including the "does / does not prove" statement and the "what hidden means" line (30 s); (b) head PC creates the session, nodes join (60 s); (c) run it: head PC pop-ups for every weights-in and weights-out, ledger rows, node screens showing receipts only, audience screen showing round summaries only (120 s); (d) three-curve chart (45 s); (e) rogue rows and poison demos (30 s); (f) ledger download and tamper detection (15 s); (g) vault on phone (30 s). Include fallback lines for FL_PHASES F2, F6, F12, F13.
4. README section "Federated learning simulation": architecture summary, commands, roles, "What this proves / does not prove".
5. Claims audit: grep every user-facing string in features/fl and the README for banned phrases and for "secure", "private", "zero-knowledge", "gradient". Report each hit and fix.
6. Verify the one-laptop path (three in-process nodes) end to end.
7. Screenshots into docs/screenshots/ only if a tool exists; otherwise tell me what to capture.

GATE: all automated gates green from a clean clone using only README commands. Report the exact command sequence used.

Then give me the FINAL REHEARSAL checklist (FL_PHASES.md section 8) with real commands and URLs filled in.
```

---

## Prompt R — Independent review (separate session, after Phases 2, 3 and 6)

```text
You are a skeptical reviewer, not the author. Read AGENT.md, PROJECT_HANDBOOK.md sections 18 and 22, fl/FL_ARCHITECTURE.md, fl/FL_PHASES.md and fl/FL_CRITIQUE_RESPONSE.md, then review the repository state for phase <N>. Do not modify code.

Report:
1. SPEC COMPLIANCE: each relevant numbered requirement -> met / partial / missing, with file and line evidence.
2. VISIBILITY: trace EVERY code path that sends data to a WebSocket. For each, show the projection function it goes through. List any path that sends an internal event unprojected. Try to construct an input that makes a node-channel or public-channel payload contain w, b, n, node_id, profile, raw or another node's id. Check the frontend: can nodeState/publicState hold weights? Does any node or audience screen, console log or DOM text show a weight value?
3. SECRETS: join code and audience token appear only in fragment and first-message auth; none in logs, KV keys with long TTL, URLs, Referer, QR on non-admin screens.
4. PROTOCOL: any way an oversize, extra-field, wrong-length, NaN/inf, stale-round, duplicate or out-of-bounds frame can influence the aggregate; any validation done after use.
5. LEDGER AND ARTIFACT: can an entry be altered or reordered without detection? Can an artifact with edited weights and a recomputed content_sha256 be deployed? Is the audit anchor written?
6. PARITY: Python vs TypeScript differences the golden vectors would not catch.
7. CLAIMS: any UI string, README line, comment or log that overclaims (banned phrases; does the UI say nodes "cannot see" weights without the honest caveat?).
8. WEIGHT AND PHONE: bundle impact; main-thread work, animation, memory on a mid-range phone; anything needing HTTPS reachable on plain HTTP.
9. TOP 5 DEMO RISKS ranked, each with one concrete mitigation.

Be specific and blunt. If something looks fine, say what you checked. Do not praise.
```
