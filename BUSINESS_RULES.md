# Business rules

Three kinds of rule are kept apart here. Code may implement **confirmed** rules
and **safe defaults**. It must not implement an **open question** until the
boutique has answered.

## 1. Confirmed by the brief

- Currency is TND by default. Amounts are stored in millimes and shown with
  three decimals: `45,000 DT`.
- Buy four eligible perfumes, receive the fifth free. Rules are configurable.
- Stock is never overwritten. Every change is a movement with item, quantity,
  type, date, user, reason and related transaction.
- Sale, stock, loyalty and payment are recorded together or not at all.
- Cash is the only payment method at first.
- Perfumes do not share one formula. No ingredient is deducted automatically
  until a formula has been validated.
- A reward cannot be redeemed twice.
- Nothing confirmed is ever deleted. Mistakes are corrected by an opposite entry.

## 2. Safe defaults (reversible, changeable in settings)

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

- **Two permissions added** to those of the brief: importing data
  (`imports.manage`) and reading the activity log (`audit.view`).

## 3. Open questions

These affect money, stock or customer rewards.

### Needed before Phase 3 (stock, sales, loyalty)

**Q1. What leaves the stock when a perfume is sold?**
Blending happens in-store, so there are different possible realities:
- A: bottles are prepared in advance; a sale removes one prepared bottle.
- B: the perfume is blended at the counter; a sale removes concentrate, alcohol,
  one empty bottle and packaging, which requires validated formulas.
- C: both, depending on the perfume.

*Planned foundation:* A, with a separate "preparation" step where the user enters
the quantities really used. B and C can be added per product without changing past
data. **Not finalised.**

**Q2. Loyalty: what exactly counts, and what exactly is free?**
- Does every bottle count, or one per visit? Three bottles in one sale: 3 or 1?
- Must the four be the same volume, or above a minimum volume or price?
- What may the free one be: any perfume, up to a volume, or up to a value (for
  example the cheapest, or the average, of the four)?
- Does the free bottle count towards the next reward?
- Does progress expire?
- If one of the four is refunded after the reward was used, what happens?

**Q3. Refunds and cancellations.**
- Does a returned bottle go back into sellable stock, or is it a loss?
- Is there a time limit? Cash back, exchange, or both?
- Who may cancel: the seller the same day, or only a manager?

**Q4. Selling without enough stock.** Block the sale (planned default), or allow
it with a warning because the count may be late?

**Q5. Discounts.** By line, on the total, or both? A maximum percentage for
sellers? Does a discounted perfume still count for loyalty?

**Q6. Unpaid or partly paid sales.** Is credit ever given to a customer? If not,
every sale is paid in full and the screen stays simpler.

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
