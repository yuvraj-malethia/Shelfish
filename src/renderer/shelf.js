// The Shelf screen: everything you saved, in a drawer per category.
//   - Category page flags across the top (All, or one category).
//   - In All, each drawer shows its first 6 cards and "See all N".
//   - Each drawer can be a grid of cards or a compact list; the choice is
//     remembered per category (settings.shelfViews).
//   - Search filters as you type and highlights the words it matched
//     (#tag searches tags only). Press / anywhere to jump to it.
//   - The status filter shows what's left to do (Not done = Want to and In
//     progress) unless you ask for finished things or References. Each
//     category keeps its own choice until the app closes; one holding only
//     References opens on Reference. A tab's number is what it opens on.
//   - Drag cards to arrange a category (saved as item.shelfOrder).
//   - "+ Add" on a drawer adds straight into that category.
//   - Select (or Ctrl+click a card) picks many at once: Shift+click picks a
//     run, Ctrl+A everything showing; then Move, Status or Delete (to the
//     Trash) for all of them, each with Undo. Esc stops selecting.

const STATUS_FILTERS = [
  ['active', t('shelf.notDone')],
  ['want', t('status.want')],
  ['doing', t('status.doing')],
  ['ref', t('status.ref')],
  ['done', t('status.done')],
  ['all', t('common.all')],
];
const DRAWER_LIMIT = 6;

function renderShelf(root) {
  if (state.filter.category !== 'all' && !visibleCategories().some((c) => c.id === state.filter.category)) showCategory('all');
  root.innerHTML = `
    <section class="shelf">
      ${pageHead(t('shelf.title'), `
        <label class="search-box">${icon('search')}
          <input id="search" type="search" placeholder="${t('shelf.search')}" value="${esc(state.filter.query)}" spellcheck="false" autocomplete="off">
          <kbd>/</kbd>
        </label>`)}
      <div class="tabbar" id="shelf-tabs"></div>
      <div class="tabsheet">
        <div class="sheet-tools">
          <div class="seg" id="status-seg"></div>
          <span class="spacer"></span>
          <span class="muted" id="match-count"></span>
          <button class="pill-btn small" data-action="pick-start" id="pick-start" title="${t('shelf.selectTip')}">${icon('select')}${t('shelf.select')}</button>
          <button class="pill-btn small" data-action="sort-links" id="sort-links" hidden title="${t('shelf.sortTip')}">${icon('bookmark')}<span></span></button>
          <button class="pill-btn small" data-action="categories" title="${t('shelf.catsTip')}">${icon('tags')}${t('shelf.editCats')}</button>
        </div>
        <div id="shelf-body"></div>
      </div>
    </section>`;
  fillShelf();
}

