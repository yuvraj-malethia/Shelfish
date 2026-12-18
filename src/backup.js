// Daily backup: once a day, a dated copy of shelf.json goes to
// "<your folder>\Shelfish backups\YYYY-MM-DD\", and attached files (covers,
// screenshots, PDFs) are copied once into "Shelfish backups\files\". The last 30
// days are kept. Works offline; if the folder is inside Google Drive for
// Desktop (or OneDrive), that app uploads the copies when you're online.
const fs = require('fs');
const path = require('path');
const { isUntouched } = require('./seed');

const { TEST, BACKUP_FOLDER } = require('./edition');
const FOLDER = BACKUP_FOLDER; // 'Shelfish Test backups' in Shelfish Test
// Where backups were made before the rename (still found for a restore).
const FOLDERS = TEST ? [FOLDER] : [FOLDER, 'Shelf Bookmark backups']; // text-ok: a folder name

const CHECK_EVERY_MS = 60 * 60 * 1000; // look once an hour whether today's copy exists

// Cloud folders on this PC: a backup saved inside one goes to the cloud by
// itself, with no sign-in in Shelf. OneDrive tells Windows where it is
// (the OneDrive variables); Google Drive for Desktop shows up as a drive
// (G:\My Drive) or, in older versions, a "Google Drive" folder at home.
// SHELF_GDRIVE_DIR stands in for Google Drive in tests.
function cloudFolders() {
  const found = [];
  const add = (id, name, dir) => {
    if (!dir || found.some((f) => f.path.toLowerCase() === dir.toLowerCase())) return;
    try {
      if (fs.statSync(dir).isDirectory()) found.push({ id, name, path: dir });
    } catch {
      // not there
    }
  };
  for (const key of ['OneDrive', 'OneDriveConsumer', 'OneDriveCommercial']) add('onedrive', 'OneDrive', process.env[key]);
  if (process.env.SHELF_GDRIVE_DIR !== undefined) {
    add('gdrive', 'Google Drive', process.env.SHELF_GDRIVE_DIR); // text-ok: product and folder names
  } else {
    for (const letter of 'DEFGHIJKLMNOPQRSTUVWXYZ') add('gdrive', 'Google Drive', path.join(`${letter}:\\`, 'My Drive')); // text-ok: product and folder names
    const home = process.env.USERPROFILE || '';
    if (home) add('gdrive', 'Google Drive', path.join(home, 'Google Drive', 'My Drive')); // text-ok: product and folder names
    if (home && !found.some((f) => f.id === 'gdrive')) add('gdrive', 'Google Drive', path.join(home, 'Google Drive')); // text-ok: product and folder names
    // Linux has no official OneDrive or Drive app; the common unofficial ones
    // (onedrive, rclone, Insync) sync into a folder in your home.
    if (process.platform === 'linux' && process.env.HOME) {
      add('onedrive', 'OneDrive', path.join(process.env.HOME, 'OneDrive'));
      for (const name of ['Google Drive', 'GoogleDrive', 'gdrive']) add('gdrive', 'Google Drive', path.join(process.env.HOME, name)); // text-ok: product and folder names
    }
  }
  return found.filter((f, i) => found.findIndex((g) => g.id === f.id) === i); // one of each
}

// The cloud a folder is inside, or null.
function cloudOf(folder, clouds = cloudFolders()) {
  const f = String(folder || '').toLowerCase();
  return clouds.find((c) => f === c.path.toLowerCase() || f.startsWith(c.path.toLowerCase() + path.sep)) || null;
}

function createBackup(store) {
  const settings = () => store.getAll().settings.backup;
  const update = (changes) => store.setSetting('backup', { ...settings(), ...changes });

  function today() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function root() {
    return settings().folder ? path.join(settings().folder, FOLDER) : '';
  }

  // force: back up even if today's copy already exists ("Back up now").
  function run(force = false) {
    const { folder, keep, last } = settings();
    if (!folder || (!force && last === today())) return status();
    // A shelf nobody has used yet (a new PC's examples) has nothing worth
    // keeping, and its copy could replace today's real backup from your old PC.
    if (isUntouched(store.getAll())) return status();
    try {
      const dayDir = path.join(root(), today());
      const filesOut = path.join(root(), 'files');
      fs.mkdirSync(dayDir, { recursive: true });
      fs.mkdirSync(filesOut, { recursive: true });
      fs.copyFileSync(store.file, path.join(dayDir, 'shelf.json'));
      for (const name of fs.readdirSync(store.filesDir)) {
        const target = path.join(filesOut, name);
        if (!fs.existsSync(target)) fs.copyFileSync(path.join(store.filesDir, name), target);
      }
      // Keep only the newest `keep` days.
      const days = fs.readdirSync(root()).filter((name) => /^\d{4}-\d{2}-\d{2}$/.test(name)).sort();
      for (const old of days.slice(0, Math.max(0, days.length - keep))) {
        fs.rmSync(path.join(root(), old), { recursive: true, force: true });
      }
      update({ last: today(), lastAt: new Date().toISOString(), error: '' });
    } catch (err) {
      update({ error: err.message }); // e.g. the drive isn't plugged in; tried again next hour
    }
    return status();
  }

  function status() {
    const { folder, lastAt, error } = settings();
    const clouds = cloudFolders();
    const cloud = cloudOf(folder, clouds);
    return { folder, root: root(), lastAt, error, clouds, cloud: cloud ? cloud.name : '' };
  }

  return {
    run,
    status,
    root,
    setFolder(folder) {
      update({ folder, last: '', error: '' });
      return run(true);
    },
    // "Back up to OneDrive / Google Drive": the cloud folder, found again here
    // (never a path from the page).
    useCloud(id) {
      const cloud = cloudFolders().find((c) => c.id === id);
      return cloud ? this.setFolder(cloud.path) : status();
    },
    // The newest real backup in a cloud folder (a shelf from your other PC),
    // or null: { cloud, file, day, count }.
    findInClouds() {
      let best = null;
      for (const cloud of cloudFolders()) for (const folder of FOLDERS) {
        const dir = path.join(cloud.path, folder);
        let days = [];
        try {
          days = fs.readdirSync(dir).filter((name) => /^\d{4}-\d{2}-\d{2}$/.test(name)).sort().reverse();
        } catch {
          continue;
        }
        for (const day of days) {
          const file = path.join(dir, day, 'shelf.json');
          try {
            const data = JSON.parse(fs.readFileSync(file, 'utf8'));
            if (!Array.isArray(data.items) || isUntouched({ items: data.items, log: data.log || [] })) continue;
            if (!best || day > best.day) best = { cloud, file, day, count: data.items.length };
            break;
          } catch {
            // unreadable: try the day before
          }
        }
      }
      return best;
    },
    // Where a new shelf's backups go: OneDrive when this PC has it, else Documents.
    defaultFolder(documents) {
      const onedrive = cloudFolders().find((c) => c.id === 'onedrive');
      return onedrive ? onedrive.path : documents;
    },
    schedule() {
      setTimeout(() => run(), 15000);
      setInterval(() => run(), CHECK_EVERY_MS);
    },
  };
}

module.exports = { createBackup, cloudFolders, cloudOf };
