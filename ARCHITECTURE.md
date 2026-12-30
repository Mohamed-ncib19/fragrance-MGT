# Architecture

FragDesk is an offline-first Windows desktop application. One process owns
the data, one window displays it, and nothing in the window can reach the data
except through a fixed list of checked operations.

## 1. Principles taken from earlier work

An earlier desktop project was studied, read-only, before starting.

### Kept (adapted, not copied)

- **Money as integer millimes** (1 TND = 1000) and **quantities as integer
  thousandths** of a unit. No floating point in stored values.
- **Append-only stock ledger**: quantity on hand is the sum of movements, never
  a stored number that can drift.
- **Idempotency key per form** (`client_ref`), so a double click cannot book the
  same operation twice.
- **better-sqlite3 v13**, whose N-API binary loads in Node and in Electron
  without a rebuild step.
- **Release flow** `production` branch → GitHub Actions → GitHub Release →
  electron-updater, with one publishing step so the feed is never half-updated.
- **Per-user one-click NSIS installer** that never deletes application data.
- UI habits: one shell with side navigation, a shared UI kit, drawers for
  details, skeletons, error states with a retry, useful empty states.

### Decided for Misk

- **No local HTTP server**: Electron IPC only, nothing listens on a port.
- **Versioned migrations** with a safety copy.
- **Granular permissions** rather than two fixed roles.
- **Safe restore**: always a copy first, and a rollback if the restored file
  fails its checks.
- **Local business day**: the date is stored on every transaction, so a sale at
  00:30 never lands on the wrong day because of a UTC conversion.
- **Audit inside the transaction**: an operation and its audit row succeed or
  fail together.
- **Renderer sandbox enabled.**
- **Its own design system**: shadcn/ui on Radix with a light theme.

## 2. Processes

```
┌──────────────────────── Main process (Node) ───────────────────────┐
│  main/      window, IPC registration, session, updater, OS dialogs │
│  core/      services → database (better-sqlite3 + Drizzle)         │
└───────────────▲────────────────────────────────────────────────────┘
                │ ipcMain.handle("domain.action")  — listed channels only
┌───────────────┴──────────── Preload (sandboxed) ───────────────────┐
│  window.misk.<domain>.<action>(input)   one function per operation │
└───────────────▲────────────────────────────────────────────────────┘
┌───────────────┴──────────── Renderer (React) ──────────────────────┐
│  screens, forms, charts — no Node, no SQL, no file system          │
└────────────────────────────────────────────────────────────────────┘
```

SQLite calls are synchronous and take well under a millisecond at this scale.
Backups are compressed and checked in small pieces, so the window stays responsive.
Only the copy of the database itself blocks, 0.6 second for five years of sales.

## 3. Source layout

```
src/
  shared/     types, Zod contracts, permission list, money and date helpers
              (no Node, no DOM: usable everywhere)
  core/       business logic; never imports Electron, so tests run it directly
    db/         schema, connection, migration runner
    services/   one file per domain
    documents/  report layout, written as Excel or as the page printed to PDF
    import/     readers → extractors → mappers → rules → validation → execution
    backup/     backup format, verification, restore
  main/       Electron only: window, IPC binding, updater
  preload/    the bridge
  renderer/   React application
drizzle/      SQL migrations (generated, reviewed, committed)
tests/        core tests (Vitest) and end-to-end tests (Playwright on Electron)
```

Dependency rule, checked by ESLint: `renderer → shared`, `main → core → shared`.
`core` may not import `electron`; `renderer` may not import `core` or `main`.

## 4. Life of an operation

1. A screen calls `misk.users.create(input)`.
2. Preload forwards it on the channel `users.create`. The list of functions is
   fixed at build time; there is no generic "send anything" function.
3. Main checks that the message comes from the application's own page.
4. Main reads the session, then reloads the user and their permissions **from the
   database**. A deactivated user or a removed permission takes effect on the
   very next action.
5. The registry checks the permission declared in the contract.
6. Main validates `input` with the Zod schema of the operation's contract. This
   comes after the permission, so a refused user learns nothing about the form.
7. The service checks it **again**, runs in one immediate transaction, and writes
   its audit row in the same transaction.
8. The result comes back as `{ ok: true, data }` or
   `{ ok: false, error: { code, message, fields? } }`. Unexpected errors are
   logged locally and shown as a generic message, never as a stack trace.

An operation declared without a permission must be marked `public` (setup,
login) or `authenticated` explicitly. A test fails if any operation omits it.

## 5. Security decisions

- `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`.
- Strict Content-Security-Policy; the app loads no remote content. Fonts and
  icons are bundled.
