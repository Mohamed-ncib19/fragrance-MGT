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
- Triggers refuse `UPDATE` and `DELETE` on ledgers: `audit_logs` today, then
  `stock_movements`, `payments`, `cash_movements` and `loyalty_transactions`.
  A bug in the application cannot rewrite history silently.
- `business_settings` and `setup_state` are limited to one row by a constraint.
- At most one owner account, enforced by a partial unique index.

## 3. Implemented (Phases 1 and 2)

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

## 4. Designed, created with their phase

These are the working design. Points marked ◆ depend on an open question in
`BUSINESS_RULES.md` and may change before the migration is written.

### Phase 3 — Catalogue and stock

- **categories**, **brands**
- **products** — perfume identity: code (unique), name, brand, category,
  description, image, status. No volume, no price.
- **product_variants** — product × volume (`volume_milli`), selling price, SKU,
  `loyalty_eligible` ◆, status. Unique (product, volume). This is what is sold.
- **price_history** — previous selling prices with date and author.
- **stock_items** — anything counted: `concentrate`, `alcohol`, `ingredient`,
  `empty_bottle`, `packaging`, `prepared`. Unit (`ml`, `g`, `piece`), low-stock
  threshold. A `prepared` item points to its product variant.
- **stock_movements** — append-only. Signed quantity, type (`initial`,
  `purchase`, `sale`, `sale_return`, `preparation_in`, `preparation_out`,
  `adjustment`, `loss`), unit cost, reason, user, date, and the related sale,
  purchase or preparation.
- **stock_counts**, **stock_count_lines** — physical inventories; the difference
  becomes an `adjustment`.
- **suppliers**, **purchases**, **purchase_lines**
- **formulas**, **formula_lines** — versioned, `draft` or `validated`. Never used
  automatically while in draft ◆.
- **preparations**, **preparation_lines** — ingredients really used, bottles
  really produced.

Quantity on hand is a view, `stock_levels`, summing movements over a covering
index.

### Phase 3 — Customers, sales, loyalty

- **customers** — full name, phone (normalised, unique when present), email,
  notes, status.
- **sales** — receipt number (unique, yearly sequence), customer, seller,
  business date, subtotal, discount, total, status (`completed`, `cancelled`,
  `partially_refunded`, `refunded`), `client_ref` (unique: blocks duplicates).
- **sale_items** — variant, snapshots, quantity, unit price, discount, total,
  unit cost ◆, `is_reward`.
- **payments** — append-only. Method (`cash` first), direction (`in`, `out`),
  amount, sale.
- **sale_refunds**, **sale_refund_lines** — with return to stock or loss ◆.
- **loyalty_rules** — versioned: required purchases, eligibility, reward limits ◆.
- **loyalty_transactions** — append-only: `earn`, `redeem`, `reverse`, `adjust`.
- **loyalty_redemptions** — unique per reward and per sale line, which makes a
  second redemption impossible at database level.
- **counters** — receipt numbering, incremented inside the sale transaction.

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
