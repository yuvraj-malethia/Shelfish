// Small shared helpers for the window: icons, escaping, dates, covers, cards,
// ribbons and toasts. Every screen builds HTML strings with these.
// ICONS comes from icons.js (generated from Phosphor by scripts/build-assets.js).
//
// The Bookmark look: calm grey surfaces, condensed caps for titles and
// numbers (.cond), one orange accent, and three book objects with one job each:
// the ribbon (your place), page flags (tabs and moments) and spines/face-out
// covers (finished books).

// 'Windows' or 'Linux', for the few words that name the system.
const OS_NAME = window.shelf.platform === 'linux' ? 'Linux' : 'Windows'; // text-ok: names of systems

// Their names (shown when you point at one) are in en.json "icons".
// i18n: icons.compass icons.headphones icons.book icons.tv icons.bulb icons.palette icons.pin icons.music icons.pen icons.code icons.heart icons.globe icons.flask icons.cube icons.guitar icons.piano icons.mic icons.film icons.brush icons.camera2 icons.game icons.chef icons.plant icons.run icons.barbell icons.puzzle icons.brain icons.atom icons.translate
const CATEGORY_ICONS = ['compass', 'headphones', 'book', 'tv', 'bulb', 'palette', 'pin', 'music', 'pen', 'code', 'heart', 'globe', 'flask',
  'cube', 'guitar', 'piano', 'mic', 'film', 'brush', 'camera2', 'game', 'chef', 'plant', 'run', 'barbell', 'puzzle', 'brain', 'atom', 'translate'];
// Ready-made category colours (the colour picker can also give any other).
const COLORS = ['teal', 'plum', 'amber', 'red', 'blue', 'olive', 'rose', 'slate'];

// owned = Not now: a book you have and aren't reading now (keeps your page if you started).
const STATUS_LABELS = { want: t('status.want'), doing: t('status.doing'), done: t('status.done'), ref: t('status.ref'), owned: t('status.owned') };
const STATUS_ICONS = { want: 'circle', doing: 'hourglass', done: 'check-circle', ref: 'bookmark', owned: 'shelf' };
const TIME_LABELS = { quick: t('time.quick'), medium: t('time.medium'), long: t('time.long') };
const TIME_SHORT = { quick: t('timeShort.quick'), medium: t('timeShort.medium'), long: t('timeShort.long') };
const UNIT_SHORT = { page: t('unitShort.page'), chapter: t('unitShort.chapter'), volume: t('unitShort.volume') };
const UNIT_WORDS = { page: t('units.page'), chapter: t('units.chapter'), volume: t('units.volume') };

function icon(name, cls = '') {
  return `<svg class="i ${cls}" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true">${ICONS[name] || ''}</svg>`;
}

// The ways to save something, for an empty shelf (Home and the Shelf).
function firstSteps() {
  return `
    <div class="first-steps">
      <span class="tag">${icon('link')}${t('first.copyLink')}</span>
      <span class="tag">${icon('paperclip')}${t('first.dropFile')}</span>
      ${state.data && state.data.settings.quickAddKey === false ? '' : `<span class="tag">${icon('keyboard')}${t('first.fromAnyApp', { keys: esc(shelf.quickAddKeys) })}</span>`}
    </div>`;
}

// A faded picture of what an empty screen will hold once it's used:
// 'book' (a cover with its ribbon), 'spines' (books on a shelf), 'pics'
// (saved pages), 'cards' (saved things). Drawn with CSS, no pictures.
function ghost(kind) {
  const inner = {
    book: '<i class="g-cover"><b></b></i>',
    spines: [54, 66, 46, 60, 72, 50, 64, 44].map((h) => `<i style="height:${h}px"></i>`).join(''),
    pics: '<i></i><i></i><i></i>',
    cards: '<i></i><i></i><i></i>',
  }[kind];
  return `<div class="ghost ghost-${kind}" aria-hidden="true">${inner}</div>`;
}

