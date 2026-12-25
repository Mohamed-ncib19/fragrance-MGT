# Changelog

Versions follow [semantic versioning](https://semver.org).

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
