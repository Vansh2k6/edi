# Federated Learning Simulation — Phases, Gates & Checkpoints

**Place in repo:** `CONTEXT/FL_PHASES.md` · **Companion:** `FL_ARCHITECTURE.md` (section numbers below refer to it) · **Prompts:** `FL_AGENT_PROMPTS.md`

Effort sizes are relative [Guessing]: **S** small, **M** medium, **L** large. Real time depends on your agent and your devices.

---

## 1. Plan at a glance

| Phase | Name | Size | Depends on | Ends with |
|---|---|---|---|---|
| 0 | Groundwork | S | none | Gate G0 |
| 1 | FL core, headless | M | 0 | **Gate G1** (curves prove federation works) |
| 2 | Network + Lab page | L | 1 | **CHECKPOINT A** (you test everything) |
| 3 | Polished dashboard | L | 2 | Gate G3 |
| 4 | Browser node + vault on phone | M | 2 (parallel with 3) | Gate G4 |
| 5 | Secure aggregation (optional) | M | 2 | Gate G5 |
| 6 | Demo packaging + final rehearsal | S | 3, 4 | **FINAL REHEARSAL** |

```
0 → 1 → 2 ═▶ CHECKPOINT A ═▶ 3 ─┐
               └──────────▶ 4 ─┼─▶ 6 ═▶ FINAL REHEARSAL
               └──────────▶ 5 (optional) ┘
```

**Cut line if time runs short:** drop Phase 5 first; then simplify Phase 3 visuals (keep wire inspector, weight bars, three curves, privacy ledger); then reduce Phase 4 vault work to shell + bottom nav + cards. **Never cut** Gate G1, Checkpoint A or the Final Rehearsal.

**Who tests what:** an agent cannot hold your phone. Every phase ends with automated gates **and** a short "You test" list. An agent report of "done" does not mean the phone works.

---

## 2. Phase 0 — Groundwork (S)

**Goal:** Remove known blockers before building on them.

**Deliverables**
1. `backend/requirements.txt` fixed (handbook D20): all runtime deps pinned from the working venv; a clean venv installs and boots.
2. Env flags: `VAULT_COOKIE_SECURE` (cookie `secure` attribute), `VAULT_SERVE_SPA` (serve `frontend/dist` with SPA fallback excluding `/api`, `/health`).
3. `backend/scripts/make_admin.py <email>`: promotes an existing user to `role=admin`.
4. `scripts/run_demo.sh` and `scripts/run_demo.ps1`: build frontend if needed, start uvicorn on `0.0.0.0:8000`, print local/LAN URLs, print tunnel instructions, use `cloudflared` if on PATH.
5. `frontend/src/features/dev/KdfBench.tsx` at `/dev/kdf-bench` (only when `VITE_ENABLE_BENCH=1`): measures Argon2id derive time for three parameter sets and shows pass/fail against 3 s.
6. `AppShell`: `/fl/live` and `/fl/node` treated as bare public routes (placeholder pages are fine).

**Gate G0:** all existing tests still pass; clean-venv install works; `run_demo` serves the SPA on one port; `make_admin` works against a test user.

**You test:** open the app on your phone through the tunnel URL; run `/dev/kdf-bench` on the phone and send me the three timings.

---

## 3. Phase 1 — FL core, headless (M)

**Goal:** The entire simulation runs offline in one process and proves federation does something.

**Deliverables:** `fl/` package per architecture §4–§6: PRNG, profiles, policy, generator, model, FedAvg, metrics, baselines, protocol schemas, artifact, `sim` CLI, `spec/golden.json`, tests.

`python -m privacyfl.sim --profiles bank,hospital,mobile --rounds 15 --seed 42 --json out.json` prints a per-round table (federated, local-only, centralised MAE; R²; high-risk accuracy), the ceiling, and the final artifact hash.

