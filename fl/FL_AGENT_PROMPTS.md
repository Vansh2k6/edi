# Federated Learning Simulation — Agent Prompts

**Place in repo:** `CONTEXT/FL_AGENT_PROMPTS.md` · **Companions:** `FL_ARCHITECTURE.md`, `FL_PHASES.md`

## How to use
1. Start a **fresh agent session per phase**.
2. Paste **Prompt 00 (Standing Rules)** first, then the **phase prompt**.
3. When the agent reports, check its gate list yourself, then run the "You test" items from `FL_PHASES.md`.
4. If something fails, paste **Prompt CP (Fix Loop)** with your failure notes.
5. Run **Prompt R (Review)** in a separate session after Phases 2, 4 and 6.

Do not merge phases into one prompt. Do not skip Checkpoint A.

---

## Prompt 00 — Standing Rules (paste first, every session)

```text
You are implementing the Federated Learning (FL) simulation for the Privacy Vault project.

READ FIRST, IN THIS ORDER (do not skim):
1. AGENT.md
2. PROJECT_HANDBOOK.md sections 2, 7, 12, 14, 17.2, 18, 22, 23
3. CONTEXT/FL_ARCHITECTURE.md (entire file) - this is AUTHORITATIVE and supersedes handbook section 18
4. CONTEXT/FL_PHASES.md - the section for the phase you are working on

RULES
- Scope: do ONLY the phase I name. No extra features, no refactors outside files you must touch.
- FL_ARCHITECTURE.md wins over the handbook where they differ. Handbook invariants I1-I12, error envelope, auth model and design tokens still apply.
- Everything is SYNTHETIC. Never read, copy or use real vault data. Never touch the vault_file table from FL code.
- Dependencies: only numpy and websockets (Python, FL node only) and one tiny lazy QR library (frontend, Phase 3). Anything else needs my approval: stop and ask.
- No PyTorch, no pickle, no Flower, no Celery, no Docker, no chart or animation library.
- No localStorage/sessionStorage/IndexedDB. No third-party scripts or fonts at runtime.
- Never log message bodies except frame type, size, direction and time (see architecture 7.2). Never log join codes or view tokens.
- Copy rules: never write "zero-knowledge", "secure FL", "private AI", "gradients" in user-facing text. Use the wording in architecture 1.4. Every FL screen carries the banner "Simulated - separate devices on synthetic data."
- Python: type hints, ruff clean, pytest. TypeScript: strict, eslint --max-warnings 0, vitest. Use the exact commands from handbook 23.2 for this machine.
- Commit in small steps with clear messages. Do not rewrite history.
- When the spec is ambiguous, choose the simplest option consistent with FL_ARCHITECTURE.md, record it in CONTEXT/FL_DECISIONS_LOG.md (date, decision, reason), and continue. Stop and ask only if you are blocked.
- You cannot test on my phone or second PC. For anything needing a real device, write precise manual steps for me instead of claiming it works.
- Run ALL gates before reporting: ruff, pytest, tsc --noEmit, eslint, vitest, vite build (where the phase touches them).

REPORT FORMAT (end of every phase)
1. Files created/changed (grouped)
2. Commands run and their actual results (paste counts and key output)
3. Gate checklist for this phase: each item PASS/FAIL with the measured number
4. Deviations from FL_ARCHITECTURE.md (also logged in FL_DECISIONS_LOG.md)
5. "You test" steps for me (exact commands, URLs, expected result)
6. Known gaps or risks. Be blunt; do not round up.
```

---

## Prompt 0 — Phase 0: Groundwork

