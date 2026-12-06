// The installed app must find its release page. electron-builder leaves the
// "build" section out of the package.json it packs, so the update check may
// not depend on it (3.0.0 to 3.1.2 did, and always said "No release page").
// Asks a fake GitHub (a local server), never the real one.
//
// Two ways to run it:
//   npm test -- updates          from the source, with the package.json trimmed
//                                the way the installer trims it;
//   SHELF_PACKED_APP=<app.asar> electron tests/updates-test.js
//                                inside a built app (GitHub does this after
//                                electron-builder --dir): its own package.json
//                                and its own code, exactly what people install.
const { app } = require('electron');
const http = require('http');
const path = require('path');
const fs = require('fs');

let pass = 0; let fail = 0;
const check = (label, ok, extra = '') => { ok ? pass++ : fail++; console.log(ok ? 'PASS' : 'FAIL', label, extra); };

const root = path.join(__dirname, '..');
const real = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const packedApp = process.env.SHELF_PACKED_APP && path.resolve(process.env.SHELF_PACKED_APP);

app.whenReady().then(async () => {
  try {
    const asked = [];
    const server = http.createServer((req, res) => {
      asked.push(req.url);
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ tag_name: 'v99.0.0', html_url: 'https://github.com/yuvraj-malethia/Shelfish/releases/tag/v99.0.0' }));
    }).listen(0, '127.0.0.1');
    await new Promise((r) => server.once('listening', r));
    process.env.SHELF_UPDATE_API = `http://127.0.0.1:${server.address().port}`;

    let updates;
    let packed;
    if (packedApp) {
      // Electron reads inside app.asar like a folder.
      packed = JSON.parse(fs.readFileSync(path.join(packedApp, 'package.json'), 'utf8'));
      updates = require(path.join(packedApp, 'src', 'updates.js'));
      console.log('Built app:', packedApp, 'version', packed.version);
      check('the built app is this version', packed.version === real.version, packed.version);
    } else {
      packed = { ...real };
      delete packed.build; // what the installed app's package.json looks like
      const Module = require('module');
      const load = Module._load;
      Module._load = function (request, parent, ...rest) {
        if (request === '../package.json' && parent && parent.filename.endsWith('updates.js')) return packed;
        return load.call(this, request, parent, ...rest);
      };
      updates = require(path.join(root, 'src', 'updates.js'));
      Module._load = load;
      check('the trimmed package.json has no build section (like the installed app)', !('build' in packed));
    }
    const { checkForUpdate, repoOf } = updates;
    const home = JSON.stringify({ owner: real.build.publish[0].owner, repo: real.build.publish[0].repo });

    check('it names the repo the releases are published to', JSON.stringify(repoOf(packed)) === home, JSON.stringify(repoOf(packed)));
    check('even with no address at all, it falls back to that repo', JSON.stringify(repoOf({})) === home);
    const result = await checkForUpdate();
    check('Check for updates finds the newer version', !result.error && result.newer === true && result.latest === '99.0.0', JSON.stringify(result));
    check('by asking for that repo\'s newest release', asked[0] === '/repos/yuvraj-malethia/Shelfish/releases/latest', asked[0]);
    server.close();
  } catch (err) {
    fail++;
    console.log('FAIL crashed', err.message);
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  app.exit(fail ? 1 : 0);
});
