// Prepares the files the window loads, from their sources:
//   - src/renderer/icons.js  from Phosphor's SVG files (@phosphor-icons/core)
//   - src/renderer/fonts/    the Outfit font (@fontsource-variable/outfit)
//   - src/renderer/art/      the cover illustrations in build/art-src, shrunk to small JPEGs
// Run after changing any of them: npm run assets
const { app, nativeImage } = require('electron');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const renderer = path.join(root, 'src', 'renderer');

// Name used in the app -> [Phosphor icon name, weight]
const ICONS = {
  home: ['house', 'bold'],
  'home-on': ['house', 'fill'],
  shelf: ['books', 'bold'],
  'shelf-on': ['books', 'fill'],
  log: ['calendar-dots', 'bold'],
  'log-on': ['calendar-dots', 'fill'],
  shuffle: ['shuffle', 'bold'],
  plus: ['plus', 'bold'],
  x: ['x', 'bold'],
  check: ['check', 'bold'],
  'check-circle': ['check-circle', 'fill'],
  // Anonymous counts (3.4.0): the menu row, the four states, Copy and Show the file.
  tally: ['chart-bar', 'bold'],
  'x-circle': ['x-circle', 'fill'],
  warning: ['warning', 'fill'],
  copy: ['copy', 'bold'],
  'folder-open': ['folder-open', 'bold'],
  search: ['magnifying-glass', 'bold'],
  external: ['arrow-square-out', 'bold'],
  link: ['link-simple', 'bold'],
  bookmark: ['bookmark-simple', 'bold'],
  'bookmark-on': ['bookmark-simple', 'fill'],
  grid: ['squares-four', 'bold'],
  rows: ['rows', 'bold'],
  move: ['arrow-bend-down-right', 'bold'],
  'caret-down': ['caret-down', 'bold'],
  drag: ['dots-six-vertical', 'bold'],
  circle: ['circle', 'bold'],
  arrow: ['arrow-right', 'bold'],
  'caret-left': ['caret-left', 'bold'],
  'caret-right': ['caret-right', 'bold'],
  pencil: ['pencil-simple', 'bold'],
  trash: ['trash', 'bold'],
  select: ['check-square-offset', 'bold'],
  'select-all': ['selection-all', 'bold'],
  more: ['dots-three', 'bold'],
  star: ['star', 'fill'],
  play: ['play', 'fill'],
  download: ['download-simple', 'bold'],
  upload: ['upload-simple', 'bold'],
  folder: ['folder-open', 'bold'],
  refresh: ['arrows-clockwise', 'bold'],
  devices: ['devices', 'bold'],
  tags: ['tag', 'bold'],
  keyboard: ['keyboard', 'bold'],
  paperclip: ['paperclip', 'bold'],
  pdf: ['file-pdf', 'bold'],
  image: ['image', 'bold'],
  clipboard: ['clipboard-text', 'bold'],
  eye: ['eye', 'bold'],
  'eye-slash': ['eye-slash', 'bold'],
  fire: ['fire', 'fill'],
  hourglass: ['hourglass-medium', 'bold'],
  undo: ['arrow-counter-clockwise', 'bold'],
  reading: ['book-bookmark', 'bold'],
  'reading-on': ['book-bookmark', 'fill'],
  manga: ['book-open-text', 'bold'],
  minus: ['minus', 'bold'],
  list: ['list-plus', 'bold'],
  quote: ['quotes', 'bold'],
  camera: ['camera', 'bold'],
  gear: ['gear-six', 'bold'],
  vault: ['vault', 'bold'], // Backups: kept safe
  telegram: ['telegram-logo', 'bold'],
  google: ['google-drive-logo', 'bold'],
  cloud: ['cloud-arrow-up', 'bold'],
  sun: ['sun', 'bold'],
  moon: ['moon', 'bold'],
  monitor: ['desktop', 'bold'],
  // "How long have you got?"
  quick: ['lightning', 'fill'],
  medium: ['coffee', 'fill'],
  long: ['moon-stars', 'fill'],
  any: ['dice-five', 'fill'],
  // Category icons
  compass: ['compass', 'bold'],
  headphones: ['headphones', 'bold'],
  book: ['book-open', 'bold'],
  tv: ['television-simple', 'bold'],
  bulb: ['lightbulb', 'bold'],
  palette: ['palette', 'bold'],
  eyedropper: ['eyedropper', 'bold'], // your own colour (like the phone)
  pin: ['map-pin', 'bold'],
  music: ['music-notes', 'bold'],
  pen: ['pen-nib', 'bold'],
  code: ['code', 'bold'],
  heart: ['heart', 'bold'],
  globe: ['globe-hemisphere-west', 'bold'],
  flask: ['flask', 'bold'],
  cube: ['cube', 'bold'],
  guitar: ['guitar', 'bold'],
  piano: ['piano-keys', 'bold'],
  mic: ['microphone', 'bold'],
  film: ['film-slate', 'bold'],
  brush: ['paint-brush', 'bold'],
  camera2: ['camera', 'bold'],
  game: ['game-controller', 'bold'],
  chef: ['chef-hat', 'bold'],
  plant: ['plant', 'bold'],
  run: ['person-simple-run', 'bold'],
  barbell: ['barbell', 'bold'],
  puzzle: ['puzzle-piece', 'bold'],
  brain: ['brain', 'bold'],
  atom: ['atom', 'bold'],
  translate: ['translate', 'bold'],
  // Book page
  'heart-on': ['heart', 'fill'],
  users: ['users-three', 'bold'],
  images: ['images', 'bold'],
  back: ['arrow-left', 'bold'],
  // Editor: trim a cover's plain edges
  crop: ['crop', 'bold'],
  info: ['info', 'bold'],
  bug: ['bug', 'bold'],
  sparkle: ['sparkle', 'bold'],
  // Messages from inside the app: the private note, the feedback card and its five faces
  lock: ['lock-simple', 'bold'],
  'lock-open': ['lock-simple-open', 'bold'],
  key: ['key', 'bold'],
  chat: ['chat-circle', 'bold'],
  phone: ['device-mobile', 'bold'],
  'play-store': ['google-play-logo', 'bold'],
  gift: ['gift', 'bold'],
  mail: ['envelope-simple', 'bold'],
  'face-1': ['smiley-sad', 'bold'],
  'face-2': ['smiley-nervous', 'bold'],
  'face-3': ['smiley-meh', 'bold'],
  'face-4': ['smiley', 'bold'],
  'face-5': ['smiley-wink', 'bold'],
};

