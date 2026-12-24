// The Book page: one book or manga with its cover and your place in it, and
// three tabs for what you want to remember:
//   Moments    - a line you loved, a favourite chapter, a thought
//   Characters - who's who, and where they first appeared
//   Gallery    - panels and pages you saved (drop or paste pictures here)
// Everything is saved straight away. Pictures open in a full-size viewer.
// Under the cover, "Cover, size and colour" opens a small card beside it
// (nothing moves, nothing scrolls): another cover, the real size, a colour.

const BOOK_TABS = [['moments', t('book.moments'), 'quote'], ['characters', t('book.characters'), 'users'], ['gallery', t('book.gallery'), 'images']];
const MOMENT_KINDS = [['quote', 'quote', t('moment.kind.quote')], ['favorite', 'heart', t('moment.kind.favorite')], ['note', 'pen', t('moment.kind.note')]];
const MOMENT_HINTS = {
  quote: t('moment.hint.quote'),
  favorite: t('moment.hint.favorite'),
  note: t('moment.hint.note'),
};
// What's being typed but not saved yet (kept while the page redraws).
const bookDraft = { kind: 'quote', photo: '', editing: null, covers: [] };

function openBook(id, tab) {
  if (state.bookId !== id) Object.assign(bookDraft, { photo: '', editing: null, covers: [] });
  state.bookId = id;
  if (tab) state.bookTab = tab;
  go('book');
}

function renderBook(root) {
  const item = findItem(state.bookId);
  if (!item) {
    state.view = 'reading';
    return render();
  }
  const cat = categoryOf(item);
  const id = esc(item.id);
  const counts = {
    moments: item.notes.filter((n) => n.kind !== 'panel').length,
    characters: item.characters.length,
    gallery: item.notes.filter((n) => n.photo).length,
  };
  const pct = percent(item);
  const chips = [
    `<span class="chip">${icon(item.kind === 'manga' ? 'manga' : 'book')}${item.kind === 'manga' ? t('common.manga') : t('common.book')}</span>`,
    item.author ? `<span class="chip">${icon('pen')}${esc(item.author)}</span>` : '',
    item.at ? `<span class="chip">${icon('hourglass')}${progressLabel(item)}${pct ? `<span class="of">${pct}%</span>` : ''}</span>` : '',
    item.url && linkFollows(item) ? `<span class="chip">${icon('link')}${item.unit === 'page' ? t('book.followsPage') : t('book.followsChapter')}</span>` : '',
    item.status === 'done' ? `<span class="chip">${icon('check-circle')}${t('book.finished')}${item.rating ? ` ${stars(item.rating)}` : ''}</span>` : '',
  ].join('');
  const tabs = BOOK_TABS.map(([tab, label, iconName]) => [tab, label, iconName, counts[tab]]);

  root.innerHTML = `
    <section class="book-page" style="${colorVar(cat.color)}">
      <header class="page-head slim">
        <button class="pill-btn" data-action="back" title="${t('book.backTip')}">${icon('back')}${t('dock.reading')}</button>
        <div class="head-tools">
          ${statusChip(item)}
          <button class="pill-btn" data-action="edit" data-id="${id}">${icon('pencil')}${t('book.editDetails')}</button>
          <button class="round-btn" data-action="menu" title="${t('page.more')}">${icon('more')}</button>
        </div>
      </header>
      <div class="bp-layout">
        <aside class="bp-side">
          <div class="bp-cover-wrap" style="${bookColor(item)}">
            <div class="bp-cover" data-action="change-cover" data-id="${id}" title="${t('book.coverTip')}" role="button" tabindex="0">${cover(item, 'fill')}</div>
            ${ribbon(item, 'big')}
          </div>
          ${bookControls(item)}
          ${item.status === 'done' ? `<label class="field bp-take"><span>${t('editor.takeaway')}</span>
            <input id="bp-take" data-id="${id}" value="${esc(item.takeaway)}" placeholder="${t('editor.takeawayHint')}" maxlength="300" spellcheck="true"></label>` : ''}
          ${readButton(item)}
          <button class="pill-btn small flat bp-look-btn" data-action="bp-look" title="${t('book.lookTip')}">${icon('palette')}${t('book.look')}</button>
        </aside>
        <div class="bp-main">
          <h1 class="bp-title cond">${esc(item.title)}</h1>
          <div class="bp-chips">${chips}</div>
          ${flags(tabs, state.bookTab, 'book-tab')}
          <div class="tabsheet bp-body">${state.bookTab === 'characters' ? charactersTab(item) : state.bookTab === 'gallery' ? galleryTab(item) : momentsTab(item)}</div>
        </div>
      </div>
    </section>`;
  if (lookCard) fillLookCard();
}