```text
PHASE 0 - Groundwork. Follow FL_PHASES.md section 2.

Do these, in order:
1. backend/requirements.txt: fix handbook D20. Build the list from the working venv (pip freeze filtered to direct runtime deps), pin versions, remove stray comments. Prove it: create a clean venv, install, run the backend tests and boot uvicorn.
2. Add env flags to Settings:
   - VAULT_COOKIE_SECURE (bool, default false): used for the refresh cookie `secure` attribute. Keep SameSite=Strict, HttpOnly, existing path.
   - VAULT_SERVE_SPA (bool, default false): when true and frontend/dist exists, mount StaticFiles at "/" with SPA fallback to index.html for any path NOT starting with /api or /health. API behaviour must not change when false.
   Add tests for both flags.
3. backend/scripts/make_admin.py <email>: sets role='admin' for an existing user via the existing store layer. It must refuse unknown emails, print the result, and never create users or touch keys. Add a test using the in-memory store.
4. scripts/run_demo.sh and scripts/run_demo.ps1: build the frontend if dist is missing or older than src, export VAULT_SERVE_SPA=1, start uvicorn on 0.0.0.0:8000, print http://localhost:8000 and the LAN IPv4 URL(s), and print clear tunnel instructions. If `cloudflared` is on PATH, offer to run `cloudflared tunnel --url http://localhost:8000`. Do not install anything automatically.
5. frontend/src/features/dev/KdfBench.tsx at route /dev/kdf-bench, registered only when import.meta.env.VITE_ENABLE_BENCH === "1". It runs the existing Argon2id derive with three parameter sets (current default; m=19456,t=2,p=1; m=32768,t=3,p=1), shows milliseconds for each and PASS if < 3000 ms. No storage, no network.
6. AppShell: treat /fl/live and /fl/node as bare public routes (no sidebar, no auth redirect). Add placeholder pages showing the simulation banner and "coming in a later phase". These pages must NOT import any module that touches crypto.subtle. Add a test that enforces that (static import-graph or simple grep-based test).

DONE WHEN (Gate G0): all existing tests still pass; clean-venv install works; run_demo serves the SPA on one port; make_admin test passes; bench route absent from a normal build and present with VITE_ENABLE_BENCH=1.

Then give the report in the standard format. In "You test", tell me exactly how to open the app and the bench on my phone through a tunnel.
```

---

## Prompt 1 — Phase 1: FL core, headless

```text
PHASE 1 - FL core, headless. Follow FL_PHASES.md section 3 and FL_ARCHITECTURE.md sections 4, 5, 6 and 7 (protocol.py only).

