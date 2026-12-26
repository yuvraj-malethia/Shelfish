// The add/edit dialog, and the small dialog for editing categories.
// Pasting a link fetches its title and picture. Category and length are
// guessed from the address, then the category from the title's words, until
// you pick them yourself. A file (PDF,
// screenshot) can be attached instead of, or as well as, a link.

const editor = { item: null, isNew: false, touched: new Set(), seq: 0, timer: null, finishNewCategory: null };

// [address pattern, category, length]. Only used when that category exists.
const GUESSES = [
  [/youtube\.com|youtu\.be|vimeo\.com|netflix\.com|nebula\.tv|twitch\.tv|hotstar|primevideo/, 'watch', 'medium'],
  [/spotify\.com\/(show|episode)|podcasts\.apple\.com|pocketcasts|overcast\.fm|bbc\.co\.uk\/(sounds|programmes)|podcast|soundcloud/, 'listen', 'medium'],
  [/goodreads|gutenberg|mangadex|manga|webtoons|openlibrary|standardebooks|kindle/, 'read', 'long'],
  [/substack\.com|medium\.com|wikipedia\.org|aeon\.co|\/blog\//, 'read', 'quick'],
  [/coursera|khanacademy|edx\.org|udemy|brilliant\.org|freecodecamp|codecademy|exercism|ocw\.mit/, 'learn', 'long'],
  [/dribbble|behance|godly|mobbin|awwwards|figma\.com|codepen|21st\.dev|tailwindcss|ui\./, 'design', 'quick'],
];

// The categories Shelf comes with; their names are everyday words.
const BUILT_IN = new Set(['explore', 'listen', 'read', 'watch', 'learn', 'design']);

// Words that say nothing about where something belongs.
// text-ok-next: matched against titles people type, never shown.
const COMMON_WORDS = new Set(`the and for with how what why who when where this that these those your you are was were
  from into about over under than then them they their there here have has had will would can could should not but all any
  its our out get got make made just like more most very best new top one two way ways day days time feel feels ever really
  too video full part guide free official episode vs easy simple quick minute minutes hour hours`.split(/\s+/));

// "How to learn Guitar so FAST" -> ['learn', 'guitar', 'fast']. A plural
// counts as its singular ("references" = "reference").
function titleWords(text) {
  const words = String(text || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z0-9+#]+/)
    .filter((w) => w.length > 2 && !COMMON_WORDS.has(w) && !/^\d+$/.test(w))
    .map((w) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w));
  return [...new Set(words)];
}

// Which category the title points at, or null when it isn't clear:
//   - a word of a category you made yourself ("Guitar") counts 3; a word of
//     a built-in one counts 1, since "learn", "watch" and "read" are everyday
//     words ("How to learn Guitar" goes to Guitar, not Learn);
//   - each word also counts for the categories whose saved titles and tags
//     use it: up to 1 when it's only ever seen there, in two or more things
//     (one old title with "easy" in it doesn't make "easy" a Learn word).
// The winner needs 2 points and a 1-point lead. A few hundred word checks:
// no model, nothing kept in memory after the dialog closes.
function guessFromTitle(title) {
  const words = titleWords(title);
  if (!words.length) return null;
  const cats = visibleCategories();
  const scores = new Map(cats.map((c) => [c.id, 0]));
  for (const c of cats) {
    const own = titleWords(c.name).filter((w) => words.includes(w)).length;
    scores.set(c.id, own * (BUILT_IN.has(c.id) ? 1 : 3));
  }
  editor.wordIndex ||= state.data.items.filter((item) => item.id !== editor.item?.id) // (also used by Import bookmarks, with no editor open)
    .map((item) => ({ category: item.category, words: new Set(titleWords(`${item.title} ${item.tags.join(' ')}`)) }));
  for (const w of words) {
    const seen = editor.wordIndex.filter((entry) => entry.words.has(w) && scores.has(entry.category));
    const perCategory = new Map();
    for (const entry of seen) perCategory.set(entry.category, (perCategory.get(entry.category) || 0) + 1);
    for (const [id, n] of perCategory) scores.set(id, scores.get(id) + (n / seen.length) * Math.min(1, n / 2));
  }
  const [best, second = ['', 0]] = [...scores].sort((a, b) => b[1] - a[1]);
  return best[1] >= 2 && best[1] - second[1] >= 1 ? cats.find((c) => c.id === best[0]) : null;
}

// Sets the category from the title (when you haven't picked one) and says so.
function useTitleGuess() {
  if (editor.touched.has('category')) return null;
  const cat = guessFromTitle(editor.item.title);
  if (cat && cat.id !== editor.item.category) setDraftField('category', cat.id);
  return cat;
}

// The category you're looking at on the Shelf (or the drawer you pressed + Add in).
function shelfCategory() {
  return state.view === 'shelf' && state.data.categories.some((c) => c.id === state.filter.category) ? state.filter.category : '';
}

function blankDraft(prefill) {
  const inShelf = Boolean(shelfCategory());
  return {
    title: '', url: '', note: '', status: 'want', time: 'quick', tags: [], progress: '', rating: 0, takeaway: '', later: '',
    image: '', icon: '', siteName: '', description: '', file: '', fileName: '',
    category: inShelf ? state.filter.category : (state.data.categories[0] || {}).id,
    ...prefill,
  };
}

// prefill: { url } for a copied link, { file, fileName } for a dropped or pasted
// file, { kind } for a new book or manga from the Reading screen.
function openEditor(existing, prefill = {}) {
  editor.isNew = !existing;
  countUse(existing ? 'edit' : 'add');
  const book = prefill.kind ? {
    kind: prefill.kind, unit: prefill.kind === 'book' ? 'page' : 'chapter', status: 'doing', time: 'long',
    category: state.data.categories.some((c) => c.id === 'read') ? 'read' : undefined,
  } : {};
  const chosen = prefill.category && state.data.categories.some((c) => c.id === prefill.category) ? { category: prefill.category } : {};
  editor.item = existing ? structuredClone(existing) : blankDraft({ url: prefill.url || '', ...book, ...chosen });
  editor.start = existing ? structuredClone(existing) : null; // to tell your changes from ones that arrive while open
  if (!editor.item.category) editor.item.category = state.data.categories[0].id;
  editor.touched = new Set(existing ? ['title', 'category', 'time'] : []);
  editor.finishNewCategory = null; // a name box left over from the last time this window was open
  editor.wordIndex = null;
  editor.pageTitle = '';
  editor.pageTitleFor = '';
  editor.covers = [];
  editor.linkChapter = 0;
  editor.autoCoverFor = '';
  editor.autoGave = null; // the cover the title search chose (it may take it back)
  clearTimeout(editor.coverTimer);
  // You picked the category by adding inside it: a link's guess must not change it.
  if (!existing && (chosen.category || shelfCategory() || prefill.kind)) editor.touched.add('category');
  const dlg = $('#editor');
  dlg.innerHTML = editorHtml();
  bindEditor(dlg);
  drawFileField();
  drawReadingField();
  if (prefill.file) attachToDraft(prefill);
  updateEditorPreview();
  dlg.showModal();
  if (prefill.url) loadPreview(prefill.url);
  if (prefill.focus === 'takeaway' && $('[name=takeaway]', dlg)) {
    const field = $('[name=takeaway]', dlg);
    field.scrollIntoView({ block: 'center' });
    return field.focus();
  }
  $(editor.isNew && !prefill.url && !prefill.file && !prefill.kind ? '[name=url]' : '[name=title]', dlg).focus();
}

function editorHtml() {
  const it = editor.item;
  const seg = (field, options) => `
    <div class="seg wrap" data-field="${field}">
      ${options.map(([value, label, extra = '']) => `<button type="button" data-value="${esc(value)}" class="${it[field] === value ? 'on' : ''}" ${extra}>${label}</button>`).join('')}
    </div>`;

  return `
    <form class="sheet" id="editor-form" data-status="${it.status}" data-kind="${it.kind || ''}" autocomplete="off">
      <header class="sheet-head">
        <h2>${editor.isNew ? t('editor.addTitle') : t('editor.editTitle')}</h2>
        <button type="button" class="round-btn flat" data-ed="close" title="${t('common.closeEsc')}">${icon('x')}</button>
      </header>
      <div class="sheet-body ed-grid">
        <div class="ed-fields">
          <label class="field"><span>${t('editor.link')}<span class="ed-looking" id="ed-looking" role="status"></span></span>
            <span class="link-box"><span class="link-mirror" id="ed-link-mirror" aria-hidden="true"></span><input name="url" type="text" spellcheck="false" placeholder="${t('editor.linkHint')}" value="${esc(it.url)}"></span>
            <small class="ed-status" id="ed-status"></small>
            <span class="ed-link-note" id="ed-link-note" hidden></span>
          </label>
          <label class="field"><span>${t('editor.title')}</span><input name="title" value="${esc(it.title)}" placeholder="${t('editor.titleHint')}"></label>
          <label class="field"><span>${t('editor.why')}</span>
            <textarea name="note" rows="2" placeholder="${esc(it.description || t('editor.whyHint'))}">${esc(it.note)}</textarea></label>
          <div class="props">
            <div class="field prop"><span>${t('editor.category')}</span><div id="ed-cats">${categorySeg()}</div></div>
            <div class="field prop"><span>${t('shelf.status')}</span>
              ${seg('status', Object.entries(STATUS_LABELS).map(([value, label]) => [value, `${icon(STATUS_ICONS[value])}${label}`]))}</div>
            <div class="field prop not-ref"><span>${t('editor.howLong')}</span>
              ${seg('time', Object.entries(TIME_LABELS).map(([value, label]) => [value, `${icon(value)}${label}`]))}</div>
            <div class="field prop only-todo"><span>${t('editor.comeBack')}</span>
              <div class="later-row">
                ${seg('later', [['', t('editor.anyTime')], ...laterChoices().map(([label, day]) => [day, label, `title="${shortDate(day)}"`])])}
                <input name="later" type="hidden" value="${esc(it.later)}">
                <button type="button" class="pill-btn small later-day" data-ed="later-day" title="${t('editor.pickDay')}">${laterDayLabel(it.later)}</button>
              </div></div>
            <label class="field prop only-doing"><span>${t('editor.whereIAm')}</span>
              <input name="progress" value="${esc(it.progress)}" placeholder="${t('editor.whereHint')}"></label>
            <div class="field prop"><span>${t('editor.file')}</span><div id="ed-file"></div></div>
            <label class="field prop"><span>${t('editor.tags')}</span>
              <input name="tags" value="${esc(it.tags.join(', '))}" placeholder="${t('editor.tagsHint')}" spellcheck="false"></label>
          </div>
          <div class="reading-box" id="ed-reading"></div>
          <div class="field prop only-done"><span>${t('editor.rating')}</span>
            <div class="rate" id="rate">${[1, 2, 3, 4, 5].map((n) => `<button type="button" data-rate="${n}" title="${t('editor.stars', { n })}">${icon('star')}</button>`).join('')}</div></div>
          <label class="field only-done"><span>${t('editor.takeaway')}</span>
            <input name="takeaway" value="${esc(it.takeaway)}" placeholder="${t('editor.takeawayHint')}"></label>
        </div>
        <aside class="ed-side"><div id="ed-preview"></div><div class="ed-look" id="ed-look"></div></aside>
      </div>
      <footer class="sheet-foot">
        ${editor.isNew ? '' : `<button type="button" class="pill-btn flat danger" data-ed="delete">${icon('trash')}${t('common.delete')}</button>`}
        <span class="spacer"></span>
        <button type="button" class="pill-btn" data-ed="close">${t('common.cancel')}</button>
        <button type="submit" class="pill-btn accent">${t('common.save')}<kbd>Ctrl+Enter</kbd></button>
      </footer>
    </form>`;
}

function bindEditor(dlg) {
  const form = $('#editor-form', dlg);

  form.addEventListener('input', (event) => {
    const { name, value } = event.target;
    if (!name) return;
    editor.item[name] = value;
    editor.touched.add(name);
    event.target.classList.remove('invalid');
    if (name === 'later') {
      markSeg('later', value);
      drawLaterDay();
    }
    if (name === 'total') followTotal();
    if (name === 'at' || name === 'total' || name === 'url') drawLinkNote();
    if (name === 'title' && editor.isNew && isBareLink(value)) {
      // Add opens with a copied link already in Link and the cursor in Title, so
      // Ctrl+V pastes the link here a second time. A link isn't a title: move it
      // to Link if that's empty and let the page's own title fill in.
      const link = normaliseUrl(value.trim());
      editor.touched.delete('title');
      editor.item.title = editor.pageTitle && editor.pageTitleFor === link ? editor.pageTitle : '';
      event.target.value = editor.item.title;
      if (!editor.item.url.trim()) {
        editor.item.url = link;
        $('[name=url]', form).value = link;
        loadPreview(link);
      }
    }
    if (name === 'title' && editor.isNew) {
      useTitleGuess();
      clearTimeout(editor.coverTimer);
      editor.coverTimer = setTimeout(() => autoCover({ typed: true }), 1000);
    }
    if (name === 'url') {
      clearTimeout(editor.timer);
      editor.timer = setTimeout(() => loadPreview(value), 500);
    }
    updateEditorPreview();
  });

  // The marked chapter number behind the Link box scrolls with the box.
  const followScroll = () => { const m = $('#ed-link-mirror', form); if (m) m.scrollLeft = $('[name=url]', form).scrollLeft; };
  for (const type of ['scroll', 'keyup', 'click', 'select', 'focus']) $('[name=url]', form).addEventListener(type, followScroll);

  $('[name=url]', form).addEventListener('blur', (event) => {
    const fixed = normaliseUrl(event.target.value);
    if (fixed !== event.target.value) {
      event.target.value = fixed;
      editor.item.url = fixed;
    }
  });

  form.addEventListener('click', async (event) => {
    const segButton = event.target.closest('.seg[data-field] button:not([data-ed])');
    if (segButton) {
      const field = segButton.parentElement.dataset.field;
      setDraftField(field, segButton.dataset.value);
      editor.touched.add(field);
      return;
    }
    const star = event.target.closest('[data-rate]');
    if (star) {
      const n = Number(star.dataset.rate);
      editor.item.rating = editor.item.rating === n ? 0 : n;
      updateEditorPreview();
      return;
    }
    const action = event.target.closest('[data-ed]')?.dataset.ed;
    if (action === 'close') dlg.close();
    if (action === 'delete') deleteFromEditor();
    if (action === 'open-link') shelf.openLink(normaliseUrl(editor.item.url));
    if (action === 'open-file') shelf.openFile(editor.item.file);
    if (action === 'remove-file') detachFromDraft();
    if (action === 'attach') {
      const info = await shelf.pickFile();
      if (info) attachToDraft(info);
    }
    if (action === 'pick-image' || action === 'paste-image') {
      const info = await (action === 'pick-image' ? shelf.pickImage() : shelf.pasteImage());
      if (info) setPicture(fileUrl(info.file));
      else if (action === 'paste-image') {
        toast(t('editor.noPicClip'));
        openTip('ed', true); // nothing copied: the cover tip shows how
      }
    }
    if (action === 'reset-image') setPicture('');
    if (action === 'trim-image') trimPicture();
    if (action === 'new-cat') askNewCategory(event.target.closest('[data-ed]'));
    if (action === 'size') setSizePreset(event.target.closest('[data-size]').dataset.size);
    if (action === 'color-auto') {
      editor.item.color = '';
      drawLookField();
    }
    if (action === 'find-cover') findCover();
    if (action === 'tip-how') openTip('ed');
    if (action === 'link-chapter') useLinkChapter();
    if (action === 'later-day') {
      const button = event.target.closest('[data-ed]');
      openDayPicker(button, {
        current: editor.item.later,
        from: dayKey(new Date()),
        onPick: (day) => {
          setDraftField('later', day);
          editor.touched.add('later');
          button.focus();
        },
      });
    }
    const pick = event.target.closest('[data-pick]');
    if (pick) useCover(editor.covers[Number(pick.dataset.pick)]);
  });

  form.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      saveEditor();
    }
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    saveEditor();
  });
}