// --- Cover, size and colour: a card beside the cover ------------------------------
// Fixed on the screen, beside the left column, moved up if it would run off the
// bottom, so it never needs scrolling. Closes on Esc, a click outside, or
// leaving the page.
let lookCard = null;

function openLookCard(anchor) {
  if (lookCard) return closeLookCard();
  lookCard = document.createElement('div');
  lookCard.className = 'look-card';
  lookCard.setAttribute('role', 'dialog');
  lookCard.setAttribute('aria-label', t('book.look'));
  document.body.append(lookCard);
  fillLookCard();
  requestAnimationFrame(() => lookCard?.classList.add('open'));
}

function closeLookCard() {
  lookCard?.remove();
  lookCard = null;
}

function fillLookCard() {
  const item = findItem(state.bookId);
  if (!lookCard || !item || state.view !== 'book') return closeLookCard();
  lookCard.innerHTML = `
    <div class="look-card-head"><b>${t('book.look')}</b>
      <button type="button" class="round-btn flat small" data-action="bp-look-close" title="${t('common.closeEsc')}">${icon('x')}</button></div>
    ${lookFields(item, 'bp', bookDraft.covers)}`;
  placeLookCard();
  $('#bp-cover-q').addEventListener('keydown', (event) => {
    if (event.key === 'Enter') bookFindCover();
  });
  // Saved when you press Enter or leave the box; a size Shelf can't read is said, not saved.
  const size = $('#bp-size');
  const saveSize = async () => {
    const text = size.value.trim();
    const parsed = parseSize(text);
    if (text && !parsed) return toast(t('size.bad'));
    if (JSON.stringify(parsed) === JSON.stringify(item.size || null)) return;
    await updateItem(item.id, { size: parsed });
    toast(parsed ? t('size.standsAt', { size: sizeText(parsed) }) : t('size.cleared'));
    render();
  };
  size.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') saveSize();
  });
  size.addEventListener('change', saveSize);
  // The colour picker saves when you close it (change), not on every drag.
  $('#bp-color').addEventListener('change', async (event) => {
    await updateItem(item.id, { color: event.target.value });
    render();
  });
}

function placeLookCard() {
  const anchor = $('.bp-look-btn');
  const side = $('.bp-side');
  if (!lookCard || !anchor || !side) return;
  const a = anchor.getBoundingClientRect();
  const s = side.getBoundingClientRect();
  const h = lookCard.offsetHeight;
  lookCard.style.left = `${Math.min(window.innerWidth - lookCard.offsetWidth - 16, s.right + 16)}px`;
  const bottom = ($('#dock')?.getBoundingClientRect().top || window.innerHeight) - 12; // stays above the dock
  lookCard.style.top = `${Math.max(16, Math.min(a.top - 8, bottom - h))}px`;
}

document.addEventListener('mousedown', (event) => {
  if (lookCard && !event.target.closest('.look-card, .bp-look-btn')) closeLookCard();
}, true);
document.addEventListener('scroll', (event) => {
  if (lookCard && !lookCard.contains(event.target)) placeLookCard();
}, true);
window.addEventListener('resize', () => placeLookCard());

