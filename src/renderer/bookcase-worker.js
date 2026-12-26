// Fills one shelf of the Library's bookcase with real physics, away from the
// page, so scrolling stays smooth while books settle (bookcase.js asks for one
// shelf at a time and saves the answer).
//
// Asked:    { id, look: 'fall' | 'flat', seed, shelf, W, H, books: [{ t, h }] }
//           t = how thick, h = how tall, W and H = the room inside (pixels)
// Answers:  { id, used, poses: [[book, x, y, degrees]] }
//           used = how many books went in; x, y = a book's middle, from the
//           shelf's bottom left corner
importScripts('physics.js');

const PX = 66; // pixels per decimetre
// A repeatable random-number maker: the same seed always gives the same numbers.
function randomFrom(seed) {
  let h = 1779033703 ^ seed.length;
  for (const ch of seed) { h = Math.imul(h ^ ch.charCodeAt(0), 3432918353); h = (h << 13) | (h >>> 19); }
  let a = h >>> 0;
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ---- One person filling one shelf -------------------------------------------------
// The person packs books close, the way you would at home: pushed against the last one,
// a few laid flat in a pile, and when a shelf is nearly full the last book goes in
// loosely and leans (on the book before it, or on the side of the case). Then the case
// gets bumped a few times, like any real bookcase, so only what really holds stays put.
const DT = 1 / 120;
const DEG = Math.PI / 180;
const WOOD = 0.4;           // grip of the shelf and sides
const COVER = () => 0.3;    // grip of a book cover (glossy card: slippery)
// Lets the world run, but no longer than it moves.
function settle(world, steps) {
  let still = 0;
  for (let s = 0; s < steps && still < 12; s++) { world.step(DT); still = world.speed() < 0.004 ? still + 1 : 0; }
}
function fillShelf(books, Wpx, STAND, rand, habit) {
  const { Body, World } = Physics;
  const W = Wpx / PX, H = STAND / PX;
  const world = new World();
  const wall = (w, h, x, y) => { const b = world.add(new Body(w, h)); b.pos = { x, y }; b.friction = WOOD; return b; };
  wall(W + 4, 1, W / 2, -0.5);        // the shelf
  wall(1, H + 4, -0.5, H / 2);        // left side
  wall(1, H + 4, W + 0.5, H / 2);     // right side
  wall(W + 4, 1, W / 2, H + 0.5);     // the shelf above
  const placed = [];
  const run = (steps) => settle(world, steps);
  const make = (b) => { const t = b.t / PX, h = b.h / PX; const body = new Body(t, h, t * h); body.friction = COVER(); return body; };
  const put = (b, body, steps) => { world.add(body); placed.push({ b, body }); run(steps); };
  const rightEdge = () => placed.reduce((m, p) => Math.max(m, p.body.pos.x + p.body.reach().x), 0);
  // how tall the thing at the right end of the row is (what a leaning book would rest on)
  const heightAtEdge = (edge) => placed.reduce((m, p) => (p.body.pos.x + p.body.reach().x > edge - 0.03 ? Math.max(m, p.body.pos.y + p.body.reach().y) : m), 0);
  // turn a book about one bottom corner (left or right) and stand that corner on the shelf at x
  const tipAbout = (body, corner, x, angle) => {
    const t = body.size.x, h = body.size.y, c = Math.cos(angle), sn = Math.sin(angle);
    const cx = corner === 'left' ? t / 2 : -t / 2, cy = h / 2;
    body.rot = angle; body.pos = { x: x + c * cx - sn * cy, y: 0.002 + sn * cx + c * cy };
  };
  const leansAtEnd = rand() < habit.loose; // this row ends with a leaning book (else it's packed full)
  let i = 0;
  while (i < books.length) {
    const b = books[i], body = make(b), t = body.size.x, h = body.size.y;
    const edge = rightEdge(), free = W - edge;
    if (free < t + 0.004) break; // full: the rest go to the next shelf
    // 1. The end of the row: when no other book could stand here, this one goes in
    //    loosely and leans, at the angle that fills the space best. The row is done.
    if (leansAtEnd) {
      const hp = heightAtEdge(edge);
      const onBook = hp > h * 0.55 && rand() >= habit.wall; // a low pile is no support: use the side
      const need = (a) => (onBook ? Math.min(hp * Math.tan(a), h * Math.sin(a)) : h * Math.sin(a)) + t * Math.cos(a) + 0.004;
      // With its bottom free, a glossy book slides once it leans past about 30 degrees
      // (like a ladder on a smooth floor). With its bottom stopped (by the side of the case,
      // or by the book next to it) it can lean much further: then it has to fill the space
      // exactly, top touching what it leans on, bottom touching what stops it.
      const most = habit.lean * DEG, FREE_MAX = 30 * DEG;
      const room = 0.35; // start leaning while there is still room for it (a steep one then slides until its bottom is stopped)
      if (free < need(most) + room) { // no room left for another book beside it
        let a = most;
        // a lean past 30 degrees must fill the space exactly (its bottom stopped), even if
        // that means leaning a little further than this person usually lets it (max 75)
        const top = most > FREE_MAX ? Math.max(most, 75 * DEG) : most;
        if (need(most) > free || most > FREE_MAX) { // find the angle that fills the space (bottom stopped)
          let lo = 6 * DEG, hi = top;
          for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (need(m) > free - 0.001) hi = m; else lo = m; }
          a = lo;
        }
        if (a >= 6 * DEG && need(a) <= free) {
          if (onBook) tipAbout(body, 'left', edge + 0.002 + Math.min(hp * Math.tan(a), h * Math.sin(a)), a);
          else tipAbout(body, 'right', W - 0.002 - h * Math.sin(a), -a);
          put(b, body, 200); i++; break;
        }
      }
    }
    // 2. A few books laid flat in a pile, biggest at the bottom, pushed against the last one.
    const n = Math.min(books.length - i, 2 + Math.floor(rand() * (habit.pileMax - 1)));
    if (rand() < habit.piles && n >= 2) {
      const group = books.slice(i, i + n).map((g) => ({ b: g, body: make(g) }))
        .sort((p, q) => q.body.size.y - p.body.size.y);
      const len = group[0].body.size.y, high = group.reduce((s, g) => s + g.body.size.x, 0);
      // a pile never takes the room the row's last, leaning book will need
      const leanRoom = (habit.lean * DEG <= 30 * DEG ? Math.sin(habit.lean * DEG) : Math.sin(30 * DEG)) * h + 0.5;
      if (len + 0.004 <= free && high < H - 0.08 && free - len >= leanRoom) {
        const mid = edge + 0.003 + len / 2;
        let top = 0;
        for (const g of group) {
          const gt = g.body.size.x, gl = g.body.size.y;
          const off = Math.max(-(len - gl) / 2, Math.min((len - gl) / 2, (rand() - 0.5) * 0.25)); // a little off, never hanging over
          g.body.rot = -Math.PI / 2; g.body.pos = { x: mid + off, y: top + gt / 2 + 0.003 };
          top += gt + 0.003;
          put(g.b, g.body, 50);
        }
        i += n;
        continue;
      }
    }
    // 3. Stood up, pushed against the last one (or the side of the case).
    tipAbout(body, 'left', edge + 0.001 + rand() * 0.004, Math.min(Math.atan(t / h) + 2 * DEG, 0.004 / h));
    put(b, body, 50);
    i++;
  }
  // The books ran out on this shelf: the last book has nothing beside it, so it falls
  // over completely and lies on the shelf (or leans on the side, if that is nearer).
  const standing = placed.filter((p) => Math.abs(Math.sin(p.body.rot)) < 0.05);
  if (i >= books.length && standing.length) {
    const last = standing.reduce((m, p) => (p.body.pos.x > m.body.pos.x ? p : m));
    const bd = last.body, t = bd.size.x, h = bd.size.y;
    const gap = W - (bd.pos.x + t / 2);
    // room to lie flat, or clearly too little (then it ends wedged at a slant); never a gap
    // just about its own length, where it would jam
    if (gap > h + 0.05 || (gap > t && gap < h - 2 * t)) {
      run(60);
      tipAbout(bd, 'right', bd.pos.x + t / 2, -(Math.atan(t / h) + 10 * DEG));
      bd.vel = { x: 0, y: 0 }; bd.spin = 0;
    }
  }
  run(240);
  // The case gets bumped a few times: books that only just held now slide or fall.
  const bump = (times) => {
    for (let k = 0; k < times; k++) {
      const v = (k % 2 ? 1 : -1) * (0.12 + rand() * 0.14);
      for (const p of placed) p.body.vel.x += v;
      run(90);
    }
    run(300);
  };
  bump(4);
  // A book left standing with nothing next to it (its neighbour fell away) can't stay
  // up: it tips again, towards whichever side has room, until everything holds.
  for (let pass = 0; pass < 4; pass++) {
    let moved = 0;
    for (const p of placed) {
      const bd = p.body, t = bd.size.x, h = bd.size.y;
      if (Math.abs(Math.sin(bd.rot)) > 0.05) continue; // already leaning or lying
      const x0 = bd.pos.x - t / 2, x1 = bd.pos.x + t / 2;
      let gl = x0, gr = W - x1;
      for (const o of placed) {
        if (o === p) continue;
        const r = o.body.reach();
        if (o.body.pos.y + r.y < h * 0.25) continue; // too low to hold it up
        if (o.body.pos.x + r.x <= x0 + 0.01) gl = Math.min(gl, x0 - (o.body.pos.x + r.x));
        else if (o.body.pos.x - r.x >= x1 - 0.01) gr = Math.min(gr, (o.body.pos.x - r.x) - x1);
      }
      const need = h * Math.sin(Math.atan(t / h) + 3 * DEG);
      const canL = gl >= need, canR = gr >= need;
      if (!canL && !canR) continue; // held: it can't tip past its balance point
      // it falls towards the nearest side it can fall to, and leans on what is there
      const toRight = canR && (!canL || gr < gl);
      const tilt = Math.min(Math.atan(t / h) + (3 + rand() * 4) * DEG, Math.asin(Math.min(1, ((toRight ? gr : gl) - 0.004) / h)));
      tipAbout(bd, toRight ? 'right' : 'left', toRight ? x1 : x0, (toRight ? -1 : 1) * tilt);
      bd.vel = { x: 0, y: 0 }; bd.spin = 0;
      moved++;
    }
    if (!moved) break;
    run(300);
    bump(2);
  }
  const rest = Math.max(...placed.map((p) => Math.hypot(p.body.vel.x, p.body.vel.y) + Math.abs(p.body.spin)), 0);
  return { placed, used: i, overlap: world.worstOverlap(), rest };
}
// ---- Stacked: one person filling a shelf with stacks and standing books ----------
// Like a real bookcase in use: each shelf mixes stacks of books lying down with runs of
// books standing up, packed against each other, in your order. Sometimes a few books
// lie across the tops of a standing run, where the shelf above leaves room. The end of
// a full shelf is filled with standing books. Physics settles it, the case is bumped.
function stackHabitsFrom(rand) {
  return {
    mess: rand(),                 // how loosely the books sit on each other
    runMax: 8 + Math.floor(rand() * 10),    // up to 8-17 books standing tight side by side
    stacks: 1 + Math.floor(rand() * 2),     // at most 1-2 stacks on a shelf: most books stand
    onTop: rand() * 0.4,          // how often books are laid on top of a standing run
  };
}
function fillStacks(books, Wpx, STAND, rand, habit) {
  const { Body, World } = Physics;
  const W = Wpx / PX, H = STAND / PX;
  const world = new World();
  const wall = (w, h, x, y) => { const b = world.add(new Body(w, h)); b.pos = { x, y }; b.friction = WOOD; return b; };
  wall(W + 4, 1, W / 2, -0.5);        // the shelf
  wall(1, H + 4, -0.5, H / 2);        // left side
  wall(1, H + 4, W + 0.5, H / 2);     // right side
  wall(W + 4, 1, W / 2, H + 0.5);     // the shelf above
  const placed = [];
  const run = (steps) => settle(world, steps);
  const make = (b) => { const t = b.t / PX, h = b.h / PX; const body = new Body(t, h, t * h); body.friction = COVER(); return body; };
  const add = (b, body, steps) => { world.add(body); placed.push({ b, body }); run(steps); };
  const ROOM = H - 0.08;           // a finger's room under the shelf above
  const T = (b) => b.t / PX, L = (b) => b.h / PX;
  const standUp = (b, x0) => { const body = make(b); body.pos = { x: x0 + body.size.x / 2, y: body.size.y / 2 + 0.002 }; add(b, body, 30); return body.size.x; };
  const lieDown = (b, mid, y0) => { const body = make(b); body.rot = -Math.PI / 2; body.pos = { x: mid, y: y0 + body.size.x / 2 + 0.003 }; add(b, body, 30); return body.size.x + 0.003; };
  let i = 0, x = 0, stackNext = rand() < 0.3, prevHigh = 0, prevStart = 0, stacksHere = 0;
  while (i < books.length) {
    const free = W - x;
    if (stackNext && stacksHere < habit.stacks && L(books[i]) + 0.006 <= free) {
      // a stack: books in your order, each a little off the one below, piled up until the
      // next one would touch the shelf above
      const group = []; let high = 0;
      for (let k = i; k < books.length; k++) { const b = books[k]; if (high + T(books[k]) + 0.003 > ROOM) break; group.push(b); high += T(b) + 0.003; }
      // a stack is only a stack when it reaches the top: too few books left, so they stand
      const full = books.slice(i + group.length).length > 0 || high > ROOM - 0.45;
      const most = 0.02 + habit.mess * 0.1;
      const mids = []; let c = 0;
      group.forEach((g, k) => { if (k) c = Math.max(-most, Math.min(most, c + (rand() - 0.5) * 2 * most)); mids.push(c); });
      const left = Math.min(...mids.map((m, k) => m - L(group[k]) / 2)), right = Math.max(...mids.map((m, k) => m + L(group[k]) / 2));
      if (full && group.length >= 3 && right - left + 0.004 <= free) {
        const shift = x + 0.003 - left; let y = 0;
        group.forEach((g, k) => { y += lieDown(g, shift + mids[k], y); });
        prevStart = x; x += right - left + 0.003; i += group.length; prevHigh = high; stackNext = false; stacksHere++;
        continue;
      }
    }
    // a run of books standing side by side
    const n = Math.min(books.length - i, 4 + Math.floor(rand() * (habit.runMax - 3)));
    const runStart = x; let runTop = 0, stood = 0;
    for (let k = 0; k < n && i < books.length; k++) {
      const b = books[i];
      if (T(b) + 0.004 > W - x) break;
      x += standUp(b, x + 0.002) + 0.002; runTop = Math.max(runTop, L(b)); i++; stood++;
    }
    if (!stood) break; // nothing fits: the shelf is full
    // sometimes a few books laid across the tops of the run, if the shelf above leaves room
    const width = x - runStart;
    if (rand() < habit.onTop && i < books.length) {
      let y = runTop, put = 0;
      while (i < books.length) {
        const b = books[i], len = L(b);
        if (y + T(b) + 0.003 > ROOM || width < len * 0.75) break;   // the run must hold most of it
        let mid = runStart + width / 2;
        // it may stick out over the thing before only if that is lower; never past the side of the case
        const leftLimit = (prevHigh > runTop - 0.01 ? runStart : prevStart) + 0.004;
        if (mid - len / 2 < leftLimit) mid = leftLimit + len / 2;
        const rightEnd = mid + len / 2;
        if (rightEnd > W - 0.004) break;
        y += lieDown(b, mid, y); i++; put++;
        x = Math.max(x, rightEnd + 0.003);
      }
    }
    prevHigh = runTop; prevStart = runStart; stackNext = true;
  }
  run(240);
  for (let k = 0; k < 4; k++) { // the bumps
    const v = (k % 2 ? 1 : -1) * (0.12 + rand() * 0.14);
    for (const p of placed) p.body.vel.x += v;
    run(90);
  }
  run(300);
  const rest = Math.max(...placed.map((p) => Math.hypot(p.body.vel.x, p.body.vel.y) + Math.abs(p.body.spin)), 0);
  return { placed, used: i, overlap: world.worstOverlap(), rest };
}
// About a third of people keep it tidy (the last book leans 18-30 degrees); the rest let
// it fall far over (34-60 degrees), which only holds when its bottom is stopped.
const leanHabit = (r) => (r < 0.35 ? 18 + (r / 0.35) * 12 : 34 + ((r - 0.35) / 0.65) * 26);
// A person's habits, made from their own seed.
function habitsFrom(rand) {
  return {
    piles: rand() * 0.2,                               // how often a few books go in lying down
    pileMax: 2 + Math.floor(rand() * 3),               // up to 2-4 books in a pile
    loose: 1,                                          // every full row ends with a leaning book (the name promises it)
    lean: leanHabit(rand()),                           // how far that last book may lean, degrees
    wall: rand() * 0.7,                                // how often it leans on the side of the case
  };
}

