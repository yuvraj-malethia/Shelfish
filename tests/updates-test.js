// The installed app must find its release page. electron-builder leaves the
// "build" section out of the package.json it packs, so the update check may
// not depend on it (3.0.0 to 3.1.2 did, and always said "No release page").
// Asks a fake GitHub (a local server), never the real one.
const { app } = require('electron');
const http = require('http');
const path = require('path');
const fs = require('fs');

let pass = 0; let fail = 0;
const check = (label, ok, extra = '') => { ok ? pass++ : fail++; console.log(ok ? 'PASS' : 'FAIL', label, extra); };

const root = path.join(__dirname, '..');
const real = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const packed = { ...real };
delete packed.build; // what the installed app's package.json looks like

app.whenReady().then(async () => {
  try {
    // Load updates.js as the installed app does: with the packed package.json.
    const Module = require('module');
    const load = Module._load;
    Module._load = function (request, parent, ...rest) {
      if (request === '../package.json' && parent && parent.filename.endsWith('updates.js')) return packed;
      return load.call(this, request, parent, ...rest);
    };
    const asked = [];
    const server = http.createServer((req, res) => {
      asked.push(req.url);
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ tag_name: 'v99.0.0', html_url: 'https://github.com/yuvraj-malethia/Shelfish/releases/tag/v99.0.0' }));
    }).listen(0, '127.0.0.1');
    await new Promise((r) => server.once('listening', r));
    process.env.SHELF_UPDATE_API = `http://127.0.0.1:${server.address().port}`;
    const { checkForUpdate, repoOf } = require(path.join(root, 'src', 'updates.js'));
    Module._load = load;

    check('the packed package.json has no build section (like the installed app)', !('build' in packed));
    check('it still names the GitHub repo', JSON.stringify(repoOf(packed)) === JSON.stringify({ owner: 'yuvraj-malethia', repo: 'Shelfish' }), JSON.stringify(repoOf(packed)));
    check('the same repo the releases are published to', repoOf(packed).repo === real.build.publish[0].repo && repoOf(packed).owner === real.build.publish[0].owner);
    const result = await checkForUpdate();
    check('Check for updates works without it', !result.error && result.newer === true && result.latest === '99.0.0', JSON.stringify(result));
    check('and asks for that repo\'s newest release', asked[0] === '/repos/yuvraj-malethia/Shelfish/releases/latest', asked[0]);
    server.close();
  } catch (err) {
    fail++;
    console.log('FAIL crashed', err.message);
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  app.exit(0);
});
