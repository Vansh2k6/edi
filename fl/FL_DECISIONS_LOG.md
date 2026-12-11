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