// Redraws everything below the search box, so typing keeps its focus.
function fillShelf() {
  const body = $('#shelf-body');
  if (!body) return;
  const query = state.filter.query.trim();
  // Searching looks everywhere: every category and every status (Done, Not now
  // too), each result in its category's drawer with its status chip. The tab
  // and filter you had come back when the search box is cleared.
  const searching = Boolean(query);
  const category = state.filter.category; // a search starts on All (searchStarted); a tab picked then narrows it
  const status = searching ? 'all' : state.filter.status;
  const cats = visibleCategories();
  const pool = state.data.items.filter((item) => visible(item) && matchesStatus(item, status) && matchesQuery(item));
  // One pass over everything for all the tab numbers (each category on its own
  // default filter; while searching, every match).
  const defaults = Object.fromEntries(['all', ...cats.map((c) => c.id)].map((id) => [id, searching ? 'all' : defaultStatus(id)]));
  const counts = Object.fromEntries(Object.keys(defaults).map((id) => [id, 0]));
  for (const item of state.data.items) {
    if (!visible(item) || !matchesQuery(item)) continue;
    if (matchesStatus(item, defaults.all)) counts.all += 1;
    if (item.category in counts && matchesStatus(item, defaults[item.category])) counts[item.category] += 1;
  }
  const count = (id) => counts[id];

  const tabs = [['all', t('common.all'), 'squares-four', count('all')],
    ...cats.map((c) => [c.id, c.name, c.hidden ? 'eye-slash' : c.icon, count(c.id), colorVar(c.color)])];
  const scroll = $('#shelf-tabs .flags')?.scrollLeft || 0;
  $('#shelf-tabs').innerHTML = flags(tabs, category, 'cat-filter',
    `<button class="flag new" data-action="new-category" title="${t('shelf.newTip')}">${icon('plus')}<span>${t('common.new')}</span></button>`);
  $('#shelf-tabs .flags').scrollLeft = scroll;
  setPlace(); // the glow follows the open category
  for (const tab of document.querySelectorAll('#shelf-tabs .flag[data-tab]:not([data-tab="all"])')) {
    tab.draggable = true;
    tab.title = t('shelf.dragTab');
  }
  // Bring the chosen tab into view by scrolling the tab row only. scrollIntoView
  // also scrolled the page up to the tabs on every redraw (each preview that
  // arrived pulled you back to the top).
  // It comes fully clear of the faded edge (48px, .flags.more-right), so its
  // border and the line joining it to the sheet are whole; the last category
  // brings "+ New" into view with it.
  const row = $('#shelf-tabs .flags');
  const on = row.querySelector('.flag.on');
  if (on) {
    const FADE = 56;
    const left = on.getBoundingClientRect().left - row.getBoundingClientRect().left + row.scrollLeft;
    const last = on.nextElementSibling && on.nextElementSibling.matches('.flag.new') ? on.nextElementSibling : on;
    const right = last.getBoundingClientRect().right - row.getBoundingClientRect().left + row.scrollLeft;
    if (last !== on) row.scrollLeft = row.scrollWidth; // the end of the row: nothing fades after "+ New"
    else if (left < row.scrollLeft + FADE) row.scrollLeft = Math.max(0, left - FADE);
    else if (right > row.scrollLeft + row.clientWidth - FADE) row.scrollLeft = right - row.clientWidth + FADE;
  }
  markOverflow();
  $('#status-seg').innerHTML = STATUS_FILTERS.map(([value, label]) =>
    `<button class="${status === value ? 'on' : ''}" data-action="status-filter" data-status="${value}">${label}</button>`).join('');
  $('#status-seg').hidden = searching; // a search looks at every status
  const toSort = waitingToSort().length;
  $('#sort-links').hidden = !toSort;
  $('#sort-links span').textContent = t('shelf.sortN', { count: toSort });
  $('#match-count').textContent = query ? t('shelf.matches', { count: pool.length }) : '';

  const shown = category === 'all' ? cats : cats.filter((c) => c.id === category);
  const drawers = shown.map((c) => drawer(c, pool.filter((item) => item.category === c.id).sort(status === 'done' ? byDoneDate : byShelfOrder), category === 'all'))
    .filter(Boolean);
  body.innerHTML = drawers.length ? drawers.join('') : emptyShelf();
  // Opening a single category shows its drawer even when it's empty, with its Add button.
  if (!drawers.length && category !== 'all') body.innerHTML = drawer(shown[0], [], false, true) + emptyShelf();
  // ...and says why it's empty (nothing finished yet, only References...).
  else if (category !== 'all' && !pool.some((item) => item.category === category)) body.innerHTML += emptyShelf();
  const shownIds = new Set(shown.map((c) => c.id));
  pickPool = pool.filter((item) => shownIds.has(item.category)).map((item) => item.id);
  markPicked();
}

// --- Select many ---------------------------------------------------------------------
// state.picking: the ids picked (a Set) while selecting, else null.
let pickPool = []; // everything the Shelf is showing now (Select all picks these)
let lastPicked = null; // for Shift+click

function startPicking(firstId) {
  state.picking = new Set(firstId ? [firstId] : []);
  lastPicked = firstId || null;
  markPicked();
}

function stopPicking() {
  if (!state.picking) return;
  state.picking = null;
  lastPicked = null;
  closePopover();
  markPicked();
}

