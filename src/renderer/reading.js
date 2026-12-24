// The Reading screen: your books and manga with their covers and how far you
// are. The ribbon on each cover is your place (tap it for +1); the - and +
// under it move your place by one page, chapter or volume (never past the
// end); click the number to type it. Drag a cover to reorder; click it for its
// Book page (moments, characters, gallery).
// Page flags: Reading (now, up next), Library (every book and manga you have,
// at real sizes: face-out by year, on one shelf, or spine-out; drag books to
// arrange them, also to another year), Gallery (every saved panel and page).
// "Paste your list" adds many at once.

const READING_VIEWS = [['reading', t('reading.inProgress'), 'book-open'], ['library', t('reading.library'), 'check-circle'], ['gallery', t('reading.gallery'), 'images']];
const KIND_FILTERS = [['all', t('common.all')], ['book', t('reading.books')], ['manga', t('common.manga')]];

// searched = false: ignore the search box (for saving an order, which must
// cover every book, not only the ones the search shows).
function readingItems(searched = true) {
  const words = searched ? readingWords() : [];
  return state.data.items.filter((item) => item.kind && visible(item) && (state.readingKind === 'all' || item.kind === state.readingKind)
    && words.every((word) => searchText(item).includes(word)));
}

// The words in Reading's search box, lower case.
function readingWords() {
  return state.readingQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
}

// Cards you dragged keep their place; new ones (order 0) come first, newest first.
function byReadingOrder(a, b) {
  return (a.order || 0) - (b.order || 0) || b.createdAt.localeCompare(a.createdAt);
}

// Page flags on top of a sheet: the same tabs on Reading, the Book page and the Shelf.
function flags(tabs, current, action, extra = '') {
  return `<nav class="flags" role="tablist">
    ${tabs.map(([value, label, iconName, count, style]) => `<button class="flag ${current === value ? 'on' : ''}" role="tab" aria-selected="${current === value}"
      data-action="${action}" data-tab="${esc(value)}" ${style ? `style="${style}"` : ''}>${iconName ? icon(iconName) : ''}<span>${esc(label)}</span>${count !== undefined ? `<span class="n">${count}</span>` : ''}</button>`).join('')}
    ${extra}
  </nav>`;
}

function renderReading(root) {
  const items = readingItems();
  const hasAny = state.data.items.some((item) => item.kind && visible(item));
  const now = items.filter((item) => item.status === 'doing').sort(byReadingOrder);
  const next = items.filter((item) => item.status === 'want').sort(byReadingOrder);
  const done = items; // the Library holds every book and manga, whatever its status
  const gallery = galleryItems();
  const panels = gallery.reduce((n, item) => n + galleryPics(item).length, 0);
  const searching = state.readingQuery.trim();
  let body;
  if (!hasAny) body = emptyReading();
  else if (searching && (state.readingTab === 'gallery' ? !gallery.length : !items.length)) body = noReadingMatch();
  else if (state.readingTab === 'library') body = libraryView(items);
  else if (state.readingTab === 'gallery') body = galleryView();
  else {
    body = `
      ${searching ? '' : readingStats()}
      <div class="books" data-reorder="order">${now.map(bookCard).join('')}${searching ? '' : addBookCard()}</div>
      ${next.length ? `<h2 class="section-title cond">${t('reading.upNext')}</h2><div class="books" data-reorder="order">${next.map(bookCard).join('')}</div>` : ''}`;
  }
  // While searching, only some books show: dragging would save an order for
  // those alone, so it waits until the search is cleared (like the Shelf).
  if (searching) body = body.replace(/ data-reorder="[^"]*"/g, '');
  const tabs = [
    ['reading', t('reading.inProgress'), 'book', now.length + next.length],
    ['library', t('reading.library'), 'shelf', done.length],
    ['gallery', t('reading.gallery'), 'images', panels],
  ];
  root.innerHTML = `
    <section class="reading">
      ${pageHead(t('reading.title'), `${hasAny ? `<label class="search-box reading-search">${icon('search')}
          <input id="reading-search" type="search" placeholder="${t('reading.search')}" value="${esc(state.readingQuery)}" spellcheck="false" autocomplete="off" aria-label="${t('reading.search')}">
        </label>` : ''}<button class="pill-btn" data-action="bulk" title="${t('reading.bulkTip')}">${icon('list')}${t('reading.bulk')}</button>`)}
      <div class="tabbar">
        ${flags(tabs, state.readingTab, 'reading-tab')}
        <div class="seg">
          ${KIND_FILTERS.map(([value, label]) => `<button class="${state.readingKind === value ? 'on' : ''}" data-action="reading-kind" data-kind="${value}">${label}</button>`).join('')}
        </div>
      </div>
      <div class="tabsheet">${body}</div>
    </section>`;
  if (state.readingTab === 'library' && libraryLook() === 'spines') fillSpineColors(done);
}

// Book sizes. Presets are common printed sizes in cm (height x width); a
// book without a size stands as a paperback (manga as a manga volume).
const SIZES = {
  pocket: { label: t('size.pocket'), h: 17.5, w: 11 },
  paperback: { label: t('size.paperback'), h: 19.8, w: 12.9 },
  large: { label: t('size.large'), h: 23.4, w: 15.3 },
  hardback: { label: t('size.hardback'), h: 24, w: 16 },
  manga: { label: t('size.manga'), h: 19, w: 12.7 },
};
const CM = 10; // pixels per cm on the Library's shelves

// "19.5 x 12.5 x 1 cm" (Amazon's Dimensions line), "12.9 x 2.3 x 19.8 cm",
// "5 x 0.9 x 7.8 inches", "198 x 129 mm" -> { h, w, d } in cm, whatever the
// order: the biggest number is the height, then the width, then the thickness.
function parseSize(text) {
  const t = String(text || '').toLowerCase().replace(/(\d),(\d)/g, '$1.$2');
  const numbers = (t.match(/\d+(\.\d+)?/g) || []).map(Number).filter((n) => n > 0).slice(0, 3);
  if (numbers.length < 2) return null;
  const unit = /inch|\d\s*in\b|"/.test(t) ? 2.54 : /mm\b/.test(t) ? 0.1 : 1;
  const [h, w, d = 0] = numbers.map((n) => Math.round(n * unit * 10) / 10).sort((x, y) => y - x);
  return h >= 5 && h <= 60 && w >= 3 ? { h, w, d: d >= 0.1 && d <= 20 ? d : 0 } : null;
}

function sizeText(size) {
  return size ? `${size.h} x ${size.w}${size.d ? ` x ${size.d}` : ''} cm` : '';
}

function samePreset(size, preset) {
  return Boolean(size) && size.h === preset.h && size.w === preset.w;
}