// Cover search on the Book page: one search, shown once (see editor.js findCover).
async function bookFindCover() {
  const item = findItem(state.bookId);
  const query = ($('#bp-cover-q')?.value || item.title).trim();
  const box = $('#bp-cover-results');
  if (!box || !query) return;
  box.innerHTML = `<p class="ed-status">${t('cover.looking', { query: esc(query) })}</p>`;
  placeLookCard();
  const show = (list) => {
    if (!$('#bp-cover-results')) return;
    bookDraft.covers = list;
    $('#bp-cover-results').innerHTML = list.length ? coverPicks(list, 'bp') : `<p class="ed-status warn">${t('cover.noneBook')}</p>`;
    tipFound('bp', list.length > 0);
    placeLookCard();
  };
  show(await shelf.searchCovers(query, item.kind));
}

async function bookUseCover(result) {
  const item = findItem(state.bookId);
  const changes = { image: await keepCover(result.image) };
  if (!item.author && result.author) changes.author = result.author;
  if (typeof result.ongoing === 'boolean') changes.ongoing = result.ongoing;
  // A count below your place is wrong for you (another series, an old count): never let it move you back.
  if (!item.total && result.total && result.total >= (item.at || 0)) Object.assign(changes, { total: result.total, ...(result.unit ? { unit: result.unit } : {}) });
  await updateItem(item.id, changes);
  toast(t('cover.new'));
  render();
}

// The draft picture for a moment or a character: a chip once chosen.
function draftPhotoButtons() {
  return bookDraft.photo
    ? `<span class="file-chip small"><img class="chip-img" src="${fileUrl(bookDraft.photo)}" alt="">${t('book.pictureAdded')}
        <button type="button" class="round-btn flat small" data-action="draft-photo-clear" title="${t('book.removePicture')}">${icon('x')}</button></span>`
    : `<button type="button" class="pill-btn small flat" data-action="draft-photo-pick">${icon('camera')}${t('book.picture')}</button>
       <button type="button" class="pill-btn small flat" data-action="draft-photo-paste">${icon('clipboard')}${t('book.pastePicture')}</button>`;
}

function emptyTab(text) {
  return `<div class="empty-strip">${icon('quote')}${text}</div>`;
}

// --- Moments -----------------------------------------------------------------------
function momentsTab(item) {
  const entries = item.notes.filter((n) => n.kind !== 'panel').reverse();
  return `
    <div class="composer">
      <div class="seg small">
        ${MOMENT_KINDS.map(([kind, iconName, label]) => `<button type="button" class="${bookDraft.kind === kind ? 'on' : ''}" data-action="moment-kind" data-kind="${kind}">${icon(iconName)}${label}</button>`).join('')}
      </div>
      <input id="moment-where" spellcheck="false" placeholder="${t('book.momentWhere')}" value="${esc(item.progress || '')}">
      <textarea id="moment-text" rows="3" placeholder="${MOMENT_HINTS[bookDraft.kind]}"></textarea>
      <div class="composer-actions">
        ${draftPhotoButtons()}
        <span class="spacer"></span>
        <button type="button" class="pill-btn accent" data-action="moment-add">${icon('plus')}${t('common.save')}<kbd>Ctrl+Enter</kbd></button>
      </div>
    </div>
    ${entries.length ? `<ul class="moments">${entries.map((n) => momentCard(item, n)).join('')}</ul>`
      : emptyTab(t('book.noMoments'))}`;
}

function momentCard(item, n) {
  let body = '';
  if (n.kind === 'quote' && n.text) body = `<blockquote>${esc(n.text)}</blockquote>`;
  else if (n.text) body = `<p>${esc(n.text)}</p>`;
  const kind = MOMENT_KINDS.find(([k]) => k === n.kind) || MOMENT_KINDS[2];
  if (n.kind === 'favorite') body = `<p class="fav">${esc(n.text || t('moment.kind.favorite'))}</p>`;
  // The chapter sits on a page flag at the left edge, orange for favourites.
  return `
    <li class="moment ${n.kind}">
      <span class="mflag ${n.kind === 'favorite' ? 'pop' : ''}" title="${esc(kind[2])}">${icon(n.kind === 'favorite' ? 'heart-on' : kind[1])}${esc(n.where || kind[2])}</span>
      <div class="m-body">
        ${body}
        ${n.photo ? `<button class="moment-photo" data-action="lightbox" data-id="${esc(item.id)}" data-note="${esc(n.id)}"><img src="${fileUrl(n.photo)}" alt="" loading="lazy"></button>` : ''}
        <small>${t('book.momentMeta', { kind: esc(kind[2]), ago: timeAgo(n.at) })}</small>
      </div>
      <button class="round-btn flat small" data-action="moment-delete" data-note="${esc(n.id)}" title="${t('common.delete')}">${icon('trash')}</button>
    </li>`;
}