**Gate G1 (targets; the agent must measure and report actual numbers)**
1. Same seed ⇒ **identical** weights and hash on two runs.
2. At round 15, federated test MAE **≤ 0.8 ×** mean local-only MAE.
3. At round 15, federated test MAE **≤ 1.15 ×** the closed-form ceiling.
4. Federated MAE is non-increasing after round 3 except for noise ≤ 2% [Guessing on exact tolerance].
5. Golden vectors committed; all pytest green.
6. If 2–3 fail, the agent may tune profile knobs (architecture §5.4) but must log every change in `CONTEXT/FL_DECISIONS_LOG.md`. **It may not relax the gate.**

**You test:** run the `sim` command yourself; look at the table; confirm the federated line sits clearly below local-only and near the ceiling.

---

## 4. Phase 2 — Network + Lab page (L) → CHECKPOINT A

**Goal:** Real devices, real wire, a plain page where you can see and test every part.

**Deliverables:** coordinator, session lifecycle, transport abstraction (WebSocket + in-process), REST + WS endpoints (architecture §8, §14), Python node CLI with `--wire-log` and `--rogue`, KV persistence, event stream with replay, **Lab page** (architecture §10.2), spectator route (minimal).

**Gate G2:** coordinator run with in-process nodes yields the same final weights as `sim` (tolerance 1e-6); rogue, timeout, skip and abort tests pass; all gates green.

### CHECKPOINT A — "Weights on the wire" (you run this)

Prerequisites: Phase 0 done; admin user exists; two devices available (PC A + PC B, or PC A + a second terminal if you only have one machine). Phone joins as **spectator** only (browser node arrives in Phase 4).

| # | Do this | You should see | If not |
|---|---|---|---|
| A1 | `run_demo`, log in as admin, open `/admin/fl/lab`, create a session | Join code, spectator link, session in `lobby` | Check backend log for the error envelope; report it |
| A2 | On PC A: `python -m privacyfl.node --server http://localhost:8000 --code <CODE> --profile bank --wire-log bank.log` | Terminal prints private-data stats (rows, feature means); Lab shows `node_joined` | Report terminal output |
| A3 | On PC B (via tunnel or LAN URL): same command with `--profile hospital --wire-log hospital.log` | Second node appears; client kind `python` | Likely network isolation; try the tunnel or a phone hotspot |
| A4 | Lab → "Add simulated node" → `mobile` | Third node appears; client kind `inproc` | |
| A5 | Open the spectator link on your phone | Same node list and events appear live | HTTPS needed only for the vault, not this page; report if blank |
| A6 | Press **Start** | 15 rounds run. For each round the log shows `round_start` (6 numbers) out and `update` (6 numbers + `n`) in, each ≤ 2 KB | |
| A7 | Look at the **FedAvg verifier** for 3 different rounds | Browser-computed average equals the coordinator's value, all ✓ | **Any ✗ is a bug; report the round** |
| A8 | Open `bank.log` and `hospital.log` | Only `hello`/`update`-shaped JSON: no rows, no feature lists | **Any record-shaped line is a bug** |
| A9 | Compare the final artifact weights with `python -m privacyfl.sim` using the same profiles and seed | Equal within 1e-6, same hash | Report both outputs |
| A10 | New session. Run a node with `--rogue` | `SCHEMA_VIOLATION` event; node dropped; session continues | |
| A11 | New session. Kill the PC B node during round 4 | `node_timeout`, round completes with remaining nodes (or `round_skipped` if below `min_nodes`) | |
| A12 | Let a viewer reload the spectator page mid-session | Event history replays; state is consistent | |
| A13 | Abort a session mid-run | `session_aborted` on all clients | |

**Checkpoint A passes** when A1–A13 pass. Anything failing goes to the fix-loop prompt (`FL_AGENT_PROMPTS.md`, Prompt CP). Do not start Phase 3 until it passes; the polished UI is built on this contract.

---

## 5. Phase 3 — Polished dashboard (L)

**Goal:** The part people actually look at.

**Deliverables:** `/admin/fl` and `/fl/live` full dashboard per architecture §10.3: topology animation, weight bars with "play last round", trajectories, three-curve chart, node cards, wire inspector, privacy ledger, rogue-node demo button, final artifact panel, QR for join link and spectator link, responsive tabs below 900 px, reduced-motion support, new `--series-*` tokens with updated `tokens.test.ts`.