// --- Files --------------------------------------------------------------------
function attachToDraft({ file, fileName }) {
  const it = editor.item;
  if (it.image.startsWith('shelf-file:') || (!it.image && isImageFile(file))) it.image = isImageFile(file) ? fileUrl(file) : '';
  Object.assign(it, { file, fileName });
  if (!it.title.trim()) {
    it.title = fileName.replace(/\.[^.]+$/, '');
    $('[name=title]').value = it.title;
  }
  drawFileField();
  updateEditorPreview();
}

function detachFromDraft() {
  const it = editor.item;
  if (it.image.startsWith('shelf-file:')) it.image = '';
  Object.assign(it, { file: '', fileName: '' });
  drawFileField();
  updateEditorPreview();
}

function drawFileField() {
  const it = editor.item;
  $('#ed-file').innerHTML = it.file
    ? `<div class="file-chip">${icon(isImageFile(it.file) ? 'image' : 'pdf')}<span>${esc(it.fileName || it.file)}</span>
        <button type="button" class="pill-btn small" data-ed="open-file">${t('editor.openFile')}</button>
        <button type="button" class="round-btn flat small" data-ed="remove-file" title="${t('editor.removeFile')}">${icon('x')}</button></div>`
    : `<button type="button" class="pill-btn" data-ed="attach">${icon('paperclip')}${t('editor.attach')}</button>`;
}

