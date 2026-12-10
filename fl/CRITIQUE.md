# Hard critique — FL integration docs

Reviewed: `fl/FL_PHASES.md`, `fl/FL_AGENT_PROMPTS.md`, plus `PROJECT_HANDBOOK.md §18`,
`CONTEXT/ARCHITECTURE (1).md §6.6, §12`, `CONTEXT/DECISION.md ADR-013/014`,
`CONTEXT/PRD (2).md §5.6`, `CONTEXT/TASKS.md` Phase 7.
Prototype: `fl/mini/` (24 tests, all passing; numbers in §8).

---

## 1. The four questions, answered plainly

**Are we working with an extension?**
No. There is no browser extension and no native app. The product is a web app:
React frontend + FastAPI backend. "On the phone" means the same site opened in a
mobile browser. The FL node on the phone is a web page at `/fl/node`, not an app.

**What are the services doing?**
- **Backend (FastAPI, `backend/app`)** — auth, vault, shares, risk, audit, and (planned) the FL coordinator and FL endpoints. It holds no plaintext files.
- **Store layer** — in-memory today (`store/memory.py`), with a Supabase/Postgres implementation behind the same protocols (`store/supabase/`). Selected by `VAULT_DB_BACKEND`.
- **Blob store** — in-memory today; MinIO in the planned Compose stack.
- **KV** — Redis-like TTL store in memory today (`store/kv_defaults.py`); holds sessions, OTPs, rate limits, and would hold FL sessions/artifacts.
- **Crypto** — runs in the browser (`frontend/src/crypto`): Argon2id, AES-256-GCM, HKDF, SHA-256, base58. The backend never derives a key.
- **Planned only (not running):** Postgres, Redis, MinIO, Vault, Nginx, Celery, ClamAV, Docker FL nodes. `infra/docker-compose.yml` exists but the running app is the single-process dev setup.

**What does the dashboard do?**
Two dashboards.
- **User `/dashboard` + `/vault`** — risk gauge, recent files, category tabs, alerts. It shows the user their own data only.
- **Admin `/admin/*`** — users, alerts, audit chain, and `/admin/fl` (planned): start a session, watch rounds, see per-node metrics and the "model updates only" evidence, deploy a model.

**What exactly will the FL model do?**
A linear regression (`w[5]`, `b`) that predicts the rule score / 100 from five
normalized features (category sensitivity, share count, age ratio, mismatch flag,
long-expiry flag). Nodes train locally; the coordinator averages the parameters
(sample-weighted FedAvg). After deploy, `risk = 0.6 × rule + 0.4 × ML`.
It learns to *imitate the rule engine*, because the labels are the rule score
plus noise. The demo proves the federated mechanism and the "only parameters
cross" property, not better detection. Say that out loud.

---

## 2. Blocking gaps (fix before any code)

**B1. The authoritative spec does not exist.** Both FL docs say
`CONTEXT/FL_ARCHITECTURE.md` is authoritative and "supersedes handbook §18".
It is not in the repo. Every phase prompt (1–6) cites its sections (§4 package
layout, §5 generator numbers, §7 protocol, §8 session, §10 UI, §14 API, §15
SecAgg). None of those numbers exist. Eight of nine prompts cannot be run
without inventing the spec, and an agent will invent it differently each time.
This is the single biggest loophole.

**B2. Three incompatible FL plans are in the repo.**

| Source | Stack | Topology |
|---|---|---|
| `PROJECT_HANDBOOK §18` | Flower, scikit-learn, Docker | 3 containers + Celery |
| `TASKS.md T7.3` | Flower, 3 node containers | Docker internal network |
| `FL_AGENT_PROMPTS` | "No Flower, no Docker, no Celery", numpy + websockets only | in-process + WebSocket |

They cannot all be true. The prompts are stricter and newer; adopt them and
rewrite handbook §18 and T7.1–T7.8 to match, or the agent will follow the
handbook and violate the prompt.

**B3. Data-source contradiction.** PRD §5.4 says nodes get "consented sample
data"; `ARCHITECTURE §12` repeats "a disjoint partition of consented sample
data"; ADR-013 says synthetic only; the prompts say synthetic only. One of these
must be deleted. Under DPDP wording, "consented sample data" is a much stronger
claim than the build supports.

**B4. Mechanics wording.** `ARCHITECTURE §12` says "weight deltas",
"gradients in transit", and `joblib`; §12 also allows a decision tree.
ADR-013 says parameters, ADR-014 forbids joblib and trees. The prompt bans the
word "gradients" in user text. Keep ADR-013/014 and rewrite §12 — otherwise the
demo shown to an evaluator contradicts the document the same evaluator can read.

**B5. File placement is wrong in both docs.** They say "place in `CONTEXT/`"
but they live in `fl/`. `FL_PHASES` links to `CONTEXT/FL_DEMO_SCRIPT.md`,
`CONTEXT/FL_DECISIONS_LOG.md`, and `FL_ARCHITECTURE.md` (no path). Half the
"Definition of Done" points at files nobody created.

