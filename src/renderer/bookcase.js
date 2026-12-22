// The Library's bookcase (View > Spines), the same as the phone app's, in three ways:
//   Let books fall  books lean on each other and fall over at a shelf's end
//   All standing    every book upright, packed tight
//   Stacked         mostly standing, with a stack or two on each shelf
// Falling and stacking is worked out by bookcase-worker.js (with physics.js),
// away from the page, once per shelf. The places are then kept on this PC
// (localStorage, not in your shelf), so books don't move by themselves. A
// shelf is worked out again only when its own books, the window's width or the
// tallest book changes. Your bookcase's number (settings.bookcaseSeed, made
// once) is what makes it different from other people's.
const SPINE_LOOKS = [['fall', t('library.menu.fall')], ['stand', t('library.menu.standing')], ['flat', t('library.menu.stacked')]];
const CASE_KEY = 'shelfish-bookcase-1'; // a new number here works everything out again
const CASE_KEEP = 300; // shelves remembered
const CASE_Z = CM / 6.6; // the worker counts 6.6 px per cm (the phone's size); the PC draws CM

// Shelves from before 3.4.0 only knew "a few books lying flat" (libraryPiles) on or off.
function spineLook() {
  const s = state.data.settings;
  return SPINE_LOOKS.some(([v]) => v === s.librarySpines) ? s.librarySpines : s.libraryPiles === false ? 'stand' : 'fall';
}
function setSpineLook(value) {
  Object.assign(state.data.settings, { librarySpines: value, libraryPiles: value !== 'stand' });
  shelf.setSetting('librarySpines', value);
  shelf.setSetting('libraryPiles', value !== 'stand'); // older versions still read this one
  render();
}
function bookcaseSeed() {
  const s = state.data.settings;
  if (!s.bookcaseSeed) {
    s.bookcaseSeed = Math.random().toString(36).slice(2, 10) || 'shelf';
    shelf.setSetting('bookcaseSeed', s.bookcaseSeed);
  }
  return s.bookcaseSeed;
}
// A little thicker than real, so the title fits on the spine.
function spineSize(item) {
  const b = bookBox(item);
  return { t: Math.min(120, Math.max(20, Math.round(b.d * 6.6 * 1.3))), h: Math.min(264, Math.max(50, Math.round(b.h * 6.6))) };
}

// --- Places already worked out ---
let casePlaces = null; // Map: key -> { used, poses }
function placesLoad() {
  if (casePlaces) return;
  try { casePlaces = new Map(JSON.parse(localStorage.getItem(CASE_KEY) || '[]')); } catch { casePlaces = new Map(); }
}
function placesSave() {
  while (casePlaces.size > CASE_KEEP) casePlaces.delete(casePlaces.keys().next().value);
  try { localStorage.setItem(CASE_KEY, JSON.stringify([...casePlaces])); } catch { /* full: worked out again next time */ }
}
function shortKey(text) {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let k = 0; k < text.length; k += 1) { const c = text.charCodeAt(k); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}
// Every book upright, side by side. Also what you see if the worker can't run.
function standShelf(books, W) {
  const poses = [];
  let x = 0;
  while (poses.length < books.length && (!poses.length || x + books[poses.length].t <= W)) {
    const { t: th, h } = books[poses.length];
    poses.push([poses.length, x + th / 2, h / 2, 0]);
    x += th + 0.2;
  }
  return { used: poses.length, poses };
}

// --- Drawing ---
let caseBooks = [];
let caseMine = false;
let caseLast = { key: '', shelves: [], height: 0 }; // what is on the screen
let caseJob = 0;
let caseWorker = null;