// The card's picture: one you chose or pasted, or '' for the category illustration.
function setPicture(src) {
  editor.autoGave = null; // a picture you chose: never taken back by the title search
  editor.item.image = src;
  updateEditorPreview();
  showCoverColor();
}

// A book's colour box shows the new cover's colour as soon as you pick it
// (unless you chose your own colour).
async function showCoverColor() {
  const it = editor.item;
  if (!it.kind || !it.image) return;
  const color = await shelf.coverColor(it.image);
  if (editor.item !== it || !color) return;
  it.spineColor = color;
  if (!it.color && $('#ed-color')) $('#ed-color').value = color;
}

// The category chips, with "+ New" at the end.
function categorySeg() {
  const it = editor.item;
  const chips = state.data.categories.filter((c) => state.showHidden || !c.hidden || c.id === it.category)
    .map((c) => `<button type="button" data-value="${esc(c.id)}" class="${it.category === c.id ? 'on' : ''}" style="${colorVar(c.color)}">${icon(c.icon)}${esc(c.name)}</button>`);
  return `<div class="seg wrap" data-field="category">${chips.join('')}
    <button type="button" class="seg-new" data-ed="new-cat" title="${t('shelf.newTip')}">${icon('plus')}${t('common.new')}</button></div>`;
}

// "+ New" turns into a name box; Enter (or clicking elsewhere) makes the
// category and picks it. Its icon and colour can be changed later in Edit
// categories. Save waits for it (editor.finishNewCategory): clicking Save
// straight after typing the name used to save the item in the old category.
function askNewCategory(button) {
  const box = document.createElement('input');
  box.className = 'new-cat-name';
  box.placeholder = t('common.categoryName');
  box.spellcheck = false;
  button.replaceWith(box);
  box.focus();
  let running = null; // Enter and the blur that follows must make it only once
  const done = (save) => running || (running = (async () => {
    const name = box.value.trim();
    box.onblur = null;
    if (save && name) {
      const id = `cat-${Date.now().toString(36)}`;
      const list = [...state.data.categories, { id, name, color: COLORS[state.data.categories.length % COLORS.length], icon: 'cube', home: true }];
      state.data.categories = await shelf.saveCategories(list);
      $('#ed-cats').innerHTML = categorySeg();
      setDraftField('category', id);
      editor.touched.add('category');
      toast(t('import.newCat', { name }));
    } else {
      $('#ed-cats').innerHTML = categorySeg();
    }
    if (editor.finishNewCategory === finish) editor.finishNewCategory = null;
  })());
  const finish = () => done(Boolean(box.value.trim()));
  editor.finishNewCategory = finish;
  box.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault(); // not the form's Save
      done(true);
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      done(false);
    }
  });
  box.onblur = finish;
}

// "Come back to it": the chips are the usual days; the button picks any other
// one and then shows it.
function laterDayLabel(day) {
  const chip = laterChoices().some(([, d]) => d === day);
  return `${icon('log')}<span>${day && !chip ? esc(shortDate(day)) : t('later.pick')}</span>`;
}

function drawLaterDay() {
  const button = $('#editor-form [data-ed="later-day"]');
  if (!button) return;
  const day = editor.item.later;
  button.innerHTML = laterDayLabel(day);
  button.classList.toggle('on', Boolean(day) && !laterChoices().some(([, d]) => d === day));
}

function setDraftField(field, value) {
  editor.item[field] = value;
  markSeg(field, value);
  if (field === 'later') {
    $('#editor-form [name=later]').value = value;
    drawLaterDay();
  }
  if (field === 'status') $('#editor-form').dataset.status = value;
  if (field === 'status' && value === 'done' && editor.item.kind && Number(editor.item.total)) editor.item.at = editor.item.total;
  if (field === 'kind') {
    if (value) editor.item.unit = value === 'book' ? 'page' : 'chapter'; // a book counts pages, a manga chapters
    if (!value) editor.item.unit = '';
    $('#editor-form').dataset.kind = value;
    // A new book became a manga (or back): the cover found for the other kind
    // goes, and the search runs again for this one.
    if (editor.isNew && editor.autoGave) dropAutoCover();
    if (editor.isNew) {
      editor.autoCoverFor = '';
      clearTimeout(editor.coverTimer);
      if (value) editor.coverTimer = setTimeout(() => autoCover({ typed: editor.touched.has('title') }), 300);
    }
  }
  if (field === 'kind' || field === 'category' || field === 'status') drawReadingField();
  updateEditorPreview();
}

