# Privacy Vault

Encrypted-client vault: the browser classifies and encrypts files
before upload; the server stores ciphertext, category and hashes only.

## Run the demo

Windows: `scripts/run_demo.ps1` · POSIX: `scripts/run_demo.sh`
(they build the frontend if stale, then serve app + API on one port).

Demo files: `python scripts/make_demo_files.py demo-files`

Windows starts a local MailHog inbox automatically: [open inbox](http://127.0.0.1:8025).
Verification and password-reset codes arrive there. API responses do not contain OTPs.
First run downloads the pinned MailHog executable into ignored `.tools/`.
See [account and automatic FL runbook](docs/FINALISATION_RUNBOOK.md) for setup,
recovery, participation, verification evidence and demo limits.

## Head PC vs. Standard User Credentials

- **Head PC Admin (`role=admin`):** sees **FL Nodes** (`/fl/head`) for simulation controls and **FL Logs** (`/fl/logs`) for weight transfer logs and ledger verification. Configure via `VAULT_ADMIN_EMAILS=head@vault.local`, `python -m scripts.make_admin <email>`, or seed both credentials with `cd backend && ./venv/Scripts/python.exe -m scripts.seed_dev_user`.
- **Standard Vault User (`role=user`):** opens **Learn** (`/vault/learn`) to accept or withdraw FL consent and see their own receipts. Simulation controls and raw weight logs remain Head-only. Settings also links to Learn, Audit and Alerts for mobile navigation.

For automatic participation, Head creates a **Live** session in **FL Nodes**.
The user accepts consent in **Learn**. Their browser joins and trains automatically;
successful file actions trigger later rounds. If Head has not opened a live session,
the user waits and reconnects automatically. No join code is needed for this flow.
Keep the vault unlocked and its browser tab open. Consent lasts two hours.
A single participant demonstrates the protocol; multi-party averaging requires
multiple connected participants. This remains a teaching simulation using synthetic
base rows plus the consenting user's own metadata-derived rows.

## Federated learning simulation

Simulated — separate devices on synthetic data.

A teaching model of federated learning on top of this vault. Four fake
profiles (bank, hospital, gov, mobile) each hold synthetic rows that
never leave their device. Only six model numbers travel per round:
local updates in, the new global model out. A hash-chained ledger
records every transfer; the admin console shows every number; node
screens show receipts only (hashes, byte sizes, checks); the audience
screen shows round summaries only.

Visibility is enforced on the server with allow-list projection
(`project_admin`, `project_node`, `project_public` in
`fl/privacyfl/projection.py`). Optional secure-aggregation mode
(teaching simulation) sends masked fixed-point sums so per-node
numbers never reach the server's events or ledger; its limits are
stated on the privacy panel.

### Commands

```bash
# backend + frontend tests
cd backend && ./venv/Scripts/python.exe -m pytest -q
cd frontend && npx tsc --noEmit && npm test && npm run build

# FL core tests and one-laptop live smoke (3 WebSocket nodes)
cd fl && ../backend/venv/Scripts/python.exe -m pytest -q
./backend/venv/Scripts/python.exe fl/fl_smoke.py

# Python node on a second PC / terminal
python -m privacyfl.node --server ws://HOST:8000 --code CODE --profile mobile
```

### Roles

| Role | Sees |
|---|---|
| Admin (head PC) | All weight numbers in/out, `n`, node ids, raw frames, ledger |
| Node device | Own receipts only; global model held in memory to train but never displayed |
| Audience | Round number, model hash, node count, global scores |

### What this proves / does not prove

Proves: the visibility plumbing, receipt checks, ledger tamper
evidence, and model comparisons on synthetic evaluation data. A live session's
scores depend on its participants and rounds; improvement over a baseline is
not guaranteed for every run.

Does not prove: anything about real data, real people, or production
privacy. "Hidden" means hidden from node and audience screens — the
admin console shows the numbers by design.