// Cover, size and colour: the same fields in Edit's right column ('ed') and
// in the Book page's card ('bp'). Ids are prefixed with where; buttons say what
// they do with data-ed (Edit) or data-action="bp-..." (Book page).
function lookFields(item, where, covers = []) {
  const act = (name) => (where === 'ed' ? `data-ed="${name}"` : `data-action="bp-${name}"`);
  const shown = item.color || item.spineColor || '#8a8a8a';
  return `
    <div class="look-sec">
      <span class="look-label">${t('look.cover')}</span>
      <div class="cover-search">
        <input id="${where}-cover-q" type="search" spellcheck="false" placeholder="${t('look.searchHint')}" value="${esc(item.title)}">
        <button type="button" class="round-btn small" ${act('find-cover')} title="${t('look.find')}">${icon('search')}</button>
      </div>
      <div class="cover-results" id="${where}-cover-results">${coverPicks(covers, where)}</div>
      ${coverTip(where, act)}
    </div>
    <div class="look-sec">
      <span class="look-label">${t('look.size')}</span>
      <div class="seg wrap small">
        ${Object.entries(SIZES).map(([key, preset]) => `<button type="button" class="${samePreset(item.size, preset) ? 'on' : ''}" ${act('size')} data-size="${key}" title="${sizeText(preset)}">${preset.label}</button>`).join('')}
      </div>
      <input id="${where}-size" spellcheck="false" placeholder="${t('look.sizeHint')}" value="${esc(sizeText(item.size))}" title="${t('look.sizeTip')}">
    </div>
    <div class="look-sec look-row">
      <span class="look-label">${t('look.colour')}</span>
      <input type="color" id="${where}-color" value="${esc(shown)}" title="${t('look.colourTip')}">
      ${item.color
        ? `<button type="button" class="pill-btn small flat" ${act('color-auto')} title="${t('look.autoTip')}">${icon('undo')}${t('look.auto')}</button>`
        : `<span class="muted">${t('look.fromCover')}</span>`}
    </div>`;
}

// Under the cover results: paste a picture you copied (a sharper cover, your
// own edition). The steps stay folded until you ask, or until Paste finds
// nothing copied. Ctrl+V doesn't paste a picture while a dialog is open, so
// the words don't mention it.
function coverTip(where, act) {
  return `
    <div class="cover-tip" id="${where}-cover-tip">
      <div class="cover-tip-line"><p id="${where}-tip-text">${t('cover.tip')}</p>
        <button type="button" class="pill-btn small" ${where === 'ed' ? 'data-ed="paste-image"' : 'data-action="bp-paste-cover"'} title="${t('editor.pasteTip')}">${icon('clipboard')}${t('cover.paste')}</button></div>
      <button type="button" class="cover-tip-how" id="${where}-tip-how" ${act('tip-how')} aria-expanded="false" aria-controls="${where}-tip-steps">${t('cover.tipHow')}</button>
      <ol class="cover-tip-steps" id="${where}-tip-steps" hidden><li>${t('cover.tipFind')}</li><li>${t('cover.tipCopy')}</li><li>${t('cover.tipBack')}</li></ol>
    </div>`;
}

// After a search: the line says what fits (covers found, or none).
function tipFound(where, found) {
  const text = $(`#${where}-tip-text`);
  if (text) text.textContent = found ? t('cover.tip') : t('cover.tipNone');
}

// Opens or closes the steps in place: only this box grows, nothing is drawn again.
function openTip(where, on) {
  const how = $(`#${where}-tip-how`);
  const steps = $(`#${where}-tip-steps`);
  if (!how || !steps) return;
  const open = on ?? how.getAttribute('aria-expanded') !== 'true';
  how.setAttribute('aria-expanded', String(open));
  steps.hidden = !open;
}

function coverPicks(list, where) {
  const pick = where === 'ed' ? 'data-pick' : 'data-action="bp-use-cover" data-pick';
  return list.map((r, i) => `
    <button type="button" class="cover-pick" ${pick}="${i}" title="${esc(`${r.title}${r.author ? `, ${r.author}` : ''}${r.year ? ` (${r.year})` : ''} - ${r.source}`)}">
      <img src="${esc(r.thumb || r.image)}" alt="" loading="lazy">
      <span>${esc(r.total ? `${r.total} ${UNIT_SHORT[r.unit === 'page' || r.unit === 'volume' ? r.unit : 'chapter']}` : r.year || '')}</span>
    </button>`).join('');
}

// Thickness when you haven't given one: about 0.0065 cm a page plus the
// covers, so a 456-page book is about 3.2 cm.
function estimateDepth(item) {
  if (item.unit === 'page' && item.total) return Math.min(8, Math.max(0.4, Math.round((item.total * 0.0065 + 0.25) * 10) / 10));
  return item.kind === 'manga' ? 1.6 : 2.2;
}

// The size a book stands at: its own, or the usual one for its kind.
function bookBox(item) {
  const usual = item.kind === 'manga' ? SIZES.manga : SIZES.paperback;
  const size = item.size || {};
  return { h: size.h || usual.h, w: size.w || usual.w, d: size.d || estimateDepth(item) };
}

// --- Library: everything you've finished, in one of three looks ---------------------
//   years  - face-out, a shelf per year (drag books, also to another year)
//   shelf  - face-out, all on one shelf, in your order or sorted
//   spines - standing spine-out like a real shelf, a little pile now and then
const LIBRARY_LOOKS = [['years', t('library.look.years')], ['shelf', t('library.look.shelf')], ['spines', t('library.look.spines')]];
const LIBRARY_SORTS = [['mine', t('library.sort.mine')], ['size', t('library.sort.size')], ['title', t('library.sort.title')], ['author', t('library.sort.author')], ['rating', t('library.sort.rating')], ['finished', t('library.sort.finished')]];

function libraryLook() {
  return LIBRARY_LOOKS.some(([v]) => v === state.data.settings.libraryLook) ? state.data.settings.libraryLook : 'years';
}

function librarySort() {
  return LIBRARY_SORTS.some(([v]) => v === state.data.settings.librarySort) ? state.data.settings.librarySort : 'mine';
}

// Finished before Shelf: a value (it's the shelf's data-year), shown as t('library.earlier').
const EARLIER = 'Earlier'; // text-ok

function finishedYear(item) {
  const year = ShelfRules.finishedYear(item);
  return year === -1 ? EARLIER : year;
}

// "The Housemaid" sorts under H.
const sortTitle = (item) => ShelfRules.sortTitle(item);

// The orders themselves are in rules.js, shared with the phone.
function sortLibrary(list, sort) {
  return ShelfRules.sortLibrary(list, sort, { boxOf: bookBox });
}

