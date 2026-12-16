// Beta channel: test versions (GitHub pre-releases, tags like v3.2.0-beta.1)
// reach only people who turned on "Get test versions early" in About.
// Everyone else, and every older Shelfish, only asks for releases/latest,
// which GitHub never points at a pre-release. A fake GitHub answers here.
const { app } = require('electron');
const http = require('http');
const Module = require('module');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const real = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const dir = process.env.SHELF_TEST_DIR;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0; let fail = 0;
const check = (label, ok, extra = '') => { ok ? pass++ : fail++; console.log(ok ? 'PASS' : 'FAIL', label, extra); };

// What the fake GitHub has published.
const page = (tag) => `https://github.com/yuvraj-malethia/Shelfish/releases/tag/${tag}`;
let stable = 'v3.1.5';
let releases = [
  { tag_name: 'v9.9.9', draft: true, prerelease: false, html_url: page('v9.9.9') }, // a draft: never offered
  { tag_name: 'v3.2.0-beta.2', draft: false, prerelease: true, html_url: page('v3.2.0-beta.2') },
  { tag_name: 'v3.2.0-beta.1', draft: false, prerelease: true, html_url: page('v3.2.0-beta.1') },
  { tag_name: 'v3.1.5', draft: false, prerelease: false, html_url: page('v3.1.5') },
];
const asked = [];
const server = http.createServer((req, res) => {
  asked.push(req.url);
  res.setHeader('Content-Type', 'application/json');
  if (req.url.endsWith('/releases/latest')) return res.end(JSON.stringify(releases.find((r) => r.tag_name === stable)));
  if (req.url.includes('/releases?')) return res.end(JSON.stringify(releases));
  res.statusCode = 404;
  res.end('{}');
});

// updates.js as a Shelfish of the given version would run it.
function updatesAs(version) {
  const file = require.resolve(path.join(root, 'src', 'updates.js'));
  delete require.cache[file];
  const load = Module._load;
  Module._load = function (request, parent, ...rest) {
    if (request === '../package.json' && parent && parent.filename === file) return { ...real, version };
    return load.call(this, request, parent, ...rest);
  };
  try {
    return require(file);
  } finally {
    Module._load = load;
    delete require.cache[file];
  }
}

app.setPath('userData', dir); // never %APPDATA%\Electron
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
require(path.join(root, 'src', 'main.js'));

