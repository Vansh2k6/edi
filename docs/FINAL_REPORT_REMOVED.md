# Removed file: `docs/FINAL_REPORT.md`

**Date:** 11 December 2026
**Why:** the report describes features and test results that the code does not contain.
**Removed from:** working tree only. It still exists in git history at commit `41b1947`.
**Restore it with:** `git checkout 41b1947 -- docs/FINAL_REPORT.md`

This note records what the report claimed and what the project actually does.
All checks below were run on this machine on 11 December 2026.

## 1. Pages the report shows as finished

The report says the project is "Completed and demonstrated". It lists screenshots of a
share page, a consent inbox, a risk page, an audit page and an admin FL lab (Appendix A).

The running app shows one heading on each of these pages. I opened them in a browser and
read the page content:

| Page | What the app shows |
|---|---|
| `/sharing` | `Sharing — Phase 4` |
| `/consent` | `Consent — Phase 8` |
| `/risk` | `Risk — Phase 6` |
| `/audit` | `Audit — Phase 5` |
| `/alerts` | `Alerts — Phase 5` |
| `/settings` | `Settings` |
| `/admin` | `Admin Overview` |
| `/admin/users` | `Admin Users` |
| `/admin/fl` | `Federated Learning` |
| `/admin/audit` | `Admin Audit` |

Each of these routes uses the `Placeholder` component in `frontend/src/App.tsx`, which
prints one `<h1>` and nothing else.

## 2. Backend features the report says passed

`backend/app/api/v1/__init__.py` registers two routers only: `auth` and `vault`.
`backend/app/services/` and `backend/app/workers/` hold an empty `__init__.py`.
There is no share table, no consent grant, no audit table and no alert table.

So these rows in the report's test table cannot be true:

- "Share link — recipient decrypts in browser — Pass"
- "Share revocation — immediate 404 on revoked link — Pass"
- "Consent revocation — 403 on next API call — Pass"
- "Audit tamper — verifier reported the edited row — Pass"
- "Erase an account and scan storage — no residual rows — Pass" (SEC-14)
- "100 concurrent audit writes — contiguous chain" (SEC-06)
- "Edit one audit row — verifier reports the exact sequence" (SEC-05)

## 3. Federated learning numbers do not reproduce

The report gives these results: local-only MAE 1.223, federated MAE 0.889, ceiling 0.854,
R² 0.9929, high-risk accuracy 0.9827, 1,500 synthetic rows (500 per node).

The shipped simulation, run with the documented settings, gives different numbers:

```bash
backend/venv/Scripts/python.exe -m privacyfl.sim \
  --profiles bank,hospital,mobile --rounds 15 --seed 42 --json out/run1.json
```

| Measure | Report | Measured |
|---|---|---|
| Federated MAE | 0.889 | 5.9432 |
| Local-only MAE | 1.223 | 7.5230 |
| Closed-form ceiling | 0.854 | 5.2635 |
| R² | 0.9929 | 0.7503 |
| High-risk accuracy | 0.9827 | 0.8333 |
| Rows per node | 500 | bank 480/120, hospital 320/80, mobile 640/160 (train/val) |
| FL tests | 24 | 86 |

The report also says "all tests passed at the final run". Gate G1.4 did not pass: the
federated MAE rose from round 10 to round 11 (+9.75%) and from round 5 to round 6 (+7.25%),
against a limit of +5%. This is recorded in `fl/FL_DECISIONS_LOG.md`.

## 4. What is true in the report

The client-side encryption part is real and works. I completed the full sign-up ceremony
in a browser on this machine: account, OTP, passphrase, real Recovery Key, TOTP code,
backup codes, then the vault dashboard. The server logged these calls:
`register`, `verify-otp`, `register-kek`, `register-recovery`, `recovery/confirm`,
`mfa/enroll`, `mfa/verify`, `auth/me`, `vault/stats`, `vault/files`.

The dashboard and the Files page render real data. Upload, download and delete exist in
`backend/app/api/v1/vault.py`.

## 5. Why the report was removed instead of corrected

The report is a submission document with fixed wording, tables, signatures and a cost
sheet. Correcting it means rewriting Sections 3.3.3 to 3.3.7, Section 4, Section 5.7 and
Appendix A. That rewrite has not been done. Rewriting it as if the features exist would
repeat the same problem.
