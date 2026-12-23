// Starts the window: loads the shelf, switches screens, and handles every
// click on an element with data-action="...", the keyboard shortcuts, and
// links or files that are dropped or pasted onto the window.

const state = {
  data: { items: [], categories: [], log: [], trash: [] },
  view: 'home',
  time: 'any', // the "How long have you got?" choice on Home
  current: null, // id of the card on Home
  recent: [], // last few drawn ids, so Another doesn't repeat them
  // status: the filter of the category showing; statusBy: each category's own
  // choice (All has one too), kept until the app closes.
  filter: { category: 'all', status: 'active', statusBy: {}, query: '' },
  readingKind: 'all', // Reading screen filter: all, book, manga
  readingQuery: '', // Reading screen search (not saved)
  readingTab: 'reading', // Reading screen tab: reading, library, gallery
  bookId: null, // the open Book page
  bookTab: 'moments', // its tab: moments, characters, gallery
  showHidden: false, // hidden categories shown (menu switch; off again on restart)
  picking: null, // Shelf's Select: the ids picked (a Set), null when not selecting
  logDay: null, // the Log's day ('YYYY-MM-DD'), null = today (day.js)
  logMonth: null, // the month open in the Log's Go to a date, null = closed
  logPile: null, // a burst of saved links opened out on the Log's day line
};

const VIEWS = { home: renderHome, reading: renderReading, shelf: renderShelf, log: renderLog, book: renderBook };
const DOCK = [['home', t('dock.home')], ['reading', t('dock.reading')], ['shelf', t('dock.shelf')], ['log', t('dock.log')]];

function render() {
  if (state.view !== 'shelf') state.picking = null;
  $('#dock').innerHTML = DOCK.map(([view, label]) => {
    const on = state.view === view || (state.view === 'book' && view === 'reading');
    return `<button class="${on ? 'on' : ''}" data-nav="${view}" ${on ? 'aria-current="page"' : ''} title="${label} (${DOCK.findIndex(([v]) => v === view) + 1})">${icon(on ? `${view}-on` : view)}<span>${label}</span></button>`;
  }).join('');
  if (state.view !== 'book') closeLookCard();
  // Reading redraws as a whole (also when a cover arrives): someone typing in
  // its search box keeps the focus and the caret.
  const typing = document.activeElement && document.activeElement.id === 'reading-search' ? document.activeElement.selectionStart : null;
  VIEWS[state.view]($('#view'));
  const box = typing !== null && $('#reading-search');
  if (box) {
    box.focus();
    box.setSelectionRange(typing, typing);
  }
  markOverflow();
  setPlace();
  hintSoon();
}

// Light and dark lift a cover's colour differently: work it out again on a switch.
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => setPlace());

// The glow at the top of the page, and of menus and windows, takes the colour
// of where you are: the open category on the Shelf, the cover on a book's page,
// orange everywhere else. A tab sheet takes the colour of its open tab.
function setPlace() {
  const root = document.documentElement;
  for (const sheet of document.querySelectorAll('.tabsheet')) {
    const flag = sheet.previousElementSibling && sheet.previousElementSibling.querySelector('.flag.on');
    const c = flag ? flag.style.getPropertyValue('--c') : '';
    if (c) sheet.style.setProperty('--c', c);
    else sheet.style.removeProperty('--c');
  }
  let place = '';
  if (state.view === 'shelf') {
    const flag = $('#shelf-tabs .flag.on');
    place = flag ? flag.style.getPropertyValue('--c') : '';
  } else if (state.view === 'book') {
    const item = state.data.items.find((it) => it.id === state.bookId);
    if (item) {
      place = coverGlow(item);
      fillSpineColors([item]); // a cover never opened in the Library gets its colours now
    }
  }
  root.classList.toggle('on-book', state.view === 'book');
  if (place) root.style.setProperty('--place', place);
  else root.style.removeProperty('--place');
}

