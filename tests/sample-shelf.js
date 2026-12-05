// A sample shelf for the tests: made fresh in a folder each time (dates are
// relative to today), so anyone can run `npm test` without a shelf of their
// own, and GitHub can run it too. Books are public-domain classics; links
// point at well-known sites; covers are plain generated pictures.
//   node tests/sample-shelf.js <folder>   writes <folder>/shelf.json + files/
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { makeItem, defaultSettings } = require('../src/seed');

const DAY = 24 * 60 * 60 * 1000;
const ago = (days) => new Date(Date.now() - days * DAY).toISOString();
const dateOnly = (days) => ago(-days).slice(0, 10); // days from today, 'YYYY-MM-DD'

// A plain PNG (one colour, a lighter band at the top) with no packages.
function png(width, height, [r, g, b]) {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf) => {
    let c = 0xffffffff;
    for (const byte of buf) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([len, body, sum]);
  };
  const rows = [];
  for (let y = 0; y < height; y++) {
    const row = Buffer.alloc(1 + width * 3);
    const light = y < height * 0.25 ? 40 : 0;
    for (let x = 0; x < width; x++) row.set([Math.min(255, r + light), Math.min(255, g + light), Math.min(255, b + light)], 1 + x * 3);
    rows.push(row);
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', head),
    chunk('IDAT', zlib.deflateSync(Buffer.concat(rows))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const CATEGORIES = [
  { id: 'explore', name: 'Explore', color: 'teal', icon: 'compass', home: true },
  { id: 'listen', name: 'Listen', color: 'plum', icon: 'headphones', home: true },
  { id: 'read', name: 'Read', color: 'amber', icon: 'book', home: true },
  { id: 'watch', name: 'Watch', color: 'red', icon: 'tv', home: true },
  { id: 'learn', name: 'Learn', color: 'blue', icon: 'bulb', home: true },
  { id: 'code', name: 'Coding references', color: 'slate', icon: 'code', home: false },
  { id: 'private', name: 'Someday', color: '#7a6cf0', icon: 'heart', home: false, hidden: true },
];

// [title, author, status, at, total, colour, extra]
const BOOKS = [
  ['Frankenstein', 'Mary Shelley', 'doing', 150, 280, [120, 40, 40], { openedAt: ago(1), openCount: 6 }],
  ['Pride and Prejudice', 'Jane Austen', 'doing', 120, 432, [40, 90, 120], { openedAt: ago(2), openCount: 4 }],
  ['Moby-Dick', 'Herman Melville', 'owned', 180, 635, [30, 60, 90], {}],
  ['War and Peace', 'Leo Tolstoy', 'owned', 0, 1225, [90, 70, 40], {}],
  ['Jane Eyre', 'Charlotte Bronte', 'want', 0, 507, [110, 60, 100], {}],
  ['Middlemarch', 'George Eliot', 'want', 0, 880, [60, 110, 70], { later: dateOnly(5) }],
  ['The Odyssey', 'Homer', 'done', 416, 416, [160, 110, 40], { rating: 5, doneAt: ago(400), takeaway: 'Long way home.' }],
  ['Dracula', 'Bram Stoker', 'done', 418, 418, [70, 20, 30], { rating: 4, doneAt: ago(20) }],
  ['The Time Machine', 'H. G. Wells', 'done', 118, 118, [50, 50, 60], { rating: 3, doneAt: ago(3) }],
  ['Little Women', 'Louisa May Alcott', 'done', 449, 449, [150, 80, 90], { rating: 4, doneAt: ago(60) }],
];

const MANGA = [
  ['Lantern Road', 'doing', 42, 120, 'https://example.com/manga/lantern-road/chapter-42', [200, 120, 30]],
  ['Paper Harbor', 'want', 0, 0, 'https://example.com/manga/paper-harbor/chapter-1', [40, 140, 160]],
];

// [title, url, category, time, status, extra]
const LINKS = [
  ['Smithsonian Open Access', 'https://www.si.edu/openaccess', 'explore', 'quick', 'want', {}],
  ['Submarine Cable Map', 'https://www.submarinecablemap.com/', 'explore', 'quick', 'want', { createdAt: ago(45) }],
  ['Our World in Data', 'https://ourworldindata.org/', 'explore', 'medium', 'want', {}],
  ['Radio Garden', 'https://radio.garden/', 'explore', 'quick', 'done', { doneAt: ago(2), rating: 4 }],
  ['In Our Time', 'https://www.bbc.co.uk/programmes/b006qykl', 'listen', 'medium', 'doing', { progress: 'episode 12', openedAt: ago(4) }],
  ['Philosophize This!', 'https://www.philosophizethis.org/', 'listen', 'medium', 'want', {}],
  ['99% Invisible', 'https://99percentinvisible.org/', 'listen', 'medium', 'done', { doneAt: ago(9), rating: 5 }],
  ['Hardcore History', 'https://www.dancarlin.com/hardcore-history-series/', 'listen', 'long', 'want', { createdAt: ago(60) }],
  ['Project Gutenberg', 'https://www.gutenberg.org/', 'read', 'long', 'want', {}],
  ['The Public Domain Review', 'https://publicdomainreview.org/', 'read', 'medium', 'want', {}],
  ['Kurzgesagt', 'https://www.youtube.com/@kurzgesagt', 'watch', 'quick', 'want', {}],
  ['Cosmos (1980)', 'https://en.wikipedia.org/wiki/Cosmos:_A_Personal_Voyage', 'watch', 'long', 'want', {}],
  ['3Blue1Brown', 'https://www.3blue1brown.com/', 'learn', 'medium', 'want', { inbox: true }],
  ['Khan Academy', 'https://www.khanacademy.org/', 'learn', 'long', 'want', {}],
  ['Duolingo', 'https://www.duolingo.com/', 'learn', 'quick', 'doing', {}],
  ['Learn Git Branching', 'https://learngitbranching.js.org/', 'learn', 'medium', 'done', { doneAt: ago(15), rating: 4 }],
  ['MDN Web Docs', 'https://developer.mozilla.org/', 'code', 'quick', 'ref', {}],
  ['Git documentation', 'https://git-scm.com/doc', 'code', 'quick', 'ref', {}],
  ['Can I use', 'https://caniuse.com/', 'code', 'quick', 'ref', {}],
  ['Regex101', 'https://regex101.com/', 'code', 'quick', 'ref', {}],
  ['A gift idea', 'https://www.example.org/gift', 'private', 'quick', 'want', {}],
  ['Learn to juggle', 'https://www.example.org/juggling', 'private', 'medium', 'want', {}],
];

function buildSampleShelf(dir) {
  const files = path.join(dir, 'files');
  fs.mkdirSync(files, { recursive: true });
  const items = [];
  const log = [];

  BOOKS.forEach(([title, author, status, at, total, colour, extra], i) => {
    const file = `sample-cover-${i}.png`;
    fs.writeFileSync(path.join(files, file), png(60, 90, colour));
    items.push(makeItem({
      title, author, category: 'read', time: 'long', kind: 'book', unit: 'page', status, at, total,
      image: `shelf-file://files/${file}`, createdAt: ago(100 - i), progress: at ? `p. ${at}` : '', ...extra,
    }));
  });
  MANGA.forEach(([title, status, at, total, url, colour], i) => {
    const file = `sample-manga-${i}.png`;
    fs.writeFileSync(path.join(files, file), png(60, 90, colour));
    items.push(makeItem({
      title, url, category: 'read', time: 'medium', kind: 'manga', unit: 'chapter', status, at, total,
      image: `shelf-file://files/${file}`, progress: at ? `ch ${at}` : '', createdAt: ago(50 - i), fetchedAt: ago(50 - i),
    }));
  });
  LINKS.forEach(([title, url, category, time, status, extra], i) => {
    items.push(makeItem({ title, url, category, time, status, createdAt: ago(30 - (i % 25)), fetchedAt: ago(30 - (i % 25)), ...extra }));
  });

  // A book with a journal: a quote, a favourite chapter, a character.
  const frank = items[0];
  frank.notes = [
    { id: 'sample-note-1', at: ago(5), kind: 'quote', text: 'Beware; for I am fearless, and therefore powerful.', where: 'p. 140', photo: '' },
    { id: 'sample-note-2', at: ago(3), kind: 'favorite', text: 'The creature by the cottage.', where: 'ch 12', photo: '' },
  ];
  frank.characters = [{ id: 'sample-char-1', name: 'Victor', about: 'The scientist.', where: 'ch 1', photo: '' }];

  // A few weeks of activity, so the Log and the weekly goal have something.
  for (const item of items) log.push({ at: item.createdAt, type: 'add', itemId: item.id });
  [1, 2, 4, 6, 9, 13, 16].forEach((days, i) => {
    log.push({ at: ago(days), type: 'progress', itemId: frank.id, value: 100 + i * 7, delta: 7, unit: 'page' });
    log.push({ at: ago(days), type: 'open', itemId: items[BOOKS.length + MANGA.length + (i % LINKS.length)].id });
  });
  for (const item of items.filter((it) => it.status === 'done' && it.doneAt)) log.push({ at: item.doneAt, type: 'done', itemId: item.id });
  log.sort((a, b) => a.at.localeCompare(b.at));

  const data = {
    version: 2,
    categories: CATEGORIES.map((c) => ({ ...c })),
    items,
    log,
    settings: { ...defaultSettings(), welcomeSeen: true, weeklyGoal: 3, libraryLook: 'years', hints: ['*'] },
  };
  fs.writeFileSync(path.join(dir, 'shelf.json'), JSON.stringify(data, null, 2));
  return data;
}

if (require.main === module) buildSampleShelf(process.argv[2] || '.');

module.exports = { buildSampleShelf };
