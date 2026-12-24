# Releases and updates

> Status: **design**. The workflow is built in Phase 6. Nothing has been
> published, and no GitHub repository has been created for this project.

## Branches

- `dev` — daily work and tests.
- `production` — validated releases only. Created in Phase 6. Never force-pushed.

## Versions

Semantic versioning, set by hand in `package.json` and described in
`CHANGELOG.md`.

- `1.0.1` fixes, `1.1.0` new features, `2.0.0` breaking changes.

Releases are not numbered from the CI run counter, because the version must tell the boutique whether an update is a fix or a new feature.

## What a push to `production` will do

1. Read the version; stop unless it is valid and **strictly higher** than the
   latest release and its tag does not exist.
2. Install from the lockfile, then lint, type check, tests, migration check.
3. Build the application and the NSIS installer.
4. Check that `latest.yml` matches the version and the installer's checksum.
5. Create the release as a **draft**, upload the installer, blockmap and
   `latest.yml`, then publish and tag. Installed copies never see a partial
   release.

## In the application

- Check at startup, every 4 hours, and on demand. Being offline is not an error.
- Download in the background with progress; show the release notes.
- Install only after confirmation. The update can be postponed.
- Installation is refused while a sale is open or being saved.
- A backup is made before installing, and again by the migration runner if the
  database structure changes.
- If the download is interrupted or its checksum is wrong, the current version
  stays in place.

## Public repository

The application downloads updates without credentials, so the **releases** must be
public. Two options:

- **A separate public repository for releases only** (recommended): the source
  stays private. The workflow needs a token limited to that repository, stored as
  a GitHub Actions secret, never in the application.
- **One public repository**: simpler, but the source code is visible to all.

## Unsigned installer

Without a code-signing certificate:

- Windows SmartScreen shows "Windows protected your PC" at first installation. The
  user clicks *More info*, then *Run anyway*.
- Some antivirus products may delay or question the installer.
- electron-updater still verifies the SHA-512 of each download against
  `latest.yml`, but cannot verify a publisher's signature. The security of updates
  therefore depends on the security of the GitHub account: enable two-factor
  authentication.

A certificate can be added later without changing the update mechanism.

## Rolling back

Never delete a release or reuse a number. Publish a higher version containing the
previous code. A database already migrated by the newer version will not be opened
by older code; restore the backup made before the update if needed.
