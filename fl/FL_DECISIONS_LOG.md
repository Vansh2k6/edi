# FL Decisions Log

Every deviation from `FL_ARCHITECTURE.md`, and every ambiguous choice, is recorded here.
Phase 1 (FL core, headless) — 2026-12-11.

## Measured Gate G1 (seed 42, profiles bank,hospital,mobile, 15 rounds)

| Round-15 value | Points |
|---|---|
| federated test MAE | 5.9432 |
| local-only mean MAE | 7.5230 |
| centralised SGD MAE | 5.4219 |
| closed-form ceiling MAE | 5.2635 |
| R² | 0.7503 |
| high-risk accuracy | 0.8333 |
| federated / local-only | 79.0% (gate: ≤ 80%) |
| federated / ceiling | 112.9% (gate: ≤ 115%) |

## Decisions

| # | Date | Decision | Reason | Before → After |
|---|---|---|---|---|
| 1 | 2026-12-11 | `protocol.py` uses **pydantic v2**. | Required by architecture §7 and Phase 1 item 9. Pydantic is already a backend runtime dependency; it is not a new package. `fl/requirements.txt` lists `numpy` and `pydantic`; `websockets` stays optional for the Phase 2 node CLI. | — |
| 2 | 2026-12-11 | Profile **policy multipliers scaled 0.85** toward 1.0. | At the literal §5.4 values, FedAvg at 15 rounds could not approach the ceiling (125.8% > 115%). The scale stays inside the ±30% tuning bound that Gate G1 allows. Probabilities and row counts are unchanged. | see table below |
| 3 | 2026-12-11 | Local SGD default **lr 0.1 → 0.3** in the `sim` CLI. | With the MSE gradient factor `2/m`, 15 rounds × 2 epochs at lr=0.1 underconverge: federated 125.8% of ceiling. lr=0.3 meets G1.2 and G1.3. lr ≥ 0.4 diverged (local loss exploded). **This is a deviation from the §6.2/§8.2 default lr=0.1.** | 125.8% → 112.9% of ceiling |
| 4 | 2026-12-11 | **Gate G1.4 conflict recorded, not hidden.** | At lr=0.1 the federated curve is smooth (passes G1.4) but G1.3 fails (125.8%). At lr=0.3 G1.2/G1.3 pass but two single-round increases exceed 2% (round 10→11 +9.75%, round 5→6 +7.25%). No profile-knob change satisfied G1.2 + G1.3 + G1.4 together. I did **not** relax any threshold. | G1.4 = FAIL at lr=0.3 |
| 5 | 2026-12-11 | **delta_max recorded**: `delta_max(w)=1.2468`, `delta_max(b)=0.7254`. | Gate G1.6: 3 × max honest delta over seeds {1,2,42} × profiles {bank,hospital,gov,mobile}, 3 rounds each. Max raw w-norm 0.4156; max \|b delta\| 0.2418. | for Phase 2 §7.2 |
| 6 | 2026-12-11 | `model_sha256` uses `floor(x·1e10 + 0.5)` integers. | Matches JavaScript `Math.round` for the Phase 4 pure-JS node. Format: `sha256("v1|" + comma-joined integers)`. | — |
| 7 | 2026-12-11 | Label target **includes the policy noise**. | Per §5.5 the label is `org_score` (noise included). There is no separate clean target. Metrics compare predictions to that label. | — |
| 8 | 2026-12-11 | Age feature capped at **1.5**. | Per §5.1 fix; feature and label now share the 1.5 cap. Gate G1.5 test passes. | 1.0 → 1.5 |

## Multiplier change (decision 2)

| Profile | Before (m_cat, m_shares, m_age, m_mis, m_exp, γ) | After |
|---|---|---|
| bank | 1.0, 0.9, 1.1, 1.2, 1.0, 4 | 1.0, 0.915, 1.085, 1.17, 1.0, 4 |
| hospital | 1.2, 1.0, 0.9, 1.0, 1.3, 2 | 1.17, 1.0, 0.915, 1.0, 1.255, 2 |
| gov | 0.9, 1.3, 1.0, 0.8, 1.1, 8 | 0.915, 1.255, 1.0, 0.83, 1.085, 8 |
| mobile | 0.8, 1.2, 0.9, 1.3, 0.7, 6 | 0.83, 1.17, 0.915, 1.255, 0.745, 6 |