// Which books the Library shows. It holds every book: finished, being read,
// Up next (decided to read next) and Not now (yours, not now; it keeps your
// page if you started). "Not read yet" = Up next + Not now.
const LIBRARY_SHOWS = [['all', t('library.show.all')], ['read', t('library.show.read')], ['reading', t('library.show.reading')], ['unread', t('library.show.unread')]];
const UNREAD = ['want', 'owned'];
// By year: the shelves that aren't years, and their names.
const STATUS_SHELVES = { doing: t('library.readingNow'), want: t('library.upNext'), owned: t('library.notNow') };

function libraryShow() {
  return LIBRARY_SHOWS.some(([v]) => v === state.data.settings.libraryShow) ? state.data.settings.libraryShow : 'all';
}

function libraryView(items) {
  const read = items.filter((item) => item.status === 'done');
  const unread = items.filter((item) => UNREAD.includes(item.status));
  const notStarted = unread.filter((item) => !item.at).length;
  const show = libraryShow();
  const done = show === 'read' ? read : show === 'unread' ? unread : show === 'reading' ? items.filter((item) => item.status === 'doing') : items;
  if (!items.length) {
    return `
      <div class="empty-grid">
        ${ghost('spines')}
        <h2 class="cond">${t('library.empty')}</h2>
        <div class="empty-actions">
          <button class="pill-btn primary" data-action="bulk" title="${t('library.bulkTip')}">${icon('list')}${t('reading.bulk')}</button>
        </div>
      </div>`;
  }
  const look = libraryLook();
  const sort = librarySort();
  const books = read.filter((i) => i.kind === 'book');
  const manga = read.filter((i) => i.kind === 'manga');
  const pages = books.filter((i) => i.unit === 'page').reduce((sum, i) => sum + (i.total || i.at), 0);
  const chapters = manga.filter((i) => i.unit === 'chapter').reduce((sum, i) => sum + (i.total || i.at), 0);
  const pills = [
    books.length && statPill('book', 'amber', t('library.booksRead', { count: books.length })),
    manga.length && statPill('manga', 'plum', t('library.mangaDone', { count: manga.length })),
    pages && statPill('reading', 'teal', t('library.pages', { count: pages.toLocaleString(dateLocale()) })),
    chapters && statPill('manga', 'red', t('library.chapters', { count: chapters.toLocaleString(dateLocale()) })),
    notStarted && statPill('shelf', 'blue', t('library.notRead', { count: notStarted })),
  ].filter(Boolean);
  const tools = `
    <div class="lib-tools">
      <button class="pill-btn small" data-action="library-view" title="${t('library.viewTip')}">${icon('rows')}${t('library.view')}${icon('caret-down', 'caret')}</button>
      <div class="seg small" title="${t('library.lookTip')}">
        ${LIBRARY_LOOKS.map(([value, label]) => `<button class="${look === value ? 'on' : ''}" data-action="library-look" data-look="${value}">${label}</button>`).join('')}
      </div>
    </div>`;
  if (!done.length) {
    return `<div class="stat-row">${pills.join('')}<span class="spacer"></span>${tools}</div>
      <div class="empty-strip">${icon('shelf')}${{ read: t('library.noneRead'), reading: t('library.noneReading'), unread: t('library.allRead') }[show]}</div>`;
  }
  // Every book on a shelf stands on the same line: the space above it is the tallest book's.
  const stand = Math.max(...done.map((item) => bookBox(item).h)) * CM + 12;
  let shelves;
  if (look === 'years') {
    const groups = new Map();
    for (const item of [...done].sort(byLibraryOrder)) {
      const year = STATUS_SHELVES[item.status] ? item.status : finishedYear(item);
      if (!groups.has(year)) groups.set(year, []);
      groups.get(year).push(item);
    }
    // Reading now, Up next, the years newest first, Earlier, then Not now.
    const rank = (y) => ({ doing: 1e6, want: 1e6 - 1, Earlier: -1, owned: -2 }[y] ?? y); // text-ok: values
    const years = [...groups.keys()].sort((a, b) => rank(b) - rank(a));
    shelves = years.map((year) => `
      <section class="lib-year">
        <h2 class="section-title cond">${STATUS_SHELVES[year] || (year === EARLIER ? t('library.earlier') : year)}<span class="count-chip">${groups.get(year).length}</span></h2>
        <div class="ledge" data-reorder="libraryOrder" data-year="${year}">${groups.get(year).map((item) => libraryBook(item, true)).join('')}</div>
      </section>`).join('');
  } else {
    // Dragging only makes sense in your own order; sorted shelves keep their sort.
    const mine = sort === 'mine';
    const sorted = sortLibrary(done, sort);
    shelves = look === 'shelf'
      ? `<div class="ledge one" ${mine ? 'data-reorder="libraryOrder"' : ''}>${sorted.map((item) => libraryBook(item, mine)).join('')}</div>`
      : spinesView(sorted, mine, state.data.settings.libraryPiles !== false);
  }
  return `
    <div class="stat-row">${pills.join('')}<span class="spacer"></span>${tools}</div>
    <div class="library look-${look}" style="--stand:${stand}px">${shelves}</div>`;
}

// Books you dragged keep their place; new ones (0) come first, latest finished first.
function byLibraryOrder(a, b) {
  return ShelfRules.byLibraryOrder(a, b);
}

// A finished book standing face-out on its piece of shelf, its label
// underneath, at its real size (Edit -> Size on your shelf).
function libraryBook(item, draggable) {
  const { h, w } = bookBox(item);
  return `
    <button class="faceout ${item.status}" style="${bookColor(item)}; --h:${h * CM}px; --w:${w * CM}px" data-action="book" data-id="${esc(item.id)}" ${draggable ? 'draggable="true"' : ''}
      title="${bookTip(item, draggable)}">
      <span class="stand">${item.image ? `<img src="${esc(item.image)}" alt="" loading="lazy" draggable="false" data-cover="${esc(item.id)}">` : `<span class="nocover cond">${esc(item.title)}</span>`}</span>
      <span class="board"></span>
      <span class="label"><b>${esc(item.title)}</b>${libraryLabel(item)}</span>
    </button>`;
}

// A book's tooltip: title, author, and that it can be dragged.
function bookTip(item, draggable) {
  if (draggable) return item.author ? t('library.byDragTip', { title: esc(item.title), author: esc(item.author) }) : t('library.dragTip', { title: esc(item.title) });
  return item.author ? t('library.by', { title: esc(item.title), author: esc(item.author) }) : esc(item.title);
}

