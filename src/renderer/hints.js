// Small one-time hints that point at the things other apps don't have.
// One bubble at a time, beside the feature, a moment after a screen opens.
// Each hint shows once, ever: it is saved as seen the moment it appears, however
// it goes away (Got it, scrolling, Esc, another screen). Using the feature first
// counts too. settings.hints keeps the ids; '*' = a shelf that was already in
// use, which never sees them. A session shows at most two, so they never pile up.
const HINTS = [
  {
    id: 'ribbon', views: ['reading'], at: () => $('#view .ribbon'), used: '[data-action="ribbon"]',
    text: 'Tap a ribbon to move your place on by one. Each step counts toward your week.',
  },
  {
    id: 'later', views: ['home'], at: () => $('.poster [data-action="later-menu"]'), used: '[data-action="later-menu"]',
    text: 'Not today? The hourglass puts it away until a day you pick, then brings it back first.',
  },
  {
    id: 'book-page', views: ['reading'], at: () => $('#view .book .book-cover'), used: '[data-action="book"]',
    text: 'Every book has its own page: quotes, favourite chapters, who is who, saved panels. Click a cover.',
  },
  {
    id: 'follows', views: ['reading', 'home'],
    at: () => [...document.querySelectorAll('#view .read-btn, #view .poster [data-action="open"]')]
      .find((b) => { const item = findItem(b.dataset.id); return item && item.kind && linkFollows(item); }),
    used: '.read-btn, .read-pill',
    text: 'This link follows your place: step a chapter on and it opens the next one.',
  },
  {
    id: 'library-look', views: ['reading'], at: () => $('#view [data-action="library-view"]'), used: '[data-action="library-view"]',
    text: 'Try View, then Spines: your books stand on a shelf in their own sizes and colours.',
  },
  {
    id: 'quick-add', views: ['shelf'], at: () => $('#view .add-btn'), used: '[data-action="add"]',
    text: 'Copy a link anywhere, then press + or Ctrl+V here: it comes in with its title and picture.',
  },
  {
    id: 'more-ways', views: ['shelf', 'log'], at: () => $('#view [data-action="menu"]'), used: '[data-action="menu"]',
    text: 'Your browser bookmarks, backups and settings are in this menu.',
  },
];

const hints = { el: null, hint: null, timer: null, shown: new Set() };

function hintSeen(id) {
  const seen = state.data.settings.hints;
  return !Array.isArray(seen) || seen.includes('*') || seen.includes(id);
}

function markHint(id) {
  if (hintSeen(id)) return;
  state.data.settings.hints.push(id);
  shelf.setSetting('hintSeen', id);
}

function closeHint() {
  clearTimeout(hints.timer);
  if (hints.el) hints.el.remove();
  hints.el = null;
  hints.hint = null;
}

// Called after every render: waits a moment, then shows the first hint that
// fits this screen, if any.
function hintSoon() {
  closeHint();
  if (!state.data || state.data.settings.welcome || hints.shown.size >= 2) return;
  hints.timer = setTimeout(showHint, 1200);
}

function showHint() {
  if (document.querySelector('dialog[open], .popover, #menu:not([hidden])')) return;
  for (const hint of HINTS) {
    if (!hint.views.includes(state.view) || hintSeen(hint.id) || hints.shown.has(hint.id)) continue;
    const anchor = hint.at();
    if (!anchor) continue;
    const box = anchor.getBoundingClientRect();
    if (!box.width || box.bottom < 0 || box.top > innerHeight - 140) continue; // off screen: try the next one
    hints.shown.add(hint.id);
    hints.hint = hint;
    const el = document.createElement('div');
    el.className = 'tip-bubble';
    el.setAttribute('role', 'status');
    el.innerHTML = `${icon('bulb')}<span>${esc(hint.text)}</span><button type="button">Got it</button>`;
    el.querySelector('button').onclick = () => {
      markHint(hint.id);
      closeHint();
    };
    document.body.append(el);
    placeHint(el, box);
    hints.el = el;
    markHint(hint.id); // seen once is enough: it never comes back
    return;
  }
}

// Under the feature (or above it near the bottom), kept inside the window.
function placeHint(el, box) {
  const w = el.offsetWidth;
  const h = el.offsetHeight;
  const left = Math.max(12, Math.min(innerWidth - w - 12, box.left + box.width / 2 - w / 2));
  const below = box.bottom + 10 + h < innerHeight - 90; // the dock sits at the bottom
  el.style.left = `${left}px`;
  el.style.top = `${below ? box.bottom + 10 : box.top - h - 10}px`;
  el.style.setProperty('--arrow', `${Math.max(16, Math.min(w - 16, box.left + box.width / 2 - left))}px`);
  el.classList.add(below ? 'below' : 'above');
}

// Using a feature counts as having learnt it, hint shown or not.
document.addEventListener('click', (event) => {
  if (!state.data || !Array.isArray(state.data.settings.hints)) return;
  // The bubble's own feature used: the bubble has done its job.
  if (hints.hint && event.target.closest && event.target.closest(hints.hint.used) && !event.target.closest('.tip-bubble')) closeHint();
  for (const hint of HINTS) {
    if (!hintSeen(hint.id) && event.target.closest && event.target.closest(hint.used) && !event.target.closest('.tip-bubble')) {
      markHint(hint.id);
      if (hints.hint === hint) closeHint();
    }
  }
}, true);
window.addEventListener('scroll', () => { if (hints.el) closeHint(); }, { passive: true });
window.addEventListener('resize', () => { if (hints.el) closeHint(); });
document.addEventListener('keydown', (event) => { if (event.key === 'Escape' && hints.el) closeHint(); });