// I'm at can't pass Out of, and that limit moves as you type Out of. A
// finished book is read to the end, so its place follows Out of too.
function followTotal() {
  const it = editor.item;
  const total = Number(it.total) || 0;
  const at = $('#editor-form [name=at]');
  if (!at) return;
  if (total) at.max = total;
  else at.removeAttribute('max');
  if (it.status === 'done' && total) {
    it.at = total;
    at.value = total;
  }
}

function markSeg(field, value) {
  const group = $(`#editor-form .seg[data-field="${field}"]`);
  for (const btn of group.children) btn.classList.toggle('on', btn.dataset.value === value);
}

// --- Books and manga ------------------------------------------------------------
// Shown in every category, like the phone: book or manga, what you count, where
// you are, and a cover search. (It used to show only in the built-in Read
// category, so a shelf without Read could never keep a place for a new link.)
function drawReadingField() {
  const it = editor.item;
  const box = $('#ed-reading');
  box.hidden = false;
  const choice = (field, value, label) =>
    `<button type="button" data-value="${value}" class="${(it[field] || '') === value ? 'on' : ''}">${label}</button>`;
  box.innerHTML = `
    <div class="field"><span>${t('editor.keepPlace')}</span>
      <div class="seg" data-field="kind">
        ${choice('kind', '', t('common.no'))}${choice('kind', 'book', `${icon('book')}${t('common.book')}`)}${choice('kind', 'manga', `${icon('manga')}${t('common.manga')}`)}
      </div>
    </div>
    ${it.kind ? `
      <div class="field"><span>${t('editor.counting')}</span>
        <div class="seg" data-field="unit">
          ${choice('unit', 'page', t('unitTitle.page'))}${choice('unit', 'chapter', t('unitTitle.chapter'))}${choice('unit', 'volume', t('unitTitle.volume'))}
        </div>
      </div>
      <div class="field-pair">
        <label class="field"><span>${t('editor.at')}</span><input name="at" type="number" min="0" ${Number(it.total) ? `max="${Number(it.total)}"` : ''} step="any" value="${it.at || ''}" placeholder="0"></label>
        <label class="field"><span>${t('editor.outOf')}</span><input name="total" type="number" min="0" step="any" value="${it.total || ''}" placeholder="${t('editor.notSure')}"></label>
      </div>
      <div class="field-pair">
        <label class="field"><span>${t('editor.author')}</span><input name="author" value="${esc(it.author || '')}" placeholder="${t('editor.authorHint')}"></label>
        ${it.status === 'done' ? `<label class="field"><span>${t('editor.finishedIn')}</span>
          <select name="doneYear">${finishedYearOptions(it.doneYear || 0)}</select></label>` : ''}
      </div>
` : ''}`;
  drawLookField();
  drawLinkNote();
}

// The right column under the preview, for a book or manga: Cover (search),
// Size on your shelf, Colour. Saved with the rest when you press Save.
function drawLookField() {
  const it = editor.item;
  const box = $('#ed-look');
  if (!box) return;
  box.hidden = !it.kind;
  if (!it.kind) return;
  box.innerHTML = `<h3 class="ed-look-title">${t('book.look')}</h3>${lookFields(it, 'ed', editor.covers || [])}<small class="ed-status" id="ed-size-status"></small>`;
  $('#ed-cover-q').addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      findCover();
    }
  });
  $('#ed-size').addEventListener('input', (event) => {
    const text = event.target.value.trim();
    const size = parseSize(text);
    if (size || !text) it.size = size;
    showSize(text && !size ? t('size.badYet') : '');
  });
  $('#ed-color').addEventListener('input', (event) => { it.color = event.target.value; });
  $('#ed-color').addEventListener('change', () => drawLookField()); // shows Automatic
  showSize();
}

// A preset keeps a thickness you gave; with none, the Library guesses it from the pages.
function setSizePreset(key) {
  const it = editor.item;
  const preset = SIZES[key];
  it.size = { h: preset.h, w: preset.w, d: (it.size && it.size.d) || 0 };
  $('#ed-size').value = sizeText(it.size);
  showSize();
}

// Marks the matching preset and says what the Library will use.
function showSize(problem = '') {
  const it = editor.item;
  for (const btn of document.querySelectorAll('#ed-look [data-size]')) btn.classList.toggle('on', samePreset(it.size, SIZES[btn.dataset.size]));
  const status = $('#ed-size-status');
  if (!status) return;
  const guessed = it.size && !it.size.d ? (it.unit === 'page' && it.total ? t('size.thicknessPages', { cm: estimateDepth(it), pages: it.total }) : t('size.thickness', { cm: estimateDepth(it) })) : '';
  status.textContent = problem || (it.size ? guessed : it.kind === 'manga' ? t('size.standsManga') : t('size.standsPaperback'));
  status.className = `ed-status ${problem ? 'warn' : ''}`;
}

// 0 = the day you marked it done; a year; -1 = earlier (finished before Shelf).
function finishedYearOptions(selected) {
  const now = new Date().getFullYear();
  const options = [[0, t('editor.whenDone')], ...Array.from({ length: 16 }, (_, i) => [now - i, String(now - i)]), [-1, t('editor.earlier')]];
  return options.map(([value, label]) => `<option value="${value}" ${Number(selected) === value ? 'selected' : ''}>${label}</option>`).join('');
}

// One search, shown once: AniList and Open Library for manga, Open Library for
// books with the same book's other editions (src/covers.js). Showing a quick set
// first made the row jump when the editions arrived in the middle.
async function findCover() {
  const it = editor.item;
  const query = ($('#ed-cover-q')?.value || it.title).trim();
  const results = $('#ed-cover-results');
  if (!results) return;
  if (!query) return $('#ed-cover-q').focus();
  const seq = (editor.coverSeq = (editor.coverSeq || 0) + 1);
  results.innerHTML = `<p class="ed-status">${t('cover.looking', { query: esc(query) })}</p>`;
  const show = (list) => {
    if (seq !== editor.coverSeq || !$('#ed-cover-results')) return;
    editor.covers = list;
    results.innerHTML = list.length ? coverPicks(list, 'ed') : `<p class="ed-status warn">${t('cover.noneEditor')}</p>`;
    tipFound('ed', list.length > 0);
  };
  show(await shelf.searchCovers(query, it.kind));
}

// Takes a search result: its cover (shown right away, then saved locally) and
// its length if you haven't given one.
// auto: picked by autoCover, not by you; then the length is only filled in when
// you aren't typing it (a number arriving under your cursor would join yours).
async function useCover(result, { auto = false } = {}) {
  const it = editor.item;
  // You picked this one: what the automatic pick filled in makes way for it.
  if (!auto && editor.autoGave) forgetAutoGave();
  const typing = auto && (editor.touched.has('total') || editor.touched.has('at') || ['total', 'at'].includes(document.activeElement?.name));
  it.image = result.thumb || result.image;
  if (!it.author && result.author) it.author = result.author;
  if (typeof result.ongoing === 'boolean') it.ongoing = result.ongoing;
  // A total below your place is a series still running (or the wrong match): it must never move you back.
  if (!typing && !Number(it.total) && result.total && !(Number(it.at) > result.total)) {
    if (result.unit) it.unit = result.unit;
    it.total = result.total;
  }
  if (Number(it.total) && Number(it.at) > Number(it.total)) it.at = it.total;
  const hadFocus = $('#editor').contains(document.activeElement);
  drawReadingField(); // also redraws Cover, size and colour
  updateEditorPreview();
  // The cover you clicked was redrawn away: the cursor goes back to the cover
  // search box, so Ctrl+Enter still saves.
  if (hadFocus && !$('#editor').contains(document.activeElement)) $('#ed-cover-q')?.focus();
  const picked = it.image;
  const kept = await keepCover(result.image);
  if (editor.item === it && it.image === picked) {
    it.image = kept;
    updateEditorPreview();
    showCoverColor();
  }
}