// The line under a face-out book: its stars, or where it stands.
function libraryLabel(item) {
  // "Rate it" opens the stars right there (like the phone). It's a span with a
  // button's role: the book itself is already a button.
  if (item.status === 'done') return item.rating ? stars(item.rating)
    : `<span class="lib-rate" role="button" tabindex="0" data-action="lib-rate">${icon('star')}${t('library.rateIt')}</span>`;
  if (item.status === 'doing') return `<span class="muted">${t('library.readingAt', { place: esc(placeText(item)) })}</span>`;
  if (item.status === 'owned') return `<span class="muted">${item.at ? t('library.notNowAt', { place: esc(placeText(item)) }) : t('library.notNow')}</span>`;
  return `<span class="muted">${t('library.upNext')}</span>`;
}

// --- Spines --------------------------------------------------------------------------
// Height and thickness from the book's size (thickness a little wider than
// life, so the title fits), painted in the colour down its cover's left edge
// (worked out once, see fillSpineColors), or the colour you picked. Hover one:
// it lifts and its cover shows beside it. With piles on (View menu), every
// ninth place two books lie flat in a small pile.
function spinesView(sorted, mine, piles) {
  const out = [];
  for (let i = 0; i < sorted.length; i++) {
    if (piles && i % 9 === 6 && i + 1 < sorted.length) {
      out.push(`<div class="pile">${sorted.slice(i, i + 2).map(flatBook).join('')}</div>`);
      i += 1;
    } else {
      out.push(spineBook(sorted[i], mine));
    }
  }
  return `<div class="spines" ${mine ? 'data-reorder="libraryOrder"' : ''}>${out.join('')}</div>`;
}

const spineWidth = (d) => Math.round(Math.min(64, Math.max(24, d * 13)));

// The spine's colour (yours, else the cover's, else the category's) and the
// ink with the most contrast on it: off-white or near-black, measured the
// way readability is measured (WCAG contrast), not guessed.
function spineStyle(item) {
  const color = item.color || item.spineColor;
  if (!color) return `${colorVar(categoryOf(item).color)}; --sc: var(--c); --st: #f4f1ea`;
  return `--sc: ${color}; --st: ${inkFor(color)}`;
}

function inkFor(hex) {
  const lum = (h) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
      .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  const bg = lum(hex);
  return contrast(bg, lum('#f4f1ea')) >= contrast(bg, lum('#16161a')) ? '#f4f1ea' : '#16161a';
}

function spineBook(item, draggable) {
  const { h, w, d } = bookBox(item);
  return `
    <button class="spine" style="${spineStyle(item)}; --h:${h * CM}px; --sw:${spineWidth(d)}px" data-action="book" data-id="${esc(item.id)}" ${draggable ? 'draggable="true"' : ''}
      title="${bookTip(item, draggable)}">
      <span class="spine-body"><span class="spine-title cond">${esc(item.title)}</span></span>
      ${item.image ? `<img class="peek" src="${esc(item.image)}" alt="" loading="lazy" draggable="false" style="--pw:${Math.round(w * CM * 0.8)}px; --ph:${Math.round(h * CM * 0.8)}px">` : ''}
    </button>`;
}

// A book lying on its side: as long as it is tall, as high as it is thick.
function flatBook(item) {
  const { h, d } = bookBox(item);
  return `
    <button class="lying" style="${spineStyle(item)}; --fl:${h * CM}px; --sw:${spineWidth(d)}px; --nudge:${(hash(item.id) % 13) - 6}px" data-action="book" data-id="${esc(item.id)}"
      title="${bookTip(item, false)}"><span class="spine-title cond">${esc(item.title)}</span>
      ${item.image ? `<img class="peek" src="${esc(item.image)}" alt="" loading="lazy" draggable="false" style="--pw:${Math.round(bookBox(item).w * CM * 0.8)}px; --ph:${Math.round(h * CM * 0.8)}px">` : ''}</button>`;
}

// A spine's cover shows beside it; near the right end of a row there's no
// room, so it shows on the left.
function placePeek(event) {
  const book = event.target.closest?.('.spine, .lying');
  const peek = book && book.querySelector('.peek');
  if (!peek) return;
  const room = book.closest('.spines').getBoundingClientRect().right - book.getBoundingClientRect().right;
  book.classList.toggle('peek-left', room < peek.offsetWidth + 12);
}
document.addEventListener('mouseover', placePeek);
document.addEventListener('focusin', placePeek);

// Spine colours come from the covers, worked out once in main.js (it reads the
// picture) and saved on the book; a book shows its category colour until then.
const SPINE_VERSION = '|3'; // same as store.js: a new recipe works colours out again
let spinesAsked = false;
async function fillSpineColors(items) {
  const todo = items.filter((item) => item.image && item.spineFor !== `${item.image}${SPINE_VERSION}`);
  if (!todo.length || spinesAsked) return;
  spinesAsked = true;
  const colors = await shelf.spineColors(todo.map((item) => item.id)).catch(() => ({}));
  spinesAsked = false;
  for (const item of todo) {
    const c = colors[item.id] || {};
    Object.assign(item, { spineColor: c.spine || '', glowColor: c.glow || '', spineFor: `${item.image}${SPINE_VERSION}` });
  }
  if (state.view === 'book') setPlace();
  if (state.view === 'reading' && state.readingTab === 'library' && libraryLook() === 'spines') render();
}

function setLibrary(key, value) {
  state.data.settings[key] = value;
  shelf.setSetting(key, value);
  render();
}

// One menu for the Library's choices you set once: which books, their order
// (one shelf and spines), and piles (spines).
function openLibraryView(anchor) {
  const look = libraryLook();
  const choices = [
    { heading: t('library.menu.show') },
    ...LIBRARY_SHOWS.map(([value, label]) => ({ key: 'libraryShow', value, label, on: value === libraryShow() })),
  ];
  if (look !== 'years') {
    choices.push({ heading: t('library.menu.order') }, ...LIBRARY_SORTS.map(([value, label]) => ({ key: 'librarySort', value, label, on: value === librarySort() })));
    // A sorted shelf can become your own order, to fine-tune by dragging.
    if (librarySort() !== 'mine') choices.push({ key: 'useOrder', value: true, label: t('library.menu.useOrder'), icon: 'drag' });
  }
  if (look === 'spines') {
    const piles = state.data.settings.libraryPiles !== false;
    choices.push({ heading: t('library.menu.piles') },
      { key: 'libraryPiles', value: true, label: t('library.menu.flat'), on: piles },
      { key: 'libraryPiles', value: false, label: t('library.menu.standing'), on: !piles });
  }
  openPopover(anchor, choices, ({ key, value }) => (key === 'useOrder' ? useSortAsMine() : setLibrary(key, value)));
}

// The books in the order you see (e.g. by Size) become Your order, so you
// can drag a few of them about.
async function useSortAsMine() {
  await saveLibraryOrder(sortLibrary(readingItems(false), librarySort()).map((item) => item.id));
  setLibrary('librarySort', 'mine');
  toast(t('library.yourOrder'));
}