async function addMoment() {
  const item = findItem(state.bookId);
  const text = $('#moment-text').value.trim();
  const where = $('#moment-where').value.trim();
  if (!text && !bookDraft.photo && !(bookDraft.kind === 'favorite' && where)) return $('#moment-text').focus();
  const saved = await shelf.addNote(item.id, { kind: bookDraft.kind, text, where, photo: bookDraft.photo });
  if (!saved) return;
  upsertItem(saved);
  const added = saved.notes[saved.notes.length - 1];
  bookDraft.photo = '';
  await syncLog();
  render();
  // Undo takes it away again (no Trash entry, no line in the Log), like the phone.
  toast(bookDraft.kind === 'quote' ? t('book.quoteSaved') : bookDraft.kind === 'favorite' ? t('book.favSaved') : t('book.thoughtSaved'), {
    label: t('common.undo'),
    run: async () => {
      const back = await shelf.deleteNote(item.id, added.id, { undo: true });
      if (back) upsertItem(back);
      await syncLog();
      render();
    },
  });
}

// --- Characters --------------------------------------------------------------------
function charactersTab(item) {
  const editing = item.characters.find((c) => c.id === bookDraft.editing);
  const list = [...item.characters].sort((a, b) => a.name.localeCompare(b.name));
  return `
    <div class="composer">
      <div class="composer-two">
        <input id="char-name" spellcheck="false" placeholder="${t('book.name')}" value="${esc(editing ? editing.name : '')}">
        <input id="char-where" spellcheck="false" placeholder="${t('book.firstSeenHint')}" value="${esc(editing ? editing.where : item.progress || '')}">
      </div>
      <textarea id="char-about" rows="2" placeholder="${t('book.aboutHint')}">${esc(editing ? editing.about : '')}</textarea>
      <div class="composer-actions">
        ${draftPhotoButtons()}
        <span class="spacer"></span>
        ${editing ? `<button type="button" class="pill-btn flat" data-action="char-cancel">${t('common.cancel')}</button>` : ''}
        <button type="button" class="pill-btn accent" data-action="char-save">${icon(editing ? 'check' : 'plus')}${editing ? t('book.saveChanges') : t('book.addCharacter')}</button>
      </div>
    </div>
    ${list.length > 5 ? `<label class="search-pill char-search">${icon('search')}<input id="char-search" type="search" placeholder="${t('book.findCharacter')}" spellcheck="false"></label>` : ''}
    ${list.length ? `<div class="characters">${list.map((c) => characterCard(item, c)).join('')}</div>`
      : emptyTab(t('book.noCharacters'))}`;
}

function characterCard(item, c) {
  return `
    <article class="character" data-name="${esc(`${c.name} ${c.about}`.toLowerCase())}">
      <div class="avatar">${c.photo
        ? `<button data-action="lightbox-char" data-id="${esc(item.id)}" data-char="${esc(c.id)}"><img src="${fileUrl(c.photo)}" alt=""></button>`
        : `<span>${esc(c.name.charAt(0).toUpperCase())}</span>`}</div>
      <div class="char-body">
        <h3>${esc(c.name)}</h3>
        ${c.about ? `<p>${esc(c.about)}</p>` : ''}
        ${c.where ? `<span class="badge">${t('book.firstSeen', { where: esc(c.where) })}</span>` : ''}
      </div>
      <div class="char-actions">
        <button class="round-btn flat small" data-action="char-edit" data-char="${esc(c.id)}" title="${t('card.edit')}">${icon('pencil')}</button>
        <button class="round-btn flat small" data-action="char-delete" data-char="${esc(c.id)}" title="${t('common.delete')}">${icon('trash')}</button>
      </div>
    </article>`;
}

