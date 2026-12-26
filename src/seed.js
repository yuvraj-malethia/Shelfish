// What a shelf starts with: the default categories and a few examples (links
// worth a look and one free classic book), marked `example: true` so they can
// all go with one click.
const crypto = require('crypto');

const VERSION = 2;

// home: false keeps a category off the Home screen (it stays on the Shelf).
const CATEGORIES = [
  { id: 'explore', name: 'Explore', color: 'teal', icon: 'compass', home: true },
  { id: 'listen', name: 'Listen', color: 'plum', icon: 'headphones', home: true },
  { id: 'read', name: 'Read', color: 'amber', icon: 'book', home: true },
  { id: 'watch', name: 'Watch', color: 'red', icon: 'tv', home: true },
  { id: 'learn', name: 'Learn', color: 'blue', icon: 'bulb', home: true },
  { id: 'design', name: 'Web design', color: 'rose', icon: 'palette', home: false },
];

// [title, url, category, time, note, tags]
// time: 'quick' (a few minutes), 'medium' (about half an hour), 'long' (an evening or more)
const REEL = [
  ['Smithsonian Open Access', 'https://www.si.edu/openaccess', 'explore', 'quick',
    'Millions of museum images and 3D scans, free to use for anything.', ['art', 'museums']],
  ['Google Arts & Culture', 'https://artsandculture.google.com/', 'explore', 'quick',
    'Zoom into famous paintings, walk through museums, small daily art games.', ['art', 'museums']],
  ['Project Gutenberg', 'https://www.gutenberg.org/', 'read', 'long',
    'Over 70,000 free ebooks whose copyright has run out. Pick a classic.', ['books', 'free']],
  ['Submarine Cable Map', 'https://www.submarinecablemap.com/', 'explore', 'quick',
    'Map of the undersea cables that carry the internet between continents.', ['maps', 'internet']],
  ['MarineTraffic', 'https://www.marinetraffic.com/en/ais/home/centerx:-12.0/centery:25.0/zoom:4', 'explore', 'quick',
    'Live positions of ships around the world. Click any ship to see where it is going.', ['maps', 'live']],
  ['Our World in Data', 'https://ourworldindata.org/', 'explore', 'medium',
    'Charts and research on big questions: health, energy, poverty, population.', ['data', 'world']],
  ['same.energy', 'https://same.energy/', 'explore', 'quick',
    'Visual search engine: finds images that have the same feel as one you pick.', ['art', 'images']],
  ['The Public Domain Review', 'https://publicdomainreview.org/', 'read', 'medium',
    'Essays about strange and beautiful old art, books and films.', ['art', 'history']],
  ['In Our Time', 'https://www.bbc.co.uk/programmes/b006qykl', 'listen', 'medium',
    'BBC Radio 4. Melvyn Bragg and three academics on one topic from history, science or ideas.', ['podcast', 'history']],
  ['Science Fictions', 'https://sciencefictionspod.substack.com/', 'listen', 'medium',
    'Tom Chivers and Stuart Ritchie check the evidence behind science headlines.', ['podcast', 'science']],
  ['Philosophize This!', 'https://www.philosophizethis.org/', 'listen', 'medium',
    'Philosophy told in order, from the ancient Greeks onward.', ['podcast', 'philosophy']],
  ['99% Invisible', 'https://99percentinvisible.org/', 'listen', 'medium',
    'Stories about the design and architecture around you that nobody notices.', ['podcast', 'design']],
];

// One book, so Reading and the Library aren't empty: free on Project Gutenberg.
const EXAMPLE_BOOK = {
  title: 'Pride and Prejudice', author: 'Jane Austen', url: 'https://www.gutenberg.org/ebooks/1342',
  category: 'read', time: 'long', kind: 'book', unit: 'page', total: 0, status: 'want',
  note: 'A free classic to try the ribbon on: start it, then tap the ribbon to move your page.', tags: ['books', 'free'],
};

// What a starter shelf from Shelf Bookmark 2.2 or older may still hold (its
// web design toolbox and a reference PDF), so such a shelf counts as untouched.
const OLD_STARTER_URLS = [
  'https://godly.design',
  'https://mobbin.com',
  'https://www.figma.com',
  'https://www.figma.com/mcp-catalog/',
  'https://www.tasteskill.dev/',
  'https://github.com/Leonxlnx/taste-skill',
  'https://github.com/VoltAgent/awesome-design-md/',
  'https://getdesign.md/',
  'https://www.realtimecolors.com/?colors=050315-fbfbfe-2f27ce-dedcff-433bff&fonts=Inter-Inter',
  'https://21st.dev/',
  'https://docs.21st.dev/mcp',
  'https://www.npmjs.com/package/@21st-dev/cli',
  'https://ui.watermelon.sh',
  'https://www.react-spring.dev',
  'https://github.com/Leonxlnx/taste-skill/blob/main/skills/image-to-code-skill/SKILL.md',
  'https://manus.im',
  'https://github.com/vercel-labs/agent-skills/blob/main/skills/web-design-guidelines/SKILL.md',
  'https://github.com/microsoft/playwright-cli',
  'https://playwright.dev/docs/getting-started-cli',
  'https://github.com/vercel-labs/skills',
  'https://nodejs.org/',
  'https://docs.npmjs.com/',
];
const OLD_GUIDE_FILE = 'web-design-guide.pdf';