// --- Gallery: every saved panel and page, by book, in chapter order ---------------
// Books with the newest picture come first.
// A book's pictures that match the search: by the book (its title, author...)
// or by the picture's own chapter and caption ("ch 162", "Garou").
function galleryPics(item) {
  const words = readingWords();
  const pics = panelsOf(item);
  if (!words.length) return pics;
  const book = searchText(item);
  return pics.filter((n) => {
    const own = `${n.where || ''} ${n.text || ''}`.toLowerCase();
    return words.every((word) => book.includes(word) || own.includes(word));
  });
}

function galleryItems() {
  const newest = (item) => item.notes.filter((n) => n.photo).map((n) => n.at).sort().pop() || '';
  return readingItems(false).filter((item) => galleryPics(item).length).sort((a, b) => newest(b).localeCompare(newest(a)));
}

function galleryView() {
  const books = galleryItems();
  if (!books.length) {
    return `
      <div class="empty-grid">
        ${ghost('pics')}
        <h2 class="cond">${t('gallery.empty')}</h2>
      </div>`;
  }
  // The viewer goes through the pictures in the same order as shown (pictureList).
  return books.map((item) => {
    const pics = galleryPics(item);
    return `
      <section class="pic-book">
        <h2 class="section-title cond"><button class="title-link" data-action="book" data-id="${esc(item.id)}" data-tab="gallery">${esc(item.title)}</button><span class="count-chip">${pics.length}</span></h2>
        <div class="masonry wide">${pics.map((n) => panelTile(item, n, true)).join('')}</div>
      </section>`;
  }).join('');
}

// One-line pills: what you read this week and this month.
// i18n: stats.page stats.chapter stats.volume
// Pages read = net movement per book this month, so going +10 by mistake and
// back again counts as nothing (and a book can't count below zero).
function readingStats() {
  const monthStart = new Date();
  monthStart.setHours(0, 0, 0, 0);
  monthStart.setDate(1);
  const weekDays = new Set();
  const net = new Map(); // `${itemId} ${unit}` -> total movement this month
  const monday = new Date();
  monday.setHours(0, 0, 0, 0);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  for (const entry of state.data.log) {
    if (entry.type !== 'progress') continue;
    const when = new Date(entry.at);
    if (when >= monday && entry.delta > 0) weekDays.add(dayKey(when));
    if (when >= monthStart && entry.unit in UNIT_SHORT) {
      const key = `${entry.itemId} ${entry.unit}`;
      net.set(key, (net.get(key) || 0) + (entry.delta || 0));
    }
  }
  const read = { page: 0, chapter: 0, volume: 0 };
  for (const [key, amount] of net) read[key.split(' ')[1]] += Math.max(0, amount);
  const reading = state.data.items.filter((item) => item.kind && item.status === 'doing' && visible(item)).length;
  const month = new Date().toLocaleDateString(dateLocale(), { month: 'long' });
  const pills = [statPill('reading', 'amber', t('stats.readingNow', { count: reading }))];
  pills.push(statPill('fire', 'red', t('stats.readOn', { count: weekDays.size })));
  for (const unit of ['chapter', 'page', 'volume']) {
    const n = Math.round(read[unit] * 10) / 10;
    if (n) pills.push(statPill(unit === 'page' ? 'book' : 'manga', 'plum', t(`stats.${unit}`, { count: n, month })));
  }
  return `<div class="stat-row">${pills.join('')}</div>`;
}

// "p. 342 / 448": the unit in lighter text so the numbers fit on narrow cards.
function progressLabel(item) {
  return `<span class="unit">${UNIT_SHORT[item.unit] || ''}</span>${item.at}${item.total ? `<span class="of">/</span>${item.total}` : ''}`;
}

// Under a cover: the -/+ stepper while reading, Start for "up next", stars once finished.
// i18n: step.back.page step.back.chapter step.back.volume step.forward.page step.forward.chapter step.forward.volume
function bookControls(item) {
  const id = esc(item.id);
  if (item.status === 'doing') {
    const unit = item.unit || 'page';
    const atEnd = item.total && item.at >= item.total;
    return `
      <div class="stepper">
        <button class="step" data-action="step" data-id="${id}" data-dir="-1" title="${t(`step.back.${unit}`)}" ${item.at <= 0 ? 'disabled' : ''}>${icon('minus')}</button>
        <button class="step-value" data-action="set-at" data-id="${id}" title="${t('step.type')}">${progressLabel(item)}</button>
        <button class="step" data-action="step" data-id="${id}" data-dir="1" title="${atEnd ? t('step.last') : t(`step.forward.${unit}`)}" ${atEnd ? 'disabled' : ''}>${icon('plus')}</button>
      </div>`;
  }
  if (item.status === 'want' || item.status === 'owned') return `<button class="pill-btn start-btn" data-action="start" data-id="${id}">${icon('play')}${item.at ? t('step.continue') : t('step.start')}</button>`;
  return ratingPicker(item);
}

// Five stars you click to rate; clicking the rating you gave clears it.
function ratingPicker(item) {
  let out = `<div class="rate" title="${t('library.rateIt')}">`;
  for (let n = 1; n <= 5; n++) {
    out += `<button class="${n <= item.rating ? 'on' : ''}" data-action="rate" data-id="${esc(item.id)}" data-rating="${n}" aria-label="${t('step.outOf5', { n })}">${icon('star')}</button>`;
  }
  return `${out}</div>`;
}

// The Library's "Rate it": five choices, from 5 stars down.
function openLibraryRate(anchor, id) {
  const choices = [5, 4, 3, 2, 1].map((n) => ({ value: n, label: t('step.outOf5', { n }), icon: 'star' }));
  openPopover(anchor, choices, ({ value }) => rateItem(id, value));
}

async function rateItem(id, rating) {
  const item = findItem(id);
  const before = item.rating || 0;
  const saved = await updateItem(id, { rating: before === rating ? 0 : rating });
  refresh();
  // Like the phone: every rating has Undo, in case a star was a mis-click.
  toast(saved.rating ? t('reading.rated', { title: saved.title, count: saved.rating }) : t('reading.unrated', { title: saved.title }),
    { label: t('common.undo'), run: async () => { await updateItem(id, { rating: before }); refresh(); } });
}

// --- The reading link ------------------------------------------------------------
// A link with your chapter in it ("...chapter-216/") follows you as you read:
// store.saveItem swaps the number when you move. This says whether it will.
function linkFollows(item) {
  return ShelfRules.linkFollows(item);
}