// Does the shelf look like its name? Let books fall: something leans or lies.
// Stacked: nothing tilted (lying means within about 4 degrees of flat: 0.95
// let a book rest 10 degrees off on a stack, about 1 shelf in 60). Both: at
// rest, and nothing through anything else.
function looksRight(look, s) {
  const tilt = s.placed.map((p) => Math.abs(Math.sin(p.body.rot)));
  const right = look === 'fall' ? tilt.some((x) => x > 0.1) : tilt.every((x) => x < 0.05 || x > 0.998);
  return right && s.rest < 0.05 && s.overlap < 0.01;
}

self.onmessage = ({ data }) => {
  const { id, look, seed, shelf, W, H, books } = data;
  const fall = look === 'fall';
  const habit = fall ? habitsFrom(randomFrom(seed)) : stackHabitsFrom(randomFrom(`${seed}/flat`));
  // Each shelf has its own numbers, so changing one shelf leaves the others be.
  // A shelf that doesn't look like its name is filled again; from the third go
  // with a book fewer each time, so the one before it has room to lean (a very
  // thick last book just rocks back upright).
  let s = null;
  let offer = books;
  for (let go = 0; go < 6; go += 1) {
    const next = (fall ? fillShelf : fillStacks)(offer, W, H, randomFrom(`${seed}/${look}/${shelf}/${go}`), habit);
    const right = looksRight(look, next);
    if (right || !s) s = next;
    if (right) break;
    if (go > 0 && next.used > 1) offer = offer.slice(0, next.used - 1);
  }
  self.postMessage({ id, used: s.used, rest: s.rest, overlap: s.overlap,
    poses: s.placed.map((p) => [books.indexOf(p.b), Math.round(p.body.pos.x * PX * 10) / 10, Math.round(p.body.pos.y * PX * 10) / 10, Math.round((-p.body.rot * 180 / Math.PI) * 10) / 10]) });
};