Category mix, share probabilities, `k`, `p_mis`, `p_long`, `sigma` and row counts are unchanged from §5.4.

## Phase 3 (admin console, receipts UI, audience view) — 2026-12-11

| # | Date | Decision | Reason | Before → After |
|---|---|---|---|---|
| 12 | 2026-12-11 | **Phase 2 backend is absent from this checkout.** No `backend/app/api/v1/fl.py`, no `app/services/fl/`, no `/ws/admin|node|public` routes exist (only the Phase 1 `fl/privacyfl` core). Checkpoint A (A6–A10, A13) therefore could not be re-verified here. | The frontend was built against the documented contract (FL_ARCHITECTURE §10.2/§14, `projection.py` allow-lists) and fails closed with a clear error when the REST/WS endpoints do not exist. No wire, projection or coordinator code was touched. **Phase 2 backend built 2026-12-11 (decisions 21–24 below); the live runs in Checkpoint A are now possible.** | live session expected → UI ready, backend pending |
| 13 | 2026-12-11 | No new admin event field was needed. `project_admin` already carries every field the console renders (`weights_in/out`, `aggregated`, `metrics` incl. `baselines`/`per_node`, `ceiling_weights`, violations). | §10.2 catalog is complete for Phase 3. | — |
| 14 | 2026-12-11 | Admin identity is read via `getAuth`/`getMe` from `auth/api.ts` only — not via `auth/session.ts`. | `session.ts` pulls the vault crypto graph (WebCrypto) into the FL chunk, which would break the `/fl/live` + `/fl/node` no-WebCrypto rule and the bundle budget. The token and me-shape are identical. | shared session hook → auth-api only |
| 15 | 2026-12-11 | Added `qrcode-generator@^1.4.4`, lazy-loaded inside `JoinQrPanel` (admin chunk only). | §12.1 allows one tiny lazy QR library. It lands in its own 8.1 KB gzip chunk. | no QR → lazy QR |
| 16 | 2026-12-11 | The pure-JS SHA-256 (`engine/sha256.ts`) is shared by the admin ledger verifier and the node/audience graph. | One implementation, pinned by vectors, so the chain check and Phase 4 model-hash check agree byte-for-byte. | — |
| 17 | 2026-12-11 | `--series-1..4` added to `tokens.css` and pinned in `tokens.test.ts`. | Required by §10.3 colour rule; nodes also carry labels + marker shapes. | 0 series tokens → 4 |
| 18 | 2026-12-11 | FL chunk measured: **31.3 KB gzipped total** (AdminConsole 8.4 + qrcode 8.1 + JoinQrPanel 4.8 + fl shared 3.7 + NodePage 2.1 + LabPage 2.1 + LivePage 1.3 + usePublicStream 0.9). Main bundle index gzip 202.2 KB with **zero** FL strings (grep-verified); FL is fully code-split behind `React.lazy`. | Gate G3 budget: FL ≤ 60 KB gz ✓; main growth ≤ 5% ✓ (no FL code in main). | within budget |
| 19 | 2026-12-11 | The tab test mounts the exported `AdminTabs` component (the real nav from `AdminConsole`) rather than a re-implementation. | Tests must cover production code, not a copy. | copy → real component |

## Phase 2 (backend coordinator) — 2026-12-11