// A book page's glow colour: your own colour for the book, else the one worked
// out from its cover (cover-tools.js glowColor), made bright enough to glow (a
// little brighter on the dark theme). '' = no colour: the page glows orange.
function coverGlow(item) {
  const hex = item.color || item.glowColor || '';
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return '';
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return '';
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  if (s < 0.12) return '';
  const h = (max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60;
  const dark = matchMedia('(prefers-color-scheme: dark)').matches;
  const [minS, lo, hi] = dark ? [0.5, 0.5, 0.66] : [0.45, 0.38, 0.62];
  return `hsl(${Math.round(h)} ${Math.round(Math.max(s, minS) * 100)}% ${Math.round(Math.min(hi, Math.max(lo, l)) * 100)}%)`;
}

function esc(text) {
  return String(text ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

function $(selector, root = document) {
  return root.querySelector(selector);
}

// --- Dates -----------------------------------------------------------------
const DAY = 86_400_000;

// Later: something put off until a day ('YYYY-MM-DD'). Before it, it's parked
// (Home leaves it alone); from that day on it's due (Home deals it first).
// (The rules themselves are in rules.js, shared with the phone.)
function isParked(item) {
  return ShelfRules.isParked(item);
}

function isDue(item) {
  return ShelfRules.isDue(item);
}

// The quick choices: [label, 'YYYY-MM-DD', id]: Tomorrow, This weekend, Next
// week, In a month (rules.js laterChoices, the same days on the phone).
// i18n: later.tomorrow later.weekend later.nextWeek later.month
function laterChoices() {
  return ShelfRules.laterChoices().map(([id, day]) => [t(`later.${id}`), day, id]);
}

// "today", "tomorrow", "Sat 31 Oct"
function laterLabel(day) {
  if (day <= dayKey(new Date())) return t('later.today');
  if (day === dayKey(Date.now() + DAY)) return t('later.tomorrowLower');
  return shortDate(day);
}

function shortDate(day) {
  return new Date(`${day}T12:00`).toLocaleDateString(dateLocale(), { weekday: 'short', day: 'numeric', month: 'short' });
}

function laterTag(item) {
  if (!item.later || ['done', 'ref', 'owned'].includes(item.status)) return '';
  return isDue(item)
    ? `<span class="tag later due" title="${t('later.savedFor', { day: esc(laterLabel(item.later)) })}">${icon('hourglass')}${t('later.forToday')}</span>`
    : `<span class="tag later" title="${t('later.putOffTip')}">${icon('hourglass')}${t('later.back', { day: esc(laterLabel(item.later)) })}</span>`;
}

function dayKey(date) {
  return ShelfRules.dayKey(date);
}

function daysSince(iso) {
  return ShelfRules.daysSince(iso);
}

function timeAgo(iso) {
  const days = Math.floor(daysSince(iso));
  if (days < 1) {
    const hours = Math.floor((Date.now() - new Date(iso).getTime()) / 3_600_000);
    return hours < 1 ? t('ago.justNow') : hours === 1 ? t('ago.anHour') : t('ago.hours', { count: hours });
  }
  if (days === 1) return t('ago.yesterday');
  if (days < 7) return t('ago.days', { count: days });
  if (days < 14) return t('ago.lastWeek');
  if (days < 60) return t('ago.weeks', { count: Math.floor(days / 7) });
  if (days < 365) return t('ago.months', { count: Math.floor(days / 30) });
  return days < 730 ? t('ago.aYear') : t('ago.years', { count: Math.floor(days / 365) });
}

// "Saturday night", "Monday morning"
function momentTitle(date = new Date()) {
  const h = date.getHours();
  const day = date.toLocaleDateString(dateLocale(), { weekday: 'long' });
  return h < 5 ? t('moment.night', { day }) : h < 12 ? t('moment.morning', { day }) : h < 17 ? t('moment.afternoon', { day }) : h < 21 ? t('moment.evening', { day }) : t('moment.night', { day });
}

// --- Items -----------------------------------------------------------------
function categoryOf(item) {
  return state.data.categories.find((c) => c.id === item.category)
    || { id: item.category, name: t('common.other'), color: 'slate', icon: 'globe', home: true };
}

// A book's colour: the one you picked, else its category's.
function bookColor(item) {
  return item.color ? `--c: ${item.color}` : colorVar(categoryOf(item).color);
}

function onHome(item) {
  return categoryOf(item).home !== false && visible(item);
}

// Hidden categories (for when someone else uses the app) stay out of every
// screen until "Show hidden categories" is switched on in the menu.
function visible(item) {
  return state.showHidden || !categoryOf(item).hidden;
}

function visibleCategories() {
  return state.data.categories.filter((c) => state.showHidden || !c.hidden);
}

// A category colour is one of the named ones or any #rrggbb from the picker.
function colorValue(color) {
  if (/^#[0-9a-f]{6}$/i.test(color || '')) return color;
  return `var(--${COLORS.includes(color) ? color : 'slate'})`;
}

function colorVar(color) {
  return `--c: ${colorValue(color)}`;
}

function hostOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

function fileUrl(name) {
  return `shelf-file://files/${encodeURIComponent(name)}`;
}

function isImageFile(name) {
  return /\.(png|jpe?g|gif|webp|avif|bmp)$/i.test(name || '');
}

function hash(text) {
  let h = 2166136261;
  for (const ch of String(text)) h = Math.imul(h ^ ch.codePointAt(0), 16777619);
  return h >>> 0;
}

// YouTube's hqdefault thumbnail is 4:3 with black bars; mqdefault is the same
// picture in 16:9 without them.
function pictureSrc(src) {
  return String(src || '').replace(/(ytimg\.com\/vi\/[^/]+\/)hqdefault\.jpg/, '$1mqdefault.jpg');
}

// The picture of an item, whole, on its category colour: a book cover stands,
// a site's preview sits uncropped, a small logo becomes an app icon. Without a
// picture the category icon is shown on the colour.
function cover(item, cls = '') {
  if (!item.image) return `<div class="cover plain ${cls}">${icon(categoryOf(item).icon)}</div>`;
  let kind = '';
  if (item.kind) kind = 'bookcover';
  else if (/^https?:/i.test(item.image)) kind = 'site';
  else kind = 'shot';
  const src = pictureSrc(item.image);
  // A picture already seen is drawn at once, already shaped (logo or not):
  // when a tab is drawn again it must not flash big and then shrink.
  const seen = PICTURES_SEEN.get(src);
  if (seen === 'logo') kind += ' is-logo';
  return `<div class="cover ${kind} ${cls}"><img src="${esc(src)}" alt=""${seen ? '' : ' loading="lazy"'} draggable="false" data-cover="${esc(item.id || '')}"></div>`;
}
const PICTURES_SEEN = new Map(); // picture address -> 'logo' | 'picture', once it has loaded

// A picture that fails to load becomes the category icon; small ones (site
// logos) are shown like an app icon instead of being stretched.
document.addEventListener('error', (event) => {
  const img = event.target;
  if (img.tagName !== 'IMG') return;
  if (img.classList.contains('favicon')) return img.remove();
  if (img.dataset.cover === undefined) return;
  const item = state.data.items.find((it) => it.id === img.dataset.cover) || {};
  img.parentElement.classList.add('plain');
  img.parentElement.classList.remove('site', 'bookcover', 'shot');
  img.replaceWith(document.createRange().createContextualFragment(icon(categoryOf(item).icon || 'globe')));
}, true);

document.addEventListener('load', (event) => {
  const img = event.target;
  // A logo is small and roughly square; a video thumbnail (320x180) is not.
  const ratio = img.naturalWidth / Math.max(1, img.naturalHeight);
  if (img.tagName === 'IMG' && img.dataset.cover !== undefined
    && !img.parentElement.classList.contains('bookcover') && img.naturalWidth < 320 && ratio > 0.7 && ratio < 1.45) {
    img.parentElement.classList.add('is-logo');
  }
  if (img.tagName === 'IMG' && img.dataset.cover !== undefined) {
    PICTURES_SEEN.set(img.getAttribute('src'), img.parentElement.classList.contains('is-logo') ? 'logo' : 'picture');
  }
}, true);

function stars(rating) {
  if (!rating) return '';
  let out = `<span class="stars" aria-label="${rating} out of 5">`;
  for (let i = 1; i <= 5; i++) out += icon('star', i <= rating ? 'on' : '');
  return out + '</span>';
}

// --- Books and manga: the ribbon --------------------------------------------
function percent(item) {
  return item.total ? Math.min(100, Math.round((item.at / item.total) * 100)) : 0;
}

// The ribbon hanging from a cover: its length is how far you are (with no
// total, e.g. a series still running, it's the same medium length for all),
// the number is your place, and a tap moves you on by one (with Undo).
// A book you haven't started has no ribbon yet: it has a Start button.
function ribbon(item, cls = '') {
  if (!item.kind || item.status === 'done' || item.status === 'want' || item.status === 'owned') return '';
  const unit = UNIT_SHORT[item.unit] || '';
  const len = item.total ? percent(item) : 40;
  const tip = item.total ? t('ribbon.tip', { unit: UNIT_WORDS[item.unit] || t('ribbon.place'), at: item.at }) : t('ribbon.tipNoTotal', { unit: UNIT_WORDS[item.unit] || t('ribbon.place'), at: item.at });
  return `<button class="ribbon ${cls}" style="--len:${len}%" data-action="ribbon" data-id="${esc(item.id)}" title="${esc(tip)}" aria-label="${esc(t('ribbon.label', { title: item.title, unit, at: item.at }))}">
    <small>${unit}</small><b>${item.at || 0}</b></button>`;
}

// "ch 59 of 232", "ch 216, still running", "p. 180 of 456", "ch 293".
// "Still running" only when the cover search said the series is still coming
// out; with no length and no word on it, just the place.
function placeText(item) {
  const unit = UNIT_SHORT[item.unit] || '';
  if (!item.at) return item.total ? t('place.total', { count: item.total, units: UNIT_WORDS[item.unit] }) : t('place.notStarted');
  if (item.total) return t('place.of', { unit, at: item.at, total: item.total });
  return item.ongoing ? t('place.running', { unit, at: item.at }) : t('place.at', { unit, at: item.at });
}

// --- Cards -----------------------------------------------------------------
// The colour card: the picture whole on the category colour, then the full
// title, where it's from, and a status chip you can click to change.
// Hovering shows the quick actions: Open, Done (Not done on a finished one), Move, Edit.
function tile(item, cls = '') {
  const cat = categoryOf(item);
  const id = esc(item.id);
  const preview = cls.includes('preview');
  const site = item.siteName || hostOf(item.url) || (item.file ? (item.file.toLowerCase().endsWith('.pdf') ? t('common.pdf') : t('trash.file')) : '');
  const tags = [];
  if (item.inbox) tags.push(`<span class="tag new">${icon('telegram')}${t('common.new')}</span>`);
  if (item.kind && item.at && item.status !== 'want') tags.push(`<span class="tag place">${esc(UNIT_SHORT[item.unit] || '')} ${item.at}</span>`);
  else if (item.status === 'doing' && item.progress) tags.push(`<span class="tag place">${esc(item.progress)}</span>`);
  if (item.status === 'done' && item.rating) tags.push(stars(item.rating));
  tags.push(laterTag(item));
  const bump = item.status === 'doing' && !item.kind && /\d/.test(item.progress)
    ? `<button class="tag bump" data-action="bump" data-id="${id}" title="${t('card.bumpTip')}">+1</button>` : '';
  return `
    <article class="card ${item.status} ${item.kind ? 'is-book' : ''} ${cls}" style="${colorVar(cat.color)}"
      data-action="${item.kind && !preview ? 'book' : 'edit'}" data-id="${id}" tabindex="0">
      <div class="card-pic">${cover(item, 'fill')}${preview ? '' : quickActions(item)}</div>
      <div class="card-body">
        <span class="cflag">${icon(cat.icon)}${esc(cat.name)}</span>
        <h3>${esc(item.title || hostOf(item.url) || t('common.untitled'))}</h3>
        <div class="card-meta">
          ${tags.join('')}${bump}
          ${preview ? '' : statusChip(item)}
          ${site ? `<span class="host">${esc(site)}</span>` : ''}
        </div>
      </div>
    </article>`;
}

// Open, Done, Move to category and Edit, shown on hover.
function quickActions(item) {
  const id = esc(item.id);
  return `<div class="quick">
    ${item.url || item.file ? `<button class="qa" data-action="open" data-id="${id}" title="${t('card.open')}">${icon('play')}</button>` : ''}
    ${item.status === 'done' ? `<button class="qa" data-action="undone" data-id="${id}" title="${t('card.notDone')}">${icon('undo')}</button>`
    : item.status !== 'ref' ? `<button class="qa" data-action="done" data-id="${id}" title="${t('card.markDone')}">${icon('check')}</button>` : ''}
    <button class="qa" data-action="move-menu" data-id="${id}" title="${t('card.move')}">${icon('move')}</button>
    <button class="qa" data-action="edit" data-id="${id}" title="${t('card.edit')}">${icon('pencil')}</button>
  </div>`;
}

// The status, always visible; clicking opens Want to / In progress / Done / Reference.
function statusChip(item) {
  return `<button class="status-chip s-${item.status}" data-action="status-menu" data-id="${esc(item.id)}" title="${t('card.changeStatus')}">
    ${icon(STATUS_ICONS[item.status] || 'circle')}${STATUS_LABELS[item.status] || STATUS_LABELS.want}${icon('caret-down', 'caret')}</button>`;
}

// Every screen starts with this: a big condensed title, then the menu and add buttons.
function pageHead(title, tools = '') {
  return `
    <header class="page-head">
      <h1 class="cond">${esc(title)}</h1>
      <div class="head-tools">
        ${tools}
        <button class="round-btn" data-action="menu" title="${t('page.more')}">${icon('more')}</button>
        <button class="add-btn" data-action="add" title="${t('page.add')}">${icon('plus')}</button>
      </div>
    </header>`;
}

// The weekly goal as three squares, filled for the days you picked something.
function goalSquares(done, goal) {
  let out = '';
  for (let i = 0; i < goal; i++) out += `<i class="${i < done ? 'on' : ''}"></i>`;
  return `<span class="squares">${out}</span>`;
}

// --- Small menus (status, move) ------------------------------------------------
// A list of choices under the button that opened it; picking one runs onPick.
let popover = null;
let popoverAnchor = null; // the button that opened the menu
// The mouse going down outside a menu closes it; when that was on the very
// button that opened it, the click that follows must not open it again.
let closedFrom = null;
let closedAt = 0;
// Whether the last thing used was the keyboard (then a menu takes the focus).
let usingKeys = false;
document.addEventListener('keydown', () => { usingKeys = true; }, true);
document.addEventListener('pointerdown', () => { usingKeys = false; }, true);

function openPopover(anchor, choices, onPick) {
  if (closedFrom === anchor && performance.now() - closedAt < 600) {
    closedFrom = null;
    return; // a second click on the same button: the menu stays closed
  }
  closePopover();
  closeDayPicker();
  popoverAnchor = anchor;
  const box = document.createElement('div');
  box.className = 'popover';
  box.setAttribute('role', 'menu');
  // With headings, each heading and its choices is a column, so a long menu
  // spreads sideways and never needs scrolling.
  const columns = choices.some((c) => c.heading);
  if (columns) box.classList.add('cols');
  box.innerHTML = choices.map((c, i) => c.heading ? `${i ? '</div>' : ''}<div class="pop-col"><div class="pop-head">${esc(c.heading)}</div>` : `<button data-i="${i}" class="${c.on ? 'on' : ''}" ${c.on === undefined ? 'role="menuitem"' : `role="menuitemradio" aria-checked="${Boolean(c.on)}"`} tabindex="-1" ${c.style ? `style="${c.style}"` : ''}>${c.icon ? icon(c.icon) : ''}<span>${esc(c.label)}</span>${c.on ? icon('check', 'tick') : ''}</button>`).join('') + (columns ? '</div>' : '');
  // Inside a dialog it must be in the dialog too, or it sits behind it.
  (anchor.closest('dialog[open]') || document.body).append(box);
  const r = anchor.getBoundingClientRect();
  const width = box.offsetWidth;
  const left = Math.min(window.innerWidth - width - 12, Math.max(12, r.left));
  const below = r.bottom + 6 + box.offsetHeight < window.innerHeight;
  box.style.left = `${left}px`;
  box.style.top = `${below ? r.bottom + 6 : Math.max(12, r.top - box.offsetHeight - 6)}px`;
  box.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-i]');
    if (!btn) return;
    event.stopPropagation();
    const back = popoverAnchor;
    closePopover();
    if (back && back.isConnected && !event.detail) back.focus(); // picked with the keyboard
    onPick(choices[Number(btn.dataset.i)]);
  });
  // The keyboard: arrows move, Home/End jump, Esc closes and goes back to the
  // button, Tab just closes.
  box.addEventListener('keydown', (event) => {
    const items = [...box.querySelectorAll('[data-i]')];
    const at = items.indexOf(document.activeElement);
    const go = (i) => items[(i + items.length) % items.length]?.focus();
    if (event.key === 'ArrowDown' || event.key === 'ArrowRight') go(at + 1);
    else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') go(at - 1);
    else if (event.key === 'Home') go(0);
    else if (event.key === 'End') go(items.length - 1);
    else if (event.key === 'Escape') {
      const back = popoverAnchor;
      closePopover();
      back?.focus();
    } else if (event.key === 'Tab') return closePopover();
    else return;
    event.preventDefault();
    event.stopPropagation();
  });
  popover = box;
  requestAnimationFrame(() => box.classList.add('open'));
  // Opened from the keyboard: the focus goes into the menu, on the chosen one.
  if (usingKeys) (box.querySelector('[data-i].on') || box.querySelector('[data-i]'))?.focus();
}

// --- Pick a day -------------------------------------------------------------
// A month in the app's own look, no browser date box (3.4.0, like the phone's
// pickDay): Later's "Pick a day...", the Select bar's Later and Edit's "Come
// back to it". Arrows move a day or a week, PageUp/PageDown a month, Enter
// picks, Esc closes. onPick(day) gets 'YYYY-MM-DD'.
let dayPicker = null;
let dayClosedFrom = null;
let dayClosedAt = 0;
function openDayPicker(anchor, { current = '', from = dayKey(Date.now() + DAY), onPick }) {
  if (dayClosedFrom === anchor && performance.now() - dayClosedAt < 600) {
    dayClosedFrom = null;
    return; // a second click on the same button closes it (like the menus)
  }
  closeDayPicker();
  closePopover();
  const base = current ? new Date(`${current}T12:00`) : new Date(`${from}T12:00`);
  let y = base.getFullYear();
  let m = base.getMonth();
  const box = document.createElement('div');
  box.className = 'day-pick';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-label', t('later.pickTitle'));
  const draw = (focusKey) => {
    const first = new Date(y, m, 1);
    const start = new Date(first);
    start.setDate(1 - ((first.getDay() + 6) % 7)); // weeks start on Monday, like the Log
    const today = dayKey(new Date());
    let names = '';
    let cells = '';
    for (let i = 0; i < 7; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      names += `<span class="mp-dow">${esc(d.toLocaleDateString(dateLocale(), { weekday: 'narrow' }))}</span>`;
    }
    for (let i = 0; i < 42; i++) {
      const date = new Date(start);
      date.setDate(start.getDate() + i);
      const key = dayKey(date);
      const cls = [date.getMonth() !== m && 'out', key === today && 'today', key === current && 'on'].filter(Boolean).join(' ');
      cells += `<button type="button" class="mp-day ${cls}" data-pick-day="${key}" ${key < from ? 'disabled' : ''} tabindex="-1"
        title="${esc(date.toLocaleDateString(dateLocale(), { weekday: 'long', day: 'numeric', month: 'long' }))}">${date.getDate()}</button>`;
    }
    const fromDate = new Date(`${from}T12:00`);
    const atFirst = y < fromDate.getFullYear() || (y === fromDate.getFullYear() && m <= fromDate.getMonth());
    box.innerHTML = `<div class="mp-head">
        <button type="button" class="round-btn tiny" data-pick-month="-1" ${atFirst ? 'disabled' : ''} title="${esc(t('log.monthBefore'))}">${icon('caret-left')}</button>
        <b class="cond">${esc(first.toLocaleDateString(dateLocale(), { month: 'long', year: 'numeric' }))}</b>
        <button type="button" class="round-btn tiny" data-pick-month="1" title="${esc(t('log.monthAfter'))}">${icon('caret-right')}</button>
      </div>
      <div class="mp-grid">${names}${cells}</div>`;
    const target = box.querySelector(`[data-pick-day="${focusKey}"]:not(:disabled)`)
      || box.querySelector('.mp-day.on:not(:disabled)') || box.querySelector('.mp-day:not(.out):not(:disabled)');
    if (target) target.tabIndex = 0;
    return target;
  };
  draw();
  (anchor.closest('dialog[open]') || document.body).append(box);
  const r = anchor.getBoundingClientRect();
  box.style.left = `${Math.min(innerWidth - box.offsetWidth - 12, Math.max(12, r.left))}px`;
  box.style.top = `${r.bottom + 6 + box.offsetHeight < innerHeight ? r.bottom + 6 : Math.max(12, r.top - box.offsetHeight - 6)}px`;
  dayPicker = { box, anchor };
  const moveTo = (key) => {
    if (key < from) return;
    const d = new Date(`${key}T12:00`);
    y = d.getFullYear();
    m = d.getMonth();
    draw(key)?.focus();
  };
  box.addEventListener('click', (event) => {
    event.stopPropagation();
    const month = event.target.closest('[data-pick-month]');
    if (month && !month.disabled) {
      const d = new Date(y, m + Number(month.dataset.pickMonth), 1);
      y = d.getFullYear();
      m = d.getMonth();
      draw();
      return;
    }
    const day = event.target.closest('[data-pick-day]');
    if (!day || day.disabled) return;
    closeDayPicker();
    onPick(day.dataset.pickDay);
  });
  box.addEventListener('keydown', (event) => {
    const at = document.activeElement?.dataset?.pickDay;
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation(); // closes the calendar, not the window under it
      closeDayPicker();
      anchor.focus();
    } else if (step && at) {
      event.preventDefault();
      const d = new Date(`${at}T12:00`);
      d.setDate(d.getDate() + step);
      moveTo(dayKey(d));
    } else if ((event.key === 'PageUp' || event.key === 'PageDown') && at) {
      event.preventDefault();
      const d = new Date(`${at}T12:00`);
      d.setMonth(d.getMonth() + (event.key === 'PageUp' ? -1 : 1));
      moveTo(dayKey(d) < from ? from : dayKey(d));
    } else if (event.key === 'Tab') closeDayPicker();
  });
  requestAnimationFrame(() => box.classList.add('open'));
  (box.querySelector('.mp-day[tabindex="0"]') || box).focus();
}