function bookcaseHTML(list, mine) {
  caseBooks = list;
  caseMine = mine;
  // Keeps the page as long as it was, so it doesn't jump while it is filled.
  return `<div class="bookcase" style="min-height:${caseLast.height}px"></div>`;
}
function caseShelfHTML(shelf, H) {
  const { books, poses } = shelf;
  const lying = (p) => Math.abs(p[3]) > 80 && Math.abs(p[3]) < 100;
  const inStack = (p) => lying(p) && poses.some((o) => o !== p && lying(o) && Math.abs(o[1] - p[1]) < 40);
  // In your order (a pile is put down biggest first): dragging and saving read the page.
  const html = [...poses].sort((a, b) => a[0] - b[0]).map((p) => {
    const item = findItem(books[p[0]]);
    if (!item) return '';
    const { t: th, h } = spineSize(item);
    const w = th * CASE_Z;
    // Turned a quarter clockwise, its title would read upside down: turn the words round.
    const turn = ((p[3] % 360) + 360) % 360;
    const flip = turn > 30 && turn < 150 ? ' flip' : '';
    return `<button class="bk${flip}" style="${spineStyle(item)}; --sw:${Math.round(w)}px; width:${w.toFixed(1)}px; height:${(h * CASE_Z).toFixed(1)}px; left:${((p[1] - th / 2) * CASE_Z).toFixed(1)}px; bottom:${((p[2] - h / 2) * CASE_Z).toFixed(1)}px; transform:rotate(${p[3]}deg)"
      data-action="book" data-id="${esc(item.id)}" ${caseMine ? 'draggable="true"' : ''} ${inStack(p) ? 'data-stack' : ''} title="${bookTip(item, caseMine)}"><span class="spine-title cond">${esc(item.title)}</span></button>`;
  }).join('');
  return `<div class="case-shelf" style="height:${Math.round(H * CASE_Z)}px">${html}</div>`;
}

// Fills the bookcase on the page (render() calls this). Shelves already known
// are drawn at once; the others come one by one as their books settle.
function fillBookcase(root) {
  const box = root.querySelector('.bookcase');
  caseJob += 1;
  if (!box) return;
  const job = caseJob;
  placesLoad();
  const look = spineLook();
  const seed = bookcaseSeed();
  const W = Math.floor(box.clientWidth / CASE_Z);
  const list = caseBooks.map((item) => ({ id: item.id, ...spineSize(item) }));
  if (!list.length || W < 40) return;
  const H = Math.max(...list.map((b) => b.h)) + 16;
  const most = Math.ceil(W / 20) * 3 + 10; // more than one shelf can hold
  const key = `${look}|${seed}|${W}|${H}`;
  const old = caseLast.key === key ? caseLast.shelves : [];
  const shelves = [];
  let at = 0;
  let shown = false;
  let worked = false;

  const add = (books, got) => {
    shelves.push({ books: books.slice(0, got.used).map((b) => b.id), poses: got.poses });
    at += got.used;
    if (!shown) return; // the first ones are drawn together
    const el = document.createElement('div');
    el.innerHTML = caseShelfHTML(shelves[shelves.length - 1], H);
    const here = box.children[shelves.length - 1];
    if (here && here.classList.contains('case-shelf')) here.replaceWith(el.firstChild); else box.append(el.firstChild);
  };
  const drawAll = (done) => {
    // Until a shelf is ready its old self stays (or an empty shelf).
    const rest = done ? [] : old.slice(shelves.length);
    box.innerHTML = shelves.map((s) => caseShelfHTML(s, H)).join('')
      + (rest.length ? rest.map((s) => caseShelfHTML(s, H)).join('') : done ? '' : caseShelfHTML({ books: [], poses: [] }, H));
    shown = true;
  };
  const finish = () => {
    if (!shown) drawAll(true);
    [...box.querySelectorAll('.case-shelf')].slice(shelves.length).forEach((el) => el.remove());
    box.style.minHeight = '';
    // Now the books can be dragged (only in Your order): each shelf is a list.
    if (caseMine) box.querySelectorAll('.case-shelf').forEach((el) => { el.dataset.reorder = 'libraryOrder'; });
    box.dataset.ready = '';
    caseLast = { key, shelves, height: box.offsetHeight };
    if (worked) placesSave();
  };
  const step = () => {
    while (at < list.length) {
      const books = list.slice(at, at + most);
      if (look === 'stand') { add(books, standShelf(books, W)); continue; }
      const k = shortKey(`${key}|${shelves.length}|${books.map((b) => `${b.t},${b.h}`).join(' ')}`);
      const known = casePlaces.get(k);
      if (!known) {
        if (!shown) drawAll(false);
        return settle({ id: job, look, seed, shelf: shelves.length, W, H, books: books.map(({ t: th, h }) => ({ t: th, h })) }, (got) => {
          if (job !== caseJob || !box.isConnected) return;
          if (got.used) { casePlaces.set(k, { used: got.used, poses: got.poses }); worked = true; } else got = standShelf(books, W);
          add(books, got);
          step();
        });
      }
      casePlaces.delete(k); // used just now: the last to be forgotten
      casePlaces.set(k, known);
      add(books, known);
    }
    return finish();
  };
  step();
}
function settle(ask, answer) {
  try {
    caseWorker = caseWorker || new Worker('bookcase-worker.js');
  } catch { return answer({ used: 0 }); }
  caseWorker.onmessage = ({ data }) => { if (data.id === ask.id) answer(data); };
  caseWorker.onerror = () => { caseWorker = null; answer({ used: 0 }); };
  caseWorker.postMessage(ask);
  return undefined;
}

