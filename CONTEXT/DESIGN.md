# Design Document - Personal Data Privacy Vault (VIT-IND-05)

> **Role of this document.** This is the visual and interaction design authority for the vault. It complements `PRD (2).md`, `ARCHITECTURE (1).md`, and `DECISION.md` (source-of-truth order per `AGENT.md` §2). It governs look, feel, layout, and UI copy tone. It never overrides the security invariants in `AGENT.md` §3 — where design and an invariant disagree, the invariant wins.

## Project Concept

A personal data privacy vault where users store their most sensitive files — identity documents, financial records, medical reports, location history, communications — **encrypted in the browser** before upload. Client-side envelope encryption: a fresh per-file AES-256-GCM key, keys derived locally via Argon2id, the backend only ever receiving ciphertext, wrapped keys, and metadata. Files are shared through expiring, instantly revocable links whose keys live only in the URL hash fragment. Every file carries a privacy-risk score from a deterministic rule engine, optionally blended with a federated-learning model trained across simulated container-isolated nodes. Every sensitive action lands in a hash-chained, tamper-evident audit log. Compliance baseline: India DPDP Act 2023 (technical controls only, not legal certification).

The defining promise: the backend must never be able to obtain plaintext user files, the vault passphrase, or any key that decrypts them. The UI must make that promise *visible* — encryption state, unlock state, sharing state, consent state, and audit-chain integrity are first-class interface objects, not settings buried in a menu.

## Core Product Feel

Professional, trustworthy, calm, precise. A private bank vault operated through a modern productivity dashboard: quiet confidence, strong hierarchy, fast scanning, and constant unobtrusive security cues. At any moment the user should answer three questions at a glance: **What is encrypted? Who can see what, until when? What has happened to my data?**

Not a flashy crypto product, not a sci-fi hacker aesthetic, not a marketing page. Serious infrastructure-grade calm.

## Reference Visual Style

- High-contrast black vertical sidebar
- Soft white or very-light-gray canvas
- Rounded white cards with subtle borders and very soft shadows
- Clean geometric typography with tabular numerals for data
- Lime-green accent reserved for encrypted/verified/healthy states, progress, and positive indicators
- Amber and red used semantically only — risk, expiry, destruction — never as decoration

## Preferred Color Direction

- Background: near-white or warm soft gray, around `#F7F6F3`, `#FAFAF8`, or `#FBFBFA`
- Main surfaces: white or warm white, around `#FFFFFF` or `#FCFCFA`
- Sidebar: deep black or charcoal, around `#111111` or `#181818`
- Primary accent: fresh lime green, around `#7EDB3A` or `#80E142` — encrypted-at-rest, verified, chain-valid, low risk, success
- Accent tint: very pale lime, around `#EEFBE7`
- Primary text: charcoal, around `#151515` or `#2F3437`
- Secondary text: soft gray, around `#777777` or `#8A8A8A`
- Borders: very light gray, around `#E8E8E5`
- Risk scale (chips, gauge, charts — consistent everywhere):
  - Low: lime `#7EDB3A`
  - Medium: soft amber, around `#F2B33D`
  - High: deep orange, around `#F07A2F`
  - Critical: clean red, around `#E5484D`
- Warning: soft amber (same hue as risk-medium; also expiring grants, backup-code regeneration)
- Error / destructive: clean red (same hue as risk-critical; deletes, erasure, broken chain)
- Info: muted blue, around `#5B8DEF`, only when needed (classification mismatch suggestions, dual-mode explanations)
- Crypto ceremony surface: near-black scrim, around `#0E0E0E`, with warm-white and lime monospace text for one-time secrets (Recovery Key, backup codes)

## Palette Personality

Minimal monochrome base with one energetic green accent. The UI should feel crisp, modern, secure, and slightly premium. Lime is never decoration — it is a *semantic* color meaning "protected, verified, healthy". Its rarity is what makes trust legible. Amber and red appear only where risk or destruction is real. In a product about restraint and control, color discipline is the brand. Avoid blue-heavy enterprise styling and avoid purple gradients.

