// Moving between the page flags (Shelf categories, the Books tabs, a book's
// tabs) without aiming at them:
// - two fingers sideways on a touchpad (or Shift + mouse wheel): one swipe =
//   one tab, at once; its glide is ignored, the next swipe works at once;
// - the Left and Right arrow keys, when you're not typing.
// Up and down scrolling is never touched.

const FLAG_ACTIONS = ['cat-filter', 'reading-tab', 'book-tab'];
const flagSwipe = { acc: 0, used: false, last: -1e9, dir: 0, recent: [], lifted: false, sinceLift: 9 };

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
  // Up and down is not ours. (A touchpad's 0,0 event = fingers lifted: kept.)
  if (Math.abs(e.deltaX) < Math.abs(e.deltaY)) return;
  if (document.querySelector('dialog[open]') || !pageFlags() || scrollsSideways(e.target)) return;
  e.preventDefault();
  // When does a new swipe start? Measured on a real Windows touchpad: a swipe
  // ramps up, sends one 0,0 when the fingers lift, then glides (its first
  // glide movements can jump, then they only fade). A new swipe follows only
  // 17 to 70 ms later, so a pause alone misses it. A new swipe is:
  // - a pause over 80 ms (Shift + mouse wheel, a slow second swipe), or
  // - a turn the other way, or
  // - after the fingers lifted and the glide settled (3+ movements), a sudden
  //   jump to over 2.5 times the last few movements.
  const s = flagSwipe;
  const mag = Math.abs(e.deltaX);
  const dir = Math.sign(e.deltaX);
  const ref = Math.max(0, ...s.recent);
  const fresh = e.timeStamp - s.last > 80
    || (s.used && dir !== 0 && dir !== s.dir && mag >= 3)
    || (s.used && s.lifted && s.sinceLift >= 3 && mag >= 20 && mag > ref * 2.5);
  if (fresh) {
    s.acc = 0;
    s.used = false;
  }
  s.last = e.timeStamp;
  if (mag === 0) {
    s.lifted = true;
    s.sinceLift = 0;
  } else {
    s.sinceLift += 1;
    s.recent.push(mag);
    if (s.recent.length > 3) s.recent.shift();
  }
  if (s.used) return; // the rest of this swipe, and its glide
  s.acc += e.deltaX;
  if (Math.abs(s.acc) >= 24) {
    s.used = true;
    s.lifted = false;
    s.dir = dir;
    stepFlag(Math.sign(s.acc));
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