---

## 3. The loophole you saw: evidence is broadcast to every device

This is a real defect in the current plan, not a display bug.

- `FL_PHASES.md` step **A5** puts the spectator page on the phone.
- Step **A7** says the *browser* recomputes FedAvg "from received updates".
- Step **A6** logs per round "`update` (6 numbers + `n`) in".
- Prompt 2 says the viewer stream receives updates, and the visitor can
  "recompute in the browser from received updates".

To recompute FedAvg in a spectator's browser, the server must send that browser
**every node's parameters and sample count**. That is:
1. a per-device weight log on the phone (what you saw);
2. a privacy leak: `n` plus a weight trajectory over 15 rounds is enough for
   membership/property inference, even on synthetic data — the pattern is the
   thing you are teaching people to accept;
3. a security leak: a leaked spectator link (URL token, QR screenshot, proxy
   log) gives an outsider the whole run;
4. an inconsistency: the same docs say "never accept secrets in the URL", then
   put the view token in a link and a QR code.

The fix is not cosmetic. Split the data plane (global model to nodes) from the
evidence plane (who may see which update). Concrete changes:
`fl/PLAN_ADMIN_ONLY_EVIDENCE.md`.

Also in this area:
- **The verifier must move.** Once updates are admin-only, a public browser
  cannot recompute the average. The coordinator computes `fedavg_check` and
  sends it to the admin stream; the public stream gets only the published
  global model hash and round metrics.
- **`n` in the clear** should be optional. For a demo it is fine; label it.
- **Device identity:** there is none. Two devices can claim the same profile,
  and "reconnect frees the slot" creates a slot-hijack race. Add a per-session
  device key, sign each update, and reject duplicate `(node, round)`.

---

## 4. Other security and privacy loopholes

1. **Self-referential artifact hash.** `sha256` sits *inside* the JSON it hashes.
   Anyone who can write the bucket edits weights, recomputes the hash, and
   deploy accepts it. Sign with HMAC using a server/Vault key, or store the hash
   in the audit chain and compare at deploy. A bare checksum is integrity against
   corruption, not tampering.
2. **Schema validation does not stop poisoning.** A well-formed update with
   `w × 100` or a flipped sign passes every rule in §7.2. Add a per-update norm
   or delta bound (clip), an outlier check against the round median, and log the
   rejection. Otherwise "rogue node rejected" only rejects the obvious case.
3. **No replay binding.** The `update` frame carries no session nonce beyond
   `session_id`/`round`. Cache `(node_id, round)` server-side and reject
   duplicates; otherwise an old frame can be replayed.
4. **Partial aggregation on timeout is manipulable.** The denominator uses only
   the `n` that arrived. A node that drops out can change the result. Require a
   minimum participation ratio (e.g. ≥ 2/3 of declared nodes) or drop the round.
5. **Secure aggregation is optional and unauthenticated.** Keys are relayed
   through the coordinator. A malicious coordinator can substitute public keys
   and learn updates. Either commit the key transcript in `hello`/`welcome`
   (hash of the full key list) and verify it on each node, or state plainly that
   SecAgg protects against a *passive* coordinator only.
6. **Join code in a URL / QR.** If the join link embeds the code in a path or
   query, it lands in logs, history and screenshots. Use a one-time ticket and
   POST it; keep codes out of URLs (the spec says this, the Phase 3 QR step
   contradicts it).
7. **Client-side projection is not isolation.** If `/fl/live` and `/admin/fl`
   share one reducer and one event stream, a bug in the UI filter exposes
   bodies. Project on the server: two payload shapes, tested.
8. **Browser node vs mobile throttling.** Background tabs throttle timers, so a
   phone that locks its screen misses rounds and triggers `node_timeout`. Wake
   Lock does not prevent timer throttling. Test this on the real phone and show
   a clear "keep this tab open" state; do not promise background training.
9. **No FL audit trail.** Starting a session, deploying a model and rolling back
   are privileged actions. They must emit audit events (`fl.session.started`,
   `fl.model.deployed`, `fl.model.rolled_back`). The plan stores sessions in KV
   only, with a 7-day TTL and no audit.
10. **No per-socket rate limit.** 10 joins/min exists, but a joined node can
    send 2 KB frames forever. Limit frames/second and bytes/session.

---

## 5. Model and measurement problems

1. **It imitates the rule.** Labels are the rule score + noise. Measured on the
   prototype: R² = 0.993, high-risk accuracy = 0.983. That looks strong and
   proves almost nothing about detection. Keep the honest text; never ship a
   chart without "imitates the rule engine".
2. **Feature/label cap mismatch (measured defect).** Features clip
   `age_retention_ratio` at 1.0; the rule clips at 1.5. Files older than
   retention therefore carry rule information the model cannot see. My test
   `test_feature_age_cap_hides_part_of_the_rule` shows a gap > 1 score point on
   old files, which becomes an MAE floor. Fix: use 1.5 in the feature, or add
   an `age_capped` flag. (ADR-014 says "document the mapping" — documentation
   is not a fix.)