// Shift+click picks every card between the last one and this one.
function togglePick(id, run) {
  const picked = state.picking;
  const order = [...document.querySelectorAll('#shelf-body .card[data-id], #shelf-body .lrow[data-id]')].map((el) => el.dataset.id);
  if (run && lastPicked && order.includes(lastPicked)) {
    const [a, b] = [order.indexOf(lastPicked), order.indexOf(id)].sort((x, y) => x - y);
    for (const one of order.slice(a, b + 1)) picked.add(one);
  } else if (picked.has(id)) picked.delete(id);
  else picked.add(id);
  lastPicked = id;
  markPicked();
}

function pickAll() {
  const all = pickPool.every((id) => state.picking.has(id));
  state.picking = new Set(all ? [] : pickPool);
  markPicked();
}

// Ticks on the cards and the bar of actions at the bottom.
function markPicked() {
  const section = $('.shelf');
  if (!section) return;
  const picked = state.picking;
  section.classList.toggle('picking', Boolean(picked));
  $('#pick-start')?.classList.toggle('on', Boolean(picked));
  for (const el of document.querySelectorAll('#shelf-body .card[data-id], #shelf-body .lrow[data-id]')) {
    const on = Boolean(picked && picked.has(el.dataset.id));
    el.classList.toggle('picked', on);
    el.setAttribute('aria-selected', String(on));
    if (picked) el.removeAttribute('draggable');
    else el.setAttribute('draggable', 'true');
  }
  $('#pick-bar')?.remove();
  if (!picked) return;
  if (picked.size) for (const id of [...picked]) if (!findItem(id)) picked.delete(id); // deleted meanwhile
  const n = picked.size;
  const all = pickPool.length && pickPool.every((id) => picked.has(id));
  section.insertAdjacentHTML('beforeend', `
    <div class="pick-bar" id="pick-bar" role="toolbar" aria-label="${t('shelf.selected')}">
      <b class="pick-count">${t('shelf.nSelected', { count: n })}</b>
      <button class="pill-btn small flat" data-action="pick-all" title="Ctrl+A">${icon('select-all')}${all ? t('shelf.selectNone') : t('shelf.selectAll', { count: pickPool.length })}</button>
      <span class="pick-sep"></span>
      <button class="pill-btn small" data-action="pick-move" ${n ? '' : 'disabled'}>${icon('move')}${t('shelf.moveTo')}${icon('caret-down', 'caret')}</button>
      <button class="pill-btn small" data-action="pick-status" ${n ? '' : 'disabled'}>${icon('check-circle')}${t('shelf.status')}${icon('caret-down', 'caret')}</button>
      <button class="pill-btn small" data-action="pick-later" ${n ? '' : 'disabled'} title="${t('shelf.laterTip')}">${icon('hourglass')}${t('shelf.later')}${icon('caret-down', 'caret')}</button>
      <button class="pill-btn small danger" data-action="pick-delete" ${n ? '' : 'disabled'} title="${t('shelf.deleteTip')}">${icon('trash')}${t('shelf.delete')}</button>
      <button class="round-btn flat small" data-action="pick-stop" title="${t('shelf.stopTip')}">${icon('x')}</button>
    </div>`);
}

// Changes one field on every picked item, with Undo. Picking goes on, empty,
// so you can pick the next lot (e.g. some to Watch, then some to Read).
async function changePicked(field, value, message) {
  const ids = [...state.picking];
  const before = ids.map((id) => ({ id, [field]: findItem(id)[field] }));
  const apply = async (list) => {
    for (const item of await shelf.updateItems(list)) upsertItem(item);
    if (field === 'status') await syncLog();
    refresh();
  };
  await apply(ids.map((id) => ({ id, [field]: value })));
  state.picking = new Set();
  markPicked();
  toast(message, { label: t('common.undo'), run: () => apply(before) });
}

function pickedWord() {
  const n = state.picking.size;
  return t('shelf.things', { count: n });
}

// Later for every picked card at once; picking goes on, emptied, like Move.
function openPickLater(anchor) {
  openLaterMenu(anchor, [...state.picking], () => {
    state.picking = new Set();
    markPicked();
  });
}

function openPickMove(anchor) {
  const choices = visibleCategories().map((c) => ({ value: c.id, label: c.name, icon: c.hidden ? 'eye-slash' : c.icon, style: colorVar(c.color) }));
  openPopover(anchor, choices, ({ value, label }) => changePicked('category', value, t('shelf.movedTo', { what: pickedWord(), category: label })));
}