async function saveCharacterFromPage() {
  const item = findItem(state.bookId);
  const name = $('#char-name').value.trim();
  if (!name) return $('#char-name').focus();
  const existing = item.characters.find((c) => c.id === bookDraft.editing);
  upsertItem(await shelf.saveCharacter(item.id, {
    id: bookDraft.editing || undefined,
    name,
    about: $('#char-about').value,
    where: $('#char-where').value,
    photo: bookDraft.photo || (existing ? existing.photo : ''),
  }));
  toast(existing ? t('book.charUpdated', { name }) : t('book.charAdded', { name }));
  Object.assign(bookDraft, { photo: '', editing: null });
  render();
}

// --- Gallery -----------------------------------------------------------------------
function galleryTab(item) {
  const groups = chapterGroups(panelsOf(item));
  return `
    <div class="composer gallery-add">
      <div class="composer-two">
        <input id="panel-where" spellcheck="false" placeholder="${t('book.panelWhere')}" value="${esc(item.progress || '')}">
        <input id="panel-caption" placeholder="${t('book.caption')}">
      </div>
      <div class="composer-actions">
        <button type="button" class="pill-btn accent" data-action="panel-pick">${icon('images')}${t('book.addPictures')}</button>
        <button type="button" class="pill-btn" data-action="panel-paste">${icon('clipboard')}${t('book.paste')}</button>
        <span class="spacer"></span>
        <span class="hint-inline">${icon('upload')}${t('book.dropHere')}</span>
      </div>
    </div>
    ${groups.length ? `<div class="pic-chapters">${groups.map((g) => `
      <section class="pic-chapter">
        <h3 class="pic-ch">${esc(g.label)}</h3>
        <div class="pic-row">${g.notes.map((n) => panelTile(item, n, false)).join('')}</div>
      </section>`).join('')}</div>`
      : emptyTab(t('book.noPictures'))}`;
}

// The chapter a picture is from: after "ch", else the first number, none last (rules.js).
function chapterOf(where) {
  return ShelfRules.chapterOf(where);
}

// A book's pictures in chapter order (same chapter: the order you saved them).
function panelsOf(item) {
  return ShelfRules.panelsOf(item);
}

// Pictures (already in chapter order) cut into one group per chapter.
function chapterGroups(notes) {
  const groups = [];
  for (const n of notes) {
    const ch = chapterOf(n.where);
    const last = groups[groups.length - 1];
    if (last && last.ch === ch) last.notes.push(n);
    else groups.push({ ch, label: ch === Infinity ? t('book.noChapter') : n.where, notes: [n] });
  }
  return groups;
}

// One picture in a gallery; showWhere puts its chapter on it (the Reading
// screen's Gallery; on the Book page the chapter is the group's heading).
// Panels can be edited or deleted here; a moment's photo belongs to the moment.
function panelTile(item, n, showWhere) {
  const ids = `data-id="${esc(item.id)}" data-note="${esc(n.id)}"`;
  return `
    <figure class="pic" data-action="lightbox" ${ids} role="button" tabindex="0" aria-label="${n.where ? t('book.openPictureAt', { where: esc(n.where) }) : t('book.openPicture')}">
      <img src="${fileUrl(n.photo)}" alt="" loading="lazy">
      <figcaption>
        ${showWhere && n.where ? `<span class="badge">${esc(n.where)}</span>` : ''}
        ${n.text ? `<span class="pic-text">${esc(n.text)}</span>` : ''}
      </figcaption>
      ${n.kind === 'panel' ? `<div class="pic-actions">
        <button class="tile-btn" data-action="pic-edit" ${ids} title="${t('book.editPic')}">${icon('pencil')}</button>
        <button class="tile-btn" data-action="pic-delete" ${ids} title="${t('common.delete')}">${icon('trash')}</button>
      </div>` : ''}
    </figure>`;
}

