// Anonymous counts (3.4.0). Shelfish is made by one person; these few numbers
// say how many people use it and which parts, so the right things get better.
//
// All the code that builds and sends the message is ONE short file anyone can
// read: src/counting/counting.js, copied into the data folder as counting.js.
// This module only:
// - puts that file in the data folder (once; an update puts the official one
//   back, but never after you deleted it: that is remembered in counts.json);
// - runs it only if it is exactly the official file (sha256), in a closed box
//   (vm with nothing of ours inside: no require, no files, no shelf), handing
//   it plain numbers; the box can only ask to send one text to one address,
//   and that text must be exactly those numbers, or nothing leaves;
// - remembers which parts were opened (counts.json, never in shelf.json).
// Sent at most once a day, and only after the letter that says so was shown.
// Off: nothing is counted or sent, and this device's random number is erased.
// What was already sent stays with the developer (it can't be traced back).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const vm = require('vm');

const OFFICIAL_FILE = path.join(__dirname, 'counting', 'counting.js');
const ADDRESS = 'https://shelfish-reports.shelfish-contact.workers.dev/count';
// The parts that are counted (anything else is ignored).
const PARTS = ['home', 'books', 'library', 'gallery', 'shelf', 'log', 'book', 'add', 'edit', 'search', 'import', 'backups'];
const SYSTEMS = { win32: 'windows', linux: 'linux', darwin: 'mac' };

const sha = (text) => crypto.createHash('sha256').update(text).digest('hex');
const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const bucket = (n) => (n <= 0 ? '0' : n <= 10 ? '1-10' : n <= 100 ? '11-100' : '100+');

// Runs counting.js in a closed box. Only text goes in (the numbers, as JSON)
// and only text comes out, so the file never touches anything of the app.
function runInBox(source, numbers) {
  const box = vm.createContext(Object.create(null), { codeGeneration: { strings: false, wasm: false }, microtaskMode: 'afterEvaluate' });
  const input = JSON.stringify(JSON.stringify(numbers));
  vm.runInContext(`${source}
;var __out = { asked: [], body: null };
count(JSON.parse(${input}), (url, body) => { __out.asked.push([String(url), String(body)]); })
  .then((b) => { __out.body = String(b); });`, box, { timeout: 1000, filename: 'counting.js' });
  return JSON.parse(vm.runInContext('JSON.stringify(__out)', box, { timeout: 1000 }));
}

