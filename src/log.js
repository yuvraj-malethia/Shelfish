// The error log: <data folder>\logs\shelfish.log. It holds a line each time
// Shelfish starts (version, Windows version) and the errors it meets, never
// your items, notes or settings. Past ~1 MB the file becomes shelfish.old.log
// and a new one starts, so it never grows big. "Report a problem" (About)
// copies the last lines so you can send them.
const fs = require('fs');
const os = require('os');
const path = require('path');

const MAX_BYTES = 1024 * 1024;

function createLog(dataDir) {
  const dir = path.join(dataDir, 'logs');
  const file = path.join(dir, 'shelfish.log');

  function write(level, where, message) {
    const text = String(message && message.stack ? message.stack : message).slice(0, 4000);
    const line = `${new Date().toISOString()} ${level.toUpperCase()} [${where}] ${text.replace(/\r?\n/g, '\n    ')}\n`;
    try {
      fs.mkdirSync(dir, { recursive: true });
      if (fs.existsSync(file) && fs.statSync(file).size > MAX_BYTES) {
        fs.renameSync(file, path.join(dir, 'shelfish.old.log'));
      }
      fs.appendFileSync(file, line);
    } catch {
      // A log that can't be written must never break the app.
    }
  }

  return {
    file,
    dir,
    info: (where, message) => write('info', where, message),
    error: (where, message) => write('error', where, message),
    // The last `count` lines (for Report a problem).
    recent(count = 60) {
      try {
        return fs.readFileSync(file, 'utf8').trimEnd().split('\n').slice(-count).join('\n');
      } catch {
        return '';
      }
    },
    // What a problem report starts with: no names, no paths with your user name.
    about(version) {
      return [
        `Shelfish ${version}`,
        `${process.platform === 'linux' ? 'Linux' : 'Windows'} ${os.release()} (${os.arch()})`,
        `Electron ${process.versions.electron}`,
      ].join('\n');
    },
  };
}

module.exports = { createLog };