- Navigation and new windows are blocked; `https` links open in the browser.
- Passwords: scrypt (Node's built-in, no native dependency), random salt,
  parameters stored with the hash so the cost can be raised later.
- Sessions live in the main process memory. No token ever reaches the renderer.
  Closing the application signs the user out.
- Repeated failed logins lock the account for a growing delay. Passwords are
  verified one at a time, so attempts sent together cannot slip past the lock.
- The page is served from `misk://app/`, never from `file://`. In the packaged
  application, Electron fuses forbid running it as plain Node and loading code
  from anywhere but `app.asar`, whose integrity is checked.
- File paths are never accepted from the renderer: main opens the system dialog
  and passes on only what the user picked. A backup to restore is named by a token.
  One exception, a backup dropped on the window: the page hands over the file object
  the person gave it, and the preload script alone asks Electron for its path. A file
  made up by a script has none and is refused.
- A backup file is not trusted: only expected names are accepted inside it, and
  none of them becomes a path.
- Updates come from one address, written in the package. Each download is checked by
  SHA-512; nothing is installed without a click by someone holding `updates.manage`,
  nor before a backup has succeeded. See [RELEASE.md](RELEASE.md).
- `backups.manage` is as strong as the owner's account: a backup holds everything,
  and restoring one replaces the accounts. Restoring asks for the password again.

The SQLite file itself is not encrypted. Someone with access to the Windows
session can copy it. **Backups are not encrypted either**: they hold the customers
and the accounts, and belong in a private place. Protect the Windows account with a password, and use
BitLocker if the machine could be stolen.

### Features switched off

`src/shared/features.ts` lists what the owner can switch off. `business_settings` holds the
keys that are off, so a feature added later starts switched on. `requirePermission` refuses
an operation whose feature is off, whoever asks; the session carries the same list for the
menu and the screens (`useUser().has`). `can` already takes it into account, except in
the lists of rights, where `holds` gives the permission alone. Data is never erased.

## 6. Data location

`%APPDATA%\Misk Fragrance\`

```
data/misk.sqlite     live database (WAL mode)
data/install.json    marker proving a database existed here
attachments/         logo, product images
backups/             automatic and safety copies
temp/                backup being written or checked, emptied at each start
logs/                technical logs, no business data
```

Updating or uninstalling the application does not touch this folder.

The application was called Misk Fragrance until 0.5.0. The folder, the database file, the
`misk://` scheme, the package name and the installer's `appId` keep the old name on
purpose: changing one of them would lose the data or install a second application.

## 7. Startup states

Before showing anything, main decides which state it is in:

| State | Condition | Screen |
|---|---|---|
| `fresh` | no database, no marker | setup wizard |
| `setup_in_progress` | database exists, setup not completed | wizard, resumed |
| `ready` | setup completed | login |
| `database_missing` | marker present, database gone | recovery |
| `database_corrupt` | integrity check fails | recovery |
| `database_too_new` | written by a newer version | "update the application" |
| `migration_failed` | migration rolled back | recovery, data intact |

An empty database is created only in the `fresh` state. In every other state the
application stops and explains, instead of quietly starting over.

Without usable data (`fresh`, `setup_in_progress`, `database_missing`,
`database_corrupt`, `migration_failed`) a backup can be restored without signing in:
there is no account to sign in with, and the restored one asks for a password. Data
written by a newer version is never replaced.

## 8. Backup and restoration

A `.fragdesk` file (`.miskbackup` until 0.5.0, still read) is a ZIP with `manifest.json` (format version, size and SHA-256
of every other file), `database.sqlite` and `attachments/`. It is written under a
temporary name, read again from end to end, then renamed: a file with its final name
is complete.

Automatic backups run half a minute after the start, then whenever one is due, on the
computer and in the second folder. An unplugged disk is reported once a day and
caught up when it comes back. The last 30 are kept in each folder. Backups made by
hand or before a restoration are never deleted by the application.

*Copie par WhatsApp* writes an ordinary manual backup on the computer, opens
`web.whatsapp.com` on the owner's number in their own browser, and selects the file in
its folder. The person drags it into the conversation: no web page can be handed a file
by another program, and WhatsApp has no free way to receive one automatically. The
application cannot see whether it was sent, so it never counts it as a copy kept
elsewhere. The address holds the number and nothing else.

Restoring (`src/core/backup/restore.ts`):

1. **Stage** — unpack into `temp/`, compare with the manifest, open the copy, bring it
   to the current database version, show what it holds and how many sales it lacks.
2. **Save** the current data. If that fails, nothing else happens.
3. **Prepare** the copy: today's backup settings and history, and the trace of the
   restoration, go into it.
4. **Swap** with a single rename. If the restored database does not open, the previous
   one comes back.

Every other operation is refused meanwhile, and everybody signs in again.
