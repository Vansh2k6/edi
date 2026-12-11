# Demo script — 5 minutes, spoken

Banner on every screen: **Simulated — separate devices on synthetic data.**

## (a) What this is and is not — 30 s

"This is a teaching simulation of federated learning. Four fake data
profiles (a bank, a hospital, a government office, a phone) each train a
small model on their own synthetic rows. Only the six model numbers
travel. The rows never leave the device.

What this proves: the plumbing — who may see what, receipts, the
tamper-evident ledger, and that the averaged model beats local-only
training on synthetic data.

What this does not prove: anything about real data, real privacy, or
production systems. 'Hidden' here means: the node and audience screens
never display weight numbers. It does not mean the server cannot read
the numbers — the admin console on this PC shows every number, by
design."

## (b) Create the session, nodes join — 60 s

1. On the head PC sign in with the **Head PC Admin** credential (`head@vault.local` or promoted via `make_admin`) and open **FL Nodes** (`/fl/head`). Standard vault user credentials do not see the simulation or FL logs buttons.
2. Create a session (defaults: 15 rounds). Copy the join link.
3. Add node `bank`, node `hospital` (in-process). Open the join link on
   PC B (or phone) and pick a free profile.
4. "Watch the join panel. Each device gets its own receipts."

Fallback F2 (second device cannot join): "The tunnel or code expired.
We continue with the simulated nodes on this laptop — same protocol,
same checks."

## (c) Run it — 120 s

1. Press Start. Point at the pop-ups: "Weights received" (in),
   "Global model sent" (out), "Aggregated" — every transfer, both ways.
2. Open **FL Logs** (`/fl/logs` or the Ledger tab): every entry, direction, weights received/sent, hash, checks. Click "Verify chain".
3. Switch to a node screen: "Receipts only. Six numbers received,
   N bytes, hash verified. No weight numbers on this screen — and the
   server never sends another device's numbers to this device. The
   device still holds the global weights in memory to train; honesty
   matters."
4. Audience screen (`/fl/live`): "Round, model hash, node count,
   global scores. Nothing else."

Fallback F12 (phone/browser node fails): "We show the Python terminal
node instead — same messages, same receipt lines."

## (d) Three curves — 45 s

"Federated (lime) against local-only mean, centralised, and the
closed-form ceiling. The federated line passes the local-only line and
approaches the ceiling. This is the learning claim, on synthetic data."

## (e) Rogue demos — 30 s

1. Add a simulated node in rogue mode `rows`. Start a round: it sends
   record-shaped rows instead of six numbers. Watch: schema violation,
   exclusion, no crash.
2. Rogue `poison`: honest numbers times 100. Watch: out-of-bounds
   rejection, not aggregated.

## (f) Ledger download and tamper — 15 s

"Download the ledger. Edit one number in the file. Run
`python -m privacyfl.ledger verify FILE`. It reports the first broken
entry. That is the tamper evidence."

Fallback F13 (verify tool unavailable): "The browser 'Verify chain'
button does the same check on screen."

## (g) Vault on the phone — 30 s

1. On the phone: register, unlock, upload a file from `demo-files/`.
   Each file says SYNTHETIC SPECIMEN on it.
2. "The browser classified it before encryption. The server stored
   ciphertext plus the category. Share it with the second account and
   watch the transfer ledger."

Fallback F6 (phone cannot reach the server): "We do the same steps on
PC B in a second browser — separate account, same server."

## Close — 15 s

"Masked-update mode (secure aggregation, teaching simulation) exists: per-node numbers
never reach this screen, only masked sums. Its limits are printed on
the privacy panel. Thank you — questions."
