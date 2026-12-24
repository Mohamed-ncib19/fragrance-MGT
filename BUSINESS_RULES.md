# Business rules

Three kinds of rule are kept apart here. Code may implement **confirmed** rules
and **safe defaults**. It must not implement an **open question** until the
boutique has answered.

## 1. Confirmed by the brief

- Currency is TND by default. Amounts are stored in millimes and shown with
  three decimals: `45,000 DT`.
- Stock is never overwritten. Every change is a movement with item, quantity,
  type, date, user, reason and related transaction.
- Sale, stock, loyalty and payment are recorded together or not at all.
- Cash is the only payment method at first.
- Perfumes do not share one formula. No ingredient is ever deducted
  automatically: a preparation records the quantities really used.
- A reward cannot be redeemed twice.
- Nothing confirmed is ever deleted. Mistakes are corrected by an opposite entry.

## 2. Confirmed by the boutique (24 December 2026, Q1 to Q6)

**Q1, stock.** Each perfume has one stock, in millilitres, shared by all its
bottle sizes. Selling a 50 ml bottle removes 50 ml. The administrator defines the
sizes; 30, 50 and 80 ml are there at the start.

**Q2, loyalty.** A customer who buys four *different* perfumes gets the fifth
free, on all products. The administrator can define other rules; each active rule
counts on its own.

**Q3, refunds.** The boutique decides case by case: which bottles, back to stock
or loss, with a reason. It needs the permission `sales.cancel`. The original sale
is never edited.

**Q4, not enough stock.** The sale is blocked, by the service and by the database.

**Q5, discounts.** The administrator decides: maximum percentage, on lines, on the
total or both. Exceeding the limit needs the permission `sales.discount`.

**Q6, credit.** None for now: every sale is paid in full, in cash. Payments are a
separate table, so partial payments can be added later.

### How the details were settled

The answers above leave some points open. Each of these is a setting or can be
changed without touching past data. **To be confirmed by the boutique.**

- **What may be the free bottle** is not assumed. The rule starts inactive until
  the administrator chooses: any bottle, or a maximum volume or price.
- Purchases count only from the moment a rule is active, and only when a customer
  is chosen at the till.
- The fifth may be free in the same sale as the first four.
- The free bottle does not count towards the next reward. Extra bottles of the
  same perfume are kept for the next one.
- Progress does not expire, unless a rule sets a number of days.
- A discounted perfume counts, unless the rule says otherwise.
- **Empty bottles** are not deducted, unless the administrator switches it on for
  a size. The sale is then blocked when no empty bottle is left.
- Sellers cannot give any discount until a limit is set.
- No time limit for refunds until one is set.
- An exchange is a refund followed by a new sale.
- If a refunded bottle already served to obtain a free one, the screen warns and
  the customer keeps the free one. Returning the free bottle gives the four
  purchases back.

## 3. Safe defaults (reversible, changeable in settings)

- **Business day** follows the computer's local date.
- **Owner account**: created at setup. It always holds every permission and
  cannot be deactivated or demoted, so the boutique cannot lock itself out.
- **No escalation**: a user who manages accounts cannot give a permission they
  do not hold, nor change an account that has more rights than theirs.
- **Role + exceptions**: each user has one role, plus individual permissions
  added or removed.
- **Password**: 8 characters minimum. A password set by an administrator must be
  changed at next login.
- **Failed logins**: from the 5th consecutive failure the account waits
  30 seconds, doubling up to 15 minutes.
- **Owner recovery code**: shown once at the end of setup, to print or write
  down. It is the only way back in if the owner forgets their password, since
  there is no online account to reset it.

- **Three permissions added** to those of the brief: importing data
  (`imports.manage`), reading the activity log (`audit.view`) and exceeding the
  discount limit (`sales.discount`).

## 4. Open questions

These affect money, stock or customer rewards.

### Needed before Phase 4 (finance)

**Q7. Cost of a perfume.** Weighted average of purchases (planned default), or
last purchase price? Are labour and packaging included?

**Q8. VAT and receipt.** Are prices VAT-inclusive? Which rate? Must the receipt
show the tax identification number (*matricule fiscal*) or a fiscal stamp? The
accountant should confirm.

**Q9. Cash drawer.** Is there an opening float and an evening count, with the
difference recorded?

**Q10. Late evenings.** During Ramadan, does a sale at 00:30 belong to the
previous day?

### Needed before Phase 5 (import)

**Q11. Sample files.** Two or three real Excel files and PDFs, with customer
names removed. The import works by configurable mapping, but it must be tested
against real layouts.
