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
| 12 | 2026-12-11 | **Phase 2 backend is absent from this checkout.** No `backend/app/api/v1/fl.py`, no `app/services/fl/`, no `/ws/admin|node|public` routes exist (only the Phase 1 `fl/privacyfl` core). Checkpoint A (A6–A10, A13) therefore could not be re-verified here. | The frontend was built against the documented contract (FL_ARCHITECTURE §10.2/§14, `projection.py` allow-lists) and fails closed with a clear error when the REST/WS endpoints do not exist. No wire, projection or coordinator code was touched. | live session expected → UI ready, backend pending |
| 13 | 2026-12-11 | No new admin event field was needed. `project_admin` already carries every field the console renders (`weights_in/out`, `aggregated`, `metrics` incl. `baselines`/`per_node`, `ceiling_weights`, violations). | §10.2 catalog is complete for Phase 3. | — |
| 14 | 2026-12-11 | Admin identity is read via `getAuth`/`getMe` from `auth/api.ts` only — not via `auth/session.ts`. | `session.ts` pulls the vault crypto graph (WebCrypto) into the FL chunk, which would break the `/fl/live` + `/fl/node` no-WebCrypto rule and the bundle budget. The token and me-shape are identical. | shared session hook → auth-api only |
| 15 | 2026-12-11 | Added `qrcode-generator@^1.4.4`, lazy-loaded inside `JoinQrPanel` (admin chunk only). | §12.1 allows one tiny lazy QR library. It lands in its own 8.1 KB gzip chunk. | no QR → lazy QR |
| 16 | 2026-12-11 | The pure-JS SHA-256 (`engine/sha256.ts`) is shared by the admin ledger verifier and the node/audience graph. | One implementation, pinned by vectors, so the chain check and Phase 4 model-hash check agree byte-for-byte. | — |
| 17 | 2026-12-11 | `--series-1..4` added to `tokens.css` and pinned in `tokens.test.ts`. | Required by §10.3 colour rule; nodes also carry labels + marker shapes. | 0 series tokens → 4 |
| 18 | 2026-12-11 | FL chunk measured: **31.3 KB gzipped total** (AdminConsole 8.4 + qrcode 8.1 + JoinQrPanel 4.8 + fl shared 3.7 + NodePage 2.1 + LabPage 2.1 + LivePage 1.3 + usePublicStream 0.9). Main bundle index gzip 202.2 KB with **zero** FL strings (grep-verified); FL is fully code-split behind `React.lazy`. | Gate G3 budget: FL ≤ 60 KB gz ✓; main growth ≤ 5% ✓ (no FL code in main). | within budget |
| 19 | 2026-12-11 | The tab test mounts the exported `AdminTabs` component (the real nav from `AdminConsole`) rather than a re-implementation. | Tests must cover production code, not a copy. | copy → real component |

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