async function deletePicture(itemId, noteId) {
  await trashedPart(await shelf.deleteNote(itemId, noteId), noteId, t('book.picTrashed'));
}

// Saves pictures (already copied into Shelf's files folder) as gallery panels.
async function addPanels(itemId, files) {
  const where = $('#panel-where')?.value.trim() ?? findItem(itemId).progress;
  const text = $('#panel-caption')?.value.trim() || '';
  for (const info of files) upsertItem(await shelf.addNote(itemId, { kind: 'panel', photo: info.file, where, text }));
  await syncLog();
  state.bookTab = 'gallery';
  render();
  toast(t('book.picsSaved', { count: files.length }));
}

// --- Picture viewer -------------------------------------------------------------------
// Click anywhere around the picture (or Esc) to close it. Gallery panels can
// be edited (chapter, caption) or deleted from its bar.
let viewer = { list: [], index: 0, editing: false };

// list: [{ src, title, where, text, itemId?, noteId? }] - shows list[index] full size.
function openViewer(list, index, editing = false) {
  viewer = { list, index, editing };
  const dlg = $('#lightbox');
  drawViewer();
  if (!dlg.open) dlg.showModal();
  if (editing) $('#view-where').focus();
}

// Drawn into #viewer-root, so a toast shown inside the dialog survives a redraw.
function drawViewer() {
  const { list, index, editing } = viewer;
  const pic = list[index];
  let root = $('#viewer-root');
  if (!root) {
    root = document.createElement('div');
    root.id = 'viewer-root';
    $('#lightbox').prepend(root);
  }
  const bar = editing ? `
      <input id="view-where" spellcheck="false" placeholder="${t('book.panelWhere')}" value="${esc(pic.where || '')}">
      <input id="view-text" class="grow" placeholder="${t('book.caption')}" value="${esc(pic.text || '')}">
      <button class="pill-btn flat" data-view="cancel">${t('common.cancel')}</button>
      <button class="pill-btn accent" data-view="save">${icon('check')}${t('common.save')}</button>`
    : `
      ${pic.title ? `<span class="badge">${esc(pic.title)}</span>` : ''}
      ${pic.where ? `<span class="badge">${esc(pic.where)}</span>` : ''}
      ${pic.text ? `<span class="viewer-text">${esc(pic.text)}</span>` : ''}
      <span class="spacer"></span>
      ${pic.noteId ? `<button class="round-btn" data-view="edit" title="${t('book.editPic')}">${icon('pencil')}</button>
        <button class="round-btn" data-view="delete" title="${t('book.deletePic')}">${icon('trash')}</button>` : ''}
      ${list.length > 1 ? `<button class="round-btn" data-view="-1" title="${t('book.prev')}">${icon('caret-left')}</button>
        <span class="viewer-count">${index + 1} / ${list.length}</span>
        <button class="round-btn" data-view="1" title="${t('book.next')}">${icon('caret-right')}</button>` : ''}
      <button class="round-btn" data-view="close" title="${t('common.closeEsc')}">${icon('x')}</button>`;
  // Redrawing replaces the buttons: if one had the focus, the same one gets it
  // back, or the next arrow key would go to the page behind and do nothing.
  const focused = document.activeElement && root.contains(document.activeElement) ? document.activeElement.dataset.view || '' : null;
  root.innerHTML = `<div class="viewer"><img src="${esc(pic.src)}" alt=""><div class="viewer-bar">${bar}</div></div>`;
  if (focused !== null && !editing) (root.querySelector(`[data-view="${focused}"]`) || root.querySelector('[data-view="close"]')).focus({ preventScroll: true });
}

function stepViewer(dir) {
  viewer.index = (viewer.index + dir + viewer.list.length) % viewer.list.length;
  viewer.editing = false;
  drawViewer();
}

async function saveViewerEdit() {
  const pic = viewer.list[viewer.index];
  const changes = { where: $('#view-where').value.trim(), text: $('#view-text').value.trim() };
  upsertItem(await shelf.updateNote(pic.itemId, pic.noteId, changes));
  Object.assign(pic, changes);
  viewer.editing = false;
  drawViewer();
  render();
  toast(t('common.saved'));
}

