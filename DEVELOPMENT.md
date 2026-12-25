# Development

## Commands

| Command | Does |
|---|---|
| `pnpm dev` | Application with live reload |
| `pnpm check` | Types, lint and core tests, in parallel |
| `pnpm test:e2e` | Builds, then drives the real application with Playwright |
| `pnpm db:generate --name <name>` | Writes a migration after a schema change |
| `pnpm db:check` | Checks the migration history |
| `pnpm dist:dir` | Packaged application, without installer |
| `pnpm dist` | Windows installer |
| `pnpm test:packaged <folder>` | Starts a packaged application and checks it |
| `node scripts/check-release.mjs` | Says whether the version may be published |

No environment variable is needed, so there is no `.env` file.

## Data

`pnpm dev` uses the same folder as the installed application:
`%APPDATA%\Misk Fragrance`. To work on separate data:

```
pnpm dev -- --user-data-dir=C:\temp\misk-test
```

End-to-end tests always use temporary folders. Never put real customer data in a
test.

## Adding an operation

1. Input schema in `src/shared/schemas.ts`.
2. Declaration in `src/shared/ipc/contract.ts`, with its permission.
3. Name in `src/shared/ipc/channels.ts`.
4. Service in `src/core/services/`: check the permission again, write inside
   `db.write(...)`, and record the audit row in the same transaction.
5. Handler in `src/core/app/application.ts`.

A test fails if one of these is missing.

## Adding a screen

1. Route in `src/renderer/src/app.tsx`, under its `Guard`.
2. Line in `src/renderer/src/lib/navigation.ts`: in a group of the menu, or in
   `SETTINGS` when it is set once and rarely changed.
3. If it needs explaining, its steps in `src/renderer/src/lib/guide.ts`. A step points
   at an element carrying `data-guide="…"` (or `<Panel guide="…">`). A test fails when
   a step points at nothing.

The guide of the first sign-in is remembered with the account (`users.guide_seen_at`).

## Changing the database

1. Edit `src/core/db/schema.ts`, then run `pnpm db:generate --name <name>`.
2. Read the generated SQL before committing it.
3. Never edit a migration that has been released. Add a new one.

A table that records history (movements, payments, audit) also needs triggers
refusing `UPDATE` and `DELETE`, as in `drizzle/0001_ledger_protection.sql`.

## Tests

- `tests/core` runs the business logic on real SQLite files, without Electron.
- `tests/e2e` runs the built application. Screenshots go to
  `test-results/screens`.
- `scripts/test-installer.mjs` installs, updates and uninstalls the application for
  real. It runs on GitHub's computers at each push and refuses to run elsewhere.

## If packaging fails with EBUSY

An editor based on Electron (VS Code, Orca) may keep `.asar` files of the
`release` folder open. Close it, or package elsewhere:

```
pnpm exec electron-builder --win --dir --publish never --config.directories.output=C:\temp\misk-release
```

## Git

Work on `main`. `production` receives validated releases only and is never
force-pushed: see [RELEASE.md](RELEASE.md). Never commit databases, backups, client files or secrets.