// Tab rows that don't fit scroll sideways; a fade on the edge says there's more.
function markOverflow() {
  for (const row of document.querySelectorAll('.flags')) {
    const update = () => {
      row.classList.toggle('more-right', row.scrollLeft + row.clientWidth < row.scrollWidth - 2);
      row.classList.toggle('more-left', row.scrollLeft > 2);
    };
    update();
    row.onscroll = update;
    row.onwheel = (event) => {
      if (row.scrollWidth <= row.clientWidth || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      event.preventDefault();
      row.scrollLeft += event.deltaY;
    };
  }
}
window.addEventListener('resize', () => markOverflow());

// Like render(), but on the Shelf screen only the cards are redrawn, so the
// search box keeps its focus and text.
function refresh() {
  if (state.view === 'shelf' && $('#shelf-body')) fillShelf();
  else render();
}

let refreshTimer = null;
function refreshSoon() {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(refresh, 150);
}

async function go(view) {
  if (view === 'log') await syncLog();
  if (view !== state.view) countUse(view === 'reading' ? { reading: 'books' }[state.readingTab] || state.readingTab : view);
  state.view = view;
  render();
  window.scrollTo(0, 0);
}

function upsertItem(item) {
  const i = state.data.items.findIndex((it) => it.id === item.id);
  if (i >= 0) state.data.items[i] = item;
  else state.data.items.unshift(item);
}

// The main process writes the log (opens, finishes); fetch it after those.
async function syncLog() {
  state.data.log = (await shelf.getData()).log;
}

// --- Actions -----------------------------------------------------------------
// prefill.category: the Shelf drawer you pressed + Add in.
async function addNew(prefill = {}) {
  // A link you just copied (from a reel, a chat...) is filled in for you.
  const url = await shelf.clipboardUrl();
  // Already saved: the same link, or a manga/book link at another chapter.
  const twin = url && (state.data.items.find((item) => item.url === url)
    || state.data.items.find((item) => sameSeriesLink(item, url)));
  openEditor(null, { ...prefill, url: twin ? '' : url });
  if (twin) toast(twin.progress ? t('app.twinAt', { title: twin.title, progress: twin.progress }) : t('app.twin', { title: twin.title }));
}

async function addFromFile(info) {
  if (!info) return;
  if ($('#editor').open) attachToDraft(info);
  else openEditor(null, info);
}

async function openItem(id) {
  const item = await shelf.openItem(id);
  if (!item) return;
  upsertItem(item);
  await syncLog();
  toast(item.url ? t('app.openedIn', { site: item.siteName || hostOf(item.url) }) : t('app.opened', { name: item.fileName || item.title }));
  refresh();
}

async function updateItem(id, changes) {
  const saved = await shelf.saveItem({ ...findItem(id), ...changes });
  upsertItem(saved);
  return saved;
}

async function markDone(id) {
  const was = findItem(id);
  const before = { status: was.status, at: was.at, later: was.later || '' };
  const saved = await updateItem(id, { status: 'done' });
  await syncLog();
  // Undo puts back exactly what Done changed (store.undoDone), like the phone.
  toast(t('app.done', { title: saved.title }), [
    { label: t('common.undo'), run: async () => {
      const back = await shelf.undoDone(id, before);
      if (back) upsertItem(back);
      await syncLog();
      if (back && state.view === 'home') { cancelDraw(); setCurrent(back); render(); } // it comes back on Home's big card
      else refresh();
    } },
    { label: t('app.rateIt'), run: () => openEditor(findItem(id)) },
  ]);
  if (state.view === 'home' && id === state.current) drawNext();
  else refresh();
}

// Done by mistake: back to In progress if you'd got somewhere, else Want to.
async function markUndone(id) {
  const item = findItem(id);
  const status = (item.kind && item.at > 0) || item.progress ? 'doing' : 'want';
  const saved = await updateItem(id, { status });
  await syncLog();
  toast(t('shelf.statusToast', { status: STATUS_LABELS[status], title: saved.title }));
  refresh();
}

// Later: not now, but on a day you pick. Until then Home leaves it alone; on
// the day it's the first card (and your phone gets a message if the bot is here).
// ids: one id (Home's hourglass, L) or several (the Shelf's Select bar, 3.4.0,
// like the phone). after() runs once a day was set (the Select bar empties).
function openLaterMenu(anchor, ids, after = () => {}) {
  const items = [].concat(ids).map(findItem).filter(Boolean);
  if (!items.length) return;
  const one = items.length === 1 ? items[0] : null;
  const choices = laterChoices().map(([label, day]) => ({ value: day, label: t('later.choice', { label, day: shortDate(day) }), icon: 'hourglass', on: one ? one.later === day : undefined }));
  choices.push({ value: 'pick', label: t('later.pick'), icon: 'log' });
  if (items.some((item) => item.later)) choices.push({ value: '', label: t('later.remove'), icon: 'x' });
  openPopover(anchor, choices, ({ value }) => {
    if (value !== 'pick') return setLater(items, value, after);
    openDayPicker(anchor, { current: one ? one.later : '', onPick: (day) => setLater(items, day, after) });
  });
}

// Finished things, References and Not now have nothing to come back to (store
// clears their day), so only the others are counted.
async function setLater(items, day, after = () => {}) {
  const before = items.map((item) => ({ id: item.id, later: item.later || '' }));
  const saved = [];
  for (const item of await shelf.updateItems(items.map((item) => ({ id: item.id, later: day })))) {
    upsertItem(item);
    saved.push(item);
  }
  const took = day ? saved.filter((item) => item.later === day) : saved;
  const message = !took.length ? t('later.nothing')
    : saved.length === 1 ? (day ? t('later.comesBack', { day: laterLabel(day), title: took[0].title }) : t('later.noLonger', { title: took[0].title }))
      : day ? t('later.manyBack', { count: took.length, day: laterLabel(day) }) : t('later.manyNow', { count: took.length });
  after();
  toast(message, took.length ? { label: t('common.undo'), run: async () => { for (const item of await shelf.updateItems(before)) upsertItem(item); refresh(); } } : undefined);
  if (state.view === 'home' && day && items.some((item) => item.id === state.current)) drawNext();
  else refresh();
}

// "Keep all": everything from the phone moves out of the inbox onto the shelf.
async function keepInbox() {
  for (const item of state.data.items.filter((it) => it.inbox)) upsertItem(await updateItem(item.id, { inbox: false }));
  toast(t('app.keptInbox'));
  refresh();
}

async function startItem(id) {
  const was = findItem(id).at;
  await updateItem(id, { status: 'doing' });
  toast(was ? t('app.backToIt') : t('app.started'));
  refresh();
}

// "ch 45" -> "ch 46". Books and manga move by their unit; anything else adds
// one to the last number in its progress text.
async function bump(id) {
  const item = findItem(id);
  if (item.kind) return stepProgress(id, 1);
  const progress = item.progress.replace(/(\d+)(?!.*\d)/, (n) => String(Number(n) + 1));
  await updateItem(id, { progress });
  toast(t('app.nowAt', { progress }));
  refresh();
}

document.addEventListener('click', (event) => {
  const nav = event.target.closest('[data-nav]');
  if (nav) return go(nav.dataset.nav);

  // Selecting on the Shelf: a click picks the card instead of opening it
  // (Ctrl+click starts selecting, Shift+click picks a run).
  const pickable = state.view === 'shelf' && event.target.closest('#shelf-body .card[data-id], #shelf-body .lrow[data-id]');
  if (pickable && (state.picking || event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    if (!state.picking) startPicking();
    return togglePick(pickable.dataset.id, event.shiftKey);
  }

  const el = event.target.closest('[data-action]');
  if (!el || el.closest('dialog')) return;
  const id = el.dataset.id;
  switch (el.dataset.action) {
    case 'pick-start': return state.picking ? stopPicking() : startPicking();
    case 'pick-stop': return stopPicking();
    case 'pick-all': return pickAll();
    case 'pick-move': return openPickMove(el);
    case 'pick-status': return openPickStatus(el);
    case 'pick-later': return openPickLater(el);
    case 'pick-delete': return deletePicked();
    case 'add': return addNew();
    case 'menu': return toggleMenu(el);
    case 'open': return openItem(id);
    case 'edit': return openEditor(findItem(id));
    case 'takeaway': return openEditor(findItem(id), { focus: 'takeaway' }); // Log: straight to "One line to remember it by"
    case 'draw': return drawNext();
    case 'done': return markDone(id);
    case 'undone': return markUndone(id);
    case 'start': return startItem(id);
    case 'bump': return bump(id);
    case 'ribbon': return ribbonStep(id);
    case 'status-menu': return openStatusMenu(el, id);
    case 'move-menu': return openMoveMenu(el, id);
    case 'later-menu': return openLaterMenu(el, id);
    case 'add-in': return addNew({ category: el.dataset.cat });
    case 'shelf-view': return setShelfView(el.dataset.cat, el.dataset.view);
    case 'step': return stepProgress(id, Number(el.dataset.dir));
    case 'goal-step':
      state.data.settings.weeklyGoal = Math.min(7, Math.max(1, weeklyGoal() + Number(el.dataset.dir)));
      shelf.setSetting('weeklyGoal', state.data.settings.weeklyGoal);
      return render();
    case 'log-day': return setLogDay(el.dataset.day);
    case 'log-week': return moveLogWeek(Number(el.dataset.dir));
    case 'log-step': {
      moveLogDay(Number(el.dataset.dir));
      return $(`#log-day [data-action="log-step"][data-dir="${el.dataset.dir}"]:not(:disabled)`)?.focus();
    }
    case 'log-today': return setLogDay(dayKey(new Date()));
    case 'log-pick': return toggleLogPicker();
    case 'log-month': return moveLogMonth(Number(el.dataset.dir));
    case 'log-year': return moveLogMonth(0, Number(el.dataset.year));
    case 'log-pile': return openLogPile(el.dataset.pile);
    case 'set-at': return editProgressInline(el);
    case 'rate': return rateItem(id, Number(el.dataset.rating));
    // No data-id of its own: the Library reads every [data-id] for its order, so the
    // book's id comes from the cover the label sits on.
    case 'lib-rate': return openLibraryRate(el, el.closest('[data-action="book"][data-id]')?.dataset.id);
    case 'add-link': return addReadingLink(id);
    case 'bulk': return openBulk();
    case 'change-cover': return changeCover(id);
    case 'inbox-keep': return keepInbox();
    case 'sort-links': return openSorter();
    case 'fb-face': return feedbackFace(Number(el.dataset.rate));
    case 'fb-close': return feedbackClose();
    case 'fb-never': return feedbackNever();
    case 'fb-more': return feedbackMore();
    case 'library-look': return setLibrary('libraryLook', el.dataset.look);
    case 'library-view': return openLibraryView(el);
    case 'reading-tab':
      if (state.readingTab !== el.dataset.tab) countUse({ reading: 'books' }[el.dataset.tab] || el.dataset.tab);
      state.readingTab = el.dataset.tab;
      return render();
    case 'show-hidden':
      state.showHidden = !state.showHidden;
      closeMenu();
      toast(state.showHidden ? t('app.showingHidden') : t('app.hiddenAgain'));
      return render();
    case 'add-book': return openEditor(null, { kind: el.dataset.kind || (state.readingKind === 'book' ? 'book' : 'manga') });
    case 'reading-kind':
      state.readingKind = el.dataset.kind;
      return render();
    case 'categories': return openCategories();
    case 'new-category': return openCategories(true);
    case 'scroll': {
      const track = el.closest('.row').querySelector('.row-track');
      return track.scrollBy({ left: Number(el.dataset.dir) * track.clientWidth * 0.8, behavior: 'smooth' });
    }
    case 'time':
      // Always deal a new card, even when the one showing would also fit.
      state.time = el.dataset.time;
      return drawNext();
    case 'theme':
      state.data.settings.theme = el.dataset.theme;
      for (const btn of el.parentElement.children) btn.classList.toggle('on', btn === el);
      return shelf.setTheme(el.dataset.theme);
    case 'cat-filter':
      delete state.filter.beforeSearch; // a tab picked while searching stays picked
      showCategory(el.dataset.tab || el.dataset.cat);
      if (state.view !== 'shelf') return go('shelf');
      fillShelf();
      return window.scrollTo({ top: 0, behavior: 'smooth' });
    case 'status-filter':
      state.filter.status = el.dataset.status;
      state.filter.statusBy[state.filter.category] = el.dataset.status;
      return fillShelf();
    case 'clear-search':
      searchChanged(state.filter.query.trim(), '');
      state.filter.query = '';
      return render();
    case 'clear-reading-search':
      state.readingQuery = '';
      render();
      return $('#reading-search')?.focus();
    default:
      return bookAction(el.dataset.action, el); // the Book page's own buttons (book.js)
  }
});

// A finished book's one line on its page, saved when you leave the box or
// press Enter (like the phone), with Undo.
document.addEventListener('change', async (event) => {
  if (event.target.id !== 'bp-take') return;
  const id = event.target.dataset.id;
  const before = findItem(id).takeaway || '';
  const text = event.target.value.trim();
  if (text === before) return;
  const saved = await updateItem(id, { takeaway: text });
  toast(t('book.takeawaySaved', { title: saved.title }), { label: t('common.undo'), run: async () => { await updateItem(id, { takeaway: before }); render(); } });
});

document.addEventListener('input', (event) => {
  if (event.target.id === 'search') {
    if (!state.filter.query && event.target.value) countUse('search');
    searchChanged(state.filter.query.trim(), event.target.value.trim());
    state.filter.query = event.target.value;
    fillShelf();
  }
  if (event.target.id === 'reading-search') {
    state.readingQuery = event.target.value;
    render();
  }
});

// --- Keyboard ----------------------------------------------------------------
document.addEventListener('keydown', (event) => {
  if (document.querySelector('dialog[open]')) return;
  const target = event.target;
  const typing = target.closest('input, textarea, select');
  if (event.key === 'Escape') {
    if (state.picking && !popover) stopPicking();
    closePopover();
    closeLookCard();
    if (typing) target.blur();
    else if (state.view === 'book' && $('#menu').hidden) go('reading');
    return closeMenu();
  }
  if (!typing && state.picking && state.view === 'shelf') {
    if (event.key === 'Delete') {
      event.preventDefault();
      return deletePicked();
    }
    if (event.key.toLowerCase() === 'a' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      return pickAll();
    }
  }
  if (typing || event.ctrlKey || event.altKey || event.metaKey) return;

  const onHomeView = state.view === 'home';
  const key = event.key.toLowerCase();
  if (key === '1') go('home');
  else if (key === '2') go('reading');
  else if (key === '3') go('shelf');
  else if (key === '4') go('log');
  else if ((key === 'arrowleft' || key === 'arrowright') && state.view === 'log' && !state.logMonth
    && !target.closest('.heat-grid, .flags, .seg, .day-line, [role="tablist"]')) {
    event.preventDefault();
    moveLogDay(key === 'arrowleft' ? -1 : 1);
  }
  else if (key === 'n') addNew();
  else if (key === '/') {
    event.preventDefault();
    // On Reading, / searches your books; everywhere else it searches the Shelf.
    if (state.view === 'reading' && $('#reading-search')) $('#reading-search').focus();
    else if (state.view !== 'shelf') go('shelf').then(() => $('#search').focus());
    else $('#search').focus();
  } else if (key === ' ' && onHomeView) {
    event.preventDefault();
    drawNext();
  } else if (key === 'enter') {
    if (target.matches('.book-cover, .cc-cover')) openBook(target.dataset.id);
    else if (target.matches('.card, .lrow, .done-card')) target.click();
    else if (target.matches('[role="button"][data-action]')) target.click(); // e.g. the cover on a book's page
    else if (onHomeView && !target.closest('button')) $('.poster-actions .primary')?.click();
  } else if (key === 'd' && onHomeView && state.current) markDone(state.current);
  else if (key === 'e' && onHomeView && state.current) openEditor(findItem(state.current));
  else if (key === 'l' && onHomeView && state.current) openLaterMenu($('.poster [data-action="later-menu"]'), state.current);
});

// --- Drop and paste: links, files and screenshots ------------------------------
// Only things dragged in from outside (files, links) count here; dragging a
// card to rearrange it is handled in reading.js. A drag that starts inside the
// window (e.g. a Library cover, which the browser drags as a picture with its
// address) never counts, or "Drop it to add it" showed up for your own books.
let dragInside = false;
document.addEventListener('dragstart', () => { dragInside = true; });
document.addEventListener('dragend', () => { dragInside = false; });
// dragend can be lost when the dragged card is redrawn; going to another app
// (to drag a file in from there) or clicking clears it too.
window.addEventListener('blur', () => { dragInside = false; });
document.addEventListener('mousedown', () => { dragInside = false; });
const fromOutside = (event) => !dragInside && [...event.dataTransfer.types].some((type) => type === 'Files' || type === 'text/uri-list'); // text-ok: drag data types
let dragDepth = 0;
document.addEventListener('dragenter', (event) => {
  event.preventDefault();
  if (!fromOutside(event)) return;
  dragDepth += 1;
  $('#drop-hint').hidden = false;
});
document.addEventListener('dragleave', (event) => {
  if (!fromOutside(event)) return;
  dragDepth = Math.max(0, dragDepth - 1);
  if (!dragDepth) $('#drop-hint').hidden = true;
});
document.addEventListener('dragover', (event) => event.preventDefault());
document.addEventListener('drop', async (event) => {
  event.preventDefault();
  if (!fromOutside(event)) return;
  dragDepth = 0;
  $('#drop-hint').hidden = true;
  // On a Book page, dropped pictures go into its Gallery.
  if (state.view === 'book' && !$('#editor').open) {
    const pictures = [...event.dataTransfer.files].filter((f) => f.type.startsWith('image/'));
    if (pictures.length) {
      const saved = [];
      for (const f of pictures) saved.push(await shelf.addFile(shelf.pathForFile(f)));
      return addPanels(state.bookId, saved.filter(Boolean));
    }
  }
  const file = event.dataTransfer.files[0];
  if (file) return addFromFile(await shelf.addFile(shelf.pathForFile(file)));
  const url = (event.dataTransfer.getData('text/uri-list') || event.dataTransfer.getData('text/plain')).trim().split('\n')[0];
  if (/^https?:\/\//i.test(url) && !$('#editor').open) openEditor(null, { url });
});

// Ctrl+V outside a text box: a screenshot becomes a new item, a link opens the add dialog.
document.addEventListener('paste', async (event) => {
  if (event.target.closest('input, textarea') || document.querySelector('dialog[open]')) return;
  const types = [...event.clipboardData.items].map((entry) => entry.type);
  if (types.some((type) => type.startsWith('image/'))) {
    event.preventDefault();
    const info = await shelf.pasteImage();
    // On a Book page a pasted screenshot is a Gallery panel; elsewhere a new item.
    if (state.view === 'book' && info) return addPanels(state.bookId, [info]);
    return addFromFile(info);
  }
  const text = event.clipboardData.getData('text').trim();
  if (/^https?:\/\/\S+$/i.test(text)) openEditor(null, { url: text });
});

// --- Menu --------------------------------------------------------------------
// Three groups (your shelf, your data, help), split by a line: ['-'].
// Shortcuts have their own window, so the menu stays short.
const MENU = [
  ['categories', 'tags', t('menu.categories')],
  ['bookmarks', 'bookmark', t('menu.bookmarks')],
  ['refresh', 'refresh', t('menu.refresh')],
  ['trash', 'trash', t('menu.trash')],
  ['-', '', ''],
  ['sync', 'devices', t('menu.sync')],
  ['settings', 'vault', t('menu.settings')],
  ['counts', 'tally', t('menu.counts')],
  ['export', 'download', t('menu.export')],
  ['import', 'upload', t('menu.import')],
  ['folder', 'folder', t('menu.folder')],
  ['-', '', ''],
  ['welcome', 'bulb', t('menu.welcome')],
  ['keys', 'keyboard', t('menu.keys')],
  ['report', 'bug', t('menu.report')],
  ['feedback', 'chat', t('menu.feedback')],
  ['about', 'info', t('menu.about')],
];

const THEMES = [['system', 'monitor', t('theme.system')], ['light', 'sun', t('theme.light')], ['dark', 'moon', t('theme.dark')]];

function menuRow([key, iconName, label]) {
  if (key === '-') return '<hr class="menu-sep">';
  if (key === 'feedback' && !state.messagesOn) return ''; // needs the message service
  let extra = '';
  if (key === 'about' && state.update) extra = `<span class="count-chip update-chip">${t('menu.updateReady')}</span>`;
  if (key === 'sync') extra = `<span class="count-chip ${state.syncOn ? 'on' : ''}">${state.syncOn ? t('menu.syncOn') : t('menu.syncOff')}</span>`;
  if (key === 'trash' && state.data.trash && state.data.trash.length) extra = `<span class="count-chip">${state.data.trash.length}</span>`;
  let row = `<button data-menu="${key}"${key === 'report' ? ' class="menu-report"' : ''}>${icon(iconName)}${label}${extra}</button>`;
  // Shown only when they apply, after Trash.
  if (key === 'trash') {
    if (state.data.items.some((item) => item.example)) row += `<button data-menu="examples">${icon('trash')}${t('menu.examples')}</button>`;
    if (state.data.categories.some((c) => c.hidden)) row += `<button data-action="show-hidden">${icon(state.showHidden ? 'eye-slash' : 'eye')}${state.showHidden ? t('menu.hideHidden') : t('menu.showHidden')}</button>`;
  }
  return row;
}

function toggleMenu(button) {
  const menu = $('#menu');
  if (!menu.hidden) return closeMenu();
  const theme = state.data.settings.theme;
  menu.innerHTML = `<div class="seg theme-seg">${THEMES.map(([value, iconName, label]) =>
    `<button class="${theme === value ? 'on' : ''}" data-action="theme" data-theme="${value}" title="${value === 'system' ? t('theme.follow', { system: OS_NAME }) : label}">${icon(iconName)}${label}</button>`).join('')}</div>`
    + languageRow()
    + MENU.map(menuRow).join('');
  const box = button.getBoundingClientRect();
  menu.style.top = `${box.bottom + window.scrollY + 10}px`;
  menu.style.right = `${document.documentElement.clientWidth - box.right}px`;
  // Never taller than the window: a short window scrolls the menu instead.
  menu.style.maxHeight = `${Math.max(200, window.innerHeight - box.bottom - 24)}px`;
  menu.hidden = false;
}

// Language: shown once Shelfish has more than one. "Same as Windows" follows the system.
function languageRow() {
  const l = state.languages;
  if (!l || l.languages.length < 2) return '';
  const name = (l.languages.find((x) => x.id === l.current) || {}).name || l.current;
  return `<button data-menu="language">${icon('globe')}${t('menu.language', { name: esc(name) })}</button>`;
}
function openLanguages() {
  const l = state.languages;
  const own = (id) => (l.languages.find((x) => x.id === id) || {}).name || id;
  const choices = [
    { label: t('language.auto', { system: OS_NAME, name: own(l.system) }), value: 'auto', on: l.choice === 'auto' },
    ...l.languages.map((x) => ({ label: x.name, value: x.id, on: l.choice === x.id })),
  ];
  openPopover($('#view [data-action="menu"]'), choices, ({ value }) => {
    if (value === l.choice) return;
    shelf.setSetting('language', value); // Shelfish loads the page again in that language
  });
}

async function openKeys() {
  const quick = await shelf.shortcutStatus();
  const keys = [
    ['N', t('keys.add')],
    ['Ctrl+V', t('keys.paste')],
    [t('keys.space'), t('keys.another')],
    [t('keys.enter'), t('keys.open')],
    ['D / E', t('keys.doneEdit')],
    ['/', t('keys.search')],
    [t('keys.leftRight'), t('keys.tabs')],
    ['1 2 3 4', t('keys.screens')],
    [t('keys.ctrlClick'), t('keys.select')],
    [quick.keys, quick.on ? t('keys.anyApp') : t('keys.anyAppOff')],
  ];
  $('#keys').innerHTML = `
    <div class="sheet keys-sheet">
      <header class="sheet-head"><h2 class="cond">${icon('keyboard')}${t('keys.title')}</h2>
        <button type="button" class="round-btn flat" data-keys="close" title="${t('common.closeEsc')}">${icon('x')}</button></header>
      <dl class="keys-list">${keys.map(([k, what]) => `<dt><kbd>${esc(k)}</kbd></dt><dd>${esc(what)}</dd>`).join('')}</dl>
      <div class="keys-switch">
        <label class="about-beta"><input type="checkbox" data-keys="qk-toggle"${quick.on ? ' checked' : ''}>${t('keys.use', { keys: esc(quick.keys) })}</label>
        ${quick.on && !quick.working ? `<p class="ed-status warn">${t('keys.taken', { keys: esc(quick.keys) })}</p>` : ''}
      </div>
    </div>`;
  // It works inside other programs too, so it can be turned off for someone who uses those keys there.
  $('#keys input[data-keys="qk-toggle"]').onchange = async (event) => {
    const on = event.target.checked;
    await shelf.setSetting('quickAddKey', on);
    state.data.settings.quickAddKey = on;
    await openKeys();
    render();
  };
  if (!$('#keys').open) $('#keys').showModal();
}
$('#keys').addEventListener('click', (event) => {
  if (event.target.closest('[data-keys="close"]')) $('#keys').close();
});

function closeMenu() {
  $('#menu').hidden = true;
}

document.addEventListener('click', async (event) => {
  if (event.target.closest('[data-action="menu"], [data-action="theme"], [data-action="show-hidden"]')) return;
  const item = event.target.closest('[data-menu]');
  if (!event.target.closest('#menu')) return closeMenu();
  if (!item) return;
  closeMenu();
  try {
    switch (item.dataset.menu) {
      case 'welcome':
        // Only the tour: hints you've seen stay seen.
        return openWelcome();
      case 'examples': {
        const { data, removed } = await shelf.startEmpty();
        state.data = data;
        render();
        return toast(t('app.examplesRemoved', { count: removed.items.length }), {
          label: t('common.undo'),
          run: async () => {
            state.data = await shelf.putBack(removed);
            render();
          },
        });
      }
      case 'bookmarks':
        return openImport();
      case 'trash':
        return openTrash();
      case 'settings':
        return openSettings();
      case 'sync':
        return openSync();
      case 'counts':
        return openCounts();
      case 'categories':
        return openCategories();
      case 'refresh':
        await shelf.refreshPreviews();
        return toast(t('app.fetching'));
      case 'export': {
        const file = await shelf.exportData();
        return file && toast(t('app.exported'));
      }
      case 'import': {
        const result = await shelf.importData();
        if (!result) return;
        state.data = await shelf.getData();
        render();
        return toast(result.added ? t('app.added', { count: result.added }) : t('app.nothingNew'));
      }
      case 'folder':
        return shelf.showDataFolder();
      case 'about':
        return openAbout();
      case 'keys':
        return openKeys();
      case 'language':
        return openLanguages();
      case 'report':
        return reportProblem();
      case 'feedback':
        return tellUsWhatYouThink();
    }
  } catch (err) {
    toast(String(err.message || err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')); // text-ok: Electron's wording, removed
  }
});

// Clicking the dimmed area around a dialog closes it (only if the press also
// started there, so selecting text and letting go outside doesn't close it).
for (const dlg of document.querySelectorAll('dialog')) {
  let pressedOutside = false;
  dlg.addEventListener('mousedown', (event) => {
    pressedOutside = event.target === dlg;
  });
  dlg.addEventListener('click', (event) => {
    if (dlg.id === 'welcome' && welcome.firstRun) return; // answer the question first
    if (pressedOutside && event.target === dlg) dlg.close();
  });
}

// --- Events from the main process ---------------------------------------------
shelf.onItemUpdated((item) => {
  upsertItem(item);
  refreshSoon();
});

// Refresh link previews finished: one redraw for all of them.
shelf.onPreviewsDone(async () => {
  state.data = await shelf.getData();
  if (!$('#editor').open) refresh();
  toast(t('app.previewsDone'));
});

// Another program changed the shelf while the app was open.
shelf.onDataChanged(async () => {
  const before = state.data.items.length;
  state.data = await shelf.getData();
  const added = state.data.items.length - before;
  if (!$('#editor').open) refresh();
  toast(added > 0 ? t('app.newOnShelf', { count: added }) : t('app.shelfUpdated'));
});

// Ctrl+Alt+S from any app: a copied link, or a screenshot taken with Win+Shift+S.
shelf.onQuickAdd(async ({ url, hasImage }) => {
  if ($('#editor').open) return;
  if (url) {
    const known = state.data.items.find((item) => item.url === url || sameSeriesLink(item, url));
    openEditor(null, { url: known ? '' : url });
    if (known) toast(t('app.twin', { title: known.title }));
    return;
  }
  if (hasImage) return addFromFile(await shelf.pasteImage());
  openEditor(null);
});

// What to say when the daily backup failed or hasn't run for a week ('' = nothing).
// Never backed up yet is not a warning: a new shelf is only backed up once
// something in it is yours (backup.js skips the examples).
function backupWarning(b) {
  if (!b.folder) return '';
  if (b.error) return t('app.backupFailed', { error: b.error });
  if (!b.lastAt) return '';
  const days = daysSince(b.lastAt);
  return days > 7 ? t('app.noBackup', { count: Math.floor(days) }) : '';
}

async function init() {
  translatePage(document);
  state.data = await shelf.getData();
  state.languages = await shelf.languages();
  render();
  if (state.data.settings.welcome) openWelcome(true); // a brand-new shelf
  showWhatsNew();
  messagesSetup();
  countsLetterSoon();
  // A shelf saved by a newer Shelfish is opened read-only (store.js): say so
  // until it's closed, so nobody thinks their changes are being kept.
  if ((await shelf.aboutGet()).readOnly) {
    toast(t('app.readOnly'), { label: t('about.check'), run: openAbout, stay: true });
  }
  // The daily backup failed or hasn't run for a week: say so, once per start.
  setTimeout(async () => {
    const message = backupWarning(await shelf.backupStatus());
    if (message) toast(message, { label: t('app.openSettings'), run: openSettings });
  }, 20000);
  // Google can sign Shelfish out (a password change, access removed): say so.
  setTimeout(async () => {
    if ((await shelf.googleStatus()).expired) toast(t('app.googleOut'), { label: t('backups.signInAgain'), run: openSettings });
  }, 30000);
}

init();