// Is `url` this book's or manga's link at another chapter? The saved link
// follows your place (ch 1146 -> 1147), so a chapter link you copied earlier
// no longer matches it letter for letter. Only the number that is your place
// may differ; the site and the rest of the address must be the same.
function sameSeriesLink(item, url) {
  return ShelfRules.sameSeriesLink(item, url);
}

function readLabel(item) {
  return linkFollows(item) ? t('read.read', { unit: UNIT_SHORT[item.unit] || '', at: item.at }) : t('read.open', { site: hostOf(item.url) || t('read.link') });
}

// Under the cover on the Book page: Read ch 216, or a way to add the link.
function readButton(item) {
  if (item.url) {
    const tip = linkFollows(item) ? t('read.follows', { site: hostOf(item.url) })
      : t('read.notIn', { place: item.progress || t('read.noneYet') });
    return `<button class="pill-btn primary read-pill" data-action="open" data-id="${esc(item.id)}" title="${esc(tip)}">${icon('play')}${esc(readLabel(item))}</button>`;
  }
  if (item.status === 'done') return '';
  return `<button class="pill-btn read-pill" data-action="add-link" data-id="${esc(item.id)}" title="${t('read.addTip')}">${icon('link')}${t('read.add')}</button>`;
}

function addReadingLink(id) {
  openEditor(findItem(id));
  const box = $('#editor [name="url"]');
  box.placeholder = t('read.linkHint');
  box.focus();
}

// A cover with its ribbon, the title, and the stepper (or Start / stars) under it.
function bookCard(item) {
  const id = esc(item.id);
  const cat = categoryOf(item);
  const saved = item.notes.length + item.characters.length;
  return `
    <article class="book ${item.status}" style="${bookColor(item)}" data-id="${id}" draggable="true">
      <div class="book-cover" data-action="book" data-id="${id}" tabindex="0" title="${t('card.openPageDrag')}">
        ${cover(item, 'fill')}
        ${saved ? `<span class="saved-chip" title="${t('card.saved')}">${icon('quote')}${saved}</span>` : ''}
        ${item.url ? `<button class="read-btn" data-action="open" data-id="${id}" title="${esc(readLabel(item))}">${icon('play')}</button>` : ''}
        <div class="cover-actions">
          <button class="qa" data-action="edit" data-id="${id}" title="${t('book.editDetails')}">${icon('pencil')}</button>
          <button class="qa" data-action="change-cover" data-id="${id}" title="${t('book.coverTip')}">${icon('image')}</button>
        </div>
      </div>
      ${ribbon(item)}
      <h3 class="book-title" title="${esc(item.title)}">${esc(item.title)}</h3>
      ${bookControls(item)}
    </article>`;
}

function addBookCard() {
  return `<button class="add-tile book-add" data-action="add-book">${icon('plus')}<span>${t('reading.addOne')}</span></button>`;
}

function noReadingMatch() {
  return `
    <div class="empty-grid">
      <span class="empty-icon">${icon('search')}</span>
      <h2 class="cond">${t('shelf.noMatch')}</h2>
      <div class="empty-actions">
        <button class="pill-btn" data-action="clear-reading-search">${icon('x')}${t('shelf.clearSearch')}</button>
      </div>
    </div>`;
}

function emptyReading() {
  return `
    <div class="empty-grid">
      ${ghost('book')}
      <h2 class="cond">${t('reading.empty')}</h2>
      <div class="empty-actions">
        <button class="pill-btn primary" data-action="add-book">${icon('plus')}${t('reading.addFirst')}</button>
        <button class="pill-btn" data-action="bulk">${icon('list')}${t('reading.bulk')}</button>
      </div>
    </div>`;
}

// --- Moving your place ----------------------------------------------------------
async function stepProgress(id, dir) {
  const item = findItem(id);
  if (!item) return;
  await setProgress(id, item.at + dir, { undo: true });
}

// Between 0 and the total (when the total is known).
// { undo: true }: a toast with Undo (the -/+ buttons and a typed place, like the phone).
async function setProgress(id, at, { undo = false } = {}) {
  const before = findItem(id);
  const value = Math.max(0, before.total ? Math.min(at, before.total) : at);
  if (value === before.at) return;
  const from = before.at;
  const saved = await updateItem(id, { at: value });
  await syncLog();
  if (undo && !(saved.total && saved.at >= saved.total && from < saved.total && saved.status !== 'done')) {
    toast(t('reading.stepped', { title: saved.title, unit: UNIT_SHORT[saved.unit], at: saved.at }), { label: t('common.undo'), run: () => setProgress(id, from) });
  }
  refresh();
  if (saved.total && saved.at >= saved.total && before.at < saved.total && saved.status !== 'done') {
    toast(t('reading.endOf', { title: saved.title }), { label: t('reading.markFinished'), run: () => markDone(id) });
  }
}

// A tap on the ribbon: one forward, with Undo in case it was a mis-tap.
async function ribbonStep(id) {
  const before = findItem(id);
  if (!before) return;
  if (before.total && before.at >= before.total) return toast(t('reading.lastOne'));
  const from = before.at;
  await setProgress(id, from + 1);
  const now = findItem(id);
  if (now.at !== from && !(now.total && now.at >= now.total)) {
    toast(t('reading.stepped', { title: now.title, unit: UNIT_SHORT[now.unit], at: now.at }), { label: t('common.undo'), run: () => setProgress(id, from) });
  }
}

// Clicking the number turns it into a box you can type in. Enter saves, Esc cancels.
function editProgressInline(button) {
  const item = findItem(button.dataset.id);
  const input = document.createElement('input');
  input.type = 'number';
  input.min = '0';
  if (item.total) input.max = String(item.total);
  input.step = 'any';
  input.className = 'step-input';
  input.value = item.at;
  input.title = item.total ? t('reading.outOf', { units: UNIT_WORDS[item.unit], total: item.total }) : UNIT_WORDS[item.unit];
  button.replaceWith(input);
  input.focus();
  input.select();
  let done = false;
  const finish = (save) => {
    if (done) return;
    done = true;
    const value = Number(input.value);
    if (save && Number.isFinite(value) && value !== item.at) setProgress(item.id, Math.max(0, value), { undo: true });
    else refresh();
  };
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') finish(true);
    if (event.key === 'Escape') {
      event.stopPropagation();
      finish(false);
    }
  });
  input.addEventListener('blur', () => finish(true));
}

// Opens the item with the cover search already running.
function changeCover(id) {
  openEditor(findItem(id));
  $('#ed-look')?.scrollIntoView({ block: 'start' });
  findCover();
}