## 3D Background Direction

A subtle, continuously moving 3D element in the background. Premium, abstract, calm — it should suggest *isolation and protection*: enclosed objects, sealed layers, linked chains. Never surveillance, scanning, or "hacker" imagery.

Preferred 3D concepts:

- A slowly rotating translucent wireframe vault drum or lock cylinder
- A layered lattice of translucent cubes suggesting encrypted blocks
- A drifting field of faint nodes that connect and unlink — hash-chain links forming and holding
- Nested translucent envelopes suggesting layered key wrapping
- An abstract folded surface, calm and geological

3D style rules:

- Move constantly but slowly: gentle rotation, drifting particles, quiet wave motion.
- Use black, white, translucent gray, and faint lime highlights.
- Sit fixed behind dashboard content; never reduce readability; very low contrast and opacity.
- Slightly more presence on pre-auth and ceremony screens (the trust moment); nearly imperceptible in the working dashboard.
- No glossy sci-fi chrome, intense neon, purple/blue gradients, fast movement, or particle storms.

Motion behavior:

- Continuous slow ambient movement in the background; no layout shifting, ever.
- UI motion is fast and purposeful (120–200 ms, ease-out) for state changes, modals, and chips.
- Long cryptographic operations (Argon2id derivation, file encryption) show honest, phase-labeled progress ("Deriving key…", "Encrypting…", "Uploading…") — never fake spinners, never blocking the main thread silently.
- Respect reduced-motion preferences: pause the 3D scene and show a static frame; keep progress states textual.

## Target Users

- **Individual user (Citizen):** stores personal documents, uploads and decrypts files, manages share links and app-consent grants, watches their risk score. Not a security expert — the UI translates crypto into plain language, with jargon (KEK, DEK, PWK) hidden in tooltips and admin surfaces only.
- **Organization (Bank / Hospital / Govt dept):** interacts mostly via API (consent requests, grant tokens, ZK assertions). Their presence surfaces inside the user's consent inbox as request cards to approve or deny.
- **Platform admin / security team:** monitors system stats, triages alerts, verifies audit-chain integrity, manages FL sessions and the application registry. Denser tables; slightly more technical language is acceptable here.

## Primary Design Goals

- Make encryption legible: every screen communicates what is encrypted, unlocked, shared, expiring, or revoked.
- Treat one-time secrets (Recovery Key, backup codes) as full-attention ceremonies with forced written confirmation — nothing else on screen competes.
- Make risk scannable: four-step score chips, a single gauge, a distribution chart — never a wall of numbers.
- Design the waiting: key derivation and encryption run in Web Workers with real progress; the design normalizes honest delay instead of hiding it.
- Make revocation and expiry visible states, not buried actions; enforcement is at request time, and the UI reflects it instantly.
- Be an honest product: the simulated-FL banner, "advisory" permission labels, "not a malware guarantee", and best-effort erasure are all rendered plainly — the design never hides limitations.
- UI copy obeys `AGENT.md`: until ADR-002 resolves to Option A, no "zero-knowledge" or "the platform cannot read your data" wording anywhere.
- Keep error and empty states calm and controlled; slow the user down for destructive actions (typed confirmation), never trick them into speed.

## Suggested Visual Direction

Premium security SaaS: the trust density of a top-tier password manager with the layout discipline of a modern finance dashboard. A restrained black-and-white foundation; lime reserved for the moments data is proven safe. Spacious, sharp, calm. Onboarding feels like a guided key ceremony in a private room; the dashboard feels like a well-lit control room over your own data.

## Layout Direction