Create the `fl/` package exactly as in architecture section 4 (pyproject.toml, requirements.txt, privacyfl/*, spec/golden.json, tests/). Install editable: `pip install -e fl`.

Implement, with the exact formulas, tables and draw order from the architecture:
1. prng.py: fnv1a32, mulberry32 (Python reproduction of the JS reference with 32-bit masking and an imul helper), Fisher-Yates shuffle, Box-Muller gaussian (u1 clamped to >= 1e-12, one z per call, uses two draws).
2. profiles.py: the four profiles (bank, hospital, gov, mobile) with every number from architecture 5.4, as a frozen dataclass. Expose a public dict for the API later.
3. policy.py: W map, S(count), global_rule (reference) and org_score with multipliers and gamma; clip 0..100.
4. generator.py: row generation with the fixed 7-draw order; derive features per 5.1; label = org_score/100; train/val split per 5.6; global test set of 250 rows per participating profile from stream "test".
5. model.py: LinearModel (w[5], b), predict, local_train (SGD, mini-batch, shuffle by stream train_r{round}, MSE, constant lr) returning w, b, n, train_loss, and global_mae_on_local_val evaluated BEFORE training.
6. fedavg.py: weighted_average and run_federated (in-process loop) that records per-round global weights and metrics.
7. metrics.py: MAE in points (0-100), R2, high-risk accuracy at score >= 60.
8. baselines.py: local-only (per node, r*epochs epochs; report mean and per-node), centralised SGD on pooled train, closed-form least-squares ceiling (include intercept).
9. protocol.py: Pydantic models for every message in architecture 7.1 with the validation rules in 7.2 (2048-byte frame check, extra=forbid, w length exactly 5, finite and |x|<=1000, n int 1..100000, string caps, profile enum). Provide encode(msg)->bytes and decode(bytes)->msg that enforce the size limit BEFORE json parsing.
10. artifact.py: build/verify artifact per 6.6 with canonical JSON and sha256; loading must verify hash and feature_order; refuse anything else.
11. sim.py CLI: `python -m privacyfl.sim --profiles bank,hospital,mobile --rounds 15 --seed 42 --json out.json`. Print a compact per-round table (federated / local-only / centralised MAE, R2, high-risk accuracy), the ceiling, the final weights and the artifact hash.
12. spec/golden.json generated by a script (fl/scripts/make_golden.py) as described in architecture 5.7. Python is the source of truth; commit the JSON.

TESTS (pytest): golden checks for PRNG, FNV, rows, org_score, one local round; FedAvg with unequal n and a single node; metrics on known inputs; artifact tamper detection; protocol rejection cases (oversize, extra field, short/long w, NaN, inf, unknown type); sim determinism (two runs identical hash).

GATE G1 (measure and report actual numbers; do not guess):
a) same seed -> identical weights and hash
b) round-15 federated test MAE <= 0.8 x mean local-only MAE
c) round-15 federated test MAE <= 1.15 x the closed-form ceiling
d) federated MAE non-increasing after round 3 except noise <= 2%
If b-d fail, you MAY tune profile numbers within these limits: policy multipliers stay within +/-30%, probabilities must still sum to 1, row counts unchanged. Log every change with before/after numbers in FL_DECISIONS_LOG.md. You may NOT relax the gate or change the formulas.

Report in the standard format and include the full sim table for seed 42 with profiles bank,hospital,mobile.
```

---

## Prompt 2 — Phase 2: Network + Lab page

```text
PHASE 2 - Network + Lab page. Follow FL_PHASES.md section 4 and FL_ARCHITECTURE.md sections 3, 7, 8, 9, 10.1, 10.2, 14.

BACKEND (backend/app/services/fl/*, backend/app/api/v1/fl.py, kv_defaults additions):
1. Install the `privacyfl` package as a backend dependency (editable path or documented install step). protocol.py is the ONLY place message schemas live; the backend imports it.
2. transport.py: abstract Transport (async send, recv, close). WebSocketTransport (FastAPI WebSocket) and InProcTransport (asyncio queues). Both pass frames through protocol.encode/decode so the in-process path is validated identically.
3. session.py: state machine created->lobby->running->done|aborted; config from 8.2 with bounds; one node per profile; PROFILE_TAKEN handling; reconnect frees the slot.
4. coordinator.py: round loop per 3.2 and 8.4: send round_start to all, collect updates with round_timeout_s, FedAvg (weighted by n), evaluate on the oracle test set, compute baselines through privacyfl, emit events (10.1), build artifact at the end. A node that misses the timeout is excluded for that round. Fewer than min_nodes -> round_skipped; two consecutive skips abort.
5. events.py: envelope {seq,t,type,data}; ring buffer of the last 500 events; `since` replay; fan-out to viewers. The aggregated event must include `fedavg_check` (independently recomputed average and a match flag).
6. localnode.py: in-process node using privacyfl (same code path as the CLI node's training). Support `rogue=true` which sends a payload containing raw rows; the validator must reject it.
7. fl.py endpoints per section 14. Admin endpoints use require_admin. Join code and view token live in KV with the TTLs in 8.3. WS /ws/node: first message must be `hello` with the code; /ws/view: first message `auth` with a view token OR an admin access token. NEVER accept secrets in the URL. Add Origin check, per-IP rate limit (10/min on join attempts), max 12 sockets/session, ping every 15 s, 60 s idle close.
8. Persistence in KV only: fl_session:{id}, fl_artifact:{id} (TTL 7 days). No new tables, no Alembic.
9. Logging: only frame type, size, direction, session id. Never bodies, codes or tokens.

PYTHON NODE (fl/privacyfl/node.py): `python -m privacyfl.node --server URL --code CODE --profile NAME [--wire-log FILE] [--rogue]`. Accept http(s) or ws(s) URL and convert. On start print private-data stats (rows, per-feature mean). For every outbound frame print one line and, if --wire-log, append the exact frame. --rogue sends one frame containing raw rows (expected to be rejected) then continues normally.

FRONTEND (frontend/src/features/fl/): api.ts, events.ts (types + reducer), useFlStream.ts (WS with first-message auth, reconnect with `since`), LabPage.tsx at /admin/fl/lab (admin route), minimal /fl/live spectator that reuses the stream hook. LabPage content per 10.2: create session, join code and link, Add simulated node (profile picker + rogue checkbox), Start/Abort, node list, RAW MESSAGE LOG, WEIGHTS TABLE, FEDAVG VERIFIER (recompute in the browser from received updates; show check or cross against the coordinator value), metrics table, artifact with hash and download. Deliberately plain styling using existing tokens. Banner on every screen.

TESTS: coordinator with 3 in-process nodes gives the same final weights as `privacyfl.sim` (tolerance 1e-6, same hash); rogue frame rejected and session survives; second violation disconnects; timeout and skip and abort paths; join code expiry and rate limit; view token expiry; PROFILE_TAKEN; WS rejects secrets in URL and bad Origin; non-admin gets 403 on admin endpoints; log capture test proving no frame bodies are logged; frontend reducer and verifier tests.

GATE G2: all automated gates green AND coordinator-vs-sim equality holds.

Then STOP. Give the report and the full CHECKPOINT A script (FL_PHASES.md section 4) adapted with the exact commands and URLs for this repo. Do not start Phase 3.
```

---

## Prompt CP — Fix loop (use after any failed checkpoint or "You test" item)

```text
FIX LOOP for phase <N>, checkpoint step(s) <IDs>.

Failure notes from me (verbatim, these are facts, not guesses):
<paste what you did, what you expected, what you saw, any terminal output, screenshots described>

Rules:
1. First reproduce the failure with an automated test or a script. If you cannot reproduce it, say so and list exactly what extra information you need.
2. Find the root cause. State it in two sentences. Do not patch symptoms.
3. Fix only that cause. No unrelated changes.
4. The new test must fail before the fix and pass after.
5. Re-run all gates for the phase and report numbers.
6. Update FL_DECISIONS_LOG.md if the fix changes any spec behaviour.
7. Give me the exact manual steps to re-verify the failed step(s).
```

---

## Prompt 3 — Phase 3: Polished dashboard

```text
PHASE 3 - Polished dashboard. Follow FL_PHASES.md section 5 and FL_ARCHITECTURE.md sections 10.3, 11, 12.1. Precondition: Checkpoint A has passed. Do not change the wire protocol or coordinator behaviour; if you need a new event field, add it additively and log it.

Build /admin/fl (admin) and /fl/live (read-only spectator) from the same components in frontend/src/features/fl/components/:
1. TopologyView: coordinator in the centre, one NodeCard per node. Per round: a packet with 6 mini-bars travels coordinator->node (use the real numbers from `weights_sent`), the node shows "training locally" with its train_loss, a packet returns (real numbers from `update_received`), the coordinator pulses on `aggregated`.
2. WeightBars: the 6 numbers with labels (5 features + intercept): global as bars, each node's latest update as thin ticks on the same axis; a "play last round" control.
3. Trajectories: each of the 6 numbers across rounds, closed-form ceiling per number as a dashed line (send ceiling weights additively in the first `metrics` event if not already present).
4. ThreeCurves: federated, local-only (mean; per-node on hover/tap), centralised, ceiling line. Exact values on hover/tap.
5. NodeCard: profile, device kind, "Private rows: N - stay on this device", messages and bytes sent, last update JSON.
6. WireInspector: scrolling raw frames from `raw` fields, filters by node and type, byte sizes, violations highlighted.
7. PrivacyLedger: "Crossed the network" (counts and bytes by type) vs "Stayed on devices" (rows x 5 features x 8 bytes per node) plus the exact "does / does not prove" text from architecture 7.3.
8. Rogue-node demo button (calls local-nodes with rogue=true), labelled "simulated misbehaving node".
9. Final panel: artifact JSON, sha256, copy and download, final metrics and the high-risk accuracy KPI.
10. QR codes for the join link and the spectator link using `qrcode-generator`, lazy-loaded inside the FL chunk only.

CONSTRAINTS: hand-rolled SVG only (no chart or animation library); React.lazy for all FL routes; width >= 900 px two columns, below 900 px a tab bar (Network, Weights, Accuracy, Wire); touch targets >= 44 px; no hover-only information; honour prefers-reduced-motion (instant state changes instead of travelling packets); pause animation when document.hidden; add --series-1..4 tokens to tokens.css and update tokens.test.ts; nodes are never distinguished by colour alone (label and marker shape too); lime only for global/verified, amber/red only for violations/timeouts. Banner on every screen. Run a copy audit against the banned phrases in architecture 1.4.

TESTS: reducer and selectors; FedAvg verifier; tab switching at 390 px and 1280 px; reduced-motion behaviour; no localStorage/sessionStorage; /fl/live and /fl/node import graph contains no crypto.subtle users.

GATE G3: all gates green; report measured gzip size of the FL chunk (target <= 60 KB) and main bundle change (target <= +5%). If a target is missed, say so and propose the smallest fix; do not hide it.

Report in the standard format. "You test": exact steps to run a full session and to walk the four tabs on my phone.
```

---

## Prompt 4 — Phase 4: Browser node + vault on phone

```text
PHASE 4 - Browser node + vault on phone. Follow FL_PHASES.md section 6 and FL_ARCHITECTURE.md sections 5, 6, 9, 12.2.

PART A - Browser engine and node page
1. frontend/src/features/fl/node/engine/: prng.ts (fnv1a32, mulberry32, gaussian, shuffle), policy.ts, generator.ts, trainer.ts, protocol.ts. They must match fl/privacyfl exactly. Write vitest tests that load fl/spec/golden.json and assert parity within the tolerances in architecture 5.2 (1e-9 values, 1e-8 for one training round). If parity fails, FIX THE TYPESCRIPT unless the Python is demonstrably wrong; if Python is wrong, stop and tell me.
2. NodePage at /fl/node (public): enter code -> POST /fl/join/check -> pick a FREE profile -> open WS to the same origin (wss on https; build the URL from location) -> send hello -> generate the profile's rows locally from the welcome params and seed -> train on round_start -> send update.
3. UI: "Your private data (never sent)": row count, 5 sample rows with feature values. "Sent so far": message count, bytes, the last raw message. Status pill, round counter, rejoin button, Wake Lock when available (fail silently). Banner. The page stores nothing in browser storage and imports no crypto.subtle modules.
4. Keep training on the main thread (<= 640 rows, 6 numbers). Yield to the event loop between epochs so the UI stays responsive.

PART B - Vault on phone (architecture 12.2). Measure the baseline bundle and a 390 px viewport render BEFORE changing anything and report it.
1. Shell below 720 px: bottom tab bar (Vault, Files, Sharing, Consent, More), compact top bar, safe-area insets, 100dvh.
2. Tables to stacked cards below 720 px (files list and dashboard tables).
3. Upload modal as a bottom sheet; file input with capture="environment" option; client warning above 15 MB on coarse-pointer devices.
4. Inputs font-size >= 16 px; touch targets >= 44 px; replace hover-only tooltips with tap toggles.
5. AmbientBackground: dynamic import of three; fully disabled on (pointer: coarse), width < 720 px, prefers-reduced-motion, or saveData; static CSS gradient instead. Verify three is not in the initial bundle on those paths.
6. Argon2id: use the benchmark result I give you (placeholder below). If the default is > 3 s on my phone, add a lighter versioned parameter set, bump the KDF version, keep decrypting old versions, add tests for both versions, and record the decision. Never weaken params silently.
   Benchmark result from my phone: <paste three timings here before running this prompt>

TESTS: golden parity (TS vs Python); shell renders bottom nav at 390 px and sidebar at 1280 px; cards vs table switch; bottom sheet; three not loaded on coarse pointer; existing register/login/upload/download tests pass; static no-storage test passes.

GATE G4: all gates green; bundle budgets from Phase 3 still hold; report before/after numbers.

"You test" for me: exact steps to (1) join as `mobile` from my phone through the tunnel, lock/unlock the screen mid-session and rejoin; (2) confirm the dashboard shows client_kind browser and FedAvg verifies; (3) register/login, unlock, upload, download and lock the vault on the phone.
```

---

## Prompt 5 — Phase 5: Secure aggregation (optional)

```text
PHASE 5 - Secure aggregation (OPTIONAL). Follow FL_PHASES.md section 7 and FL_ARCHITECTURE.md section 15. Do this only if I told you to. It is a TEACHING SIMULATION; label it as such everywhere.

1. fl/privacyfl/secagg.py: X25519 key agreement relayed through the coordinator (coordinator sees only public keys), HKDF-SHA256 to derive a mask stream per pair, fixed point scale 2^16, modulus 2^48, node sends n_i*w_i and n_i*b_i masked with sum_{j>i} m_ij - sum_{j<i} m_ji. n_i is sent in the clear. Use the `cryptography` package only if it is already a backend dependency; otherwise ask me before adding anything.
2. Protocol: add the extra message types additively in protocol.py with the same strict validation (update the size cap only if unavoidable and log it). With secagg=true the coordinator MUST NOT store or log any individual plain update; it handles masked vectors only and emits a `masked` view event.
3. Failure: if any participant fails to deliver a masked update, drop the whole round (event `round_dropped_secagg`); no dropout recovery.
4. Python nodes and in-process nodes first. Browser nodes: enable only if WebCrypto X25519 is available and the page is on HTTPS; otherwise the node page explains why it cannot join a SecAgg session.
5. Dashboard: "Masked view" per node (the masked numbers look random) and a line showing the sum equals the plain FedAvg within fixed-point tolerance; honest limitations text.

TESTS: equality with plain FedAvg within 1e-4 over 20 seeds; masked vectors uncorrelated with true updates (|correlation| < 0.2 over many runs) [Guessing on threshold - measure and report]; one node failing drops the round; grep-style test proving no plain update reaches logs/events/KV in secagg mode.

GATE G5: all gates green. Report the equality and correlation numbers.
```

---

## Prompt 6 — Phase 6: Demo packaging

```text
PHASE 6 - Demo packaging. Follow FL_PHASES.md section 8.

1. Demo seed pack: scripts/make_demo_files.py generates 8-10 CLEARLY FAKE sample files for the vault demo (txt, png, pdf as the app supports) with a visible SYNTHETIC / SPECIMEN watermark. No real-person data. Before choosing identifier-like values, read the classifier rules in the backend and choose values that cannot belong to real people (document your choice). Provide expected classifier categories in a table.
2. run_demo.sh/.ps1 polish: print the current tunnel URL (when cloudflared runs), the admin URL, the spectator URL, and a QR in the terminal if a tiny dependency-free way exists; otherwise print the URL only.
3. CONTEXT/FL_DEMO_SCRIPT.md: a 5-minute spoken script with timings: (a) what this is and is not (30 s, including the "does / does not prove" statement), (b) start session, three nodes join (60 s), (c) run and narrate weights moving, wire inspector, node private-data panels (90 s), (d) three-curve chart (45 s), (e) rogue-node demo (30 s), (f) vault on phone (45 s). Include fallback lines for each failure in FL_PHASES.md F2, F3, F9, F10.
4. README section "Federated learning simulation": architecture summary, commands, and the "What this proves / does not prove" text. Pointer from handbook section 18 to FL_ARCHITECTURE.md.
5. Claims audit: grep every user-facing string in features/fl and the README for the banned phrases and for "secure", "private", "zero-knowledge", "gradient". Report each hit and its fix.
6. Verify the one-laptop path end to end with three in-process nodes.
7. Capture screenshots into docs/screenshots/ ONLY if a screenshot tool is available in your environment; otherwise tell me what to capture.

GATE: all automated gates green from a clean clone using only README commands. Report the exact command sequence you used.

Then give me the FINAL REHEARSAL checklist (FL_PHASES.md section 8) with the real commands and URLs filled in.
```

---

## Prompt R — Independent review (separate session, after Phases 2, 4, 6)

```text
You are a skeptical reviewer, not the author. Read AGENT.md, PROJECT_HANDBOOK.md section 18 and 22, CONTEXT/FL_ARCHITECTURE.md and CONTEXT/FL_PHASES.md, then review the current repository state for phase <N>.

Do not modify code. Produce a report with:
1. SPEC COMPLIANCE: each numbered requirement of FL_ARCHITECTURE.md relevant to this phase -> met / partially / missing, with file and line evidence.
2. PRIVACY CLAIMS: any UI string, README line, comment or log message that overclaims (banned phrases in architecture 1.4), with file and line.
3. DATA LEAKS: any path where raw synthetic rows, join codes, view tokens or message bodies reach logs, events, KV, URLs or browser storage.
4. PROTOCOL: any way a frame bigger than 2048 bytes, an extra field, a wrong-length `w`, NaN or inf can pass; any validation done AFTER use.
5. PARITY: Python vs TypeScript differences that the golden vectors would not catch.
6. WEIGHT AND PHONE: bundle impact, anything that would hurt a mid-range phone (main-thread work, animation, memory), anything that needs HTTPS but is reachable on plain HTTP.
7. TOP 5 RISKS for the live demo, ranked, with one concrete mitigation each.

Be specific and blunt. If something looks fine, say what you checked. Do not praise.
```
