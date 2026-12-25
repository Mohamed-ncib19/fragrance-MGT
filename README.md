# Misk Fragrance

Windows desktop application for a perfume boutique that blends and sells its own
perfumes. It works without Internet, and all data stays on the computer.

## Status

Version 0.1.0, in development. **Not ready for daily use.**

Available: point of sale with receipts and refunds, perfumes and bottle sizes,
stock with preparations and suppliers, customers, loyalty, dashboard, finances,
cash drawer, reports with PDF and Excel export, backups and restoration, users and
permissions, activity log, settings, first-launch setup and recovery screens. The interface is in French.

Not built yet: imports, automatic updates. See [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md).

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
- [RELEASE.md](RELEASE.md) — release and update design
- [CHANGELOG.md](CHANGELOG.md)