// --- Drag to rearrange -----------------------------------------------------------
// Any list marked data-reorder="order" (Reading), "shelfOrder" (a Shelf
// category) or "libraryOrder" (a Library year): drag a card and the others
// move out of the way; the new order is saved when you let go. In the Library
// a book can also go onto another year's shelf, which sets its year.
let dragged = null;
let draggedFrom = null; // the Library year it was on

document.addEventListener('dragstart', (event) => {
  const card = event.target.closest?.('[data-reorder] > [data-id][draggable="true"]');
  if (!card || event.target.closest('button:not(.book-cover):not(.faceout):not(.spine), input')) return;
  draggedFrom = card.parentElement.dataset.year;
  dragged = card;
  event.dataTransfer.effectAllowed = 'move';
  event.dataTransfer.setData('application/x-shelf-card', card.dataset.id);
  requestAnimationFrame(() => card.classList.add('dragging'));
});

// Two Library years are both shelves you can move a book between.
function sameShelves(list, other) {
  if (list === other) return true;
  // Library shelves: a finished book moves between years, but never onto
  // Reading now, Up next or Not now (that's its status, not a place).
  const group = (l) => (STATUS_SHELVES[l.dataset.year] ? l.dataset.year : 'years');
  return list.dataset.reorder === 'libraryOrder' && other.dataset.reorder === 'libraryOrder' && group(list) === group(other);
}

document.addEventListener('dragover', (event) => {
  if (!dragged) return;
  const over = event.target.closest?.('[data-reorder] > [data-id]');
  // Over the empty end of another year's shelf: stand it at the end.
  const ledge = !over && event.target.closest?.('.ledge[data-reorder]');
  if (ledge && ledge !== dragged.parentElement && sameShelves(dragged.parentElement, ledge)) return ledge.append(dragged);
  if (!over || over === dragged || !sameShelves(dragged.parentElement, over.parentElement)) return;
  const box = over.getBoundingClientRect();
  const listView = dragged.parentElement.classList.contains('as-list');
  const after = listView ? event.clientY > box.top + box.height / 2 : event.clientX > box.left + box.width / 2;
  over.parentElement.insertBefore(dragged, after ? over.nextSibling : over);
});

document.addEventListener('dragend', async () => {
  if (!dragged) return;
  const list = dragged.parentElement;
  const field = list.dataset.reorder;
  const card = dragged;
  dragged.classList.remove('dragging');
  dragged = null;
  if (field === 'libraryOrder') return dropInLibrary(card, list.dataset.year);
  let ids = [...list.querySelectorAll(':scope > [data-id]')].map((card) => card.dataset.id);
  if (field === 'shelfOrder' && list.dataset.cat) ids = mergeShelfOrder(list.dataset.cat, ids);
  ids.forEach((id, i) => {
    const item = findItem(id);
    if (item) item[field] = i + 1;
  });
  await shelf.reorder(ids, field);
});

// The Library keeps one order across its years. A book let go on another
// year's shelf now counts as finished that year ("Earlier" = before Shelf),
// the same as choosing it under "Finished in" in Edit.
async function dropInLibrary(card, year) {
  await saveLibraryOrder([...document.querySelectorAll('[data-reorder="libraryOrder"] [data-id]')].map((el) => el.dataset.id));
  if (year === draggedFrom) return;
  const item = findItem(card.dataset.id);
  const before = item.doneYear || 0;
  const saved = await updateItem(item.id, { doneYear: year === EARLIER ? -1 : Number(year) });
  render();
  toast(year === EARLIER ? t('library.movedEarlier', { title: saved.title }) : t('library.movedYear', { title: saved.title, year }), {
    label: t('common.undo'),
    run: async () => {
      await updateItem(item.id, { doneYear: before });
      render();
    },
  });
}

// The Library keeps ONE order for every book and manga, but you only drag
// (or sort) the ones it shows: Books or Manga only, a Show choice, a hidden
// category. The shown ones take the places they had, in their new order, and
// every other book keeps its place. (Numbering only the shown ones gave hidden
// books the same numbers, so the order jumped about.)
function mergeLibraryOrder(shownIds) {
  const all = state.data.items.filter((item) => item.kind).sort(byLibraryOrder).map((item) => item.id);
  const inAll = new Set(all);
  const shown = [...new Set(shownIds)].filter((id) => inAll.has(id));
  const take = new Set(shown);
  let next = 0;
  return all.map((id) => (take.has(id) ? shown[next++] : id));
}

async function saveLibraryOrder(shownIds) {
  const ids = mergeLibraryOrder(shownIds);
  ids.forEach((id, i) => { findItem(id).libraryOrder = i + 1; });
  await shelf.reorder(ids, 'libraryOrder');
}

// --- Paste your list -----------------------------------------------------------
// One per line, e.g. "Berserk - 120", "Vagabond ch 180 / 327", "Atomic Habits p. 45".
// The last number is where you are; "/ 327" or "of 327" is the total.
function parseReadingLine(line) {
  return ShelfRules.parseReadingLine(line);
}

// The example in the box is the input format, which parseReadingLine reads in English (ch, p., vol).
const BULK_EXAMPLE = 'Berserk - 120&#10;Vagabond ch 180 / 327&#10;Atomic Habits p. 45&#10;Dune'; // text-ok
const BULK_STATUS = [['now', t('bulk.status.now')], ['want', t('bulk.status.want')], ['done', t('bulk.status.done')], ['owned', t('bulk.status.owned')]];