// letter: false keeps the letter from showing (tests that aren't about it).
function createCounts({ dir, version, isOn, shelfSize, send, platform = process.platform, test = false, letter = true, now = () => new Date(), log = () => {} }) {
  const file = path.join(dir, 'counting.js');
  const stateFile = path.join(dir, 'counts.json');
  const official = fs.readFileSync(OFFICIAL_FILE, 'utf8');
  const officialSha = sha(official);
  // counts.json: this device only (never synced, never in backups of shelf.json).
  //   id        the random number ('' until the first message, erased when off)
  //   placed    counting.js was put here once      deleted  you deleted it
  //   version   the app version that placed it     introSeen  the letter was shown
  //   used      { 'YYYY-MM-DD': { part: n } } since the last message
  //   lastSent, lastBody  the last message, for "See what was sent"
  let st = { id: '', placed: false, deleted: false, version: '', introSeen: false, used: {}, lastSent: '', lastBody: '' };
  try {
    const saved = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
    if (saved && typeof saved === 'object') st = { ...st, ...saved, used: saved.used && typeof saved.used === 'object' ? saved.used : {} };
  } catch { /* none yet */ }
  let timer = null;
  let sending = false;

  function writeState() {
    clearTimeout(timer);
    timer = null;
    try {
      fs.writeFileSync(`${stateFile}.tmp`, JSON.stringify(st, null, 1));
      fs.renameSync(`${stateFile}.tmp`, stateFile);
    } catch (err) {
      log(`counts.json not saved: ${err.message}`);
    }
  }
  const saveSoon = () => { if (!timer) timer = setTimeout(writeState, 2000); };

  function putOfficial() {
    fs.writeFileSync(file, official);
    Object.assign(st, { placed: true, deleted: false, version });
  }

  // At start: put the file here the first time; after an update, put the
  // official one back (a changed file too); never after you deleted it.
  function setup() {
    if (test) return;
    try {
      const there = fs.existsSync(file);
      if (st.deleted) return;
      if (!there && st.placed) st.deleted = true; // you deleted it
      else if (!there || st.version !== version) putOfficial();
      writeState();
    } catch (err) {
      log(`counting.js not placed: ${err.message}`);
    }
  }

  // 'on' | 'off' | 'changed' | 'deleted' | 'test'
  function stateNow() {
    if (test) return 'test';
    if (st.deleted) return 'deleted';
    let text = null;
    try { text = fs.readFileSync(file, 'utf8'); } catch { /* missing */ }
    if (text === null) {
      if (st.placed) {
        st.deleted = true; // deleted while the app was open
        writeState();
      }
      return 'deleted';
    }
    if (sha(text) !== officialSha) return 'changed';
    return isOn() ? 'on' : 'off';
  }

  function status() {
    const state = stateNow();
    return {
      state, on: isOn(), introSeen: st.introSeen, letter: letter && !st.introSeen && state === 'on',
      lastSent: st.lastSent, lastBody: st.lastBody, file, address: ADDRESS, parts: PARTS,
    };
  }

  function use(part) {
    if (!PARTS.includes(part) || stateNow() !== 'on') return;
    const day = dayKey(now());
    const counts = st.used[day] || (st.used[day] = {});
    counts[part] = Math.min(100000, (counts[part] || 0) + 1);
    saveSoon();
  }

  // Off: forget this device's random number and anything not sent yet.
  function turnedOff() {
    Object.assign(st, { id: '', used: {} });
    writeState();
  }

  function introShown() {
    st.introSeen = true;
    writeState();
  }

  // "Put the file back": the official file again, counting can run.
  function restore() {
    putOfficial();
    writeState();
  }

  function code() {
    let text = null;
    try { text = fs.readFileSync(file, 'utf8'); } catch { /* deleted */ }
    return { text: text === null ? official : text, here: text !== null, official: text === null || sha(text) === officialSha, sha: officialSha };
  }

  // Once a day: the days before today become one message. Nothing on the day
  // counting starts (the first message goes the next day the app is open).
  async function tick() {
    if (sending || !st.introSeen || stateNow() !== 'on') return null;
    const today = dayKey(now());
    const days = Object.keys(st.used).filter((d) => d < today).sort();
    if (!days.length) return null;
    const used = {};
    for (const d of days) for (const [part, n] of Object.entries(st.used[d] || {})) if (PARTS.includes(part)) used[part] = (used[part] || 0) + n;
    if (!st.id) st.id = crypto.randomBytes(4).toString('hex');
    const numbers = { id: st.id, version, system: SYSTEMS[platform] || 'other', shelf: bucket(shelfSize()), used };
    let out;
    try {
      out = runInBox(fs.readFileSync(file, 'utf8'), numbers);
    } catch (err) {
      log(`counting.js did not run: ${err.message}`);
      return null;
    }
    // The only thing that may leave: these numbers, to this address, once.
    const expected = JSON.stringify(numbers);
    if (out.asked.length !== 1 || out.asked[0][0] !== ADDRESS || out.asked[0][1] !== expected) {
      log('counting.js asked for something else: nothing was sent');
      return null;
    }
    sending = true;
    try {
      if (!(await send(expected))) return null;
      for (const d of days) delete st.used[d];
      Object.assign(st, { lastSent: now().toISOString(), lastBody: expected });
      writeState();
      return expected;
    } finally {
      sending = false;
    }
  }

  return { setup, status, use, turnedOff, introShown, restore, code, tick, flush: writeState, file };
}

module.exports = { createCounts, runInBox, ADDRESS, PARTS, bucket };
