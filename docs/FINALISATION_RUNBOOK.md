# Account and automatic FL runbook

Verified locally on 11 December 2026. This document covers the requested account,
mail and automatic participation changes. It does not claim production deployment.

## Start

From the repository root on Windows:

```powershell
./scripts/run_demo.ps1
```

The launcher builds stale frontend output, starts MailHog if local SMTP is selected,
and serves the SPA and API at `http://localhost:8000`. Inbox:
`http://127.0.0.1:8025`. MailHog SMTP listens on `127.0.0.1:1025`.
Its official v1.0.1 Windows executable downloads once to ignored `.tools/mailhog/`.
Both MailHog ports are loopback-only. Docker alternative:

```powershell
docker compose -f infra/docker-compose.yml --profile mail up -d mailhog
```

Docker must be running for that alternative. Native MailHog was used for local
verification because the Docker daemon was unavailable. MailHog captures local
test emails; it does not deliver them to Gmail or other external inboxes.

SMTP configuration: `VAULT_MAIL_BACKEND=smtp` (default), `VAULT_SMTP_HOST`,
`VAULT_SMTP_PORT`, `VAULT_MAIL_FROM`, `VAULT_SMTP_STARTTLS`,
`VAULT_SMTP_USERNAME`, `VAULT_SMTP_PASSWORD`. Production SMTP must be supplied by
the operator. `VAULT_MAIL_BACKEND=memory` is an explicit automated-test adapter,
not a delivery fallback. Verification and reset endpoints never return `dev_otp`.

Head role defaults to the email `head@vault.local` through the launcher. Register
that account through normal signup; there is no preset password. Override
`VAULT_ADMIN_EMAILS` before starting to choose another Head email. Other accounts
are standard users. Existing account role assignment is separate from signup.

Use Node 22.12+ (Node 26 used locally) and Python 3.11+. Install frontend dependencies
with `cd frontend; npm ci`; Python dependencies are in `backend/requirements.txt`
and `fl/requirements.txt`. The launcher prefers the root `.venv`, then
`backend/venv`, then the system Python. It does not install Python/npm dependencies.

## Signup, QR and recovery

1. Create the account and open its verification email in MailHog.
2. Complete the existing vault setup and save the one-time Recovery Key.
3. At authenticator setup, scan the locally rendered SVG QR or enter its manual
   setup secret. Verify a six-digit TOTP. No external QR service receives the URI.
4. Save all ten backup codes. New codes have 128 bits of random entropy each.
   Each works once for MFA sign-in or login-password recovery. Existing shorter
   codes remain compatible.
5. Forgotten login password: **Forgot login password?** → request emailed OTP →
   enter OTP, one unused backup/recovery code for an MFA-enabled account, and a
   new password. A backup code alone cannot reset the account. The vault Recovery
   Key is a different secret and is not used in this form.
6. Signed-in changes: **Settings → Change login password**. Enter current password,
   new password and confirmation. Success signs out the user. Sign in again using
   the new password and MFA; the existing vault passphrase still unlocks the files.

Both password-reset and signed-in password changes invalidate existing access
tokens, refresh tokens and pending MFA login sessions using an account session
version. OTPs expire and reset attempts are limited. Backup-code use is atomic in
both memory and SQL store adapters; concurrent attempts cannot reuse the same code.

## Automatic FL participation

Head: **FL Nodes → Live → Create session**. Standard user: **Learn → I agree —
start learning automatically**. Learn is also linked from Settings for mobile users.

Consent automatically obtains a one-use, two-minute account/session/profile-bound
participant ticket. The browser opens the node WebSocket, receives the current
global model, trains locally and sends its update. Head receives and validates the
update, records its receipt in the transfer ledger and aggregates accepted updates.
The participant sees hashes, byte counts and verification receipts; Head sees model
values and controls. There is no additional join-code or Start step for a vault user.

When no live session exists, Learn shows a waiting message and retries every five
seconds. Occupied slots also wait; four teaching profiles are available. A live
session allows one participant so the first consent can start training. One
participant does not demonstrate multi-party averaging. Multiple connected devices
contribute sample-count-weighted updates through the existing FedAvg implementation.

The first round starts on joining. Successful upload, sharing, revocation,
reclassification and deletion events notify the live node and request further rounds.
Events are debounced and rounds are spaced by the configured minimum interval;
there is no constant background weight-generation loop without activity. The browser
uses its own metadata feature rows plus synthetic profile base rows and the existing
linear-risk teaching target. File contents and file names are not training inputs.
Synthetic evaluation and baseline scores are not real-world accuracy evidence.

