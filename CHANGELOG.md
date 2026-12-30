# Changelog

Versions follow [semantic versioning](https://semver.org).

## [0.6.0] — 2026-12-30

### Added
- *Réglages, Fonctions*: the owner switches off what the boutique does not use (*Boutique*,
  *Fournitures*, *Clients*, *Fidélité*, *Caisse*, *Finances*, *Rapports*). It leaves the menu
  and the screens for everyone, and is refused by the services too. Nothing is erased.
- A customer can be deleted: the card, the number, the notes and the loyalty leave every
  screen for good, the sales keep the name. *Désactiver* stays, and is offered in the same window. A new permission,
  `customers.delete`, held by the owner and administrators, and by *Responsable* in new
  installations.
- The menu closes to its icons (button on its edge, or Ctrl+B) and stays as it was left. In a
  narrow window it opens over the screen.

### Changed
- The application is called **FragDesk**, with its own logo and icon. The name of the
  boutique stays in the corner of the menu, on the sign-in screen and on receipts.
- Backups are named `FragDesk …` and end in `.fragdesk`. Older `.miskbackup` files are still
  restored. The data folder keeps its name, so nothing moves.
- Past sales are grouped by day, and each line shows the perfumes with their picture, the
  customer, and what is out of the ordinary: a gift, a discount, a refund.
- Finances: the net profit first, then where the revenue goes, a chart by day or month with
  its figures as a table, expenses by category, and operations grouped by day.

## [0.5.0] — 2026-12-27

### Added
- *Boutique*: every perfume as a card, its stock on a coloured band, and how many bottles
  of each volume it still allows. The stock can be changed from there.
- *Copie par WhatsApp* among the backups: prepares a copy, opens WhatsApp Web on the
  owner's number and selects the file, ready to be dragged into the conversation.
- A backup can be dropped on the *Sauvegardes* screen to be restored, after the same
  checks and the same password as before.

### Changed
- Customers: the list on the left, the chosen person's card on the right, with their
  loyalty counted up to the free bottle ("4 / 5").
- The first tab of the settings is now called *Général*, *Boutique* being the new screen.

## [0.4.0] — 2026-12-26

### Added
- Loyalty rules for chosen perfumes, chosen bottle volumes, or both. The free bottle can be
  kept within the same choice. A bottle counts for every rule it concerns, unless the owner
  has a rule keep its bottles to itself.
- *Vendre à ce client* on the page of a customer.
- The menu shows how many bottles wait in the cart while another screen is open.
- Past sales by day in one click: today, yesterday, the last seven days.
- A filter for the perfumes that run low.

### Changed
- Any bottle now counts under the first loyalty rule, where four different perfumes were
  needed. Bottles already bought and not yet used are counted again at once. A rule the
  owner renamed is left as it is.
- The whole menu fits on a laptop screen and in the smallest window, without scrolling.
- A click anywhere on a line opens the sale or the customer.
- Past sales say "Aujourd'hui" and "Hier", and mark a sale only when it was refunded.
- The settings can be saved from anywhere on their page.

### Fixed
- The activity log named a cash drawer by a raw date.

## [0.3.1] — 2026-12-26

### Fixed
- Loyalty progress did not say what it counts. It now reads "2 parfums différents sur 4",
  and explains why a perfume bought again does not move it.
- The list of customers showed the number of sales as purchases, and no progress before
  a reward was earned. It now shows bottles, sales and progress.

### Added
- A warning on a loyalty rule that asks for more different perfumes than the shop sells.

## [0.3.0] — 2026-12-26

### Added
- Deletion of perfumes, bottle sizes, supplies and suppliers. What is left in stock goes
  out by a recorded movement; past sales, receipts, figures and purchases stay.
- A missing bottle size can be added from the form of a perfume.
- Starting quantity in the form of a new supply.

### Changed
- Perfumes and their stock share one screen. Ingredients, empty bottles and packaging
  have their own, *Fournitures*, which can stay empty.
- One small window adds, removes or corrects a quantity and shows the result before
  saving. It replaces three forms.
- Costs are folded away in the form of a perfume.

### Removed
- Entry of several articles in one delivery: each article is added on its own line.

### Fixed
- The home page and the settings scrolled the whole window down to an empty area,
  taking the menu away.

## [0.2.0] — 2026-12-26

### Added
- A guide at the first sign-in of each person: it darkens the window, lights the real
  buttons one after the other and can be skipped. Seen again from *Aide*, which also
  explains the screen in front. It only speaks of what the person may do.
- Starting quantity in the form of a new perfume, recorded as a stock movement.

### Changed
- Menu in four named groups under one button for a new sale. Settings, users, roles,
  backups, activity log and application are tabs of a single entry, *Réglages*.
- The home page shows the next step to the first sale, then what can wait.
- Adding stock, counting and editing are buttons on each line, no longer in a menu.
- Shorter forms: what is rarely filled is folded away.
- One notification at a time.

## [0.1.0] — 2026-12-25

### Added
- Point of sale: search, bottle sizes, customer, discounts, change, receipt.
- Sales history, receipt reprint, refund by bottle with return to stock or loss.
- Perfumes with photo and a price per bottle size; sizes set by the administrator.
- Stock by movements: deliveries, preparations, counts, losses, suppliers, alerts.
- Customers with purchases, favourite perfumes and rewards.
- Loyalty rules: four different perfumes bought, the fifth free, and others.
- Limits on discounts and refunds in the settings.
- Dashboard, finances (revenue, costs, expenses, profit) and every operation behind them.
- Cost of each perfume and size, declared by the owner; VAT included in prices.
- Cash drawer: opening, evening count, difference.
- Reports by period on sales, perfumes, customers and stock, saved as PDF or Excel.
- Backups in one `.miskbackup` file: by hand anywhere, or every day or week on the
  computer and in a second folder (USB key, disk, network, synchronised folder).
- Restoration of a checked backup, from the application, from a new computer or
  from the recovery screen. The current data is saved first.
- Updates from GitHub Releases: found and downloaded in the background, checked by
  SHA-512, installed only on request and after a backup. Also from the recovery screen.
- First-launch setup in three steps, resumed if the application is closed midway.
- Owner recovery code, shown once.
- Login, password change, growing delay after repeated failures.
- Users, roles and individual permissions.
- Activity log that cannot be modified or erased.
- Boutique settings and logo.
- Recovery screens when the database is missing, damaged or too recent.
- Database migrations with a safety copy.
- An unexpected failure of the window is announced and can be recovered from.