async function deleteViewerPicture() {
  const pic = viewer.list[viewer.index];
  viewer.list.splice(viewer.index, 1);
  if (viewer.list.length) {
    viewer.index %= viewer.list.length;
    drawViewer();
  } else $('#lightbox').close();
  await deletePicture(pic.itemId, pic.noteId);
}

$('#lightbox').addEventListener('click', (event) => {
  // The empty space around the picture closes it, like clicking outside a card.
  if (!viewer.editing && (event.target === event.currentTarget || event.target.classList.contains('viewer'))) {
    $('#lightbox').close();
    return;
  }
  const button = event.target.closest('[data-view]');
  if (!button) return;
  const action = button.dataset.view;
  if (action === 'close') $('#lightbox').close();
  else if (action === 'edit') {
    viewer.editing = true;
    drawViewer();
    $('#view-where').focus();
  } else if (action === 'cancel') {
    viewer.editing = false;
    drawViewer();
  } else if (action === 'save') saveViewerEdit();
  else if (action === 'delete') deleteViewerPicture();
  else stepViewer(Number(action));
});
$('#lightbox').addEventListener('keydown', (event) => {
  if (viewer.editing) {
    if (event.key === 'Enter') saveViewerEdit();
    return;
  }
  if (event.key === 'ArrowLeft') stepViewer(-1);
  if (event.key === 'ArrowRight') stepViewer(1);
});

// The pictures of one book, or of every book (the Reading screen's Gallery),
// in the order the gallery shows them. Panels carry ids so they can be edited.
// pics: which of a book's pictures (the Reading Gallery passes its search).
function pictureList(items, pics = panelsOf) {
  const out = [];
  for (const item of items) {
    for (const n of pics(item)) {
      out.push({
        key: n.id, src: fileUrl(n.photo), title: item.title, where: n.where, text: n.text,
        ...(n.kind === 'panel' ? { itemId: item.id, noteId: n.id } : {}),
      });
    }
  }
  return out;
}