- Persistent black vertical sidebar with icon-only primary navigation (labels on hover/expand); an Admin section appears only for the admin role.
- Top bar with vault identity and user name, a global **lock-state indicator** (Unlocked = keys in memory / Locked = passphrase required), notification bell with unread security-alert count, and avatar menu.
- Main content on a soft off-white canvas; white cards with large rounded corners, subtle borders, and very soft shadows.
- Dashboard metrics large, clean, easy to scan; risk gauge and category tabs sit above the recent-files list.
- Prefer tables and structured lists over decorative card grids for files, shares, grants, and audit entries.
- Crypto ceremonies (passphrase setup, Recovery Key, backup codes, TOTP entry) break the dashboard frame: a centered card over a dimmed near-black scrim, background 3D dimmed further, exactly one primary action.
- Modals for upload, share creation, consent grants, and confirmations; typed-confirmation dialogs for deletes, revocations that destroy access, and account erasure.
- Background 3D is fixed, ambient, and partially hidden behind page content.

## Typography Direction

A modern geometric sans-serif with a premium software feel. Good options:

- Geist Sans
- Satoshi
- Switzer
- Manrope
- Plus Jakarta Sans

Plus a dedicated monospace for all cryptographic material — Recovery Key (base58, grouped in blocks of 4), OTP/TOTP codes, checksums, audit hashes, share URLs, KDF parameters:

- Geist Mono, JetBrains Mono, or IBM Plex Mono

Mono text is never tiny: ≥ 14px, generous letter spacing, with a copy affordance always adjacent. Headings are bold and confident; body text is calm, readable, and high contrast. All tables and metrics use tabular numerals.

## Pages

### 1. Login

Purpose: Existing users sign in (step 1 of 3: password → MFA → passphrase).

Content:

- Email, password
- Log In button
- Links: Create Account · Forgot Password (login password only) · Lost Vault Passphrase? (→ Recovery)

Design notes:

Simple, focused, secure. Quiet ambient background motion; a small trust line states that files are encrypted in the browser. Never present passphrase recovery as "password reset" — it is a key ceremony and says so.

### 2. Login — MFA Step

Purpose: Verify TOTP (or backup code) before key entry.

Content:

- 6-digit segmented TOTP input
- Verify button
- "Use backup code" toggle

Design notes:

Segmented mono input with auto-advance. Rejected codes shake the field, not the page. Wrong-code errors are calm and never count-displayed in a way that aids attackers.

### 3. Register

Purpose: Create the account (email + OTP verification follows).

Content:

- Name, email, mobile (optional)
- Password + confirm with live strength feedback
- Register button

Design notes:

Standard, calm form. A short reassurance line sets expectations: this password protects the account — a separate vault passphrase will protect the data.

### 4. Register — Verify (OTP)

Purpose: Confirm email via 6-digit OTP.

Content:

- Segmented OTP input
- Verify button
- Resend OTP (rate-limited, shows cooldown)

Design notes:

Consistent with the MFA step so the two codes never feel confusable — different accent context and helper copy ("from your email" vs "from your authenticator").

### 5. Register — Vault Passphrase (Key Ceremony I)

Purpose: Set the master passphrase that derives the vault key locally (Argon2id).

Content:

- Master passphrase + confirm
- Strength meter
- Pinned warning: "This passphrase encrypts your vault. If lost, your vault can ONLY be recovered using your Recovery Key."
- Set Passphrase & Continue button

Design notes:

The first full-screen ceremony: dimmed scrim, single card, no navigation escapes mid-derivation. Show real derivation progress (~0.5–1 s target). This is where "encryption happens here, in your browser" becomes tangible.

### 6. Recovery Key Ceremony

Purpose: Display the one-time Recovery Key and force acknowledgment.

Content:

- Recovery Key as base58, grouped in blocks of 4, on the dark ceremony surface
- Copy and print-friendly view
- Forced checkbox: "I have written down and securely stored my Recovery Key"
- Continue (locked until checked)

Design notes:

The single most important screen in the product. Nothing else exists on this page. The key is shown exactly once and the design says so explicitly. No screenshots-friendly styling tricks — legibility over decoration.

### 7. Register — MFA Enrollment (+ Backup Codes Ceremony)

Purpose: Enroll TOTP; issue one-time backup codes.

Content:

- QR code card + manual entry key (mono, copyable)
- 6-digit confirm input
- Backup codes ceremony: 10 codes, forced "I've saved these codes" checkbox

Design notes:

