// Shelfish Test: a second copy of the app, installed beside the real one, for
// trying a new version as a brand-new user (npm run dist:test). It has its
// own name and data folder (%APPDATA%\Shelfish Test), and it keeps away from
// everything of the real Shelfish: it never moves a shelf in from Shelf
// Bookmark, backs up into its own "Shelfish Test backups" folder (and never
// offers to restore the real backups), has no Google sign-in and never
// offers updates. The build sets "edition": "test" in its package.json;
// SHELF_EDITION=test does the same for tests.
const pkg = require('../package.json');

const TEST = (process.env.SHELF_EDITION || pkg.edition || '') === 'test';

module.exports = { TEST, BACKUP_FOLDER: TEST ? 'Shelfish Test backups' : 'Shelfish backups' };
