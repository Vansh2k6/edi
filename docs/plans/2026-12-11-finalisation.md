# Requested finalisation: design and implementation plan

Scope authorised in the chat: automatic consent-based FL participation, a scannable TOTP QR, forgotten-login-password recovery using one-time backup codes, signed-in password changes, and MailHog delivery. Preserve existing document edits. Do not deploy or commit without a separate request.

## Design

- Reuse the FastAPI coordinator, TypeScript node and existing metadata feature contract. Only a full-scope Head admin can control a simulation. A live session can accept consenting vault users automatically through an authenticated participant-join endpoint. It issues a short-lived, one-use participant ticket bound to that account, session and selected free profile. The first participant starts a round automatically; later file actions trigger further rounds. Waiting users retry when no Head/slot exists. Withdrawal disconnects the participant and invalidates further joining. Raw model values remain Head-only.
- Enable Head live controls and retain the rounds demo. Give live sessions a minimum of one participant so a first consent actually trains; show the real participant count rather than inventing another device. Multiple joined devices are averaged normally. A session with one participant demonstrates the protocol but is not evidence of multi-party learning.
- Render the existing authenticator URI locally into a React SVG QR using the installed QR library. No remote QR service or HTML injection.
- SMTP is the normal verification/reset-code transport. MailHog captures local email on SMTP 1025 and UI 8025, both bound to loopback. API responses no longer expose OTPs. Tests use an explicit in-memory mail adapter and inspect captured messages.
- Forgotten-password reset requires an emailed OTP plus one unused MFA backup code for MFA-enabled accounts. The vault Recovery Key is never sent to the server. Backup-code consumption must be atomic. Failed recovery is rate/attempt limited. Successful reset invalidates existing access, refresh and pending MFA sessions. Signed-in password changes require the current password and sign the user out afterwards.
- Restore normal Vite WebSocket forwarding, repair stale navigation assertions, update the run instructions and decision/task records for the requested behaviour.

## Execution and checks

- [x] Mail: config, SMTP adapter, in-memory test seam, OTP endpoints, API/UI contracts, MailHog launcher and local delivery integration check.
- [x] Recovery: atomic one-use backup codes in both store adapters, OTP + code reset, session-version invalidation, negative/replay tests and password forms.
- [x] TOTP: SVG QR, manual setup fallback, rendering and URI round-trip check.
- [x] FL backend: participant ticket/consent/withdrawal, admin controls, automatic first round, slot/retry/owner isolation checks.
- [x] FL frontend: consent-to-join provider, automatic retry and withdrawal, Head live controls, receipt/update tests, WS proxy.
- [x] Verify: backend + FL + frontend suites; production build/typecheck/lint; applicable security tools; browser checks for signup/mail/QR/recovery/settings/FL live transfer and withdrawal.
- [x] Update evidence and run instructions. State any remaining gaps without claiming the entire project is complete.

Browser verification also found and fixed stale Head transfer tables and false
chain failures caused by Python/JavaScript float spelling. The transfer response
and download retain exact canonical bodies; both verifiers check fields and bytes.
Run details and limitations: [finalisation runbook](../FINALISATION_RUNBOOK.md).
