# FL v1.2 — Agent Prompts

**Place in repo:** `fl/FL_V12_PROMPTS.md` · **Plan:** `fl/FL_V12_PLAN.md`

## How to use
1. Fresh agent session per phase (A to F).
2. Paste **Prompt 00-v12** first, then the phase prompt.
3. Check the gate list in the agent's report yourself. Then run the "You test" steps. After Phase D run **Checkpoint V** from the plan.
4. Failures: paste **Prompt CP-v12**. After Phases B, D and F: run **Prompt R-v12** in a separate session.

---

## Prompt 00-v12 — Standing rules (paste first, every session)

```text
You are extending the Privacy Vault project (FL v1.2). The existing FL work is done and measured; do not redo it.

READ FIRST, IN ORDER:
1. AGENT.md
2. PROJECT_STATUS.md (11 Dec 2026) - the code-backed state of the project
3. fl/FL_ARCHITECTURE.md (v1.1) - existing design law
4. fl/FL_V12_PLAN.md - AUTHORITATIVE for this work; wins over v1.1 where they differ
5. fl/FL_DECISIONS_LOG.md - existing decisions 1-34; you add FL-D35 to FL-D41 and any new ones

HARD RULES
- Scope: ONLY the phase I name. No refactors outside files you must touch. Do not change the existing FL math, thresholds, defaults or the 34 logged decisions. If something blocks you, log it and ask.
- Visibility is law (v1.1 section 3.3 plus v1.2 section 4.5). Only the head channel receives weights, node ids, `n`, raw frames, `data_event`, round triggers and the ledger. Every outgoing event goes through the role's allow-list projection (project_admin / project_node / project_public). Extend the property tests for every new event type.
- Node and vault-node screens show RECEIPTS and scores only. Weight numbers never enter React state or the DOM. File names, categories and sizes are never sent in any FL frame.
- Vault feature rows (`x[5]`) never leave the signed-in device and are never logged. The server never receives them back.
- `GET /fl/vault-rows` is owner-scoped, consent-gated, rate-limited, returns only `data_id` and `x[5]`. Write IDOR tests (user B never sees user A rows).
- Secrets (join code, tokens) only in the URL fragment or the first WebSocket message. Never in path or query. Never logged.
- No new runtime dependencies. No WebCrypto in the /fl/node and /fl/live import graphs (existing test must stay green).
- No browser storage. Keys and weights live in memory only.
- Copy rules: never write "zero-knowledge", "secure FL", "private AI", "the platform cannot read your data", "gradients". Vault-node banner: "Simulated learning - features come from your own file metadata; only 6 weights leave this device." Other FL screens keep "Simulated - separate devices on synthetic data."
- Keep the backend /api/v1/admin/* endpoints and make_admin. Only the admin PAGES are removed.
- You cannot test on my phone or second PC. Write exact manual steps; never claim a real-device result.
- Commands, lint and test setup: use PROJECT_STATUS.md section 12 and 6.3. Run every gate the phase touches: ruff (backend and fl), pytest backend/tests, pytest fl/tests, npm test, tsc --noEmit, eslint, vite build.
- Small commits with clear messages. Log ambiguity in fl/FL_DECISIONS_LOG.md (date, decision, reason) and continue.

REPORT FORMAT
1. Files created/changed
2. Commands run with actual results (counts)
3. Gate checklist: each item PASS/FAIL with the measured number
4. Deviations (also logged)
5. "You test" steps for me
6. Known gaps and risks. Be blunt.
```

---

## Prompt A — Safety net + hygiene

```text
PHASE A - Safety net + hygiene. Follow fl/FL_V12_PLAN.md section 5, Phase A.

1. Do NOT change behaviour. First run and record: pytest backend/tests, pytest fl/tests, npm test, ruff, tsc, eslint, vite build. Expected from PROJECT_STATUS.md: 119, 92, 132. Report any difference.
2. Commit the current uncommitted work (PROJECT_STATUS.md gap G9) on a new branch `fl-v1.1-done`, in logical commits (FL core, backend FL, frontend FL, scripts/demo files, docs), then tag `fl-v1.1`. Do not push. Do not include secrets or .env files; check `git status` and .gitignore first.
3. Fix gap G7 only: ruff --fix and format for fl/smoke_live.py and fl/second_pc_live_test.py; make a plain `pytest` inside fl/ collect only fl/tests (rename those two scripts to non-test names or add pytest config; update every reference in docs and scripts); fix the irregular whitespace lint error at frontend FilesPage.tsx:270.
4. Re-run all gates.

GATE A: counts unchanged (119 / 92 / 132); ruff, tsc, eslint, vite build clean; plain `pytest` inside fl/ passes; the commit and tag exist.
Report in the standard format. "You test": `git log --oneline -n 10` and `git tag`.
```