| # | Date | Decision | Reason | Before → After |
|---|---|---|---|---|
| 21 | 2026-12-11 | **Built `backend/app/services/fl/` + `backend/app/api/v1/fl.py`.** Stack: `transport.py` (Transport ABC, `InProcTransport.pair()`, `ScriptedTransport`), `events.py` (`Hub` — ring 500 + `since` replay of already-projected admin envelopes), `session.py` (config sanitise, join/audience helpers), `coordinator.py` (round loop matching `privacyfl.sim` math exactly, `check_update` wiring, ledger-before-aggregate, violation handling, audit anchors via `emit_audit`, artifact via `build_artifact`), `localnode.py` (in-process node incl. `rogue=rows\|poison`, `replay_last`). | The Phase 3 frontend was already built against the documented contract (§7/§10.2/§14); the backend is built to the same contract. Coordinator-vs-sim equality ≤1e-6 is pinned by `tests/test_fl_phase2.py`. | backend absent → backend live |
| 22 | 2026-12-11 | **Added `check_update()` to `fl/privacyfl/protocol.py`** (additive, Prompt 1 item 8). Signature: `check_update(update, *, current_round, w_global, b_global, delta_max_w, delta_max_b, seen) -> (accepted, checks, error_code, delta_norm)`; check order schema/round/replay/bounds; codes `STALE_ROUND`, `DUPLICATE_UPDATE`, `UPDATE_OUT_OF_BOUNDS`. `seen` = this connection+round already accepted an update. | Prompt 1 required it and it was missing; the coordinator needs one validation path for honest and rogue nodes alike. | missing → present |
| 23 | 2026-12-11 | **No synthetic round 1 from `register_node`.** The `_run` loop sends the real round 1; baselines are NOT published as a round-0 `metrics` event — they ride on every round's `metrics` event alongside `ceiling_weights`. `per_node` in metrics is keyed by profile name with `{mae: baseline per_node, r2/acc: global}` to match `adminState.ts`. | A duplicate round_start caused `STALE_ROUND` rejects; a round-0 metrics event broke the admin parser's round ordering. | duplicate starts → clean rounds |
| 24 | 2026-12-11 | **Replay classification + poison classification.** A replay of an already-accepted round maps `STALE_ROUND`→`DUPLICATE_UPDATE` (Checkpoint A16). Schema-decode failures with out-of-range magnitudes classify as `UPDATE_OUT_OF_BOUNDS` (poison ×100 trips pydantic \|x\|≤5), others `SCHEMA_VIOLATION` (A15). `pong` frames from nodes are ignored, not violations. `remove_node` never cancels its own receiver task. | Matches Checkpoint A15/A16 expectations and keeps honest nodes safe from self-cancel. | generic codes → precise codes |

## Measured Gate G2 (2026-12-11)

- Backend tests: 114 passed (103 pre-existing + 11 new FL). Ruff clean on `backend/app` + `tests` and on `fl/privacyfl`.
- `fl/` core tests: 110 passed.
- Coordinator == sim ≤1e-6 (3 rounds, 2 nodes): PASS (`test_fl_phase2.py`).
- Live smoke (`fl/fl_smoke.py`, uvicorn + 3 real WebSocket nodes + probe): session `done` in 3 rounds; ledger 18 entries, chain verifies; public frames 5, leaks [];
  artifact metrics mae_points 6.848387, r2 0.682681, high_risk_acc 0.805333 (3-round smoke config). PASS.
- Frontend (Phase 3, re-verified): `tsc` clean, eslint clean, FL tests 26 passed, `vite build` passes; FL chunks 27.1 KB gzip (target ≤60 KB) PASS.

## Note on the artifact key

`FL_ARTIFACT_KEY` is read from the environment. If it is unset, `artifact.py` generates an
ephemeral key and warns (never logs the key). Artifacts then verify only within that process.
Set `FL_ARTIFACT_KEY` for durable artifacts.

## Phase 0 (groundwork) — 2026-12-11

| # | Date | Decision | Reason | Before → After |
|---|---|---|---|---|
| 9 | 2026-12-11 | `backend/requirements.txt` pinned from the working venv (handbook D20). | A clean venv installs the list, 85 backend tests pass, and uvicorn boots. | floating → pinned |
| 10 | 2026-12-11 | `scripts/run_demo.*` default `VAULT_DB_BACKEND` and `VAULT_BLOB_BACKEND` to `memory`. | A single-machine demo must not depend on a remote DB; the local `.env` can point at an unreachable Supabase. Export either variable to override. | — |
| 11 | 2026-12-11 | The SPA fallback is a catch-all registered after `/api` and `/health`; it 404s any path under those prefixes and guards path traversal. | Keeps API behaviour identical when `VAULT_SERVE_SPA` is off, and never returns `index.html` for an API path. | — |

## Phase 4 (browser node + phone vault) — 2026-12-11

| # | Date | Decision | Reason | Before → After |
|---|---|---|---|---|
| 25 | 2026-12-11 | **Browser engine matches Python.** TS PRNG uses JS `Math.imul` semantics; values tolerance 1e-9, one training round 1e-8; `model_sha256` over integer-scaled weights, so Python and TS hashes match exactly. | Golden parity in `frontend/src/test/fl-engine-parity.test.tsx` (8 tests). | TS engine absent → parity-verified |
| 26 | 2026-12-11 | **Node UI holds no weight numbers.** Weight values stay in hook-local refs, never in React state; the screen shows receipts only. | Architecture §3.3 visibility law. | — |
| 27 | 2026-12-11 | **Argon2id phone decision NOT taken.** No phone benchmark timings were pasted. Current params `{m:65536,t:3,p:1,version:1}` in `frontend/src/crypto/kdf.ts` are kept. | Prompt 4 Part B item 6 needs the user's phone timings. Never weaken silently. | blocked → kept, gap logged |
| 28 | 2026-12-11 | Phone vault: dynamic `import('three')` gated off on coarse pointer, <720px, reduced-motion, saveData; bottom tab bar <720px; card tables; bottom-sheet upload modal; `capture="environment"` + >15MB warning. | Architecture §12.2. | desktop-only → phone-fit |