Backup codes use the same dark ceremony treatment as the Recovery Key. Helper copy distinguishes them: "These are MFA backup codes — not your vault Recovery Key."

### 8. Vault Dashboard (`/vault`)

Purpose: Home after unlock.

Content:

- Metric cards: total files, storage used, active shares, overall risk score
- Risk summary chart by category (low / medium / high / critical)
- Recent files list with risk chips
- Category filter tabs (All / Identity / Financial / Medical / Location / Communication)
- Quick Upload button, notification bell

Design notes:

The control-room view. Metrics large and calm; the risk gauge is the one expressive element. Locked-state and onboarding-incomplete states surface here as gentle, actionable banners — never as blockers without explanation.

### 9. Files Browser (`/vault/files`)

Purpose: Browse, search, and act on vault files.

Content:

- Table: Name (decrypted client-side), Category, Size, Risk, Status, Uploaded, Actions
- Client-side name search, category filter, sort, pagination
- Upload button → Upload modal (dropzone, category selector, two-phase progress: Encrypting → Uploading, mismatch banner with "Keep mine / Use suggestion")

Design notes:

The workhorse table. Filenames decrypt locally after unlock — before unlock the table shows lock placeholders, never skeleton plaintext. Row actions are quiet icon buttons; delete uses typed confirmation.

### 10. File Detail (`/vault/files/{id}`)

Purpose: Everything about one file.

Content:

- Metadata, classification card (auto vs user category, mismatch flag)
- Risk card: score, category, recommendation, scoring-mode badge; dual mode shows rule / ML / combined side by side
- Sharing status: active links with expiry and Revoke
- Actions: Download & Decrypt, Share, Override Category, Re-scan Risk, Delete
- Collapsible audit history for this file

Design notes:

One column of stacked cards; risk is the visual anchor. Download shows the decrypt pipeline briefly — proof the work happens locally.

### 11. Sharing & Consent (`/sharing`)

Purpose: Item-level share links and application consent grants the user controls in one place.

Content:

- Tabs: **Link Shares** (default) and **App Consent**
- Link Shares — Create modal: multi-select files, expiry (1h / 24h / 7d / custom), permission (Read / Download, labeled "advisory — not technically enforced")
- Link Shares — Outgoing shares list: recipient entry point, expiry, access count, status, Revoke
- App Consent (Phase 8): pending app requests (application, purpose, requested categories/items, requested duration → Approve / Deny), active grants table (application, items, permission, granted, expiry, status, Revoke), tabs Active / Expired / Revoked, and consent history timeline

Design notes:

After link creation, the link is shown once in a copyable mono block with a note that the key lives in the link itself. Revoke is instant and labeled as such. App consent approvals show a brief honest crypto state ("Preparing keys…") since DEKs are re-wrapped client-side, reading as a contract (scope, purpose, deadline, one-click way out).

### 12. Public Share Recipient (`/share/{id}`)

Purpose: Recipient downloads and decrypts shared files — no account.

Content:

- Share header: item count, expiry timer, advisory permissions
- File list with per-file "Download & Decrypt"
- Generic "link unavailable" banner for invalid / expired / revoked states

Design notes:

Calm, minimal, trustworthy. The URL fragment key is read then immediately stripped from the address bar; the design never displays the key. All three failure states look identical — the banner is neutral, never accusatory.

### 13. Consent — Consolidated under Sharing (`/sharing`)

*(The standalone `/consent` page was removed and consolidated into the **App Consent** tab of `/sharing`; `/consent` redirects to `/sharing`.)*

### 14. Risk Dashboard (`/risk`)

Purpose: Privacy-risk posture across the vault.

Content:

- Overall risk gauge; scoring-mode indicator ("Rule-based only" or "Dual mode: Rules + ML v{n}")
- Risk distribution chart
- High-risk files table with recommendations
- Re-scan All (async, shows job state)

Design notes:

Recommendations are concrete sentences, not scores ("3 files have been shared for more than 90 days — review your consent grants"). Dual-mode comparison stays restrained: thin bars, no rainbow charts.