function openBulk() {
  const dlg = $('#bulk');
  let kind = state.readingKind === 'book' ? 'book' : 'manga';
  let status = 'now';
  const thisYear = new Date().getFullYear();
  // For "Already finished": the year for every line (this year, ... or -1 for
  // earlier); a line's own pick in the list wins (rowYears, by title).
  let year = thisYear;
  const rowYears = new Map();
  const years = [[thisYear, t('bulk.thisYear')], [thisYear - 1, String(thisYear - 1)], [thisYear - 2, String(thisYear - 2)], [thisYear - 3, String(thisYear - 3)], [-1, t('library.earlier')]];
  const yearOptions = [...Array.from({ length: 10 }, (_, i) => [thisYear - i, i ? String(thisYear - i) : t('bulk.thisYear')]), [-1, t('library.earlier')]];
  const yearOf = (r) => rowYears.get(r.title.toLowerCase()) ?? year;
  dlg.innerHTML = `
    <form class="sheet bulk" id="bulk-form">
      <header class="sheet-head">
        <h2>${t('reading.bulk')}</h2>
        <button type="button" class="round-btn flat" data-bulk="close" title="${t('common.closeEsc')}">${icon('x')}</button>
      </header>
      <div class="sheet-body bulk-body">
        <div class="field"><span>${t('bulk.theseAre')}</span>
          <div class="seg" id="bulk-kind">
            <button type="button" data-kind="manga">${icon('manga')}${t('common.manga')}</button>
            <button type="button" data-kind="book">${icon('book')}${t('reading.books')}</button>
          </div>
        </div>
        <div class="field"><span>${t('bulk.andTheyAre')}</span>
          <div class="seg" id="bulk-status">
            ${BULK_STATUS.map(([value, label]) => `<button type="button" data-status="${value}">${label}</button>`).join('')}
          </div>
        </div>
        <div class="field" id="bulk-year-field"><span>${t('bulk.finished')}</span>
          <div class="seg" id="bulk-year">
            ${years.map(([value, label]) => `<button type="button" data-year="${value}">${label}</button>`).join('')}
          </div>
        </div>
        <label class="field"><span>${t('bulk.onePerLine')}</span>
          <textarea id="bulk-text" rows="7" spellcheck="false" placeholder="${BULK_EXAMPLE}"></textarea>
        </label>
        <ul class="bulk-preview" id="bulk-preview"></ul>
      </div>
      <footer class="sheet-foot">
        <span class="spacer"></span>
        <button type="button" class="pill-btn" data-bulk="close">${t('common.cancel')}</button>
        <button type="submit" class="pill-btn accent" id="bulk-save" disabled>${t('bulk.add')}</button>
      </footer>
    </form>`;

  const parse = () => $('#bulk-text').value.split('\n').map(parseReadingLine).filter(Boolean);
  const draw = () => {
    for (const btn of $('#bulk-kind').children) btn.classList.toggle('on', btn.dataset.kind === kind);
    for (const btn of $('#bulk-status').children) btn.classList.toggle('on', btn.dataset.status === status);
    for (const btn of $('#bulk-year').children) btn.classList.toggle('on', Number(btn.dataset.year) === year);
    $('#bulk-year-field').hidden = status !== 'done';
    const rows = parse();
    const label = (r) => {
      if (status === 'want') return `<span class="badge">${t('bulk.upNext')}</span>`;
      if (status === 'owned') return `<span class="badge">${t('bulk.notNow')}</span>`;
      if (status === 'done') {
        // Each finished book gets its own year picker, set from the switch above.
        const picked = yearOf(r);
        return `<label class="row-year" title="${t('bulk.whenTip')}">${icon('check-circle')}<select data-row="${esc(r.title.toLowerCase())}">
          ${yearOptions.map(([value, text]) => `<option value="${value}" ${value === picked ? 'selected' : ''}>${text}</option>`).join('')}
        </select></label>`;
      }
      return `<span class="badge">${r.at ? `${UNIT_SHORT[r.unit || (kind === 'book' ? 'page' : 'chapter')]} ${r.at}${r.total ? ` / ${r.total}` : ''}` : t('bulk.notStarted')}</span>`;
    };
    $('#bulk-preview').innerHTML = rows.map((r) => `<li><b>${esc(r.title)}</b>${r.author ? `<span class="by">${esc(r.author)}</span>` : ''}${label(r)}</li>`).join('');
    $('#bulk-save').disabled = !rows.length;
    $('#bulk-save').innerHTML = rows.length ? t('bulk.addN', { count: rows.length }) : t('bulk.add');
  };

  const form = $('#bulk-form');
  form.addEventListener('input', (event) => {
    if (event.target.dataset.row) rowYears.set(event.target.dataset.row, Number(event.target.value));
    draw();
  });
  form.addEventListener('click', (event) => {
    const btn = event.target.closest('button[data-kind], button[data-status], button[data-year]');
    if (btn) {
      if (btn.dataset.kind) kind = btn.dataset.kind;
      if (btn.dataset.status) status = btn.dataset.status;
      if (btn.dataset.year) {
        year = Number(btn.dataset.year);
        rowYears.clear(); // the switch sets every line; pick single ones after
      }
      draw();
    }
    if (event.target.closest('[data-bulk="close"]')) dlg.close();
  });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const rows = parse();
    dlg.close();
    const read = state.data.categories.some((c) => c.id === 'read') ? 'read' : state.data.categories[0].id;
    const added = [];
    for (const r of rows) {
      const rowKind = r.unit === 'page' ? 'book' : kind; // "p. 45" means a book, whatever the switch says
      const fields = {
        title: r.title, author: r.author, category: read, kind: rowKind, unit: r.unit || (rowKind === 'book' ? 'page' : 'chapter'),
        at: r.at, total: r.total, status: r.at ? 'doing' : 'want', time: 'long',
      };
      if (status === 'want') Object.assign(fields, { status: 'want', at: 0 });
      if (status === 'owned') Object.assign(fields, { status: 'owned' }); // Not now: only in the Library, keeps a page you give
      // Already finished: goes to the Library under the year you picked. Passing
      // doneAt keeps it out of this week's stats (you didn't finish it today).
      if (status === 'done') Object.assign(fields, { status: 'done', doneAt: new Date().toISOString(), doneYear: yearOf(r) });
      const saved = await shelf.saveItem(fields);
      upsertItem(saved);
      added.push(saved);
    }
    state.readingTab = status === 'done' || status === 'owned' ? 'library' : 'reading';
    if (added.some((i) => state.readingKind !== 'all' && i.kind !== state.readingKind)) state.readingKind = 'all'; // don't hide what you just added
    state.view === 'reading' ? render() : go('reading');
    toast(t('bulk.added', { count: added.length }));
    findCoversFor(added);
  });
  draw();
  dlg.showModal();
  $('#bulk-text').focus();
}

// Downloads a cover into the shelf's files folder; keeps the web address if that fails.
async function keepCover(url) {
  const saved = await shelf.saveCover(url);
  return saved ? fileUrl(saved.file) : url;
}

// Gives each new book its first cover match (and total, if you didn't give one).
// A wrong match is easy to fix: Edit, then Cover.
async function findCoversFor(items) {
  let missed = 0;
  for (const item of items) {
    // quick: only the first match is used, so a book's other editions aren't asked for.
    const match = (await shelf.searchCovers(item.title, item.kind, true)).find((r) => r.image);
    if (!match) {
      missed += 1;
      continue;
    }
    const changes = { image: await keepCover(match.image) };
    if (!item.author && match.author) changes.author = match.author;
    if (typeof match.ongoing === 'boolean') changes.ongoing = match.ongoing;
    // A count below your place is wrong for you (another series, an old count): never let it move you back.
    if (!item.total && match.total && match.unit === item.unit && match.total >= (item.at || 0)) changes.total = match.total;
    if (item.status === 'done' && changes.total && !item.at) changes.at = changes.total; // finished = read to the end
    upsertItem(await shelf.saveItem({ ...findItem(item.id), ...changes }));
    refreshSoon();
  }
  if (missed) toast(t('bulk.noCover', { count: missed }));
}
