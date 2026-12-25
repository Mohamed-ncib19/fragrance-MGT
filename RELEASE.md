# Releases and updates

## Publish a version

1. On `main`, choose the number in `package.json`:
   `1.0.1` for fixes, `1.1.0` for new features, `2.0.0` for breaking changes.
2. In `CHANGELOG.md`, add the section `## [1.0.1] — 2027-01-12`.
3. In `resources/release-notes.md`, write what changes **for the boutique, in
   French**. The first line is `# Version 1.0.1`. This text is shown in the
   application and on the download page.
4. Commit, push `main`, and wait for the *Verify* workflow to be green.
5. Move `production` to that commit:

   ```
   git push origin main:production
   ```

`production` holds published versions only. It is never force-pushed.

The number is chosen by hand, not taken from a counter: it tells the boutique
whether an update is a fix or a new feature.

## What the push does

`.github/workflows/release.yml`:

1. **Version**: refused unless the number is valid, never used, higher than every
   published one, and described in both files.
2. **Verify** (`verify.yml`, the same as on `main`): types, lint, unit tests,
   migrations, window tests. On a second computer, the installer is built, then
   used for real: first installation, a shop created, a download cut in the middle,
   an altered download, an update, the data still there, uninstallation. When a
   previous version is published, the test starts from it.
3. **Publish**: the files that passed, not new ones, go to a **draft**, then the draft
   is published and tagged. Installed copies never see a partial release.
4. The files are downloaded again without an account and compared.

A failure at any step before *Publish* leaves the download page unchanged. Fix on
`main`, then push again.

## In the application

- Looks for a version 10 seconds after opening, every 4 hours, and on request
  (*À propos*). Being offline is not an error.
- Downloads in the background, then shows *Mise à jour prête* to people holding the
  right `updates.manage`.
- Installs only after confirmation. Waiting has no limit, and closing the application
  installs nothing.
- Refuses while a sale is in the cart.
- Makes a backup before installing (*Avant une mise à jour de l'application*). If it
  fails, nothing is installed. The migration runner copies the database again if its
  structure changes.
- A download that is cut or altered is refused: the current version stays.
- The recovery screen has the same panel, without signing in. If a version cannot
  open the data, the next one can still be installed.

## Public repository

The application downloads updates without credentials, so the releases must be
public. This repository is public: the source code is visible to all. To make it
private, publish the releases in a separate public repository and change `publish` in
`electron-builder.yml`. **Do it before that**: installed copies only know the address
they were built with, so they need one last version at the old address.

Renaming the repository or the account has the same effect: avoid it.

## Unsigned installer

Without a code-signing certificate:

- Windows SmartScreen shows "Windows protected your PC" at first installation. The
  user clicks *More info*, then *Run anyway*.
- Some antivirus products may delay or question the installer.
- Each update is checked against the SHA-512 of `latest.yml`, but no publisher's
  signature can be verified. The security of updates therefore depends on the GitHub
  account: **enable two-factor authentication**.

A certificate can be added later without changing the update mechanism.

## Withdrawing a bad version

Publish a higher version containing the previous code. A number is never used twice.

Meanwhile, marking the bad release as *pre-release* on GitHub hides it from copies
that have not installed it yet.

A database already migrated by the newer version is not opened by older code: restore
the backup made before the update if needed.
