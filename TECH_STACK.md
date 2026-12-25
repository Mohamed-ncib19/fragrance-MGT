# Technology stack

Versions were checked against the npm registry on 2026-12-24. All are free and
open source under permissive licences (MIT, ISC, Apache-2.0; fonts under OFL).

## Runtime

- **Electron 45** — application shell.
- **better-sqlite3 13** — the only native module. Ships N-API binaries, so there
  is no compiler requirement and no rebuild for Electron.
- **Drizzle ORM 0.45** — typed schema and queries. SQL migrations are generated
  by drizzle-kit, reviewed by hand and committed.
- **Zod 4** — validation of every operation, shared by forms and IPC.

## Interface

- **React 19**, **React Router 7**, **TanStack Query 5** (loading, caching and
  refresh of data read over IPC).
- **Tailwind CSS 4**, **shadcn/ui** on **Radix UI**, **Lucide** icons.
- **cn** (by the shadcn author): merges Tailwind classes. Bundled at build time.
- **React Hook Form 7** for forms, **Sonner** for notifications.
- **Recharts 3** for charts.
- Fonts bundled for offline use: **Gilda Display** (wordmark), **Hanken Grotesk**
  (everything else, with tabular figures).

## Documents

- **ExcelJS 4.4** writes Excel reports, with real numbers and dates. It is bundled
  into the main process. Phase 5 will also read files with it.
- PDF reports use Electron's own `printToPDF`, from a hidden window without
  scripts. No extra library.
- **yazl 3** and **yauzl 3** write and read backups, which are ordinary ZIP files.
  Both work on streams, so a large backup never sits in memory. yauzl does not check
  the ZIP checksums; the SHA-256 of the manifest does.

## Tooling

- **electron-vite 6** on **Vite 8**: one configuration for main, preload,
  renderer.
- **TypeScript 6.0**, not 7: typescript-eslint supports only versions below 6.1.
- **Vitest 5** for business logic, **Playwright** driving the real Electron app.
- **electron-builder 26** (NSIS), packaging the Electron copy in `node_modules`, and
  **electron-updater 6**, bundled like the other libraries.
- **GitHub Actions**, free for public repositories, with GitHub's own actions only,
  each pinned to a commit.

## Planned for later phases

- **ExcelJS** for XLSX reading. It does not read legacy
  `.xls`. The common alternative, SheetJS `xlsx`, is stuck at 0.18.5 on npm
  with known vulnerabilities; the maintained build is distributed from the
  vendor's own site. Decision to take in Phase 5, once we know whether the
  client has any `.xls` files. "Save as .xlsx" may be enough.
- **pdfjs-dist 6** — PDF text with positions, needed to rebuild tables. A page
  with images and no text is reported as scanned.
- **Papa Parse 5** — CSV, including `;` separators from French Excel.

## Deliberately not used

- **NestJS, Express, JWT, axios**: there is no HTTP layer.
- **bcrypt / argon2 packages**: Node's built-in scrypt is sufficient.
- **A monorepo**: one application, one package. Boundaries are enforced by lint.
- **Cloud services, telemetry, paid APIs**: none.
