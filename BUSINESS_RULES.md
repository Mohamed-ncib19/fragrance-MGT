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
- A perfume, a bottle size, a supply or a supplier can be deleted (asked by the owner,
  26 December 2026). It leaves every list and its name can be used again, but its row
  stays for the sales, movements and purchases that mention it. The quantity left goes
  out by an `adjustment` movement, which needs `stock.adjust`; it is not a loss. A bottle
  of a deleted perfume can still be refunded, but not put back in stock.

## 2. Confirmed by the boutique (24 December 2026, Q1 to Q6)

**Q1, stock.** Each perfume has one stock, in millilitres, shared by all its
bottle sizes. Selling a 50 ml bottle removes 50 ml. The administrator defines the
sizes; 30, 50 and 80 ml are there at the start.

**Q2, loyalty.** The owner defines the rules. The one the boutique uses: four bottles
bought, any of them, and the fifth is free (changed on 26 December 2026; it was four
*different* perfumes before). Another rule can be limited to chosen perfumes, chosen
bottle volumes, or both, and can keep the free bottle within that same choice.

- *Parfums tous différents*, off by default, makes a rule count each perfume once; the
  other bottles wait for a later reward. Switching it recounts at once the bottles
  already counted and not yet used.
- One bottle counts for every active rule it concerns (confirmed on 27 December 2026).
  The owner can switch this off on a rule (*Compter aussi pour les autres règles*): its
  bottles then count for it alone. Between two such rules, the older one has the bottle.
- New conditions apply from then on. What was already counted stays counted.
- Deleting a perfume never widens a rule that was limited to it.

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

## 3. Confirmed by the boutique (25 December 2026, Q7 to Q10)

**Q7, cost of a perfume.** The owner declares it, inside the application, not in
the setup wizard.

**Q8, VAT and receipt.** The owner decides: the rate, and whether the tax number
(*matricule fiscal*) is printed.

**Q9, cash drawer.** Yes: opening amount, evening count, difference recorded.

**Q10, late evenings.** A sale belongs to the calendar day: 00:30 is the new day.

The application, its receipts, its exports and its installer are in French.

### How the details were settled

**To be confirmed by the boutique**, like those of section 2.

Cost and profit

- The cost is typed for each bottle size, beside its price, by someone who holds
  `finance.view` and `finance.manage`. Nothing is computed from purchases.
- It covers whatever the owner decides to count (perfume, bottle, packaging,
  work). The free bottle of a loyalty rule costs the same as a sold one.
- The first cost declared also covers earlier sales. A later change applies from a
  chosen date, today unless changed. Earlier sales keep the earlier cost.
- While a bottle sold has no cost, **no profit is shown** for the period, rather
  than one that is too high.
- Margin = sales − refunds − VAT − cost. Net profit = margin − expenses.
- A refund counts on the day it is made. A bottle back in stock gives its cost
  back; a broken one does not.
- Buying stock is not an expense: the cost counts when the bottle is sold.
  Purchases of the period are shown separately.
- Stock losses and drawer differences are shown, but are **not** taken off the
  profit.

VAT

- One rate for all perfumes, empty by default (no VAT).
- Prices **include** VAT: setting a rate never changes what the customer pays.
- Rate and amount are kept with each sale. Changing the rate leaves past receipts
  as they were. Fiscal stamp: not handled.

Cash drawer

- Opening it is not required to sell; the till reminds the seller. Sales made
  while it is closed are added to the amount expected at the next opening.
- Whoever holds `cash.manage` without `finance.view` counts **without** being told
  the expected amount or the difference.
- The part of the count not left in the drawer is considered taken away.
- A closed count never changes. An expense paid from the drawer and cancelled
  later corrects the drawer only if it is still open.

## 4. Safe defaults (reversible, changeable in settings)

- **Deleting a customer** removes the card, the number, the notes and the loyalty from every
  screen, for good, free bottles not yet taken included: the window says how many before
  confirming. As with a perfume, the row stays in the database file, and in earlier
  backups: this is not an erasure of personal data. Sales keep
  the name written on their receipt, and every figure stays the same. The number can be
  used again. Only those who hold `customers.delete` can do it.
- **Features switched off** (`settings.manage`): they are hidden and refused, never erased.
  *Fidélité* needs *Clients*. *Caisse* is switched off only once the drawer is closed, and
  *Fournitures* only once no size takes an empty bottle off the stock.
  - Bottles sold while *Fidélité* is off **do not count** afterwards.
  - Sales made while *Caisse* is off are **not** added to the amount expected at the next
    opening: nobody was counting.
  - *Finances* off: costs already declared are kept, and sales made in the meantime are
    counted once it is back.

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

- **Backups**: every day unless changed, soon after the application opens, on the
  computer. The boutique should add a second folder on another disk: the screen says
  so until it is done, and a folder on the same disk does not count.
- **Backups kept**: the last 30 automatic ones in each folder. The others stay until
  someone deletes them.
- **Restoring** brings everything back to that moment, accounts and passwords
  included. Only the backup settings stay those of today.
- **Copy by WhatsApp**: to the number typed by whoever manages the backups. Eight digits
  are taken as Tunisian; anything doubtful is refused, since a wrong number would open a
  stranger's conversation. The file is not protected by a password.

- **Five permissions added** to those of the brief: importing data
  (`imports.manage`), reading the activity log (`audit.view`), exceeding the
  discount limit (`sales.discount`), installing updates (`updates.manage`, owner and
  administrators only by default) and counting the drawer (`cash.manage`). The last
  one is in the default roles of new installations only: an administrator
  gives it to roles that already exist.

## 5. Open questions

### Needed before Phase 5 (import)

**Q11. Sample files.** Two or three real Excel files and PDFs, with customer
names removed. The import works by configurable mapping, but it must be tested
against real layouts.
