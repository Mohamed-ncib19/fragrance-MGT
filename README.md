# FragDesk

Windows desktop application for a perfume boutique that blends and sells its own
perfumes, made for Misk Fragrance. It works without Internet, and all data stays on the computer.

## Status

Version 0.6.0: **for discovery and trials, not for daily use yet.**

**[Download the Windows installer](https://github.com/Mohamed-ncib19/fragrance-MGT/releases/latest)**.
Installation steps, in French, are on that page.

Available: point of sale with receipts and refunds, perfumes and bottle sizes,
stock with preparations and suppliers, customers, loyalty, dashboard, finances,
cash drawer, reports with PDF and Excel export, backups and restoration, users and
permissions, activity log, settings, features that can be switched off, first-launch setup, a guide at the first sign-in, recovery screens and automatic
updates. The interface is in French.

Not built yet: imports. See [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md).

## Start

Requires Windows 10 or 11, Node.js 22.12 or later, and pnpm 10.

```
pnpm install
pnpm dev
```

The first install downloads Electron and can take several minutes.

## Documents

- [DEVELOPMENT.md](DEVELOPMENT.md) — commands, tests, how to add an operation
- [ARCHITECTURE.md](ARCHITECTURE.md) — processes, security, data location
- [DATABASE.md](DATABASE.md) — tables, ledgers, migrations
- [BUSINESS_RULES.md](BUSINESS_RULES.md) — confirmed rules and open questions
- [TECH_STACK.md](TECH_STACK.md) — libraries and why
- [RELEASE.md](RELEASE.md) — how to publish a version, how updates work
- [CHANGELOG.md](CHANGELOG.md)
