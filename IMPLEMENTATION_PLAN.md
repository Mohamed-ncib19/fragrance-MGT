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

## Phase 5 — Import and portability

### Backup and restoration
- [x] `.fragdesk` format (`.miskbackup` until 0.5.0): versioned, every file checked by SHA-256
- [x] Backups by hand, every day or every week, with a second folder
- [x] Restoration: preview, safety copy, return to the current data on failure
- [x] Restoration on a new computer and from the recovery screen
- [ ] Try with a real USB key and a real network folder

The process was killed before each file operation of a restoration (42 points, and
29 when replacing a damaged database): the data was each time either the old or the
restored one. A real power cut was not tried.

### Import — *on hold until the boutique supplies sample files, Q11*
- [ ] Readers (XLSX, CSV, text PDF), scanned-PDF detection
- [ ] Mapping profiles, transformations, validation, duplicates
- [ ] Preview, confirmation, report, undo

## Phase 6 — Updates and deployment
- [x] Version rules, checked before building and before publishing
- [x] Update screen: progress, notes, confirmation, deferral, never during a sale
- [x] Backup before installing; update possible from the recovery screen
- [x] `production` workflow and releases on GitHub: 0.1.0, 0.2.0, 0.3.0, 0.4.0, 0.5.0, 0.6.0
- [x] Installation, update and removal on GitHub's Windows computers, at each push
- [x] An older copy finds and downloads the published release
- [ ] Installation on the boutique's own computer, with its antivirus

### Easier to use — requested after the first trial, 0.2.0
- [x] Menu grouped by subject, settings behind one entry
- [x] Guide at the first sign-in, skippable, seen again from *Aide*, explanation of each screen
- [x] 0.3.0: perfumes and stock on one screen, one window to change a quantity, deletion
- [x] 0.4.0: loyalty rules by perfume and volume, menu that always fits, past sales by day
- [x] 0.5.0: Boutique screen, customer card, copy by WhatsApp, backup dropped to be restored
- [x] 0.6.0: FragDesk name and logo, menu that closes, past sales with pictures, finances,
      deletion of a customer, features switched off
- [x] First perfume, price and stock in one form; next step on the home page; actions visible on each line

## Phase 7 — Final QA
- [ ] End-to-end scenarios, security review, performance with 5 years of data
- [ ] Offline, power-cut, failed-update and failed-restore tests
- [ ] Installation on a clean Windows machine, user guide in French

## Known blockers

- **Business question** Q11 in `BUSINESS_RULES.md`.

## Visual direction

Taken from the visual board supplied by the boutique: warm ivory ground, black
sidebar and primary actions, rounded cards, light borders, green,
orange and red status badges.

- **Hanken Grotesk** for titles and the interface, with tabular figures for amounts.
- The owner chose (26 December 2026) to keep the sale screen as cards with a picture and
  the home page with its framed figures. A denser version of both was tried and refused.
- Reference size: 1366×768, less the bars of Windows. The whole menu must fit
  (`tests/e2e/layout.spec.ts`).
- The FragDesk logo is the picture supplied on 30 December 2026 (`docs/brand`), cut out of
  its black background. It marks the menu, the sign-in screen and the icon of the application.
- The boutique's own logo, once chosen in the settings, is on the sign-in screen and the receipts.
