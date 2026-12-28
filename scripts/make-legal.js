// Makes src/renderer/legal.js: what About shows of the privacy policy and the
// open-source licences. Nothing is typed here: everything comes from the real files.
//   the policy     docs/privacy.html (the same page as on the website)
//   the licences   from the packages themselves (node_modules)
//
//   npm run legal            after changing docs/privacy.html or a package
//   node scripts/make-legal.js --check   only says whether legal.js is still right
//
// tests/v35-test.js runs --check, so the policy in the app can't drift from the website.
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'src', 'renderer', 'legal.js');
const tidy = (text) => text.replace(/\r\n?/g, '\n').replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n').trim();
const read = (...parts) => tidy(fs.readFileSync(path.join(ROOT, ...parts), 'utf8'));

// The policy's text without the website around it (About has its own title).
function policy() {
  const page = read('docs', 'privacy.html');
  const start = page.indexOf('<main class="text">');
  const end = page.indexOf('</main>');
  if (start < 0 || end < 0) throw new Error('docs/privacy.html has no <main class="text">');
  return tidy(page.slice(start + '<main class="text">'.length, end).replace(/<h1>[\s\S]*?<\/h1>/, ''));
}

// What ships inside Shelfish, and what each part does.
function parts() {
  return [
    { name: 'Electron', licence: 'MIT', what: 'The window Shelfish runs in', text: read('node_modules', 'electron', 'LICENSE') },
    { name: 'Archivo', licence: 'SIL Open Font Licence 1.1', what: 'The font', text: read('node_modules', '@fontsource-variable', 'archivo', 'LICENSE') },
    { name: 'Outfit', licence: 'SIL Open Font Licence 1.1', what: 'A second font', text: read('node_modules', '@fontsource-variable', 'outfit', 'LICENSE') },
    { name: 'Phosphor Icons', licence: 'MIT', what: 'The icons', text: read('node_modules', '@phosphor-icons', 'core', 'LICENSE') },
  ];
}

function make() {
  const legal = { privacy: policy(), parts: parts() };
  return `// Made by scripts/make-legal.js: the privacy policy and the licences. Change nothing here.\nconst LEGAL = ${JSON.stringify(legal, null, 1)};\n`;
}

if (require.main === module) {
  const now = make();
  if (process.argv.includes('--check')) {
    // Line ends don't count: git may give the file Windows line ends on checkout.
    const same = fs.existsSync(OUT) && fs.readFileSync(OUT, 'utf8').replace(/\r\n/g, '\n') === now;
    console.log(same ? 'legal.js is right' : 'legal.js is old: run npm run legal');
    process.exit(same ? 0 : 1);
  }
  fs.writeFileSync(OUT, now);
  console.log(`src/renderer/legal.js: ${Math.round(now.length / 1024)} KB`);
}
module.exports = { make, OUT };