function updateEditorPreview() {
  const box = $('#ed-preview');
  if (!box) return;
  const it = editor.item;
  const site = it.siteName || hostOf(normaliseUrl(it.url));
  box.innerHTML = `
    ${tile({ ...it, id: it.id || 'draft', title: it.title || site, tags: [] }, 'preview')}
    <div class="picture-tools">
      <button type="button" class="pill-btn small" data-ed="pick-image" title="${t('editor.pickImageTip')}">${icon('image')}${t('editor.changePicture')}</button>
      <button type="button" class="pill-btn small" data-ed="paste-image" title="${t('editor.pasteTip')}">${icon('clipboard')}${t('book.pastePicture')}</button>
      ${it.image ? `<button type="button" class="pill-btn small flat" data-ed="reset-image" title="${t('editor.resetTip')}">${icon('undo')}${t('editor.noPicture')}</button>` : ''}
      ${it.kind && it.image ? `<button type="button" class="pill-btn small flat" data-ed="trim-image" title="${t('editor.trimTip')}">${icon('crop')}${t('editor.trim')}</button>` : ''}
      ${it.url ? `<button type="button" class="pill-btn small flat" data-ed="open-link">${icon('external')}${t('editor.openLink')}</button>` : ''}
    </div>`;
  for (const btn of document.querySelectorAll('#rate button')) {
    btn.classList.toggle('on', Number(btn.dataset.rate) <= it.rating);
  }
}

// Cuts a plain white border off the cover (cover-tools.js), as a new file.
// quiet: after a paste, say something only if it trimmed.
// Never automatic: a cover whose design has a light edge would lose part of
// itself. Undo puts the picture back as it was.
async function trimPicture() {
  const it = editor.item;
  const before = it.image;
  const saved = await shelf.trimCover(before);
  if (editor.item !== it) return;
  if (!saved) return toast(t('editor.noBorder'));
  setPicture(fileUrl(saved.file));
  toast(t('editor.trimmed'), { label: t('common.undo'), run: () => { if (editor.item === it) setPicture(before); } });
}