function openPickStatus(anchor) {
  const books = [...state.picking].every((id) => findItem(id)?.kind);
  const choices = Object.entries(STATUS_LABELS).filter(([value]) => value !== 'owned' || books)
    .map(([value, label]) => ({ value, label, icon: STATUS_ICONS[value] }));
  openPopover(anchor, choices, ({ value, label }) => changePicked('status', value, t('shelf.statusSet', { status: label, what: pickedWord() })));
}

async function deletePicked() {
  const ids = [...state.picking];
  if (!ids.length) return;
  state.picking = new Set();
  await trashItems(ids, t('shelf.trashed', { count: ids.length }));
}

// One category's drawer: label, count, view switch, + Add, then its cards.
function drawer(cat, items, limited, forceEmpty = false) {
  const searching = state.filter.query.trim();
  if (!items.length && !forceEmpty && (searching || limited)) return '';
  const view = shelfView(cat.id);
  const visibleItems = limited && !searching ? items.slice(0, DRAWER_LIMIT) : items;
  const more = items.length - visibleItems.length;
  // Arranging only makes sense for the whole, unfiltered category.
  const reorder = !searching && state.filter.status !== 'done';
  return `
    <section class="drawer" style="${colorVar(cat.color)}">
      <div class="drawer-head">
        <button class="drawer-label" data-action="cat-filter" data-tab="${esc(cat.id)}" title="${t('shelf.openCat', { name: esc(cat.name) })}">
          ${icon(cat.hidden ? 'eye-slash' : cat.icon)}<b class="cond">${esc(cat.name)}</b></button>
        <span class="muted">${items.length}</span>
        <span class="spacer"></span>
        <div class="seg small view-seg" title="${t('shelf.viewTip')}">
          <button class="${view === 'grid' ? 'on' : ''}" data-action="shelf-view" data-cat="${esc(cat.id)}" data-view="grid" title="${t('shelf.cards')}">${icon('grid')}</button>
          <button class="${view === 'list' ? 'on' : ''}" data-action="shelf-view" data-cat="${esc(cat.id)}" data-view="list" title="${t('shelf.list')}">${icon('rows')}</button>
        </div>
        <button class="pill-btn small" data-action="add-in" data-cat="${esc(cat.id)}" title="${t('shelf.addTo', { name: esc(cat.name) })}">${icon('plus')}${t('shelf.add')}</button>
      </div>
      ${visibleItems.length ? `
        <div class="${view === 'list' ? 'as-list' : 'as-grid'}" ${reorder ? `data-reorder="shelfOrder" data-cat="${esc(cat.id)}"` : ''}>
          ${visibleItems.map((item) => (view === 'list' ? listRow(item) : card(item))).join('')}
        </div>` : ''}
      ${more > 0 ? `<button class="see-all" data-action="cat-filter" data-tab="${esc(cat.id)}">${t('shelf.seeAll', { count: items.length, name: esc(cat.name) })}${icon('caret-right')}</button>` : ''}
    </section>`;
}

// A colour card that can be dragged, with the search words highlighted.
function card(item) {
  return highlight(tile(item).replace('<article class="card', '<article draggable="true" class="card'));
}

// The compact list: colour strip, small picture, full title, where it's from,
// status and the quick actions.
function listRow(item) {
  const cat = categoryOf(item);
  const id = esc(item.id);
  const site = item.siteName || hostOf(item.url) || (item.file ? t('trash.file') : '');
  const place = item.kind && item.at ? `<span class="tag place">${esc(UNIT_SHORT[item.unit] || '')} ${item.at}</span>`
    : item.status === 'doing' && item.progress ? `<span class="tag place">${esc(item.progress)}</span>` : '';
  return highlight(`
    <article class="lrow ${item.status}" style="${colorVar(cat.color)}" data-action="${item.kind ? 'book' : 'edit'}" data-id="${id}" draggable="true" tabindex="0">
      <span class="lpic">${cover(item, 'fill')}</span>
      <span class="lmain"><b>${esc(item.title || hostOf(item.url) || t('common.untitled'))}</b>${site ? `<small>${esc(site)}</small>` : ''}</span>
      <span class="lmeta">${place}${laterTag(item)}${item.status === 'done' && item.rating ? stars(item.rating) : ''}${statusChip(item)}</span>
      ${quickActions(item)}
    </article>`);
}