app.once('browser-window-created', (_e, win) => win.webContents.once('did-finish-load', async () => {
  const js = (code) => win.webContents.executeJavaScript(code);
  const saved = () => JSON.parse(fs.readFileSync(path.join(dir, 'shelf.json'), 'utf8')).settings;
  // Waits (up to 5 s) until the saved file shows it.
  const savedSoon = async (test) => { for (let i = 0; i < 50 && !test(saved()); i++) await wait(100); return test(saved()); };
  try {
    server.listen(0, '127.0.0.1');
    await new Promise((r) => server.once('listening', r));
    process.env.SHELF_UPDATE_API = `http://127.0.0.1:${server.address().port}`;

    // Version numbers.
    const { newer } = updatesAs(real.version);
    const cases = [
      ['3.2.0', '3.2.0-beta.1', true], ['3.2.0-beta.1', '3.2.0', false], ['3.2.0-beta.2', '3.2.0-beta.1', true],
      ['3.2.0-beta.10', '3.2.0-beta.9', true], ['3.2.0-beta.1', '3.1.5', true], ['3.1.5', '3.2.0-beta.1', false],
      ['3.2.0-rc.1', '3.2.0-beta.3', true], ['3.2.0-beta.1', '3.2.0-beta.1', false], ['3.2.0', '3.2.0', false],
      ['2.10.0', '2.9.1', true], ['v3.0.0', '2.5.0', true], ['2.4.9', '2.5.0', false], ['nonsense', '1.0.0', false],
    ];
    const wrong = cases.filter(([a, b, want]) => newer(a, b) !== want);
    check('versions compare right, test versions included', !wrong.length, wrong.map(([a, b]) => `${a} vs ${b}`).join(', '));

    // Switch off (everyone, the default): only releases/latest.
    asked.length = 0;
    let r = await updatesAs('3.1.5').checkForUpdate();
    check('switch off: asks only for the newest finished release', asked.length === 1 && asked[0].endsWith('/releases/latest'), asked.join(' '));
    check('switch off: a test version is never offered', r.newer === false && r.latest === '3.1.5', JSON.stringify(r));
    r = await updatesAs('3.1.5').checkForUpdate({ beta: false });
    check('switch off (said so): the same', r.newer === false);

    // Switch on: the newest published one, test versions included, drafts never.
    r = await updatesAs('3.1.5').checkForUpdate({ beta: true });
    check('switch on: offers the newest test version', r.newer === true && r.latest === '3.2.0-beta.2' && r.test === true, JSON.stringify(r));
    check('switch on: a draft is never offered', r.latest !== '9.9.9');
    check('...with its own release page', r.url === page('v3.2.0-beta.2'));
    r = await updatesAs('3.2.0-beta.2').checkForUpdate({ beta: true });
    check('a tester already on the newest test version: no update', r.newer === false, JSON.stringify(r));

    // A tester who turns it off again never goes backwards...
    r = await updatesAs('3.2.0-beta.1').checkForUpdate({ beta: false });
    check('switched off on a test version: no "update" back to the older finished one', r.newer === false && r.latest === '3.1.5');
    // ...and moves on to the finished version once it's out.
    releases = [{ tag_name: 'v3.2.0', draft: false, prerelease: false, html_url: page('v3.2.0') }, ...releases];
    stable = 'v3.2.0';
    r = await updatesAs('3.2.0-beta.2').checkForUpdate({ beta: false });
    check('the finished 3.2.0 is offered to testers (switch off)', r.newer === true && r.latest === '3.2.0' && r.test === false, JSON.stringify(r));
    r = await updatesAs('3.2.0-beta.2').checkForUpdate({ beta: true });
    check('the finished 3.2.0 is offered to testers (switch on)', r.newer === true && r.latest === '3.2.0', JSON.stringify(r));
    r = await updatesAs('3.1.5').checkForUpdate();
    check('everyone else gets 3.2.0 as usual', r.newer === true && r.latest === '3.2.0');

    // The switch in About, in the real app.
    releases = [{ tag_name: 'v99.1.0-beta.1', draft: false, prerelease: true, html_url: page('v99.1.0-beta.1') }, ...releases];
          await wait(1500);
          await js(`openAbout(); 1`); await wait(500);
          check('About has the switch, off at first', await js(`!!document.querySelector('#about [data-about="beta"]') && !document.querySelector('#about [data-about="beta"]').checked`));
          check('a new or older shelf has it off', saved().betaUpdates !== true);
          await js(`document.querySelector('#about [data-about="update"]').click(); 1`); await wait(1200);
          check('switch off: About says you have the newest', (await js(`$('#about .about-state').textContent`)).includes('newest'));
          await js(`document.querySelector('#about [data-about="beta"]').click(); 1`); await wait(500);
          check('turning it on is saved', await savedSoon((st) => st.betaUpdates === true));
          check('...and says what it means', (await js(`$('#about .about-state').textContent`)).includes('test versions'));
          await js(`document.querySelector('#about [data-about="update"]').click(); 1`); await wait(1200);
          check('switch on: Check for updates offers the test version', (await js(`$('#about .about-state').textContent`)).includes('99.1.0-beta.1'), await js(`$('#about .about-state').textContent`));
          await js(`document.querySelector('#about [data-about="beta"]').click(); 1`); await wait(500);
          check('turning it off is saved', await savedSoon((st) => st.betaUpdates === false));
          await js(`$('#about').close(); 1`);
          check('only true or false can be saved there', await js(`shelf.setSetting('betaUpdates', 'yes').then(() => 1)`) === 1 && saved().betaUpdates === false);
  } catch (err) {
    fail++;
    console.log('FAIL crashed', err.message);
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  server.close();
  win.close();
}));