---

## Prompt B — Drop admin pages, Head console

```text
PHASE B - Drop admin pages, Head console. Follow fl/FL_V12_PLAN.md sections 3 (FL-D35, D36), 4.6 (items 1 and 4), 4.7, 5 Phase B.

1. Remove the admin PAGES and routes for /admin, /admin/users, /admin/audit, with their components, nav items, tab-bar entries and their tests. KEEP /api/v1/admin/* endpoints, their backend tests, make_admin and the role field.
2. Create the Head console at /fl/head from the existing AdminConsole. Merge the LabPage controls (create session, mode selector rounds/live shown but live disabled until Phase C, add simulated nodes, rogue buttons, start, abort, revoke, QR join panel) into a collapsible "Session" strip at the top of the same page, REUSING the existing components rather than rewriting them. Route /admin/fl and /admin/fl/lab redirect to /fl/head.
3. Access: unchanged (role=admin, MFA-verified full token, session owner on the channel). Non-admin gets the existing denied behaviour.
4. Tab bar: admin item "FL Lab" becomes "Head" -> /fl/head. Sidebar: add "Head" for admins; remove admin entries.
5. Copy: "Admin console" -> "Head console" everywhere in FL screens and docs strings. Keep the banner text.
6. Tests: old admin routes render Not Found; redirects work; /fl/head loads for admin, denied for a normal user; sidebar and tab-bar snapshots updated; node and audience pages unchanged.

CONSTRAINTS: no change to FL protocol, projection, coordinator or the audit endpoints. Bundle: FL chunks must stay <= 60 KB compressed; report the number.
GATE B: all gates green; counts reported before/after (frontend count will drop by the deleted admin-page tests; list them).
"You test": sign in as admin on the head PC, open /fl/head, create a session, add 3 simulated nodes, start; check pop-ups and ledger still work; open /admin, /admin/users, /admin/audit and confirm Not Found.
```

---

## Prompt C — Live mode + data_event

```text
PHASE C - Live mode + data_event. Follow fl/FL_V12_PLAN.md sections 3 (FL-D38, D39), 4.3, 4.5, 4.8, 5 Phase C. Do not touch vault code in this phase.

CORE (fl/privacyfl):
1. protocol.py: add the `data_event` frame {type, kind in [upload, share, revoke, reclassify, delete]}, strict (extra=forbid, 2048-byte cap). Add client_kind "vault" to the allowed kinds. Add error code RATE_LIMITED. Config adds mode ("rounds"|"live"), min_round_interval_s (5), event_debounce_s (3), max_rounds (200).
2. projection.py: `data_event` and round trigger info appear in project_admin ONLY; project_node and project_public return None. Extend the property tests for these event types.
3. node.py: dev flag `--emit-event KIND` that sends one data_event after joining (for terminal testing). Off by default.
BACKEND (services/fl, api/v1/fl.py):
4. Live mode: accept data_event only from a joined node in a live session; per-node limit 6/min (excess ignored, RATE_LIMITED event to head only); coalesce events within event_debounce_s; enforce min_round_interval_s; then run the normal round. Add endpoints: POST /fl/sessions/{id}/run-round (owner only, same round path, trigger "manual"), POST /fl/sessions/{id}/stop (owner only; builds the signed artifact; adds mode, live_events, vault_nodes), POST /fl/sessions/{id}/join-code (owner only; regenerates and revokes the old code). max_rounds ends the session as done.
5. Admin events: add `data_event` {node_id, profile, kind, t} and `round_trigger` {round, trigger, node_id?}. Ledger and anchors unchanged. Strict quorum, bounds, replay guard, receipts unchanged.
6. In-process nodes: add a way for tests to emit data_event.
7. Baselines in live mode: oracle uses each node's synthetic base rows only; label curves "excludes live vault rows" in the metrics event (additive field).

TESTS:
- C1: one event -> exactly one round; 10 events in 1 s -> at most one round; interval honoured.
- C2 EFFECT TEST (in the TypeScript or Python engine as appropriate for Phase D later; for now document the measurement plan only).
- C3: property tests: data_event never in node or public payloads; RATE_LIMITED only to head.
- C4: all existing FL tests pass (92 + 13) and golden parity unchanged.
- Non-owner admin and non-admin rejected on the three new endpoints. Logs contain no codes or tokens.

GATE C: C1, C3, C4 pass with numbers. Report blunt notes on anything unmeasured.
"You test": create a live session on the head PC; run `python -m privacyfl.node ... --emit-event upload` from a terminal as one node plus two simulated nodes; confirm a round starts and the head shows the trigger.
```

