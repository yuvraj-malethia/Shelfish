// Moving between the page flags (Shelf categories, the Books tabs, a book's
// tabs) without aiming at them:
// - two fingers sideways on a touchpad (or Shift + mouse wheel): one swipe =
//   one tab, at once; its glide is ignored, the next swipe works at once;
// - the Left and Right arrow keys, when you're not typing.
// Up and down scrolling is never touched.

const FLAG_ACTIONS = ['cat-filter', 'reading-tab', 'book-tab'];
const flagSwipe = { acc: 0, used: false, last: 0 };

// The flags on the page you're on: all of them and which one is open.
function pageFlags() {
  for (const nav of document.querySelectorAll('#view .flags')) {
    const on = nav.querySelector('.flag.on[data-action]');
    if (!on || !FLAG_ACTIONS.includes(on.dataset.action)) continue;
    const all = [...nav.querySelectorAll('.flag[data-tab]')];
    return { all, at: all.indexOf(on) };
  }
  return null;
}

// Opens the tab `dir` steps away (-1 left, +1 right). False at either end.
function stepFlag(dir) {
  const f = pageFlags();
  const next = f && f.all[f.at + dir];
  if (!next) return false;
  next.click();
  next.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  const sheet = document.querySelector('#view .tabsheet');
  if (sheet) {
    sheet.classList.remove('slide-l', 'slide-r');
    void sheet.offsetWidth; // restart the little slide
    sheet.classList.add(dir > 0 ? 'slide-r' : 'slide-l');
  }
  return true;
}

// Inside something that scrolls sideways by itself (the flag row, a long
// row of covers): that scrolls, the tab doesn't change.
function scrollsSideways(el) {
  for (; el && el !== document.body; el = el.parentElement) {
    const o = getComputedStyle(el).overflowX;
    if ((o === 'auto' || o === 'scroll') && el.scrollWidth > el.clientWidth + 1) return true;
  }
  return false;
}

document.addEventListener('wheel', (e) => {
  if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return; // up and down: not ours
  if (document.querySelector('dialog[open]') || !pageFlags() || scrollsSideways(e.target)) return;
  e.preventDefault();
  // A new swipe starts after a pause in the movement: putting your fingers
  // down again stops the last swipe's glide. Only that glide is ignored, so
  // swipe after swipe always works. e.timeStamp is when the touchpad sent
  // the movement, so a busy moment drawing a big tab never looks like a pause.
  const now = e.timeStamp;
  if (now - flagSwipe.last > 80) {
    flagSwipe.acc = 0;
    flagSwipe.used = false;
  }
  flagSwipe.last = now;
  if (flagSwipe.used) return;
  flagSwipe.acc += e.deltaX;
  if (Math.abs(flagSwipe.acc) >= 24) {
    flagSwipe.used = true;
    stepFlag(Math.sign(flagSwipe.acc));
  }
}, { passive: false });

document.addEventListener('keydown', (e) => {
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  const t = e.target;
  if (t.closest('input, textarea, select, [contenteditable="true"], [role="slider"], .popover, .menu, dialog')) return;
  if (document.querySelector('dialog[open], .popover, .month-pick')) return;
  if (stepFlag(e.key === 'ArrowRight' ? 1 : -1)) e.preventDefault();
});
