// A small 2D physics engine for books: rigid boxes with mass, gravity and
// friction. It follows Erin Catto's well-known "Box2D Lite" design (box-box
// contacts, then many small pushes until nothing goes through anything).
// Units: decimetres (10 cm) and seconds. y goes up.
(function () {
  const dot = (a, b) => a.x * b.x + a.y * b.y;
  const crossVV = (a, b) => a.x * b.y - a.y * b.x;
  const crossSV = (s, v) => ({ x: -s * v.y, y: s * v.x });
  const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y });
  const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
  const mul = (s, v) => ({ x: s * v.x, y: s * v.y });
  const neg = (v) => ({ x: -v.x, y: -v.y });
  const mat = (a) => { const c = Math.cos(a), s = Math.sin(a); return { c1: { x: c, y: s }, c2: { x: -s, y: c } }; };
  const mulMV = (m, v) => ({ x: m.c1.x * v.x + m.c2.x * v.y, y: m.c1.y * v.x + m.c2.y * v.y });
  const tr = (m) => ({ c1: { x: m.c1.x, y: m.c2.x }, c2: { x: m.c1.y, y: m.c2.y } });
  const mulMM = (a, b) => ({ c1: mulMV(a, b.c1), c2: mulMV(a, b.c2) });
  const absM = (m) => ({ c1: { x: Math.abs(m.c1.x), y: Math.abs(m.c1.y) }, c2: { x: Math.abs(m.c2.x), y: Math.abs(m.c2.y) } });
  const absV = (v) => ({ x: Math.abs(v.x), y: Math.abs(v.y) });

  let nextId = 1;
  class Body {
    // w = width (x), h = height (y). mass Infinity = never moves (shelf, sides).
    constructor(w, h, mass = Infinity) {
      this.id = nextId++;
      this.size = { x: w, y: h };
      this.pos = { x: 0, y: 0 }; this.rot = 0;
      this.vel = { x: 0, y: 0 }; this.spin = 0;
      this.friction = 0.6;
      if (mass < Infinity) { this.invMass = 1 / mass; this.invI = 12 / (mass * (w * w + h * h)); }
      else { this.invMass = 0; this.invI = 0; }
    }
    corners() {
      const m = mat(this.rot), hx = this.size.x / 2, hy = this.size.y / 2;
      return [[-hx, -hy], [hx, -hy], [hx, hy], [-hx, hy]].map(([x, y]) => add(this.pos, mulMV(m, { x, y })));
    }
    reach() { const c = Math.abs(Math.cos(this.rot)), s = Math.abs(Math.sin(this.rot)); return { x: c * this.size.x / 2 + s * this.size.y / 2, y: s * this.size.x / 2 + c * this.size.y / 2 }; }
  }

  // ---- Box against box: where they touch ------------------------------------------
  const NO = 0, E1 = 1, E2 = 2, E3 = 3, E4 = 4;
  const fp0 = () => ({ in1: NO, out1: NO, in2: NO, out2: NO });
  const key = (f) => f.in1 | (f.out1 << 4) | (f.in2 << 8) | (f.out2 << 12);
  function flip(f) { return { in1: f.in2, in2: f.in1, out1: f.out2, out2: f.out1 }; }
  function clip(vIn, normal, offset, edge) {
    const out = [];
    const d0 = dot(normal, vIn[0].v) - offset, d1 = dot(normal, vIn[1].v) - offset;
    if (d0 <= 0) out.push(vIn[0]);
    if (d1 <= 0) out.push(vIn[1]);
    if (d0 * d1 < 0) {
      const t = d0 / (d0 - d1);
      const v = add(vIn[0].v, mul(t, sub(vIn[1].v, vIn[0].v)));
      if (d0 > 0) out.push({ v, fp: { ...vIn[0].fp, in1: edge, in2: NO } });
      else out.push({ v, fp: { ...vIn[1].fp, out1: edge, out2: NO } });
    }
    return out;
  }
  function incident(h, pos, R, normal) {
    const n = neg(mulMV(tr(R), normal)), a = absV(n);
    let c;
    if (a.x > a.y) {
      c = n.x > 0
        ? [{ v: { x: h.x, y: -h.y }, fp: { ...fp0(), in2: E3, out2: E4 } }, { v: { x: h.x, y: h.y }, fp: { ...fp0(), in2: E4, out2: E1 } }]
        : [{ v: { x: -h.x, y: h.y }, fp: { ...fp0(), in2: E1, out2: E2 } }, { v: { x: -h.x, y: -h.y }, fp: { ...fp0(), in2: E2, out2: E3 } }];
    } else {
      c = n.y > 0
        ? [{ v: { x: h.x, y: h.y }, fp: { ...fp0(), in2: E4, out2: E1 } }, { v: { x: -h.x, y: h.y }, fp: { ...fp0(), in2: E1, out2: E2 } }]
        : [{ v: { x: -h.x, y: -h.y }, fp: { ...fp0(), in2: E2, out2: E3 } }, { v: { x: h.x, y: -h.y }, fp: { ...fp0(), in2: E3, out2: E4 } }];
    }
    c.forEach((p) => { p.v = add(pos, mulMV(R, p.v)); });
    return c;
  }
  function collide(A, B) {
    const hA = mul(0.5, A.size), hB = mul(0.5, B.size);
    const RA = mat(A.rot), RB = mat(B.rot), RAT = tr(RA), RBT = tr(RB);
    const dp = sub(B.pos, A.pos), dA = mulMV(RAT, dp), dB = mulMV(RBT, dp);
    const C = mulMM(RAT, RB), absC = absM(C), absCT = tr(absC);
    const faceA = sub(sub(absV(dA), hA), mulMV(absC, hB));
    if (faceA.x > 0 || faceA.y > 0) return [];
    const faceB = sub(sub(absV(dB), mulMV(absCT, hA)), hB);
    if (faceB.x > 0 || faceB.y > 0) return [];
    let axis = 0, sep = faceA.x, normal = dA.x > 0 ? RA.c1 : neg(RA.c1);
    const rel = 0.95, abs = 0.01;
    if (faceA.y > rel * sep + abs * hA.y) { axis = 1; sep = faceA.y; normal = dA.y > 0 ? RA.c2 : neg(RA.c2); }
    if (faceB.x > rel * sep + abs * hB.x) { axis = 2; sep = faceB.x; normal = dB.x > 0 ? RB.c1 : neg(RB.c1); }
    if (faceB.y > rel * sep + abs * hB.y) { axis = 3; sep = faceB.y; normal = dB.y > 0 ? RB.c2 : neg(RB.c2); }
    let front, side, frontN, sideN, negE, posE, inc;
    if (axis === 0) { frontN = normal; front = dot(A.pos, frontN) + hA.x; sideN = RA.c2; side = dot(A.pos, sideN); negE = E3; posE = E1; inc = incident(hB, B.pos, RB, frontN); side = [-side + hA.y, side + hA.y]; }
    else if (axis === 1) { frontN = normal; front = dot(A.pos, frontN) + hA.y; sideN = RA.c1; side = dot(A.pos, sideN); negE = E2; posE = E4; inc = incident(hB, B.pos, RB, frontN); side = [-side + hA.x, side + hA.x]; }
    else if (axis === 2) { frontN = neg(normal); front = dot(B.pos, frontN) + hB.x; sideN = RB.c2; side = dot(B.pos, sideN); negE = E3; posE = E1; inc = incident(hA, A.pos, RA, frontN); side = [-side + hB.y, side + hB.y]; }
    else { frontN = neg(normal); front = dot(B.pos, frontN) + hB.y; sideN = RB.c1; side = dot(B.pos, sideN); negE = E2; posE = E4; inc = incident(hA, A.pos, RA, frontN); side = [-side + hB.x, side + hB.x]; }
    const c1 = clip(inc, neg(sideN), side[0], negE);
    if (c1.length < 2) return [];
    const c2 = clip(c1, sideN, side[1], posE);
    if (c2.length < 2) return [];
    const out = [];
    for (const cp of c2) {
      const s = dot(frontN, cp.v) - front;
      if (s <= 0) {
        const fp = axis >= 2 ? flip(cp.fp) : cp.fp;
        out.push({ sep: s, normal, pos: sub(cp.v, mul(s, frontN)), key: key(fp), Pn: 0, Pt: 0 });
      }
    }
    return out;
  }

  // ---- A pair of touching bodies, pushed apart a little at a time ---------------------
  const SLOP = 0.003, BIAS = 0.2;
  class Pair {
    constructor(a, b) { this.a = a; this.b = b; this.friction = Math.sqrt(a.friction * b.friction); this.contacts = []; }
    update(cs) {
      for (const c of cs) { const old = this.contacts.find((o) => o.key === c.key); if (old) { c.Pn = old.Pn; c.Pt = old.Pt; } }
      this.contacts = cs;
    }
    pre(invDt) {
      const { a, b } = this;
      for (const c of this.contacts) {
        c.r1 = sub(c.pos, a.pos); c.r2 = sub(c.pos, b.pos);
        const rn1 = dot(c.r1, c.normal), rn2 = dot(c.r2, c.normal);
        c.mN = 1 / (a.invMass + b.invMass + a.invI * (dot(c.r1, c.r1) - rn1 * rn1) + b.invI * (dot(c.r2, c.r2) - rn2 * rn2));
        const t = { x: c.normal.y, y: -c.normal.x };
        const rt1 = dot(c.r1, t), rt2 = dot(c.r2, t);
        c.mT = 1 / (a.invMass + b.invMass + a.invI * (dot(c.r1, c.r1) - rt1 * rt1) + b.invI * (dot(c.r2, c.r2) - rt2 * rt2));
        c.bias = -BIAS * invDt * Math.min(0, c.sep + SLOP);
        const P = add(mul(c.Pn, c.normal), mul(c.Pt, t));
        this.push(c, P);
      }
    }
    push(c, P) {
      const { a, b } = this;
      a.vel.x -= a.invMass * P.x; a.vel.y -= a.invMass * P.y; a.spin -= a.invI * crossVV(c.r1, P);
      b.vel.x += b.invMass * P.x; b.vel.y += b.invMass * P.y; b.spin += b.invI * crossVV(c.r2, P);
    }
    // The part that runs most: plain numbers only, no new objects.
    solve() {
      const { a, b, contacts, friction } = this;
      const av = a.vel, bv = b.vel, ia = a.invMass, ib = b.invMass, Ia = a.invI, Ib = b.invI;
      for (let n = 0; n < contacts.length; n++) {
        const c = contacts[n], r1 = c.r1, r2 = c.r2, nx = c.normal.x, ny = c.normal.y;
        let dx = bv.x - b.spin * r2.y - av.x + a.spin * r1.y;
        let dy = bv.y + b.spin * r2.x - av.y - a.spin * r1.x;
        const Pn0 = c.Pn;
        c.Pn = Math.max(Pn0 + c.mN * (-(dx * nx + dy * ny) + c.bias), 0);
        let d = c.Pn - Pn0, px = d * nx, py = d * ny;
        av.x -= ia * px; av.y -= ia * py; a.spin -= Ia * (r1.x * py - r1.y * px);
        bv.x += ib * px; bv.y += ib * py; b.spin += Ib * (r2.x * py - r2.y * px);
        dx = bv.x - b.spin * r2.y - av.x + a.spin * r1.y;
        dy = bv.y + b.spin * r2.x - av.y - a.spin * r1.x;
        const max = friction * c.Pn, Pt0 = c.Pt;
        c.Pt = Math.max(-max, Math.min(max, Pt0 - c.mT * (dx * ny - dy * nx)));
        d = c.Pt - Pt0; px = d * ny; py = -d * nx;
        av.x -= ia * px; av.y -= ia * py; a.spin -= Ia * (r1.x * py - r1.y * px);
        bv.x += ib * px; bv.y += ib * py; b.spin += Ib * (r2.x * py - r2.y * px);
      }
    }
  }

  class World {
    constructor(gravity = -98) { this.g = gravity; this.bodies = []; this.pairs = new Map(); this.iterations = 24; }
    add(b) { this.bodies.push(b); return b; }
    step(dt) {
      const bs = this.bodies;
      const reach = bs.map((b) => b.reach());
      for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) {
        const a = bs[i], b = bs[j];
        if (!a.invMass && !b.invMass) continue;
        const k = a.id * 100000 + b.id;
        const ra = reach[i], rb = reach[j];
        const near = Math.abs(a.pos.x - b.pos.x) <= ra.x + rb.x + 0.01 && Math.abs(a.pos.y - b.pos.y) <= ra.y + rb.y + 0.01;
        const cs = near ? collide(a, b) : [];
        if (cs.length) { let p = this.pairs.get(k); if (!p) { p = new Pair(a, b); this.pairs.set(k, p); } p.update(cs); }
        else this.pairs.delete(k);
      }
      const damp = 1 - 0.4 * dt;
      for (const b of bs) {
        if (!b.invMass) continue;
        b.vel.y += dt * this.g;
        b.vel.x *= damp; b.vel.y *= damp; b.spin *= damp;
      }
      const invDt = 1 / dt;
      for (const p of this.pairs.values()) p.pre(invDt);
      const touching = [...this.pairs.values()];
      for (let k = 0; k < this.iterations; k++) for (let n = 0; n < touching.length; n++) touching[n].solve();
      for (const b of bs) {
        if (!b.invMass) continue;
        b.pos = add(b.pos, mul(dt, b.vel)); b.rot += dt * b.spin;
      }
    }
    // The fastest anything moves right now.
    speed() {
      let m = 0;
      for (const b of this.bodies) if (b.invMass) m = Math.max(m, Math.abs(b.vel.x) + Math.abs(b.vel.y) + Math.abs(b.spin));
      return m;
    }
    // Deepest overlap between any two bodies (to check the result).
    worstOverlap() {
      let w = 0;
      const bs = this.bodies;
      for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) {
        if (!bs[i].invMass && !bs[j].invMass) continue;
        for (const c of collide(bs[i], bs[j])) w = Math.max(w, -c.sep);
      }
      return w;
    }
  }
  globalThis.Physics = { Body, World };
})();