function buildIcons() {
  const lines = Object.entries(ICONS).map(([name, [file, weight]]) => {
    const svg = fs.readFileSync(
      path.join(root, 'node_modules', '@phosphor-icons', 'core', 'assets', weight, `${file}-${weight}.svg`), 'utf8');
    const inner = svg.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '').trim();
    return `  ${JSON.stringify(name)}: ${JSON.stringify(inner)},`;
  });
  const out = [
    '// Generated by scripts/build-assets.js from Phosphor Icons (phosphoricons.com, MIT). Do not edit by hand.',
    'const ICONS = {',
    ...lines,
    '};',
    '',
  ].join('\n');
  fs.writeFileSync(path.join(renderer, 'icons.js'), out);
  console.log(`icons.js: ${lines.length} icons`);
}

// The big icon choice for categories (3.4.0, asked for on Reddit): the icons
// in build/category-icons.json ([Phosphor name, group], about 800 picked from
// the ~1,500: no arrows, brand logos or computer symbols), with Phosphor's own
// search words. Saved on a category as "ph-<name>", so they never clash with
// the app's own icon names. -> src/renderer/category-icons.js
function buildCategoryIcons() {
  const picked = JSON.parse(fs.readFileSync(path.join(root, 'build', 'category-icons.json'), 'utf8'));
  const { icons } = require('@phosphor-icons/core');
  // OWN_WORDS: our own search words instead of Phosphor's (its tags name a cuisine by country).
  const OWN_WORDS = { onigiri: 'rice ball snack food restaurant' };
  const tagsOf = new Map(icons.map((i) => [i.name, OWN_WORDS[i.name] || i.tags.filter((tag) => !tag.startsWith('*')).join(' ')]));
  const lines = picked.map(([name, group]) => {
    const svg = fs.readFileSync(path.join(root, 'node_modules', '@phosphor-icons', 'core', 'assets', 'bold', `${name}-bold.svg`), 'utf8');
    const inner = svg.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '').trim();
    return `  [${JSON.stringify(`ph-${name}`)}, ${JSON.stringify(`${name.replace(/-/g, ' ')} ${tagsOf.get(name) || ''}`.trim())}, ${JSON.stringify(group)}, ${JSON.stringify(inner)}],`;
  });
  const out = [
    '// Generated by scripts/build-assets.js from Phosphor Icons (phosphoricons.com, MIT) and',
    '// build/category-icons.json. Do not edit by hand. [key, search words, group, svg]',
    'const MORE_ICONS = [',
    ...lines,
    '];',
    'for (const [key, , , svg] of MORE_ICONS) ICONS[key] = svg;',
    '',
  ].join('\n');
  fs.writeFileSync(path.join(renderer, 'category-icons.js'), out);
  console.log(`category-icons.js: ${lines.length} icons, ${Math.round(out.length / 1024)} KB`);
}

function copyFont() {
  const pkg = path.join(root, 'node_modules', '@fontsource-variable', 'outfit');
  const dest = path.join(renderer, 'fonts');
  fs.mkdirSync(dest, { recursive: true });
  fs.copyFileSync(path.join(pkg, 'files', 'outfit-latin-wght-normal.woff2'), path.join(dest, 'outfit.woff2'));
  fs.copyFileSync(path.join(pkg, 'LICENSE'), path.join(dest, 'OUTFIT-LICENSE.txt'));
  console.log('fonts/outfit.woff2');
  // Archivo with both axes: condensed caps for titles and numbers (font-stretch 62%).
  const archivo = path.join(root, 'node_modules', '@fontsource-variable', 'archivo');
  fs.copyFileSync(path.join(archivo, 'files', 'archivo-latin-standard-normal.woff2'), path.join(dest, 'archivo.woff2'));
  fs.copyFileSync(path.join(archivo, 'LICENSE'), path.join(dest, 'ARCHIVO-LICENSE.txt'));
  console.log('fonts/archivo.woff2');
}

function shrinkArt() {
  const src = path.join(root, 'build', 'art-src');
  const dest = path.join(renderer, 'art');
  fs.mkdirSync(dest, { recursive: true });
  for (const file of fs.readdirSync(src).filter((f) => /\.(png|jpe?g)$/i.test(f))) {
    const image = nativeImage.createFromPath(path.join(src, file)).resize({ width: 720, quality: 'best' });
    const out = path.join(dest, file.replace(/\.\w+$/, '.jpg'));
    fs.writeFileSync(out, image.toJPEG(84));
    console.log(`art/${path.basename(out)}: ${Math.round(fs.statSync(out).size / 1024)} KB`);
  }
}

app.whenReady().then(() => {
  buildIcons();
  buildCategoryIcons();
  copyFont();
  shrinkArt();
  app.quit();
});
