# Implementation plan

Each phase ends with a working application, passing tests, updated documents and
a commit on `dev`. `[x]` means built **and** verified.

## Phase 0 — Inspection and planning
- [x] Inspect the reference project: architecture, components, reusable patterns
- [ ] Inspect the Misk visual bundle — **not found on this machine**, see below
- [x] Architecture, database, stack, business rules, release documents

## Phase 1 — Foundation
- [ ] Project, TypeScript, lint, tests, layer boundaries
- [ ] Electron: sandboxed window, strict CSP, single instance
- [ ] Typed IPC contract, validation, uniform errors
- [ ] SQLite, migrations, safety copy, startup states
- [ ] Theme, fonts, UI kit
- [ ] Development and production builds

## Phase 2 — Initialisation and security
- [ ] Setup wizard, resumable, with recovery screens
- [ ] Login, logout, password change, lockout, owner recovery code
- [ ] Users, roles, individual permissions
- [ ] Audit log and its screen
- [ ] Editable boutique settings

## Phase 3 — Core business operations — *needs answers Q1 to Q6*
- [ ] Products, volumes, prices
- [ ] Stock items, ledger, thresholds, counts, suppliers, purchases
- [ ] Preparations with quantities really used
- [ ] Customers
- [ ] Point of sale: keyboard and scanner first, atomic sale, receipt
- [ ] Cancellation and refund
- [ ] Loyalty

## Phase 4 — Financial intelligence — *needs answers Q7 to Q10*
- [ ] Expenses, cash movements, daily summary
- [ ] Dashboard on real data
- [ ] Analytics, PDF and Excel exports

## Phase 5 — Import and portability — *needs sample files, Q11*
- [ ] Readers (XLSX, CSV, text PDF), scanned-PDF detection
- [ ] Mapping profiles, transformations, validation, duplicates
- [ ] Preview, confirmation, report, undo
- [ ] `.miskbackup` format, scheduled backups, verified restore

## Phase 6 — Updates and deployment — *needs a public GitHub repository*
- [ ] `production` branch workflow, version checks, release
- [ ] In-app update screen, deferral, never during a sale
- [ ] Windows installer with icon

## Phase 7 — Final QA
- [ ] End-to-end scenarios, security review, performance with 5 years of data
- [ ] Offline, power-cut, failed-update and failed-restore tests
- [ ] Installation on a clean Windows machine, user guide in French

## Known blockers

- **Visual bundle.** It is not in the project folder, nor under any "misk" or
  "parfum" name on the usual drives. The interface follows the written direction
  of the brief. Colours and fonts are held in one file
  (`src/renderer/src/styles/theme.css`), so aligning with the bundle later is a
  contained change.
- **Business questions** Q1 to Q11 in `BUSINESS_RULES.md`.

## Visual direction

Fixed by the brief: ivory ground, black sidebar and primary actions, champagne
gold accents, rounded cards, light borders.

Chosen here:
- **Marcellus** for titles: a roman inscriptional face, close to perfume-label
  lettering. **Hanken Grotesk** for the interface, tabular figures for amounts.
- **The filling bottle** is the one signature element. It appears only where it
  carries information: setup progress, stock level, loyalty progress.
- Everything else stays quiet: no gradients, no decorative animation.