// Wraps the searched words in <mark> inside titles and site names.
function highlight(html) {
  const query = state.filter.query.trim().toLowerCase();
  if (!query) return html;
  const words = query.split(/\s+/).filter((w) => w.length > 1 && !w.startsWith('#')).map((w) => esc(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!words.length) return html;
  const re = new RegExp(`(${words.join('|')})`, 'gi');
  return html.replace(/(<(h3|b|small)[^>]*>)([^<]*)(<\/\2>)/g, (m, open, tag, text, close) => open + text.replace(re, '<mark>$1</mark>') + close);
}

function shelfView(categoryId) {
  return (state.data.settings.shelfViews || {})[categoryId] === 'list' ? 'list' : 'grid';
}

function setShelfView(categoryId, view) {
  state.data.settings.shelfViews = { ...(state.data.settings.shelfViews || {}), [categoryId]: view };
  shelf.setSetting('shelfViews', state.data.settings.shelfViews);
  fillShelf();
}

// A search starts on All, so it finds things in every category; clearing it
// brings back the tab you were on (unless you picked another while searching).
function searchChanged(before, now) {
  if (!before && now) {
    state.filter.beforeSearch = state.filter.category;
    state.filter.category = 'all';
  } else if (before && !now && state.filter.beforeSearch !== undefined) {
    const back = state.filter.beforeSearch;
    delete state.filter.beforeSearch;
    if (back === 'all' || state.data.categories.some((c) => c.id === back)) showCategory(back);
  }
}

// Switches the Shelf to a category (or 'all') with that category's own filter.
function showCategory(id) {
  state.filter.category = id;
  state.filter.status = state.filter.statusBy[id] || defaultStatus(id);
}

// Not done while anything is to do; otherwise what's there: References,
// then Done, then All (rules.js, shared with the phone).
function defaultStatus(id) {
  return ShelfRules.defaultStatus(state.data.items.filter((item) => id === 'all' || item.category === id));
}

function matchesStatus(item, status) {
  return ShelfRules.matchesStatus(item, status);
}

// Every word must match: "#maps" a tag, a plain word anything (rules.js).
function matchesQuery(item) {
  const query = state.filter.query.trim();
  return !query || ShelfRules.matchesWords(item, query, searchText(item));
}

// The words search looks in, kept per item until it changes (a saved item
// arrives as a new object, so it gets its words worked out again).
const searchTexts = new WeakMap();
function searchText(item) {
  let text = searchTexts.get(item);
  if (text === undefined) {
    text = [item.title, item.note, item.url, item.siteName, item.takeaway, item.progress, item.fileName, item.author, item.tags.join(' ')]
      .join(' ').toLowerCase();
    searchTexts.set(item, text);
  }
  return text;
}

// Cards you dragged keep their place; new ones (0) come first. Otherwise
// things in progress first, then newest first.
function byShelfOrder(a, b) {
  return ShelfRules.byShelfOrder(a, b);
}

// A drawer shows only its first few cards: dragging among them moves them to
// the front of the whole category, the rest keep their order after them.
function mergeShelfOrder(categoryId, ids) {
  const rest = state.data.items
    .filter((item) => item.category === categoryId && !ids.includes(item.id))
    .sort(byShelfOrder)
    .map((item) => item.id);
  return [...ids, ...rest];
}

function byDoneDate(a, b) {
  return ShelfRules.byDoneDate(a, b);
}

function emptyShelf() {
  const searching = state.filter.query.trim();
  const { category, status } = state.filter;
  // Nothing to do, but References (e.g. coding docs) or finished things: say so and offer them.
  const here = (wanted) => (status === 'active' && !searching
    ? state.data.items.filter((item) => item.status === wanted && visible(item) && (category === 'all' || item.category === category)).length : 0);
  const refs = here('ref');
  const done = refs ? 0 : here('done');
  const title = searching ? t('shelf.noMatch') : status === 'done' ? t('shelf.noneDone')
    : refs ? t('shelf.nothingToDo') : done ? t('shelf.allDone') : t('shelf.empty');
  const offer = (value, label) => `<button class="pill-btn primary" data-action="status-filter" data-status="${value}">${icon(STATUS_ICONS[value])}${label}</button>`;
  return `
    <div class="empty-grid">
      ${!searching && !state.data.items.length ? ghost('cards') : `<span class="empty-icon">${icon(searching ? 'search' : 'bookmark')}</span>`}
      <h2 class="cond">${title}</h2>
      ${searching
        ? `<button class="pill-btn" data-action="clear-search">${icon('x')}${t('shelf.clearSearch')}</button>`
        : refs ? offer('ref', t('shelf.showRefs', { count: refs }))
        : done ? offer('done', t('shelf.showDone', { count: done }))
        : `<button class="pill-btn primary" data-action="${category === 'all' ? 'add' : 'add-in'}" data-cat="${esc(category)}">${icon('plus')}${t('home.addSomething')}</button>`}
      ${!searching && !state.data.items.length ? firstSteps() : ''}
    </div>`;
}

// --- Status and Move menus (from a card's chip and its quick actions) ----------------
function openStatusMenu(anchor, id) {
  const item = findItem(id);
  const choices = Object.entries(STATUS_LABELS).filter(([value]) => value !== 'owned' || item.kind).map(([value, label]) => ({ value, label, icon: STATUS_ICONS[value], on: item.status === value }));
  openPopover(anchor, choices, async ({ value }) => {
    if (value === item.status) return;
    if (value === 'done') return markDone(id);
    const before = item.status;
    await updateItem(id, { status: value });
    await syncLog();
    refresh();
    toast(t('shelf.statusToast', { status: STATUS_LABELS[value], title: item.title }), { label: t('common.undo'), run: async () => { await updateItem(id, { status: before }); refresh(); } });
  });
}

function openMoveMenu(anchor, id) {
  const item = findItem(id);
  const choices = visibleCategories().map((c) => ({ value: c.id, label: c.name, icon: c.icon, on: item.category === c.id, style: colorVar(c.color) }));
  openPopover(anchor, choices, async ({ value, label }) => {
    if (value === item.category) return;
    const before = item.category;
    await updateItem(id, { category: value });
    refresh();
    toast(t('shelf.movedOne', { category: label }), { label: t('common.undo'), run: async () => { await updateItem(id, { category: before }); refresh(); } });
  });
}

// --- Drag a category tab to move it (the same order as Edit categories) ------------
// Hidden categories that aren't showing keep their place among the others.
let draggedTab = null;

document.addEventListener('dragstart', (event) => {
  const tab = event.target.closest?.('#shelf-tabs .flag[draggable="true"]');
  if (!tab) return;
  draggedTab = tab;
  event.dataTransfer.effectAllowed = 'move';
  event.dataTransfer.setData('application/x-shelf-tab', tab.dataset.tab);
  requestAnimationFrame(() => tab.classList.add('dragging'));
});

document.addEventListener('dragover', (event) => {
  if (!draggedTab) return;
  const over = event.target.closest?.('#shelf-tabs .flag[draggable="true"]');
  if (!over || over === draggedTab) return;
  event.preventDefault();
  const box = over.getBoundingClientRect();
  over.parentElement.insertBefore(draggedTab, event.clientX > box.left + box.width / 2 ? over.nextSibling : over);
});

document.addEventListener('dragend', async () => {
  if (!draggedTab) return;
  draggedTab.classList.remove('dragging');
  draggedTab = null;
  const shown = [...document.querySelectorAll('#shelf-tabs .flag[draggable="true"]')].map((tab) => tab.dataset.tab);
  const queue = [...shown];
  const moved = state.data.categories.map((c) => {
    if (!shown.includes(c.id)) return c;
    const next = queue.shift(); // the next tab, in the order you left them
    return state.data.categories.find((x) => x.id === next);
  });
  if (moved.every((c, i) => c === state.data.categories[i])) return;
  state.data.categories = await shelf.saveCategories(moved);
  fillShelf();
});
