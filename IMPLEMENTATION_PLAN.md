# Implementation plan

Each phase ends with a working application, passing tests, updated documents and
a commit on `main`. `[x]` means built **and** verified.

## Phase 0 — Inspection and planning
- [x] Inspect the reference project: architecture, components, reusable patterns
- [x] Inspect the Misk visual reference: a board showing every screen
- [x] Architecture, database, stack, business rules, release documents

## Phase 1 — Foundation
- [x] Project, TypeScript, lint, tests, layer boundaries
- [x] Electron: sandboxed window, strict CSP, single instance
- [x] Typed IPC contract, validation, uniform errors
- [x] SQLite, migrations, safety copy, startup states
- [x] Theme, fonts, UI kit
- [x] Development and production builds

## Phase 2 — Initialisation and security
- [x] Setup wizard, resumable, with recovery screens
- [x] Login, logout, password change, lockout, owner recovery code
- [x] Users, roles, individual permissions
- [x] Audit log and its screen
- [x] Editable boutique settings

Not verified yet: the installer was built but not run, and the "copy the code"
button is not covered by a test (it would overwrite the tester's clipboard).
The automatic backup preference is saved but has no effect before Phase 5; the
screens say so.

## Phase 3 — Core business operations
- [x] Products, volumes, prices
- [x] Stock items, ledger, thresholds, counts, suppliers, purchases
- [x] Preparations with quantities really used
- [x] Customers
- [x] Point of sale: atomic sale, change, receipt
- [x] Cancellation and refund
- [x] Loyalty
- [ ] Barcode scanner — no barcodes are used today, to confirm with the boutique

Not verified yet: printing on a real receipt printer. The printed page was checked
on screen only, in the 80 mm format.

## Phase 4 — Financial intelligence
- [x] Costs declared by the owner, VAT, margin and net profit
- [x] Expenses, cash drawer, operations behind every figure
- [x] Dashboard on real data
- [x] Reports on sales, perfumes, customers and stock
- [x] PDF and Excel exports
- [ ] Confirm the detail rules of `BUSINESS_RULES.md`, section 3, with the boutique

## Phase 5 — Import and portability — *needs sample files, Q11*
- [ ] Readers (XLSX, CSV, text PDF), scanned-PDF detection
- [ ] Mapping profiles, transformations, validation, duplicates
- [ ] Preview, confirmation, report, undo
- [ ] `.miskbackup` format, scheduled backups, verified restore

## Phase 6 — Updates and deployment — *needs a public GitHub repository*
- [ ] `production` branch workflow, version checks, release
- [ ] In-app update screen, deferral, never during a sale
- [ ] Windows installer with icon — builds since Phase 1, still to be installed
      and updated on a real machine

## Phase 7 — Final QA
- [ ] End-to-end scenarios, security review, performance with 5 years of data
- [ ] Offline, power-cut, failed-update and failed-restore tests
- [ ] Installation on a clean Windows machine, user guide in French

## Known blockers

- **Business question** Q11 in `BUSINESS_RULES.md`.

## Visual direction

Taken from the visual board supplied by the boutique: warm ivory ground, black
sidebar and primary actions, gold flame logo, rounded cards, light borders, green,
orange and red status badges.

- **Gilda Display** for the wordmark only. **Hanken Grotesk** for titles and the
  interface, with tabular figures for amounts.
- The logo and the login picture are drawn in SVG: the board is too small to be
  cut up. A high-resolution photo can replace the login picture.
- The boutique's own logo, once chosen in the settings, replaces the Misk one.