**Gate G3:** all automated gates green; FL chunk ≤ 60 KB gz and main bundle growth ≤ 5% (report measured numbers); no `localStorage`/`sessionStorage`; reducer and component tests pass; copy review against architecture §1.4.

**You test:** run a full session; on desktop check all nine panels; on your phone open `/fl/live` and walk the four tabs; try reduced motion in OS settings.

---

## 6. Phase 4 — Browser node + vault on phone (M)

**Goal:** A phone is a real node, and the vault itself is comfortable to use on a phone.

**Deliverables**
- Browser engine in TypeScript (PRNG, policy, generator, trainer, protocol types) passing golden-vector tests against `spec/golden.json`.
- `/fl/node` page: code entry, profile picker (uses `/fl/join/check`), private-data panel, sent-bytes counter, last raw message, Wake Lock, rejoin.
- Vault mobile pass per architecture §12.2: bottom tab bar, card tables, bottom sheet upload, input sizing, 3D background gating and lazy load, camera capture, mobile upload warning.
- Argon2id parameter decision from the Phase 0 benchmark (versioned, recorded).

**Gate G4:** golden parity tests pass; component tests for the shell at 390 px and 1280 px widths; existing vault flows (register, login, upload, download) still pass; bundle budgets still hold.

**You test**
1. Phone: join a session as `mobile` via `/fl/node`; lock and unlock the screen mid-session; use rejoin.
2. Confirm the dashboard shows `client_kind: browser` and the round arithmetic still verifies.
3. Phone: register or log in, unlock the vault, upload a small file, download it back, lock.
4. Report how heavy it feels (load time, scrolling, battery warmth). Subjective is fine.

---

## 7. Phase 5 — Secure aggregation (optional, M)

**Goal:** The coordinator sees only the sum.

**Deliverables:** architecture §15: key agreement through the coordinator, fixed-point masking, masked-vector view in the dashboard, "round dropped if any participant fails" behaviour, honest labelling.

**Gate G5:** with `secagg=true` the aggregate equals the plain FedAvg within fixed-point tolerance; the coordinator logs and events contain **no individual plain update**; masked vectors do not resemble the true update (statistical test: correlation near 0 over many runs); node failure drops the round cleanly.

**You test:** run one plain and one SecAgg session with the same seed; compare final weights; show the masked view.

---

## 8. Phase 6 — Demo packaging + final rehearsal (S)

**Goal:** Repeatable on demo day with a known script.

**Deliverables:** demo seed pack (clearly fake, watermarked "SYNTHETIC" sample files for the vault demo; no real-person data), `run_demo` polish (prints current URLs and QR), the **5-minute demo script** (`CONTEXT/FL_DEMO_SCRIPT.md`), README section "What this proves / does not prove", screenshots, claims audit against architecture §1.4, one-laptop fallback verified.

### FINAL REHEARSAL (you run this, ideally twice)

| # | Check | Pass |
|---|---|---|
| F1 | Cold start from a clean clone using only the README commands | Boots, serves, admin login works |
| F2 | 3 devices: PC A + PC B + phone browser node, one full 15-round session | Completes; verifier all ✓ |
| F3 | One-laptop mode: 3 simulated nodes | Completes with same UI |
| F4 | Phone vault: unlock, upload, download, lock over the tunnel | Works |
| F5 | Rogue-node button | Rejection visible in inspector and ledger |
| F6 | Dashboard on phone and PC, reduced motion on | Usable, no motion jank |
| F7 | Read every on-screen string against the banned phrases | None present |
| F8 | Run the 5-minute script with a stopwatch | ≤ 5 minutes without improvising |
| F9 | Pull the network cable or Wi-Fi mid-session | Dashboard shows `node_left`; recovery path works |
| F10 | Tunnel URL changed since last run | Script prints new URL and QR; everything works |

---

## 9. Definition of done (whole module)
1. Final Rehearsal F1–F10 pass.
2. All automated gates green in one clean run.
3. `CONTEXT/FL_DECISIONS_LOG.md` lists every deviation from `FL_ARCHITECTURE.md`.
4. README and UI contain the "does / does not prove" statement.
5. Handbook §18 carries a one-line pointer to `FL_ARCHITECTURE.md` as authoritative.
