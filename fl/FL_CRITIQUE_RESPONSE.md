# Disposition of the Review Findings

**Place in repo:** `fl/FL_CRITIQUE_RESPONSE.md` · **Applies to:** `FL_ARCHITECTURE.md` v1.1, `FL_PHASES.md` v1.1, `FL_AGENT_PROMPTS.md` v1.1
**Source:** second-agent review plus the owner's requirement that **only the head PC sees weights in and out**.

Status: **Accepted** (fixed as proposed) · **Modified** (fixed differently, reason given) · **Noted** (not fixed, reason given).
I could not run the reviewer's `fl/mini` prototype or see their repo. Their measured numbers below are **their reports**, not my verification.

## A. Blocking findings

| # | Finding | Status | Where fixed |
|---|---|---|---|
| 1 | `FL_ARCHITECTURE.md` missing from the folder, so most prompts cannot run | **Accepted.** Re-issued as v1.1. Phase 0 now checks all four FL docs are present | Phases §2 item 8 |
| 2 | Three incompatible plans (Flower + Docker + scikit-learn vs custom protocol) | **Accepted** | Architecture §19; Phase 0 item 7 |
| 3 | "Consented sample data" vs synthetic-only | **Accepted** | §19 |
| 4 | "gradients", "weight deltas", joblib / decision tree in ARCH §6.6/§12 | **Accepted** | §19; banned phrases in §1.4 |
| 5 | Docs say `CONTEXT/` but sit in `fl/`; dangling links | **Accepted.** All paths are now `fl/`; files created later are labelled "created in Phase N"; Phase 0 runs a link check | Header of each doc; Phase 0 item 8 |
| 6 | Spectator/phone sees every device's weights; leaked link exposes the run | **Accepted, and it was my defect.** v1.0 sent every event to every viewer | FL-D13/D14; §3.3, §10 |

## B. Other loopholes

| # | Finding | Status | Where fixed / reason |
|---|---|---|---|
| 7 | Artifact `sha256` is inside the object it hashes; edit, recompute, deploy | **Accepted** | FL-D16, §6.6: `content_sha256` **and** HMAC with a server key; a valid content hash alone is rejected |
| 8 | Schema checks do not stop poisoning (×100, sign flip) | **Accepted, with a limit** | §7.2 item 6 delta bound; `--rogue poison` demo. **Noted:** in-bound poisoning is still possible; trimmed-mean needs ≥ 5 nodes and is out of scope (§7.3) |
| 9 | No replay guard on (node, round) | **Accepted** | §7.2 items 4–5; identity comes from the socket, not a frame field |
| 10 | Timeout partial aggregation lets a node bias the result by dropping out | **Modified.** `strict` quorum is default (round skipped if a connected node times out); `lenient` is opt-in with a warning | §8.2, §8.4 |
| 11 | SecAgg keys relayed by the coordinator are unauthenticated | **Noted, not fixed.** Authenticating keys needs node identity keys, which is beyond a teaching simulation. Documented in the UI and §15. Also, SecAgg now removes per-node weights from the admin view, which §15 states | §15 |
| 12 | Join code in URL/QR contradicts "never in a URL" | **Modified.** Secrets live **only in the URL fragment** (never sent to the server, never in logs or `Referer`), scrubbed on load, sent in the first WS message. QR only on the admin console. A fragment still sits in history until scrubbed | FL-D9, §8.3 |
| 13 | Shared reducer between `/fl/live` and `/admin/fl` can leak message bodies on a UI bug | **Accepted, plus the real fix:** the server projects per role; the frontend has separate state modules that cannot hold weights | FL-D13, §4, §10.1; tests §18 |
| 14 | No FL audit events; KV-only with 7-day TTL | **Modified.** Ledger is hash-chained, TTL 30 days, head anchored in the existing audit chain, exportable and verifiable offline. **Noted:** until Postgres/Redis replace the in-memory store, data lives only as long as the process; the download is the durable copy | FL-D15, §8.5 |
| 15 | Age feature clipped at 1.0, rule clips at 1.5; model cannot copy the rule on old files (reviewer measured a gap above 1 point) | **Accepted.** I did not run the measurement. By inspection, rows with `age_raw > 1` carry up to ~5 × `m_age` points of unlearnable error. Feature cap is now 1.5; Gate G1 item (e) tests it | §5.1; Phases §3 gate 5 |
| 16 | 0.6/0.4 blend can score worse than rule-only; T7.7 tests only the formula | **Accepted** | §16 deploy gate; §19 |
| 17 | "Identical hash on two runs" is machine-dependent (BLAS order) | **Accepted.** Hashes use weights rounded to 10 decimals; only same-machine runs must match exactly; cross-machine uses tolerance | §5.2, §6.6 |
| 18 | `n` leaks dataset size; weight trajectories allow inference | **Accepted.** `n`, weights and trajectories are admin-only. **Noted:** the admin is trusted, so this risk remains for the admin | §3.3, §7.3 |

## C. The owner's new requirement and what I deliberately did **not** do

| Requirement | Implementation |
|---|---|
| Head PC sees weights **incoming** and **outgoing** | Admin channel: `weights_in` and `weights_out` events, pop-ups, ledger table, topology with two-way packets |
| Child nodes do not see weights going | Nodes never receive another node's data. Their screens and terminals show **receipts**, not numbers |
| Nodes know weights, and only weights, were transferred | `receipt` with hash, byte size, `n_floats = 6`, `payload_class = "model_parameters"`, and checks; the node verifies hashes itself |
| Pop-up | Admin toasts (in/out/aggregate) with a detail drawer; node receipt toasts |
| Phone/other PCs must not show the weights | Public and node channels never carry them; verified by projection property tests and Checkpoint A steps A7–A10 |

**Not possible, so not promised:** hiding the *global model* from a child node's device. The node must hold those numbers to train. v1.1 hides them from the node's **screen** and from every other device, and says so in the UI (§1.4). A person with developer tools on that device can still read what it received.

**Rejected:** a separate `fl_transfer_log` database table (reviewer's suggestion). It breaks the no-new-tables rule (FL-D7). The KV hash chain plus audit anchor gives tamper evidence for the same purpose.