---

## Prompt D — Vault node + vault-rows + consent

```text
PHASE D - Vault node. Follow fl/FL_V12_PLAN.md sections 2, 3 (FL-D37, D40), 4.1, 4.2, 4.4, 4.5, 5 Phase D. This is the privacy-sensitive phase: be strict.

BACKEND:
1. Extract (or reuse) ONE shared feature function in services/risk.py that builds x[5] for a file: category_sensitivity, min(live_shares,5)/5, min(age_days/retention_days, 1.5), mismatch, has_long_expiry_share. The risk engine and the new endpoint must call it. Test: the rule score recomputed from x equals the stored rule score within 1e-6.
2. POST /api/v1/fl/vault-consent (full token): audit action fl.vault_node.consent (user id, profile, time only), KV fl_vault_consent:{user_id} TTL 2 h.
3. GET /api/v1/fl/vault-rows: full token, consent required (else 403 with the standard error envelope), OWNER-SCOPED, max 500 rows, 30/min per user, returns {rows:[{data_id, x:[5]}], generated_at} and nothing else. Never log rows.
4. Audit fl.vault_node.left on leave.
5. IDOR tests: user B never sees user A rows; 401 without token; consent required; 429 on rate limit.

FRONTEND (features/fl/vault/):
6. VaultNodeProvider (mounted in the signed-in shell, loads lazily after opt-in). Holds the WebSocket, engine and global model in memory OUTSIDE React state. Uses the existing authenticated fetch helper and refresh logic; on auth failure it pauses and shows "sign in again".
7. LearnPage at /vault/learn: consent text (use the exact wording in plan section 2 item 3 and 4), join code (typed or from the URL fragment, scrub it), free-profile picker, status, counters (files seen, new since last round, last trigger), ReceiptList. Add a sidebar entry "Learn" and a shell status chip "Learning - round N". Say on the page that a reload locks the vault and ends learning.
8. notifyVaultEvent(kind): call it only after SUCCESS in the existing upload, share create, share revoke, reclassify and delete flows. It passes the kind only. The provider sends data_event{kind}.
9. Per round: verify model_sha256, fetch vault-rows, build training set = base_rows (default 60, from the profile generator) + one row per vault file with label org_score(profile, x) with sigma 0, divided by 100; train with sample_weight live_weight (default 10) on live rows; report n = base_rows + live_count; send update; show receipt.
10. Engine: add `sample_weight` to the TypeScript trainer only. With all weights 1 it must reproduce the existing golden training round exactly (parity test untouched).
11. client_kind "vault" in hello.

TESTS:
- D3: sample_weight=1 equals golden; weighted round test with hand-computed fixture.
- D4: render the vault node page through a full simulated session with known weight values; assert NO weight value appears in the DOM; assert no file name, category text or size appears in any sent frame (capture frames in the test).
- D5: audit rows written; chain verifies.
- D6: hooks fire for upload, share, revoke, reclassify, delete (mock API); they do NOT fire on failure.
- D7: import-graph test for /fl/node and /fl/live still passes (no WebCrypto).
- C2 EFFECT TEST: with in-process engine, compare one node's update with and without one extra live Medical row. Report ||delta w||_2 and ||delta w||_inf. Target >= 0.002 [guess]. If below, tune base_rows and live_weight defaults, record before/after, never fake it.

GATE D: D1-D7 and C2 reported with measured numbers; all gates green.
Then STOP and give me the CHECKPOINT V script from the plan with exact commands and URLs for this repo. Do not start Phase E.
```

---

## Prompt CP-v12 — Fix loop

```text
FIX LOOP for phase <X>, checkpoint step(s) <Vn>.

My notes (facts, verbatim):
<what you did, expected, saw, terminal output>

Rules:
1. Reproduce first with an automated test or script. If you cannot, say what you need.
2. State the root cause in two sentences. No symptom patches.
3. Fix only that cause.
4. New test fails before, passes after.
5. If it is a visibility or data leak (weights, node ids, n, file names, categories, vault rows, data_event reaching a role it should not): add a projection or frame-capture test for that case and grep for other code paths that send events without projection.
6. Re-run every gate for the phase; report numbers.
7. Log spec changes in fl/FL_DECISIONS_LOG.md.
8. Give exact manual steps to re-verify.
```