function makeItem(fields) {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    title: '', url: '', note: '', category: 'explore', time: 'quick', tags: [],
    status: 'want', progress: '', rating: 0, takeaway: '',
    image: '', icon: '', siteName: '', description: '', file: '', fileName: '',
    // Reading progress for books and manga: kind 'book' | 'manga' ('' = not tracked),
    // unit 'page' | 'chapter' | 'volume', at = where you are, total = how many (0 = unknown).
    kind: '', unit: '', at: 0, total: 0,
    order: 0, // position you dragged it to on the Reading screen (0 = not moved yet)
    shelfOrder: 0, // position you dragged it to in its Shelf category (0 = not moved yet)
    libraryOrder: 0, // position you dragged it to in the Library (0 = not moved yet)
    // Book page. notes: { id, at, kind: 'quote' | 'favorite' | 'note' | 'panel', text, where, photo }
    // (panel = a saved manga panel or page photo, shown in the Gallery).
    notes: [],
    characters: [], // { id, at, name, about, where (first seen), photo }
    author: '',
    doneYear: 0, // Library year for books finished before Shelf: a year, -1 = "earlier", 0 = use doneAt
    inbox: false, // arrived from the phone (Telegram) and not looked at yet
    later: '', // 'YYYY-MM-DD': put off until that day (Later), then dealt first on Home
    size: null, // a book's real size in cm { h, w, d } for the Library, null = not set
    spineColor: '', spineFor: '', // the Spines look's colour, from the cover in spineFor
    glowColor: '', // the book page's glow, from the same cover (cover-tools.js glowColor)
    color: '', // your own colour for this book's spine (and its cover when it has no picture)
    example: false, // one of a new shelf's examples (Remove the examples takes them all away)
    toSort: '', // brought in from a browser and not given its category yet: the browser folder it came from
    createdAt: now, updatedAt: now, openedAt: null, openCount: 0, doneAt: null, fetchedAt: null,
    ...fields,
  };
}

function exampleItems() {
  return [
    makeItem({ ...EXAMPLE_BOOK, example: true }),
    ...REEL.map(([title, url, category, time, note, tags]) => makeItem({ title, url, category, time, note, tags, example: true })),
  ];
}

// The links a starter shelf from any version may hold (examples, the old
// reel names, the old toolbox): a shelf with nothing else is untouched.
const STARTER_URLS = new Set([
  EXAMPLE_BOOK.url, ...REEL.map((row) => row[1]), ...OLD_STARTER_URLS,
]);
function isStarter(item) {
  return Boolean(item.example || (item.url && STARTER_URLS.has(item.url)) || item.file === OLD_GUIDE_FILE);
}

// A shelf nobody has used yet: only starter items, nothing opened, finished,
// read or noted. Such a shelf gets the welcome, whichever version made it.
function isUntouched(data) {
  return data.items.every(isStarter) && !data.log.some((entry) => entry.type !== 'add');
}

function makeSeed() {
  return {
    version: VERSION,
    categories: CATEGORIES.filter((c) => c.id !== 'design').map((c) => ({ ...c })),
    items: exampleItems(),
    log: [],
    // A brand-new shelf starts dark; Auto / Light / Dark in the menu changes it.
    settings: { ...defaultSettings(), welcome: true, theme: 'dark' },
  };
}

// telegram: your own bot's token, the chat it answers (set by /start) and
// where it got to; backup: the folder daily copies go to; shelfViews: grid or
// list per Shelf category.
function defaultSettings() {
  return {
    theme: 'system',
    shelfViews: {},
    weeklyGoal: 3, // days a week (the Log's goal card)
    libraryLook: 'years', // the Library: 'years' (face-out by year), 'shelf' (one shelf), 'spines'
    librarySort: 'mine', // order on one shelf / spines: mine, size, title, author, rating, finished
    libraryShow: 'all', // which books: all, read (finished), reading (now), unread (Up next + On my shelf)
    libraryPiles: true, // Spines before 3.4.0: a few books lie flat (false = all standing); kept in step with librarySpines
    librarySpines: '', // Spines: 'fall' (books lean and fall), 'stand' (all standing), 'flat' (stacks); '' = from libraryPiles
    bookcaseSeed: '', // made once: what makes this bookcase's falls and stacks its own (bookcase.js)
    welcome: false, // true on a brand-new shelf: the window shows the welcome cards once
    welcomeSeen: false, // the welcome was answered once; an untouched shelf without it gets the welcome
    appMenuAsked: false, // Linux AppImage, 3.1.1-3.3.0: whether it asked about the app menu (no longer asks)
    betaUpdates: false, // About -> "Get test versions early": also offer pre-releases (updates.js)
    quickAddKey: true, // Keyboard shortcuts: Ctrl+Alt+S works from any app while Shelfish is open (main.js)
    hints: [], // one-time hints already seen (hints.js); '*' = all, for a shelf that was in use before them
    telegram: { token: '', bot: '', chatId: 0, offset: 0 },
    backup: { folder: '', keep: 30, last: '', lastAt: '', error: '' },
    // Google Drive backups (gdrive.js): the sealed sign-in and what's uploaded.
    google: { refresh: '', email: '', uploaded: [], last: '', lastAt: '', error: '' },
  };
}

// Brings a shelf made by an older version up to date. Only adds things.
function upgrade(data) {
  if ((data.version || 1) >= VERSION) return false;
  for (const category of data.categories) if (category.home === undefined) category.home = true;
  data.version = VERSION;
  return true;
}

module.exports = { makeSeed, makeItem, upgrade, defaultSettings, isStarter, isUntouched, CATEGORIES, OLD_GUIDE_FILE, VERSION };