3. **The 0.6/0.4 blend can make scores worse.** A noisy imitator pulls the score
   away from the rule. T7.7 tests only the formula. Add a gate: on the held-out
   set, dual-mode MAE must not exceed rule-only MAE; otherwise stay `rule_only`
   and show that. Otherwise the "AI improves risk" story is unsupported.
4. **The 1.15× ceiling gate is easy for this setup.** With linear labels and a
   linear model, passing proves plumbing. The prototype passes it (1.04×). Do
   not present it as evidence of learning quality.
5. **"Identical hash on two runs" is machine-dependent.** BLAS/thread summation
   order can change the last bits. Pin single-threaded accumulation
   (`OMP_NUM_THREADS=1`) or compare with a tolerance on different machines;
   otherwise CI is flaky and the gate gets "fixed" by loosening it.
6. **Golden vectors only work if both sides are regenerated.** Python is the
   source of truth; a changed draw order on the TS side fails at 1e-9. Add a CI
   job that regenerates `golden.json` from Python and runs the TS parity test in
   the same job — not two jobs that can drift.
7. **The "centralised" baseline shares the noise and the features.** It is the
   honest ceiling for *this* model, not a measure of what centralising data
   would buy. Say "closed-form ceiling", not "centralised model".
8. **No dataset hash in the artifact.** Changing the generator silently changes
   what a deployed model was trained on. Add `dataset_sha256` and `session_id`.

---

## 6. Engineering gaps

- **KV-only, 7-day TTL.** A restart loses the session. Fine for a demo; say it,
  and make the final artifact downloadable.
- **Event ring buffer of 500.** A late spectator replays only the last 500
  events. For 15 rounds it is enough; do not claim full history.
- **No back-pressure** on the viewer fan-out. One slow viewer can hold a queue
  per round; cap it and drop with a `lagged` event.
- **No model version pinning in the UI.** The badge says "ML v{n}" but the
  artifact version and the session id must both be shown on the file detail.
- **Not in the plan:** what happens if the admin changes role mid-session; two
  admins at once; deleting a session; exporting evidence. Decide or cut.
- **No IDOR test for `/fl/sessions/{id}/logs`.** `require_admin` is stated, but
  the route loop (T1.8) must include it, or a normal user may read the log.
- **2048-byte cap** will break the moment you add a sixth feature plus metadata.
  Keep it, but derive it from the schema (base + 24 bytes/feature) and test the
  boundary.

---

## 7. What is already good — keep it

Synthetic-only data, no pickle/joblib, allow-list frame validation, no DB route
from nodes, permanent "Simulated" banner, "model updates" wording, the
centralised comparison, golden vectors, and the manual checkpoints (you test on
the real phone). These are the parts that make the demo credible.

---

## 8. Prototype: what I built and what it measured

`fl/mini/mini_fl.py` — deterministic non-IID generator, linear SGD, sample-weighted
FedAvg, local-only and least-squares ceiling, strict frame codec, role projection.
`fl/mini/test_mini_fl.py` — 24 tests. Command: `python -m pytest fl/mini -q`.

Measured, profiles `bank,hospital,mobile`, 500 rows/node, 15 rounds, 8 epochs:

```
round  1 | mae 3.842        local-only MAE : 1.223 pts
round  5 | mae 1.829        federated MAE  : 0.889 pts  (72.7% of local-only)
round 10 | mae 1.038        ceiling MAE    : 0.854 pts  (104.1% of ceiling)
round 15 | mae 0.889        R2 0.9929      high-risk acc 0.9827
update frame: 158 bytes (limit 2048)
admin sees the received weights; node and public see nothing
```

Gate G1 on this toy: (a) same seed → same hash: pass; (b) federated ≤ 0.8 ×
local-only (0.978): pass at 0.889; (c) federated ≤ 1.15 × ceiling (0.982): pass
at 0.889. These are toy numbers on synthetic linear labels; they prove the
mechanics and the codec, not production quality.

Tests include: determinism, weighted FedAvg math, single node, loss decrease,
federated beats local-only, near-ceiling bound, curve stability, oversize frame,
record-shaped payload (`rows`) rejected, NaN/inf/out-of-range/wrong-length
rejected, bad `n` and `round` rejected, unknown type and extra fields rejected,
and role scoping (admin sees weights; node and public never see another node's
update).

---

## 9. Recommended order

1. Write `FL_ARCHITECTURE.md` (or delete the references and make the handbook
   authoritative). Pick one stack. Fix §3–§6 contradictions above.
2. Add the server-side evidence projection and the admin-only stream (§3 and the
   plan tweak file) **before** the Lab page. It is a contract change, not a UI
   filter.
3. Add the poisoning/replay/participation guards and the signed artifact.
4. Build Phase 1 headless against `fl/mini` with a real generator and the fixed
   age cap; run the gates and publish the measured numbers.
5. Then the network, then the UI. Never the UI before the contract.