### 15. Audit Trail (`/audit`)

Purpose: The user's tamper-evident action history.

Content:

- Table: Seq, Timestamp, Action, Resource, IP (hashed), Hash status
- Filters: date range, action type, search; pagination
- Row expand: full entry + cryptographic chain validation for that record

Design notes:

The chain-valid indicator is a small persistent glyph — quiet when green, impossible to ignore when broken. Hash values are mono, truncated, copyable.

### 16. Alerts (`/alerts`)

Purpose: Security alerts for the user.

Content:

- Alert cards: type, severity badge, description, timestamp
- Severity tabs (All / Critical / High / Medium / Low), unread/acknowledged toggle
- Acknowledge action

Design notes:

Severity color follows the global risk scale. Critical alerts render with restraint — firm borders and a filled badge, not red walls.

### 17. Vault Recovery (`/recover`)

Purpose: Regain vault access with the Recovery Key.

Content:

- Recovery Key input (paste-tolerant, checksum validated before any unwrap attempt)
- New vault passphrase + confirm
- Recover & Reset Vault button
- New Recovery Key ceremony at completion

Design notes:

A ceremony from start to finish, including a progress phase for re-wrapping keys. Ends by issuing a fresh Recovery Key — the old one is void, and the screen says so.

### 18. Settings (`/settings`)

Purpose: Account, password, MFA, vault passphrase, erasure.

Content:

- Profile (name, email read-only, mobile)
- Change login password (explicitly "does not affect your vault passphrase")
- MFA status + Regenerate Backup Codes (warning-styled, one-time display)
- Change Vault Passphrase (danger-styled; explains local re-wrapping)
- Delete Account (type "DELETE" confirmation)

Design notes:

The three secret-changing actions are visually ranked by blast radius. Copy distinguishes login password from vault passphrase in every label — the two must never blur.

### 19. Admin Dashboard (`/admin`)

Purpose: Platform health at a glance (admin role).

Content:

- System stats: users, files, storage, active shares, pending verifications
- Recent system alerts
- Quick links: Users, Alerts, FL, Applications, Audit

Design notes:

Denser than the user dashboard; same visual language. Every admin action is audited — a quiet footer line reminds of this.

### 20. Admin Users (`/admin/users`)

Purpose: User management.

Content:

- User table: name, email, status, type, files, registered; search and status filters
- User detail: profile, MFA state, stats, suspend/activate, audit trail (action/time only)

Design notes:

Admins see metadata, never content — the layout offers no plaintext preview by design.

### 21. Admin Federated Learning (`/admin/fl`)

Purpose: Run and inspect simulated FL training.

Content:

- Models and sessions list; start session (model, nodes, epochs, category)
- Session detail: accuracy-per-round chart (FL vs centralized baseline), per-node table, transfer log with message types and byte counts, "model updates only" proof badge
- Deploy / rollback to risk engine; active-model badge

Design notes:

The permanent banner is non-negotiable on every FL surface: **"Simulated — container-isolated nodes on synthetic data."** The evidence view (transfer log) is a first-class panel, not a footnote — the demo's credibility lives here.

### 22. Admin Trust Operations (`/admin/alerts`, `/admin/audit`, `/admin/applications`)

Purpose: Alert triage, system-wide audit + chain integrity, application registry.

Content:

- System alert table with triage (status, resolution note)
- System audit trail with user filter; **Run Integrity Check** with explicit result (valid / broken at seq N)
- Registered applications: register (name, org, security rating), API key shown once, deregister (warns it revokes active grants)

Design notes:

The integrity check result is the highest-gravity surface in the admin area: a broken chain renders as a critical, calm, unmissable state with the first broken sequence highlighted.

## Key UI Components