// Hover (or Tab to) a book: its cover stands on the shelf beside it, on the
// left when there's no room on the right.
let casePeekFor = null;
function placeCasePeek(event) {
  const book = event.target.closest?.('.bookcase .bk');
  const box = book && book.closest('.bookcase');
  const old = document.querySelector('.case-peek');
  if (!book) return old && event.type === 'mouseover' && old.classList.remove('on');
  if (book === casePeekFor && old && old.classList.contains('on')) return undefined;
  casePeekFor = book;
  const item = findItem(book.dataset.id);
  if (!item || !item.image || book.classList.contains('dragging')) return old && old.classList.remove('on');
  const peek = old && old.parentElement === box ? old : Object.assign(document.createElement('img'), { className: 'case-peek', alt: '', draggable: false });
  if (peek !== old) { if (old) old.remove(); box.append(peek); }
  const { h, w } = bookBox(item);
  const pw = Math.round(w * CM * 0.8);
  const ph = Math.round(h * CM * 0.8);
  const b = book.getBoundingClientRect();
  const s = book.closest('.case-shelf').getBoundingClientRect();
  const c = box.getBoundingClientRect();
  const right = b.right + 6 + pw <= c.right - 4;
  if (peek.getAttribute('src') !== item.image) peek.src = item.image;
  Object.assign(peek.style, {
    width: `${pw}px`, height: `${ph}px`,
    left: `${Math.round((right ? b.right + 6 : b.left - 6 - pw) - c.left - box.clientLeft)}px`,
    top: `${Math.round(s.bottom - 8 - ph - c.top - box.clientTop)}px`, // on the board, not over it
  });
  peek.classList.add('on');
  return undefined;
}
document.addEventListener('mouseover', placeCasePeek);
document.addEventListener('focusin', placeCasePeek);
document.addEventListener('dragstart', () => document.querySelector('.case-peek')?.classList.remove('on'));

// While a book is dragged: a bar shows where it will go (the books themselves
// only move once it's let go, when the shelf settles again).
function markCaseDrop(over, after) {
  const box = over.closest('.bookcase');
  if (!box) return;
  let mark = box.querySelector('.case-mark');
  if (!mark) { mark = Object.assign(document.createElement('div'), { className: 'case-mark' }); box.append(mark); }
  const b = over.getBoundingClientRect();
  const c = box.getBoundingClientRect();
  const x = b.left - c.left - box.clientLeft;
  const y = b.top - c.top - box.clientTop;
  Object.assign(mark.style, 'stack' in over.dataset
    ? { left: `${x}px`, width: `${b.width}px`, height: '4px', top: `${after ? y - 6 : y + b.height + 2}px` }
    : { top: `${y}px`, height: `${b.height}px`, width: '4px', left: `${after ? x + b.width + 1 : x - 5}px` });
}

// The window got wider or narrower: other shelves.
let caseResize = 0;
let caseWidth = innerWidth;
addEventListener('resize', () => {
  if (innerWidth === caseWidth) return;
  caseWidth = innerWidth;
  clearTimeout(caseResize);
  caseResize = setTimeout(() => fillBookcase(document), 150);
});