// --- Clicks on the Book page (called from app.js) ---------------------------------
async function bookAction(action, el) {
  const item = findItem(state.bookId);
  switch (action) {
    case 'back':
      return go('reading');
    case 'book':
      return openBook(el.dataset.id, el.dataset.tab);
    case 'pic-delete':
      return deletePicture(el.dataset.id, el.dataset.note);
    case 'pic-edit': {
      const list = (state.view === 'book' ? pictureList([findItem(el.dataset.id)]) : pictureList(galleryItems(), galleryPics));
      return openViewer(list, Math.max(0, list.findIndex((p) => p.key === el.dataset.note)), true);
    }
    case 'book-tab':
      state.bookTab = el.dataset.tab;
      Object.assign(bookDraft, { photo: '', editing: null });
      return render();
    case 'moment-kind': {
      bookDraft.kind = el.dataset.kind;
      for (const btn of el.parentElement.children) btn.classList.toggle('on', btn === el);
      $('#moment-text').placeholder = MOMENT_HINTS[bookDraft.kind];
      return $('#moment-text').focus();
    }
    case 'moment-add':
      return addMoment();
    case 'bp-find-cover':
      return bookFindCover();
    case 'bp-use-cover':
      return bookUseCover(bookDraft.covers[Number(el.dataset.pick)]);
    case 'bp-look':
      return openLookCard(el);
    case 'bp-look-close':
      return closeLookCard();
    case 'bp-tip-how':
      openTip('bp');
      return placeLookCard();
    case 'bp-paste-cover': {
      // Like Edit's Paste picture: a picture you copied becomes the cover.
      const info = await shelf.pasteImage();
      if (!info) {
        toast(t('editor.noPicClip'));
        openTip('bp', true);
        return placeLookCard();
      }
      await updateItem(item.id, { image: fileUrl(info.file) });
      toast(t('cover.new'));
      return render();
    }
    case 'bp-size': {
      const preset = SIZES[el.dataset.size];
      $('#bp-size').value = sizeText(preset);
      await updateItem(item.id, { size: { h: preset.h, w: preset.w, d: (item.size && item.size.d) || 0 } });
      toast(t('size.preset', { label: preset.label, size: sizeText(preset) }));
      return render();
    }
    case 'bp-color-auto':
      await updateItem(item.id, { color: '' });
      return render();
    case 'moment-delete': {
      const updated = await shelf.deleteNote(item.id, el.dataset.note);
      return trashedPart(updated, el.dataset.note, t('book.momentTrashed'), () => keepTyping(render));
    }
    case 'char-save':
      return saveCharacterFromPage();
    case 'char-edit':
      Object.assign(bookDraft, { editing: el.dataset.char, photo: '' });
      render();
      return $('#char-name').focus();
    case 'char-cancel':
      Object.assign(bookDraft, { editing: null, photo: '' });
      return render();
    case 'char-delete': {
      const c = item.characters.find((x) => x.id === el.dataset.char);
      const updated = await shelf.deleteCharacter(item.id, el.dataset.char);
      return trashedPart(updated, el.dataset.char, t('book.charTrashed', { name: c ? c.name : t('book.character') }));
    }
    case 'draft-photo-pick':
    case 'draft-photo-paste': {
      const info = await (action === 'draft-photo-pick' ? shelf.pickImage() : shelf.pasteImage());
      if (!info) return action === 'draft-photo-paste' && toast(t('book.noPicClip'));
      bookDraft.photo = info.file;
      return keepTyping(render);
    }
    case 'draft-photo-clear':
      bookDraft.photo = '';
      return keepTyping(render);
    case 'panel-pick': {
      const files = await shelf.pickImages();
      return files.length && addPanels(item.id, files);
    }
    case 'panel-paste': {
      const info = await shelf.pasteImage();
      return info ? addPanels(item.id, [info]) : toast(OS_NAME === 'Windows' ? t('book.noPicShotWin') : t('book.noPicShot')) // text-ok: 'Windows' is a system name, compared;
    }
    case 'lightbox': {
      const owner = findItem(el.dataset.id);
      const list = (state.view === 'book' ? pictureList([owner]) : pictureList(galleryItems(), galleryPics));
      return openViewer(list, Math.max(0, list.findIndex((p) => p.key === el.dataset.note)));
    }
    case 'lightbox-char': {
      const c = findItem(el.dataset.id).characters.find((x) => x.id === el.dataset.char);
      return openViewer([{ src: fileUrl(c.photo), title: c.name, where: c.where && t('book.firstSeen', { where: c.where }), text: c.about }], 0);
    }
  }
  return null;
}

// Redraws the page without losing text typed into its boxes.
function keepTyping(redraw) {
  const ids = ['moment-text', 'moment-where', 'char-name', 'char-where', 'char-about', 'panel-where', 'panel-caption'];
  const values = Object.fromEntries(ids.filter((id) => document.getElementById(id)).map((id) => [id, document.getElementById(id).value]));
  redraw();
  for (const [id, value] of Object.entries(values)) if (document.getElementById(id)) document.getElementById(id).value = value;
}

// Typing in the composers: Ctrl+Enter saves a moment, Enter saves a character.
document.addEventListener('keydown', (event) => {
  if (state.view !== 'book' || event.key !== 'Enter') return;
  if (event.target.id === 'moment-text' && event.ctrlKey) {
    event.preventDefault();
    addMoment();
  } else if (['char-name', 'char-where'].includes(event.target.id) || (event.target.id === 'char-about' && event.ctrlKey)) {
    event.preventDefault();
    saveCharacterFromPage();
  } else if (event.target.id === 'moment-where') {
    event.preventDefault();
    $('#moment-text').focus();
  }
});

// Find a character as you type.
document.addEventListener('input', (event) => {
  if (event.target.id !== 'char-search') return;
  const words = event.target.value.trim().toLowerCase();
  for (const card of document.querySelectorAll('.character')) card.hidden = Boolean(words) && !card.dataset.name.includes(words);
});
