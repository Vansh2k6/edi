# Plan tweak — evidence is visible on the head PC only

Problem: the current plan sends per-device updates to every viewer, including
the phone. If your PC is the head machine, only your PC should see "weights
received from hospital-1". A node should see only that its own update was
accepted. Everyone else sees round-level aggregates.

This document is the delta to `FL_PHASES.md` and `FL_AGENT_PROMPTS.md`.
Do this before the Lab page (Phase 2). It is a server contract, not a UI filter.

---

## 1. Roles and channels

| Role | Who | Connection | Sees |
|---|---|---|---|
| `admin` | head PC, `role=admin` JWT | `/ws/view` with the **admin access token in the first message** | per-device `update_received` (w, n, bytes, sha256), receipts, FedAvg check, full evidence log |
| `node` | phone / PC node | `/ws/node` with join code in the first message | `round_start` (global model), its **own** `receipt` only |
| `public` | `/fl/live` spectator, optional | `/ws/view` with a **one-time ticket** in the first message | `round_done` (round, model_sha256, nodes, mae) and the final artifact summary |

Rules:
- No token, code or ticket in a URL, path, query string or QR payload.
  The join link opens a page that asks for the code; the QR encodes the page URL
  only.
- The admin stream uses the normal admin JWT. The existing `require_admin`
  dependency applies to the WS handshake too.
- A spectator ticket is minted by `POST /fl/sessions/{id}/view-ticket`
  (admin only), single use, TTL 10 min, and carries only `session_id` + scope.

## 2. Server-side projection (single source of truth)

One event bus, two payload shapes. The coordinator emits internal events; a
projection function decides the shape per role:

```
admin  -> {type:"update_received", round, node_id, profile, w, b, n, bytes, sha256, received_at}
node   -> {type:"receipt", round, received:true, sha256}          # own update only
public -> {type:"round_done", round, model_sha256, nodes, mae, bytes_total}
```

The prototype in `fl/mini/mini_fl.py::project` is the reference implementation
(and its tests: admin sees weights, node and public see `None`).

The viewer stream must never carry `w`/`n` for a single node unless the socket
authenticated as `admin`. Test this on the wire, not in React.

## 3. The verifier moves

If updates are admin-only, a public browser cannot recompute FedAvg.
- Coordinator computes `fedavg_check` per round and sends it **to the admin
  stream only**: `{round, expected_sha256, computed_sha256, match}`.
- The public stream receives `model_sha256` and `mae`. Anyone can confirm the
  published global model matches the hash; nobody can derive another device's
  update from it.
- Admin UI panel "FedAvg verifier" keeps the independent recomputation. It runs
  on the head PC only.

## 4. Admin evidence log ("weights received")

A per-session, append-only log on the server, not in the browser:

```
fl_transfer_log[session_id] = [
  {seq, received_at, direction:"in", node_id, profile, round,
   bytes, sha256, schema_ok:true, norm: 0.42, accepted:true},
  ...
]
```

- Only `GET /fl/sessions/{id}/logs` returns it, admin only (already in §18.7).
- Each entry hashes the previous entry's hash (`prev_hash`), so an edited log is
  detectable. This is cheap and closes the "demo log is fake" objection.
- The UI shows it as "Weights received — head console", with device, round,
  size, hash, acceptance. That is the simulation you asked for.
- Do not write weights to this log; hashes and sizes are enough for the display.
  If you want the numbers on screen, store them in the session artifact and
  mark the panel admin-only. `w` in a log is a second copy of the leak.

## 5. Node receipt (what the phone sees)

The phone shows:
- "Your update was received" + round + the sha256 of **its own** frame.
- Its own row count and last sent frame (already planned).
- No other device, no global update list, no verifier.

The receipt is safe: the node already knows what it sent. It confirms receipt
without telling the node anything about other devices. The server must derive
the receipt from the frame it actually received, not from a client echo.

## 6. Endpoint changes

| Endpoint | Change |
|---|---|
| `WS /ws/view` | First message `{type:"auth", token}`. Token is an admin JWT **or** a view ticket. Project payload by role. Reject a node JWT here with 403. |
| `POST /fl/sessions/{id}/view-ticket` | new, admin only, single use, 10 min TTL |
| `GET /fl/sessions/{id}/logs` | admin only; returns the hash-chained evidence log |
| `GET /fl/sessions/{id}` | admin: full detail. Public: separate `GET /fl/sessions/{id}/summary` with aggregates only. |
| `GET /fl/nodes` | admin only, unchanged; node list includes device kind but no weights |

## 7. Test matrix (acceptance)

1. Admin socket receives exactly N `update_received` events per round, one per node.
2. Node socket receives no `update_received` for any node, including itself
   (it gets `receipt`).
3. Public socket payload for a full session contains no `w`, no `node_id`, no `n`.
4. A non-admin JWT on `/ws/view` gets 403 and zero events.
5. A reused/expired view ticket gets 403.
6. No code, token or ticket appears in any URL, log line, or QR payload.
7. Editing one `fl_transfer_log` entry makes the chain check fail at that seq.
8. `GET /fl/sessions/{id}/logs` as a normal user → 403 (route-loop test from T1.8).
9. Public `round_done.model_sha256` equals the hash of the artifact the admin sees.
10. The admin panel shows the received weight vector; the node page DOM contains
    only its own sha256.

The prototype covers the projection logic (tests 1–3 in miniature). The rest
belongs to Phase 2 gates.

## 8. Exact edits to the existing docs

`FL_PHASES.md`
- **A5** — phone opens the spectator link: keep, but the page shows *only* the
  round strip, node count, global hash and MAE. Change the expected result to
  "same aggregates appear live; no per-device weights".
- **A6** — change "update (6 numbers + n) in" to "admin console shows
  `update_received` per device; other clients do not".
- **A7** — FedAvg verifier: "on the admin console only".
- **A8** — `bank.log` / `hospital.log`: keep; they are local node logs.
- **A13** — abort: spectators get `session_aborted` with no weights.

`FL_AGENT_PROMPTS.md`
- **Prompt 2, item 5 (events.py)** — add: "the event bus has two projections;
  `update` payloads are admin-only; a non-admin viewer gets `round_done` only."
- **Prompt 2, item 7 (endpoints)** — replace "view token" with "admin JWT or
  single-use view ticket as the first WS message; never in the URL".
- **Prompt 2 (FRONTEND LabPage)** — "FEDAVG VERIFIER" becomes "admin-only";
  the spectator page must not import the verifier or the update reducer.
- **Prompt 3** — the topology animation and weight bars are admin-only; the
  spectator keeps the three curves and the round strip.
- **Prompt 4** — the node page never renders a node list. Remove "node list"
  from `/fl/node` if present.

## 9. Order of work

1. Write `FL_ARCHITECTURE.md` with this role/projection model and the receipt.
2. Implement the coordinator + projection + evidence log (Phase 2 backend).
3. Gate G2 adds tests 1–5 and 8–9 above.
4. Only then build the Lab page, then the polished dashboard.
5. Phase 3 copy: "Only the head console sees what each device sent."

## 10. Why this matters (one paragraph for the demo)

The property you are demonstrating is "the data stays on the device". A phone
that displays every device's weight vector undermines that in front of the
audience. Restricting the evidence to the head console is also the realistic
model: a coordinator is trusted, participants are not. Say that in one line on
the admin screen, and the demo becomes stronger, not weaker.