- Black vertical sidebar navigation with icon-only primary items and role-gated Admin group
- Top bar: vault identity, **lock-state indicator**, notification bell, avatar menu
- Metric cards (large value, label, delta/quiet trend)
- Risk gauge + four-step risk chips (lime / amber / orange / red)
- Tables with tabular numerals, quiet row actions, sticky headers on long lists
- Status chips: active, pending, expired, revoked, archived
- Category tabs (data categories) and filter dropdowns
- Search inputs (client-side for filenames, server-side for audit/admin)
- Segmented 6-digit OTP/TOTP input
- Strength meter (passphrase/password)
- Recovery Key display block (dark surface, grouped mono, copy/print)
- Backup-codes grid (one-time display)
- QR code card with manual-entry key
- Two-phase crypto progress (Encrypting → Uploading) with honest labels
- Banners: classification mismatch, simulated-FL (permanent style), link-unavailable, onboarding-incomplete
- Typed-confirmation dialog for destructive actions
- Copy-to-clipboard affordance (always adjacent to mono material)
- Audit hash-status glyph (per row and global)
- Role badges (User / Admin), advisory-permission label
- Empty states with one clear next action
- Ambient 3D background layer (fixed, dimmable)

## Navigation Structure

Pre-auth:

- Login → Login MFA → (passphrase prompt)
- Register → Verify → Passphrase → Recovery Key → MFA → Dashboard
- Public: `/share/{id}` recipient page

App (sidebar):

- Dashboard (Vault)
- Files
- Sharing (Link Shares & App Consent)
- Risk
- Audit
- Alerts
- Settings

Admin (role-gated group):

- Overview · Users · Federated Learning · Trust Operations

## Security/Product Cues

- The **lock-state indicator** lives in the top bar at all times: Unlocked (keys in memory) vs Locked (passphrase required). Reload = locked; the design treats re-entry as routine, not failure.
- User identity and role are visible in the top bar and account areas; no tenant IDs, key IDs, or wrapped-key material are ever displayed as user-facing fields.
- One-time secrets always use the dark ceremony surface with forced written confirmation; they are never re-displayable, and the UI says so before, not after.
- Permission labels carry "advisory — not technically enforced"; malware scanning carries "not a malware guarantee"; erasure carries "best-effort cryptographic erasure".
- Every FL surface carries the simulated banner. Any UI showing FL states "model updates" — never "gradients" — and never implies real cross-organization training.
- Until ADR-002 resolves to Option A, no UI copy claims zero-knowledge or that the platform cannot read user data; claims must trace to the threat-model matrix (T0.4).
- Errors are calm and coded per ARCHITECTURE §8.1; internals never leak into messages. Wrong passphrase surfaces as a local "Incorrect passphrase" — no server round trip, and the copy may say so.
- Empty, expired, revoked, and broken states are designed first — a privacy tool is judged by how it behaves when something has gone away.
- The 3D background suggests sealed, isolated, chain-linked structure — protection you can feel, never surveillance imagery.

## Avoid

- Marketing landing page, oversized hero sections, decorative gradient blobs
- Cartoon visuals, playful or overly colorful UI
- Blue/purple startup gradients
- Fast or distracting 3D animation; particle storms
- Heavy glassmorphism
- Dense enterprise clutter
- Security theater: unearned padlocks, shieldspam, "unhackable", "military-grade", "zero-knowledge" (pending ADR-002), or any claim the threat model does not back
- Displaying keys, hashes, or share URLs as decorative or repeated elements — cryptographic material appears only where it has a job
- Red as ambient styling — red is semantic (critical risk, destruction) only
- Fake progress spinners for real cryptographic work; simulated durations
- "Remember my passphrase" or any persistent key storage affordance
- Auto-downloading anything on the public share page before an explicit user action
- Inline unexplained jargon (KEK/DEK/PWK) in user-facing copy — plain language first, jargon in admin surfaces and tooltips

## Overall Desired Result

A clean, credible, cloud-grade vault interface: monochrome black/white foundation with disciplined lime-green accents, strong geometric typography, practical layouts, polished cards, readable tables, and ceremony-grade treatment for the moments that matter — setting a passphrase, seeing a Recovery Key once, granting and revoking access, watching a tamper-evident chain hold. A subtle, continuously moving 3D background gives the product a premium, trustworthy identity without ever distracting from the work: making "your data stays yours" something the user can *see*.