---

## Prompt E — Head "what changed" views

```text
PHASE E - Head console polish. Follow fl/FL_V12_PLAN.md sections 4.6 (items 2 and 3), 5 Phase E. Precondition: Checkpoint V passed (V4-V11, V14-V15). Do not change protocol, projection or coordinator behaviour.

1. Activity feed: timeline and pop-ups for `data_event` -> `weights received` -> `model sent` -> `aggregated`, using existing admin events. Show the trigger ("upload on bank (vault)" or "manual").
2. "What changed" panel after every round: the 6 numbers with previous global, new global, delta with arrow, and the biggest mover highlighted. Per node: contribution = n_i / sum(n) * (w_i - w_prev). Compute in the browser from weights_in and aggregated events. Put the math in a pure function with hand-computed test fixtures.
3. Phone layout: tabs Network, Ledger, Changes, Wire. Touch targets >= 44 px; no hover-only information; honour prefers-reduced-motion; pause animation when the tab is hidden.
4. Copy audit against banned phrases; vault-node banner text present on /vault/learn.

GATE E: unit tests for delta and contribution; phone tab test at 390 px; reduced-motion test; bundle budget (FL chunks <= 60 KB compressed) reported; all gates green.
"You test": run a live session with PC 2 and trigger upload, share, revoke; read the changes panel against the ledger numbers by hand for one round.
```

---

## Prompt F — Docs, demo script, rehearsal

```text
PHASE F - Docs and rehearsal. Follow fl/FL_V12_PLAN.md sections 6 and 8.

1. Update PROJECT_STATUS.md: page table (remove admin pages, add /fl/head and /vault/learn), admin line in 3.1, node kinds (vault node), FL chapter (live mode, data_event, consent), gaps list, test counts measured NOW. Do not state anything you did not measure.
2. Update README roles table, fl/FL_ARCHITECTURE.md pointers, ADR-013 amendment, fl/FL_DECISIONS_LOG.md (FL-D35 to FL-D41 plus anything new).
3. Rewrite fl/FL_DEMO_SCRIPT.md (<= 5 minutes): head PC narrative, PC 2 upload -> weights move, share -> weights move, phone receipt-only, the "what changed" table, ledger verify and tamper detection, and the honest lines from plan section 2. Add fallback lines: node drops, tunnel URL changes, one-laptop mode (simulated nodes plus one browser vault node).
4. Banned-phrase and claims audit over FL screens, README and the script. Report each hit and fix.
5. Screenshots into docs/screenshots/ only if you can capture them; otherwise list what I must capture.
6. Give me the FINAL REHEARSAL checklist with real commands and URLs.
GATE F: all gates green from a clean clone using README commands only; report the command sequence.
```

---

## Prompt R-v12 — Independent review (after Phases B, D, F; separate session)

```text
You are a skeptical reviewer, not the author. Read AGENT.md, PROJECT_STATUS.md, fl/FL_ARCHITECTURE.md, fl/FL_V12_PLAN.md. Review the repository for phase <X>. Do not modify code.

Report:
1. SPEC COMPLIANCE per numbered requirement: met / partial / missing, with file and line.
2. VISIBILITY: trace every WebSocket send. Show the projection each goes through. Try to make node or public channels receive weights, node ids, n, data_event, triggers or ledger data. Check the vault-node DOM and every frame it sends for file names, categories, sizes, weights.
3. VAULT ROWS: can any user read another user's rows? Does the endpoint work without consent? Are rows logged anywhere (server logs, audit, KV, events)? Are they sent back to the server?
4. CONSENT AND AUDIT: are consent and leave rows written, and does the chain verify?
5. LIVE MODE ABUSE: can event spam start round storms, bypass rate limits, or bypass strict quorum and bounds?
6. ADMIN REMOVAL: any leftover route, link, test or doc that still points to the removed pages; any API endpoint accidentally removed.
7. CLAIMS: any string that says or implies the model learns real risk from files, or that nodes "cannot see" weights without the honest caveat.
8. PHONE AND WEIGHT: bundle impact, main-thread work, token expiry handling, behaviour on reload.
9. TOP 5 DEMO RISKS ranked with one mitigation each.
Be specific and blunt. If something looks fine, say what you checked. Do not praise.
```