Consent expires after two hours. Keep the tab open and the vault unlocked. A reload
locks the vault; sign-in/unlock resumes unexpired consent. Withdrawal immediately
stops the browser node and removes its server connection; further participation
requires fresh consent. Withdrawal stops future updates and does not undo previous
aggregations or erase their ledger history. Head uses **Stop and save model** to
finish a live session. Its signed JSON artifact retains contributor provenance even
if participants disconnected before saving. Configure a stable `FL_ARTIFACT_KEY`
when artifacts must remain verifiable after process restart.

Head and node sockets use same-origin `/api/v1/fl/ws/...`. Vite forwards WebSocket
upgrades as well as HTTP requests. Head uses heartbeat and replay on reconnection.
Head controls and raw transfer logs require the admin role and completed MFA;
standard users participate through Learn. Public Node/Audience routes remain teaching
demo entry points using their existing join/audience links.

## Hosting and scope

Vercel is not required for the local demonstration. With `run_demo.ps1` serving the
production build and API together, a Cloudflare tunnel can forward port 8000:

```powershell
cloudflared tunnel --url http://localhost:8000
```

Use the resulting HTTPS origin for both Head and user devices. A public HTTPS origin
is needed for browser secure-context APIs outside localhost. Do not tunnel the
MailHog inbox. The computer and backend must remain running. A tunnel was not tested
in this verification. Native Cloudflare tooling was not installed on this computer.
Vercel frontend-only hosting does not host this Python WebSocket coordinator; it
would still need an independently reachable backend and matching proxy/cookie setup.

The default local demo uses memory stores: restarting loses accounts/files/session
state. Durable deployment, operational SMTP, physical-phone authenticator scanning,
and live Postgres/Supabase deployment were not validated here. The SQL backup-code
adapter was checked through its SQLite contract test. The separate Application
Consent integrations screen still has planned content; this task does not implement
external organisation integrations or claim the entire project is production-ready.

## Verification

- Backend + FL: **249 passing tests**, including recovery replay prevention,
  concurrent backup-code consumption, token invalidation, automatic participant
  tickets, standard-user isolation, empty-session rejection and saved provenance.
- Frontend: **149 passing tests**, covering account UI, QR rendering, consent-driven
  participation, real training/receipt handling and weight-display restrictions.
- Head's transfer table refreshes during live rounds. Exact hashed body bytes travel
  beside entries so Python/JavaScript float formatting cannot cause false failures.
  Both browser and CLI reject modified fields/bytes; browser verification also checks
  the fetched ledger head. Downloaded ledgers retain those exact bodies.
- TypeScript production build, ESLint and Ruff pass. Build retains existing chunk-size
  warnings. jsdom cannot render the decorative WebGL background; browser checks use
  actual Chromium instead. Tests also report a Starlette test-client deprecation and
  ephemeral artifact-key warning in the isolated test environment.
- Semgrep Python/TypeScript scan: zero findings and zero errors; some rules reported
  taint-analysis fixpoint warnings, so this is not proof that every analysis completed.
- `pip-audit` and `npm audit`: zero reported vulnerabilities after dependency updates.
  Runtime routing, build/test tooling and Starlette updates were rechecked by suites.
- Real local browser: signup email received over SMTP; TOTP enrollment accepted;
  SVG QR independently decoded from a screenshot and matched to its manual setup
  secret; ten backup codes issued; email-OTP + backup-code password reset followed
  by successful login/unlock; visible signed-in password change signs out and its
  new password authenticates.
- Real local browser FL: consent alone sends an accepted update; actual upload
  triggers another update; withdrawal prevents an additional upload from sending
  weights; Head saves the session. Waiting-before-Head and ledger verification are
  additionally checked against the final dependency versions.

The final two-round, single-user live smoke recorded four transfer-ledger entries,
one upload event, MAE **6.993748 points**, R² **0.592561**, and high-risk accuracy
**0.84** on the synthetic bank-profile evaluation set. This is a short functional
smoke result, not a multi-party benchmark or a replacement for the separate full
synthetic experiment's metrics.

Local raw verification logs and disposable browser harnesses are under the sibling
`../browser_checks/` directory. They are verification artifacts, not application code.
