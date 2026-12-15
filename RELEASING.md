# Releasing Shelfish

People keep years of reading in Shelfish. Every release follows these steps, so
a fix never breaks something else and a bad release can be undone.

## Every change

Each change goes through a pull request that says:

- **What changed and why**, in plain words.
- **Which files** it touches.
- **What could break** because of it.
- **How to test it by hand.**
- **How to undo it** if something goes wrong.

Every bug fix comes with a test that fails without the fix. Changes nobody
asked for stay out of a fix, unless they prevent data loss.

## Checklist before every release (about 15 minutes)

1. **What's new** (`WHATS_NEW` in `src/renderer/about.js`) has a line for
   everything in this version, written for people who use the app.
2. **Version** in `package.json` and `package-lock.json` (for example
   `npm version 3.2.1 --no-git-tag-version`).
3. **`npm test`** passes on your PC. It ends with "Your real shelf was not
   touched." The pull request runs the same tests on Windows and Linux.
4. **Build and install it over your own copy** (`npm run dist`, then
   `dist/Shelfish-Setup.exe`) and spend 10 minutes with it:
   - Your shelf is all there and What's new opens once.
   - Add a link with **+** (title and picture fill in), then Undo a delete.
   - Tap a ribbon (+1), then Undo.
   - Reading: search, Library, a Book page. Delete a Gallery picture, find it
     in the Trash, restore it.
   - Backups: **Back up now** works.
   - About: **Check for updates** answers; **Report a problem** opens the form.
   - Close Shelfish and open it again: same size and place.
5. **Big releases** (a new 3.x): a test version first (below), and a restore
   drill (below).
6. Pull request -> tests pass -> merge -> tag `vX.Y.Z` -> GitHub builds a draft
   release -> write the notes -> **Publish**.
7. **After publishing:** the website's download buttons give the new version,
   and an older Shelfish's Check for updates finds it.

## Test versions (beta)

A test version reaches only the people who ticked **Get test versions early**
in About. Everyone else, and the website, only ever get finished versions:
GitHub's "latest release" never points at a pre-release.

1. Set the version to a test number, for example `3.2.0-beta.1`. Its What's
   new is the one written for `3.2.0`.
2. Tag that commit `v3.2.0-beta.1` and push the tag. The release workflow
   builds it and makes a **draft pre-release**. Publish it with **Set as a
   pre-release** still ticked.
3. Testers get it within 6 hours, or at once with Check for updates. The very
   first time, a tester installs the test version by hand from its release
   page, because only versions with the switch can be offered test versions.
4. A problem? Fix it and publish `3.2.0-beta.2`.
5. All good after a few days: set the version to `3.2.0` and release it as
   usual. Testers are offered it too, so nobody stays on a test version.

## Restore drill (before every big release)

The tests restore backups on fake folders. Once per big release, do it for
real, the way someone whose laptop died would:

1. On your PC: Backups -> **Back up now**. Note how many things you have and
   pick three to check: a book's page, a Gallery picture, a character.
2. Get a clean Windows: a new Windows user account (Settings -> Accounts ->
   Other users), another PC, or the Linux side of a dual boot.
3. There, sign in to the same OneDrive or Google Drive, or copy the
   "Shelfish backups" folder over on a USB stick.
4. Install Shelfish from the website.
   - With OneDrive or Google Drive, the welcome says **Welcome back**:
     restore.
   - Otherwise: Backups -> **Restore**, and pick `shelf.json` in the newest
     day's folder.
5. Check: the count, covers, the three things you picked, an attached file
   opens, the Log's calendar, the Trash.
6. Delete the test account (or uninstall Shelfish there).

## When a release goes wrong (rollback)

**Still a draft:** delete the draft release and its tag on GitHub. Nobody has
it.

**Already published:**

1. **Stop it spreading.** Edit the release on GitHub and tick **Set as a
   pre-release**. The download buttons and everyone's update check go back to
   the version before it at once. (Testers can still see it.)
2. **Fix it forward.** Undo the bad change with `git revert` (never rewrite
   `main`) or fix it, and release it as the next number, for example
   `3.2.1`. The update check only offers newer numbers, so a fix must always
   get a new one.
3. **Someone needs the old version now:** they install the previous
   installer from the Releases page over the bad one. Their shelf stays.
   - Before each new version first opens a shelf, it keeps a copy:
     `shelf.json.before-<version>` in the data folder (the ... menu -> Show
     data file opens it). That copy is the shelf exactly as the older
     version left it.
   - A shelf saved by a newer Shelfish opens read-only in an older one
     (3.2.0 and later), so going back can't damage it.
4. Write what happened and how it was fixed in the next release notes.
