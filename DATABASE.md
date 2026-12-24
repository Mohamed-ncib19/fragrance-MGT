# Database

SQLite, one file, stored in the Windows user's application data folder.
Schema source: `src/core/db/schema.ts`. Migrations: `drizzle/`.

## 1. Conventions

- Plural snake_case tables, integer primary keys.
- **Money**: integer **millimes**, column suffix `_millimes`.
- **Quantities**: integer **thousandths** of the item's unit, suffix `_milli`.
  2,5 ml is stored as 2500; one bottle as 1000.
- **Instants**: integer epoch milliseconds, suffix `_at`.
- **Business dates**: text `YYYY-MM-DD` in local time, suffix `_date`. Reports
  group by business date, never by a UTC conversion.
- **Enumerations**: text with a `CHECK` constraint.
- **Foreign keys** are enforced. Referenced business records use `RESTRICT`:
  they are archived, not deleted.
- **Snapshots**: sale lines keep the product name, price and cost as they were at
  the time, so editing a product never rewrites history.

## 2. Protection built into the database

- `journal_mode = WAL`, `synchronous = FULL`: a confirmed sale survives a power
  cut.
- Triggers refuse `UPDATE` and `DELETE` on `audit_logs`, `stock_movements`,
  `purchases`, `preparations`, `sales`, `sale_items`, `sale_refunds`,
  `sale_refund_lines` and `payments`. A bug in the application cannot rewrite
  history silently.
- Triggers also refuse a stock below zero, more bottles returned than sold, and a
  loyalty stamp used twice.
- `business_settings` and `setup_state` are limited to one row by a constraint.
- At most one owner account, enforced by a partial unique index.

## 3. Implemented

### Phases 1 and 2

- **setup_state** — one row. Wizard step reached, answers so far (never the
  password), completion date.
- **business_settings** — one row. Identity, contact, currency, language, date
  format, receipt, backup and stock preferences.
- **attachments** — files stored on disk under their SHA-256, with type and size.
- **roles** — name, description, `is_system`.
- **role_permissions** — role × permission key.
- **users** — full name, username (unique, case-insensitive), password hash,
  role, `is_owner`, `is_active`, `must_change_password`, failed-login counter and
  lock date, recovery code hash (owner only).
- **user_permissions** — individual exceptions: `allow` or `deny`.
- **audit_logs** — who, what, on which record, before and after. Append-only.

Effective permissions = role permissions + `allow` − `deny`. The owner has all.

### Phase 3 — Catalogue and stock

- **categories**, **products** — perfume identity: code (unique), name (unique),
  brand, category, description, image, `loyalty_eligible`, status.
- **bottle_sizes** — volumes defined by the administrator, with `deduct_bottle` and
  the empty-bottle item it removes.
- **product_variants** — perfume × size with its price. Unique pair. Price changes
  are kept in the audit log; sale lines keep their own copy.
- **stock_items** — anything counted: `perfume`, `concentrate`, `alcohol`,
  `ingredient`, `bottle`, `packaging`. Unit and low-stock threshold. Each perfume
  has exactly one item, in millilitres.
- **stock_movements** — append-only, signed quantity, type, cost, reason, user,
  date, and the related sale, refund, purchase or preparation. Quantity on hand is
  their sum: it is stored nowhere else.
- **suppliers**, **purchases**, **preparations**

### Phase 3 — Customers, sales, loyalty

- **customers** — `phone_key` holds the digits only and is unique, so a number is
  recognised however it is written.
- **receipt_counters** — last number per year, incremented inside the sale.
- **sales**, **sale_items** — amounts, copies of the name and price, and the empty
  bottle taken. The status is computed from the refunds.
- **sale_refunds**, **sale_refund_lines** — with return to stock or loss.
- **payments** — cash `in` and `out`.
- **loyalty_rules**
- **loyalty_stamps** — one per rule and bottle bought, used by one redemption or
  cancelled by a return.
- **loyalty_redemptions** — one per free bottle.

`client_ref`, made by the window for each form, is unique on sales, refunds,
purchases and preparations: a double click records once.

Inside a subquery, write outer columns in full (`sale_items.id`). Without a join,
Drizzle writes a bare `id`, which SQLite resolves to the inner table.

## 4. Designed, created with their phase

These are the working design. Points marked ◆ depend on an open question in
`BUSINESS_RULES.md` and may change before the migration is written.

### Phase 4 — Finance

- **expense_categories**, **expenses**
- **cash_sessions** ◆ — opening float, expected, counted, difference.
- **cash_movements** — append-only. Every entry or exit of cash and its source.

### Phase 5 — Import and backup

- **import_profiles** — reusable mapping: target, columns, transformations.
- **import_runs** — file name, SHA-256 (detects the same file imported twice),
  profile, counts, status, author.
- **import_rows** — every source row with its raw content, result and errors, and
  the record it created. Nothing is dropped silently, and a run can be undone.
- **backup_history** — date, destination, size, checksum, trigger, verification.

## 5. Migrations

1. Change `src/core/db/schema.ts`, run `pnpm db:generate`, read the SQL.
2. Commit the schema and the SQL together. A published migration never changes.

At startup the runner:

1. compares the applied migrations with those shipped in the application;
2. refuses to open a database written by a newer version;
3. if some are pending on a database that contains data, writes a copy to
   `backups/` and checks that the copy opens;
4. applies all pending migrations in one transaction;
5. checks foreign keys and integrity;
6. on failure, rolls back and shows the recovery screen. Data is untouched.