function closeDayPicker() {
  dayPicker?.box.remove();
  dayPicker = null;
}

document.addEventListener('mousedown', (event) => {
  if (!dayPicker || dayPicker.box.contains(event.target)) return;
  dayClosedFrom = dayPicker.anchor.contains(event.target) ? dayPicker.anchor : null;
  dayClosedAt = performance.now();
  closeDayPicker();
}, true);

function closePopover() {
  popover?.remove();
  popover = null;
  popoverAnchor = null;
}

document.addEventListener('mousedown', (event) => {
  if (popover && !event.target.closest('.popover')) {
    closedFrom = popoverAnchor && popoverAnchor.contains(event.target) ? popoverAnchor : null;
    closedAt = performance.now();
    closePopover();
  }
}, true);
// The page scrolling moves the button away, so the menu closes; scrolling
// inside the menu itself doesn't.
document.addEventListener('scroll', (event) => {
  if (popover && !popover.contains(event.target)) closePopover();
}, true);

// --- For screen readers -----------------------------------------------------
// Chips say which one is on, and buttons that open a menu say so. Kept in step
// with the page by one watcher, so no screen has to remember it.
let ariaQueued = false;
function syncAria() {
  ariaQueued = false;
  for (const b of document.querySelectorAll('.seg > button, .seg.wrap > button')) {
    const on = String(b.classList.contains('on'));
    if (b.getAttribute('aria-pressed') !== on) b.setAttribute('aria-pressed', on);
  }
  for (const b of document.querySelectorAll('[data-action$="-menu"]:not([aria-haspopup])')) b.setAttribute('aria-haspopup', 'menu');
}
new MutationObserver(() => {
  if (!ariaQueued) {
    ariaQueued = true;
    queueMicrotask(syncAria);
  }
}).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });

// --- Toasts ----------------------------------------------------------------
function toast(message, action) {
  // With a dialog open (the picture viewer, Settings) the toast goes inside it,
  // or it would sit behind it.
  const dlg = document.querySelector('dialog[open]');
  let box = $('#toasts');
  if (dlg) {
    box = dlg.querySelector(':scope > .toasts') || dlg.appendChild(document.createElement('div'));
    box.className = 'toasts';
  }
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = `<span>${esc(message)}</span>`;
  // One button, or several: [{ label, run }, ...] (Done: Undo and Rate it).
  const actions = Array.isArray(action) ? action : action ? [action] : [];
  for (const one of actions) {
    const btn = document.createElement('button');
    btn.textContent = one.label;
    btn.onclick = () => {
      el.remove();
      one.run();
    };
    el.append(btn);
  }
  action = actions[0];
  box.append(el);
  // stay: kept until you press its button or the x (an update must not be missed).
  if (action && action.stay) {
    const close = document.createElement('button');
    close.className = 'toast-x';
    close.title = t('common.close');
    close.innerHTML = icon('x');
    close.onclick = () => el.remove();
    el.append(close);
    return el;
  }
  setTimeout(() => el.classList.add('out'), action ? 5500 : 2600);
  setTimeout(() => el.remove(), action ? 6000 : 3000);
}