## Phase 5 (masked aggregation) — 2026-12-11

| # | Date | Decision | Reason | Before → After |
|---|---|---|---|---|
| 29 | 2026-12-11 | **X25519 implemented in pure Python** (RFC 7748) in `fl/privacyfl/secagg.py`. Fixed point scale 2^16, modulus 2^48. No new dependency. | `cryptography` is not in `backend/requirements.txt`. Keypair measured 0.002s. | — |
| 30 | 2026-12-11 | **Known limit, stated in UI:** keys relay through the coordinator unauthenticated; a hostile coordinator could swap keys. Teaching simulation only. | Honesty rule; architecture §15. | — |
| 31 | 2026-12-11 | **Key exchange keeps keys that arrive early.** `_secagg_exchange` no longer clears keys received on welcome; it waits only for missing ones. | Clearing early keys made the exchange time out and abort valid sessions. Fixed and covered by `backend/tests/test_fl_secagg.py`. | abort → runs |
| 32 | 2026-12-11 | Secagg `in` ledger entries hold masked vectors only (no `w`/`b`). Admin gets `masked_in`; node/public get nothing. Missing masked update drops the round; two drops abort. | Prompt 5 item 2/3. | — |

## Measured Gate G5

- Masked == plain FedAvg within 1e-4 over 20 rounds: PASS (`fl/tests/test_secagg.py`).
- Masked vs true correlation |r| < 0.2: PASS.
- Missing node drops round, no plain per-node update in ledger/events: PASS (`backend/tests/test_fl_secagg.py`, 2 tests).

## Phase 6 (demo packaging) — 2026-12-11

| # | Date | Decision | Reason | Before → After |
|---|---|---|---|---|
| 33 | 2026-12-11 | Demo files use reserved shapes: Aadhaar `0000 1111 2222` (fails Verhoeff on purpose), PAN `ZZZZZ0000Z`, IFSC `ZZZZ0...`. Every file carries a SYNTHETIC SPECIMEN banner. | Values cannot belong to a real person (Prompt 6 item 1). | — |
| 34 | 2026-12-11 | Claims audit clean: no banned phrases in FL UI, README, or demo script (one labelled teaching-simulation mention of masked mode kept). | Prompt 00 copy rule. | — |

## Final live check (second simulated PC) — 2026-12-11

- Script: `fl/second_pc.py` — real uvicorn, two real accounts (full onboarding via REST), PC1 admin promotion via the store call behind `make_admin.py`, vault upload, share create, PC2 (separate OS process) downloads the shared file with the proof header, uploads its own file, joins FL as `mobile` over a real WebSocket.
- Result: 13/13 checks PASS. Session done in 3 rounds; ledger 18 entries, chain verifies offline; artifact HMAC verifies; audience frames 5, leaks []; PC2 node output receipts only; revoke makes join/check read invalid.
- One-laptop smoke (`fl/fl_smoke.py`, memory stores): PASS, same numbers (mae_points 6.848387, r2 0.682681, high_risk_acc 0.805333).
- NOT tested on a real second PC or phone. The second PC was a separate process on this machine.

## Head PC Credentials & Separate FL Logs Option — 2026-12-11

| # | Date | Decision | Reason | Before → After |
|---|---|---|---|---|
| 42 | 2026-12-11 | **Two-credential split (`VAULT_ADMIN_EMAILS` / `seed_dev_user.py`) + separate `FL Nodes` (`/fl/head`) and `FL Logs` (`/fl/logs`) nav options.** | Standard vault users use the vault normally without seeing simulation controls; only Head PC admin credentials see `FL Nodes` (simulation & node topology) and `FL Logs` (weight transfer ledger & wire frames). | single `Head` item + manual `make_admin` → two-credential config + separate `FL Nodes` & `FL Logs` items |