function normaliseUrl(text) {
  const value = String(text || '').trim();
  if (!value || /^https?:\/\//i.test(value)) return value;
  if (/^[\w-]+(\.[\w-]+)+(:\d+)?([/?#]\S*)?$/.test(value)) return `https://${value}`;
  return value;
}

// True for text that is only a web address, like a link pasted into Title.
function isBareLink(text) {
  const value = String(text || '').trim();
  return /^(https?:\/\/|www\.)\S+$/i.test(value);
}

// "Looking..." stands beside the word Link, so nothing under the box jumps.
function setLooking(text) {
  const el = $('#ed-looking');
  if (el) el.textContent = text;
}

function setEditorStatus(text, kind = '') {
  const el = $('#ed-status');
  if (!el) return;
  el.textContent = text;
  el.className = `ed-status ${kind}`;
}

async function loadPreview(raw) {
  const url = normaliseUrl(raw);
  const seq = ++editor.seq;
  // The old link's picture must not stay on a new link (an attached screenshot stays).
  const keepImage = editor.item.image.startsWith('shelf-file:') ? editor.item.image : '';
  Object.assign(editor.item, { image: keepImage, icon: '', siteName: '', description: '' });
  updateEditorPreview();
  if (!/^https?:\/\/[^\s/]+\.[^\s]+/i.test(url)) {
    setEditorStatus(url ? t('editor.notLinkYet') : '');
    return;
  }

  const twin = state.data.items.find((item) => item.id !== editor.item.id && (item.url === url || sameSeriesLink(item, url)));
  if (twin) setEditorStatus(t('editor.already', { title: twin.title }), 'warn');
  else setEditorStatus('');
  setLooking(t('editor.looking'));
  guessFromUrl(url);
  readLinkChapter(url);

  const preview = await shelf.fetchPreview(url);
  if (seq !== editor.seq || !$('#editor').open) return;
  setLooking('');
  if (!preview) {
    if (!twin) setEditorStatus(t('editor.unreachable'), 'warn');
    return;
  }
  Object.assign(editor.item, { image: keepImage || preview.image, icon: preview.icon, siteName: preview.siteName, description: preview.description });
  editor.pageTitle = preview.title || preview.siteName;
  editor.pageTitleFor = url;
  const title = $('[name=title]');
  if (!editor.touched.has('title') || !editor.item.title.trim() || isBareLink(editor.item.title)) {
    editor.item.title = preview.title || preview.siteName;
    title.value = editor.item.title;
  }
  if (editor.isNew && editor.item.kind && !editor.touched.has('title')) {
    editor.item.title = seriesName(editor.item.title);
    title.value = editor.item.title;
  }
  if (preview.description) $('[name=note]').placeholder = preview.description;
  const guessed = useTitleGuess();
  if (!twin) {
    // Only what you have to know stands under the link: when it worked, the title and picture show it.
    setEditorStatus(preview.title ? (guessed ? t('editor.putIn', { category: guessed.name }) : '') : t('editor.noTitle'));
  }
  updateEditorPreview();
  autoCover();
}

// --- Manga and book links ----------------------------------------------------------
// The chapter a reading link points at: the number after "chapter" / "chap" /
// "ch" in its path ("haikyuu-chapter-293", "/ch/12.5", "?chapter=4"). 0 when the
// link doesn't say: a bare number could be a series id or a year, so it's
// never guessed, and a code like "/chapter/32a51b2c" or "/chapter/12345678-9d1e"
// (MangaDex) isn't a chapter: at most 5 digits, not glued to letters.
function chapterInLink(url) {
  let u;
  try {
    u = new URL(normaliseUrl(url));
  } catch {
    return 0;
  }
  let tail = u.pathname + u.search + u.hash;
  try { tail = decodeURIComponent(tail); } catch { /* keep it as it is */ }
  const found = [...tail.toLowerCase().matchAll(/(?:^|[^a-z])(?:chapter|chap|ch)[\s._\-/=]*(\d{1,5}(?:\.\d+)?)(?![a-z\d])/g)];
  return found.length ? Number(found[found.length - 1][1]) : 0;
}

// A link that is clearly a manga chapter or a manga site.
function looksLikeManga(url) {
  return chapterInLink(url) > 0 || /manga|manhwa|manhua|comic|webtoon|scans/i.test(normaliseUrl(url));
}

// A new item from a manga link becomes a manga (unless you chose otherwise or
// added it inside another category), and its place is the link's chapter.
// Never changes a place you typed or one that is already saved.
function readLinkChapter(url) {
  const it = editor.item;
  const chosenElsewhere = editor.touched.has('category') && it.category !== 'read';
  if (editor.isNew && !it.kind && !editor.touched.has('kind') && !chosenElsewhere && looksLikeManga(url)) {
    if (!editor.touched.has('category') && state.data.categories.some((c) => c.id === 'read')) setDraftField('category', 'read');
    if (!editor.touched.has('time')) setDraftField('time', 'long');
    setDraftField('kind', 'manga');
  }
  // "Add a book" opens as a Book counting pages. A link with a chapter number in
  // it is a manga chapter: it becomes a Manga counting chapters, unless you
  // picked Book or Pages yourself or typed a place already.
  if (editor.isNew && it.kind === 'book' && !editor.touched.has('kind') && !editor.touched.has('unit')
    && !editor.touched.has('at') && !(Number(it.at) > 0) && chapterInLink(url) > 0) {
    setDraftField('kind', 'manga');
  }
  const chapter = chapterInLink(url);
  // The place came from the link you had pasted before (not typed): a corrected
  // link takes it back, and gives its own chapter if it has one.
  if (editor.linkChapter && Number(it.at) === editor.linkChapter && !editor.touched.has('at')) {
    it.at = 0;
    const box = $('#editor-form [name=at]');
    if (box) box.value = '';
  }
  editor.linkChapter = 0;
  if (editor.isNew && it.kind && it.unit === 'chapter' && chapter && !editor.touched.has('at') && !(Number(it.at) > 0)
    && !(Number(it.total) && chapter > Number(it.total))) {
    it.at = chapter;
    editor.linkChapter = chapter;
    const at = $('#editor-form [name=at]');
    if (at) at.value = chapter;
  }
  drawLinkNote();
}

// "Haikyuu!! Chapter 293 - Read Online" -> "Haikyuu!!": a page title without the
// chapter and the site's words, for the title and the cover search.
function seriesName(title) {
  return ShelfRules.seriesName(title);
}

// The line under I'm at / Out of: the chapter found in the link, a button to use
// it (a manga saved before this existed: link at ch 293, place still 0), or a
// tip when the link has no chapter, so it can't keep your place.
function drawLinkNote() {
  const box = $('#ed-link-note');
  if (!box) return;
  const it = editor.item;
  const chapter = it.kind && it.unit === 'chapter' ? chapterInLink(it.url) : 0;
  drawLinkMark(chapter && Number(it.at) === chapter);
  let html = '';
  if (chapter && Number(it.at) === chapter) {
    html = `<span class="ok">${icon('check')}${t('editor.linkChapterFound', { n: chapter })}</span>`;
  } else if (chapter && !(Number(it.at) > 0) && !(Number(it.total) && chapter > Number(it.total))) {
    html = `<button type="button" class="pill-btn small" data-ed="link-chapter">${icon('manga')}${t('editor.linkChapterUse', { n: chapter })}</button>`;
  } else if (it.kind === 'manga' && /^https?:\/\//i.test(normaliseUrl(it.url)) && !chapter && !linkFollows({ url: normaliseUrl(it.url), at: Number(it.at) })) {
    html = `<span>${icon('info')}${t('editor.linkNoChapter')}</span>`;
  }
  box.innerHTML = html;
  box.hidden = !html;
}

// The chapter number inside the Link box, coloured (M1): a copy of the link
// lies behind the box (its letters see-through), with the number marked, and
// it scrolls with the box. Only the number Shelfish moves as you read.
function drawLinkMark(on) {
  const mirror = $('#ed-link-mirror');
  const input = $('#editor-form [name=url]');
  if (!mirror || !input) return;
  const where = on ? chapterSpot(input.value) : null;
  if (!where) { mirror.textContent = ''; return; }
  const v = input.value;
  mirror.innerHTML = `${esc(v.slice(0, where[0]))}<mark>${esc(v.slice(where[0], where[1]))}</mark>${esc(v.slice(where[1]))}`;
  mirror.scrollLeft = input.scrollLeft;
}

// Where chapterInLink's number sits in the link as typed: [start, end], or null
// (never in the host: "w76.onepiece..." is not chapter 76).
function chapterSpot(url) {
  const text = String(url || '');
  const scheme = text.match(/^\s*(?:https?:\/\/)?/i)[0].length;
  const slash = text.indexOf('/', scheme);
  const from = slash < 0 ? text.length : slash;
  const found = [...text.toLowerCase().matchAll(/(?:^|[^a-z])(?:chapter|chap|ch)[\s._\-/=]*(\d{1,5}(?:\.\d+)?)(?![a-z\d])/g)]
    .filter((m) => m.index >= from - 1);
  if (!found.length) return null;
  const m = found[found.length - 1];
  const end = m.index + m[0].length;
  return [end - m[1].length, end];
}

function useLinkChapter() {
  const chapter = chapterInLink(editor.item.url);
  if (!chapter) return;
  editor.item.at = chapter;
  editor.touched.add('at');
  editor.linkChapter = chapter;
  const at = $('#editor-form [name=at]');
  if (at) at.value = chapter;
  drawLinkNote();
  updateEditorPreview();
  // The button is gone now: the cursor goes to I'm at, so Ctrl+Enter still saves.
  if (at) at.focus();
}

// A new book or manga from a link whose page has no picture: search its cover
// by itself and use the best match (the other matches stay below to choose from). Never replaces a
// picture you chose or one the page had.
// A new book or manga gets its cover by itself: after a link's page title,
// and (typed: true) about a second after you stop typing its title. A typed
// title only takes a book that really has that title (rules.js titleFits),
// never over a picture or numbers you gave. If you then change the title so
// the cover no longer fits, the cover and what it brought go again.
async function autoCover({ typed = false } = {}) {
  const it = editor.item;
  const title = it.title.trim();
  const kind = it.kind;
  if (!editor.isNew || !it.kind || !title || editor.autoCoverFor === it.title) return;
  if (typed && title.length < 2) return;
  const gave = editor.autoGave;
  if (typed && gave && it.image && !ShelfRules.titleFits(title, gave.result)) takeBackCover();
  if (it.image) return;
  editor.autoCoverFor = it.title;
  const box = $('#ed-cover-q');
  if (box && document.activeElement !== box) box.value = seriesName(it.title);
  await findCover();
  // Anything changed while it searched (the title, Book/Manga, a picture you gave): not used.
  if (editor.item !== it || it.image || editor.autoCoverFor !== it.title || it.kind !== kind || !editor.covers.length) return;
  const best = typed ? ShelfRules.bestForTitle(title, editor.covers) : editor.covers[0];
  if (!best) return;
  const had = { author: it.author, total: Number(it.total) || 0 };
  const taking = useCover(best, { auto: true });
  editor.autoGave = { result: best, author: it.author !== had.author ? it.author : '', total: (Number(it.total) || 0) !== had.total ? Number(it.total) : 0 };
  await taking;
}

// The author and length the automatic cover filled in go (only if they're
// still the ones it gave, never ones you typed).
function forgetAutoGave() {
  const it = editor.item;
  const gave = editor.autoGave;
  editor.autoGave = null;
  if (gave.author && it.author === gave.author) it.author = '';
  if (gave.total && Number(it.total) === gave.total && !editor.touched.has('total')) it.total = 0;
  delete it.ongoing;
}

// The automatic cover goes, with what it filled in.
function takeBackCover() {
  forgetAutoGave();
  editor.item.image = '';
  drawReadingField();
  updateEditorPreview();
}
// The same, after Book/Manga changed (the caller redraws).
function dropAutoCover() {
  forgetAutoGave();
  editor.item.image = '';
}

function guessFromUrl(url) {
  const match = GUESSES.find(([pattern, category]) => pattern.test(url) && state.data.categories.some((c) => c.id === category));
  if (!match) return;
  if (!editor.touched.has('category')) setDraftField('category', match[1]);
  if (!editor.touched.has('time')) setDraftField('time', match[2]);
}

async function saveEditor() {
  // A category name still being typed is made first. If that fails, the item
  // is still saved (in the category it had): saving must never depend on it.
  if (editor.finishNewCategory) await editor.finishNewCategory().catch(() => toast(t('editor.catFailed')));
  const it = editor.item;
  it.url = normaliseUrl(it.url);
  if (it.url && !/^https?:\/\//i.test(it.url)) {
    setEditorStatus(t('editor.badLink'), 'warn');
    $('[name=url]').classList.add('invalid');
    return $('[name=url]').focus();
  }
  if (!it.title.trim()) it.title = it.siteName || hostOf(it.url) || it.fileName.replace(/\.[^.]+$/, '');
  if (!it.title.trim()) {
    $('[name=title]').classList.add('invalid');
    return $('[name=title]').focus();
  }
  it.inbox = false; // you've looked at it now
  // A cover search started before Edit opened (Paste your list) may have saved
  // a cover, author or length meanwhile: a field you didn't change in Edit
  // keeps what arrived, instead of the empty value Edit opened with.
  const now = !editor.isNew && findItem(it.id);
  if (now && editor.start) {
    for (const key of ['image', 'author', 'total', 'unit', 'at', 'ongoing']) {
      if (it[key] === editor.start[key] && now[key] !== editor.start[key]) it[key] = now[key];
    }
  }
  const saved = await shelf.saveItem(it);
  upsertItem(saved);
  if (saved.status === 'done') await syncLog();
  $('#editor').close();
  if (editor.isNew) {
    toast(t('editor.added'));
    if (state.view === 'home' && !findItem(state.current) && onHome(saved)) setCurrent(saved);
  } else {
    toast(t('common.saved'));
  }
  refresh();
}

async function deleteFromEditor() {
  const item = findItem(editor.item.id);
  if (!item) return;
  $('#editor').close();
  await trashItems([item.id], t('editor.trashed', { title: item.title || hostOf(item.url) }));
}

// --- Categories dialog -----------------------------------------------------
let categoryDraft = [];

// startNew: opens with an empty new category ready to type its name.
function openCategories(startNew = false) {
  categoryDraft = structuredClone(state.data.categories);
  if (startNew) categoryDraft.push({ id: `cat-${Date.now().toString(36)}`, name: '', color: COLORS[categoryDraft.length % COLORS.length], icon: 'cube', home: true });
  const dlg = $('#categories');
  dlg.innerHTML = `
    <form class="sheet cats" id="cats-form">
      <header class="sheet-head">
        <h2>${t('cats.title')}</h2>
        <button type="button" class="round-btn flat" data-cat-ed="close" title="${t('common.closeEsc')}">${icon('x')}</button>
      </header>
      <div class="sheet-body">
        <ul class="cat-rows" id="cat-rows"></ul>
        <button type="button" class="pill-btn add-cat" data-cat-ed="add">${icon('plus')}${t('cats.new')}</button>
      </div>
      <footer class="sheet-foot">
        <span class="spacer"></span>
        <button type="button" class="pill-btn" data-cat-ed="close">${t('common.cancel')}</button>
        <button type="submit" class="pill-btn accent">${t('common.save')}</button>
      </footer>
    </form>`;
  drawCategoryRows();
  const form = $('#cats-form');

  form.addEventListener('input', (event) => {
    const row = event.target.closest('[data-i]');
    if (!row) return;
    if (event.target.type === 'color') {
      // Any colour from the picker; the row and its swatches follow as you drag.
      categoryDraft[row.dataset.i].color = event.target.value;
      row.style.cssText = colorVar(event.target.value);
      for (const s of row.querySelectorAll('.swatch')) s.classList.remove('on');
      event.target.closest('.swatch-custom').classList.add('on');
    } else categoryDraft[row.dataset.i].name = event.target.value;
  });

  form.addEventListener('click', (event) => {
    const btn = event.target.closest('button');
    if (!btn) return;
    const row = btn.closest('[data-i]');
    const cat = row && categoryDraft[row.dataset.i];
    if (btn.dataset.color) cat.color = btn.dataset.color;
    else if (btn.dataset.catEd === 'hidden') cat.hidden = !cat.hidden;
    else if (btn.dataset.icon) cat.icon = btn.dataset.icon;
    else if (btn.dataset.catEd === 'icons') return openIconPicker(btn, Number(row.dataset.i));
    else if (btn.dataset.catEd === 'home') cat.home = cat.home === false;
    else if (btn.dataset.catEd === 'remove') categoryDraft.splice(row.dataset.i, 1);
    else if (btn.dataset.catEd === 'add') {
      categoryDraft.push({ id: `cat-${Date.now().toString(36)}`, name: '', color: COLORS[categoryDraft.length % COLORS.length], icon: 'globe', home: true });
    } else if (btn.dataset.catEd === 'close') return dlg.close();
    else return;
    drawCategoryRows();
    if (btn.dataset.catEd === 'add') $('#cat-rows li:last-child input').focus();
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    // A category without a name would be dropped on save (and an existing
    // one's items would lose their category), so ask for the name instead.
    const nameless = categoryDraft.findIndex((c) => !String(c.name || '').trim());
    if (nameless >= 0) {
      const input = $(`#cat-rows li[data-i="${nameless}"] input:not([type=color])`); // text-ok: a selector
      input.classList.add('invalid');
      input.addEventListener('input', () => input.classList.remove('invalid'), { once: true });
      input.scrollIntoView({ block: 'center' });
      input.focus();
      return toast(t('cats.nameAll'));
    }
    state.data.categories = await shelf.saveCategories(categoryDraft);
    dlg.close();
    toast(t('cats.saved'));
    render();
  });
  dlg.showModal();
  if (startNew) {
    const input = $('#cat-rows li:last-child input');
    input.scrollIntoView({ block: 'center' });
    input.focus();
  }
}

// --- More icons (3.4.0): search ~800 Phosphor icons by name and words, or
// browse them by group. All (the first view) shows every icon under its
// group's heading; your 29 usual ones come first as Popular.
// i18n: icons.groups.all icons.groups.popular icons.groups.hobbies icons.groups.nature icons.groups.travel icons.groups.health icons.groups.people icons.groups.study icons.groups.money icons.groups.things
const ICON_GROUPS = ['all', 'popular', 'hobbies', 'nature', 'travel', 'health', 'people', 'study', 'money', 'things'];

function iconName(key) {
  if (CATEGORY_ICONS.includes(key)) return t(`icons.${key}`);
  return String(key).replace(/^ph-/, '').replace(/-/g, ' ');
}

// [key, words] the search looks through: Popular by their names, then the rest.
function iconChoices(group, query) {
  const popular = CATEGORY_ICONS.map((key) => [key, `${t(`icons.${key}`)} ${key}`, 'popular']);
  const all = [...popular, ...MORE_ICONS];
  const words = String(query || '').toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (words.length) {
    const seen = new Set();
    return all.filter(([key, text]) => {
      const hay = String(text).toLowerCase().split(/\s+/);
      const hit = words.every((w) => hay.some((h) => h.startsWith(w)));
      if (!hit || seen.has(ICONS[key])) return false;
      seen.add(ICONS[key]);
      return true;
    });
  }
  if (group === 'all') { // every icon once, in group order
    const seen = new Set();
    return ICON_GROUPS.slice(1).flatMap((g) => all.filter(([key, , ig]) => ig === g && !seen.has(key) && seen.add(key)));
  }
  return all.filter(([, , g]) => g === group);
}

function openIconPicker(button, index) {
  closeIconPicker();
  const dlg = button.closest('dialog');
  const panel = document.createElement('div');
  panel.className = 'icon-picker';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', t('icons.more'));
  panel.dataset.i = index;
  panel.dataset.group = 'all';
  panel.innerHTML = `
    <label class="ip-search">${icon('search')}<input type="text" spellcheck="false" placeholder="${esc(t('icons.search', { count: iconChoices('all').length }))}"></label>
    <div class="ip-chips">${ICON_GROUPS.map((g) => `<button type="button" class="chip ${g === 'all' ? 'on' : ''}" data-ip-group="${g}">${t(`icons.groups.${g}`)}${g === 'all' ? ` <span class="n">${iconChoices('all').length}</span>` : ''}</button>`).join('')}</div>
    <div class="ip-grid" role="listbox"></div>
    <div class="ip-count" aria-live="polite"></div>`;
  dlg.append(panel);
  const fill = () => {
    const query = $('input', panel).value;
    const list = iconChoices(panel.dataset.group, query);
    const current = categoryDraft[index] && categoryDraft[index].icon;
    const pickBtn = ([key]) => `<button type="button" class="icon-pick ${key === current ? 'on' : ''}" data-ip-icon="${esc(key)}" title="${esc(iconName(key))}">${icon(key)}</button>`;
    let last = '';
    $('.ip-grid', panel).innerHTML = !list.length ? `<p class="ip-empty">${t('icons.none')}</p>`
      : panel.dataset.group === 'all' && !query.trim()
        ? list.map((entry) => (entry[2] !== last ? `<h4 class="ip-head">${t(`icons.groups.${(last = entry[2])}`)}</h4>` : '') + pickBtn(entry)).join('')
        : list.map(pickBtn).join('');
    $('.ip-grid', panel).scrollTop = 0;
    $('.ip-count', panel).textContent = t('icons.count', { count: list.length });
    for (const chip of panel.querySelectorAll('[data-ip-group]')) chip.classList.toggle('on', !query.trim() && chip.dataset.ipGroup === panel.dataset.group);
  };
  fill();
  // Under the button, kept inside the window.
  const r = button.getBoundingClientRect();
  const w = panel.offsetWidth;
  const h = panel.offsetHeight;
  panel.style.left = `${Math.max(8, Math.min(r.left, innerWidth - w - 8))}px`;
  panel.style.top = `${r.bottom + 6 + h > innerHeight - 8 ? Math.max(8, r.top - h - 6) : r.bottom + 6}px`;
  $('input', panel).addEventListener('input', fill);
  panel.addEventListener('click', (event) => {
    const chip = event.target.closest('[data-ip-group]');
    if (chip) {
      panel.dataset.group = chip.dataset.ipGroup;
      $('input', panel).value = '';
      fill();
      return;
    }
    const pick = event.target.closest('[data-ip-icon]');
    if (!pick) return;
    if (categoryDraft[index]) categoryDraft[index].icon = pick.dataset.ipIcon;
    closeIconPicker();
    drawCategoryRows();
    document.querySelector(`#cat-rows li[data-i="${index}"] [data-cat-ed="icons"]`)?.focus(); // text-ok
  });
  panel.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation(); // Esc closes the picker, not the whole window
    closeIconPicker();
    button.focus();
  });
  setTimeout(() => document.addEventListener('mousedown', outsidePicker, true));
  $('input', panel).focus();
}

function outsidePicker(event) {
  if (!event.target.closest('.icon-picker') && !event.target.closest('.more-icons')) closeIconPicker();
}

function closeIconPicker() {
  document.removeEventListener('mousedown', outsidePicker, true);
  $('.icon-picker')?.remove();
}

// i18n: colors.teal colors.plum colors.amber colors.red colors.blue colors.olive colors.rose colors.slate
function drawCategoryRows() {
  $('#cat-rows').innerHTML = categoryDraft.map((cat, i) => {
    const used = state.data.items.filter((item) => item.category === cat.id).length;
    const home = cat.home !== false;
    return `
      <li data-i="${i}" style="${colorVar(cat.color)}">
        <div class="cat-line">
          <span class="cat-badge">${icon(cat.icon)}</span>
          <input value="${esc(cat.name)}" placeholder="${t('book.name')}" maxlength="40">
          <button type="button" class="pill-btn small ${home ? '' : 'flat'}" data-cat-ed="home" title="${home ? t('cats.onHomeTip') : t('cats.shelfOnlyTip')}">
            ${icon(home ? 'home' : 'shelf')}${home ? t('cats.onHome') : t('cats.shelfOnly')}</button>
          <button type="button" class="pill-btn small ${cat.hidden ? 'on-warn' : 'flat'}" data-cat-ed="hidden" title="${cat.hidden ? t('cats.hiddenTip') : t('cats.hideTip')}">
            ${icon(cat.hidden ? 'eye-slash' : 'eye')}${cat.hidden ? t('cats.hidden') : t('cats.visible')}</button>
          <span class="count-chip">${used}</span>
          <button type="button" class="round-btn flat small" data-cat-ed="remove" ${used ? `disabled title="${t('cats.removeFirst')}"` : `title="${t('cats.remove')}"`}>${icon('trash')}</button>
        </div>
        <div class="cat-pick">
          ${COLORS.map((c) => `<button type="button" class="swatch ${cat.color === c ? 'on' : ''}" style="--c: var(--${c})" data-color="${c}" title="${t(`colors.${c}`)}"></button>`).join('')}
          <label class="swatch swatch-custom ${COLORS.includes(cat.color) ? '' : 'on'}" title="${t('cats.anyColour')}" style="${COLORS.includes(cat.color) ? '' : colorVar(cat.color)}">
            ${icon('eyedropper')}<input type="color" value="${/^#[0-9a-f]{6}$/i.test(cat.color) ? cat.color : '#ff6436'}"></label>
          <span class="pick-sep"></span>
          ${CATEGORY_ICONS.map((name) => `<button type="button" class="icon-pick ${cat.icon === name ? 'on' : ''}" data-icon="${name}" title="${t(`icons.${name}`)}">${icon(name)}</button>`).join('')}
          ${CATEGORY_ICONS.includes(cat.icon) || !ICONS[cat.icon] ? '' : `<button type="button" class="icon-pick on" data-icon="${esc(cat.icon)}" title="${esc(iconName(cat.icon))}">${icon(cat.icon)}</button>`}
          <button type="button" class="pill-btn small flat more-icons" data-cat-ed="icons">${icon('search')}${t('icons.more')}</button>
        </div>
      </li>`;
  }).join('');
}
