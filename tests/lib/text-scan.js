// Finds words people read that are still written straight into the code,
// instead of coming from the language file (src/renderer/locales/en.json).
// Used by tests/i18n-test.js; `node tests/lib/text-scan.js` lists them.
//
// It reads each file as JavaScript: string literals '...' "..." and the plain
// parts of template literals `...`. From those it keeps what looks like words
// for people: text between HTML tags, the title / aria-label / placeholder /
// alt attributes, and plain sentences. Code-ish strings (class names, ids,
// selectors, keys, CSS) are left out. A line with a `// text-ok` comment is skipped.
const fs = require('fs');
const path = require('path');

// Pull every string piece out of a JS source, with its line number.
function strings(src) {
  const out = [];
  let i = 0; let line = 1;
  const n = src.length;
  let lastSig = ''; // last non-space character outside strings/comments, to tell a regex from a division
  function readTemplate() {
    // At the opening backtick; returns when the closing one is passed.
    i++;
    let buf = ''; let start = line;
    while (i < n) {
      const c = src[i];
      if (c === '\\') { buf += src.slice(i, i + 2); i += 2; continue; }
      if (c === '`') { out.push({ text: buf, line: start, kind: 'tpl' }); i++; return; }
      if (c === '$' && src[i + 1] === '{') {
        out.push({ text: buf, line: start, kind: 'tpl' });
        buf = '';
        i += 2;
        readCode(true);
        start = line;
        continue;
      }
      if (c === '\n') line++;
      buf += c; i++;
    }
  }
  function readCode(inExpr) {
    let depth = 0;
    while (i < n) {
      const c = src[i];
      if (c === '\n') { line++; i++; continue; }
      if (c === ' ' || c === '\t' || c === '\r') { i++; continue; }
      if (c === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') i++; continue; }
      if (c === '/' && src[i + 1] === '*') { i += 2; while (i < n && !(src[i] === '*' && src[i + 1] === '/')) { if (src[i] === '\n') line++; i++; } i += 2; continue; }
      if (c === '"' || c === "'") {
        const q = c; let buf = ''; const start = line; i++;
        while (i < n && src[i] !== q) { if (src[i] === '\\') { buf += src.slice(i, i + 2); i += 2; continue; } if (src[i] === '\n') line++; buf += src[i]; i++; }
        i++;
        out.push({ text: buf, line: start, kind: 'str' });
        lastSig = 'a';
        continue;
      }
      if (c === '`') { readTemplate(); lastSig = 'a'; continue; }
      if (c === '/' && (!lastSig || '(,=:[!&|?{};+-*%<>~^'.includes(lastSig) || /return$|typeof$/.test(src.slice(Math.max(0, i - 7), i).trim()))) {
        // A regular expression: skip it.
        i++; let cls = false;
        while (i < n) { const d = src[i]; if (d === '\\') { i += 2; continue; } if (d === '[') cls = true; else if (d === ']') cls = false; else if (d === '/' && !cls) break; else if (d === '\n') break; i++; }
        i++; while (/[a-z]/.test(src[i] || '')) i++;
        lastSig = 'a';
        continue;
      }
      if (inExpr) {
        if (c === '{') depth++;
        if (c === '}') { if (depth === 0) { i++; return; } depth--; }
      }
      lastSig = c; i++;
    }
  }
  readCode(false);
  return out;
}

const WORDY = /[A-Za-z]{2,}/;
// Strings that are code, not words: class lists, ids, selectors, keys, CSS, paths, urls.
// Every class name in the stylesheet: a string made only of these is a class list.
const CSS_CLASSES = new Set([...fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'renderer', 'styles.css'), 'utf8')
  .matchAll(/\.([a-zA-Z][\w-]*)/g)].map((m) => m[1]));

const TAGS = 'a|b|i|p|li|ul|ol|div|span|button|input|label|select|option|textarea|article|section|header|footer|aside|nav|main|dialog|form|img|svg|kbd|small|details|summary|table|tr|td|th|h[1-6]|body|html';
const SELECTOR_PART = new RegExp(`^(${TAGS}|[>+~*])?([.#][\\w-]+|:{1,2}[\\w-]+(\\([^)]*\\))?|\\[[^\\]]+\\])*$`);

function codeLike(s) {
  const t = s.trim();
  if (!WORDY.test(t)) return true;
  if (/^[a-z][a-zA-Z0-9]*$/.test(t)) return true; // single lower-case word: a key, class or id
  // A class list like "pill-btn ghost": every word is a class from styles.css,
  // or code-shaped (a-hyphen, camelCase). Plain words ("just now") are text.
  if (/^[a-z0-9-]+( [a-z0-9-]+)*$/i.test(t) && t.split(' ').every((w) => CSS_CLASSES.has(w) || /-|[a-z][A-Z]|^\d+$/.test(w))) return true;
  if (/^[.#[:]|^\w+[.#[][\w-]|[{}]|=>|^\.\.\.$/.test(t)) return true; // selectors, code
  if (/;\s*$|^[\w-]+\s*:\s*[^;]+;/.test(t)) return true; // CSS: "color: red; ..." 
  if (/(^|[;\s])--[\w-]+\s*:|^(px|%|em|rem|deg|ms|s)\s*;/.test(t)) return true; // CSS variables: "px; --w: "
  if (/[a-z-]+="/.test(t)) return true; // a piece of an HTML tag: attributes
  if (/^\(.*:.*\)$/.test(t)) return true; // a CSS media query
  // A CSS selector: every part is a tag name, .class, #id, :pseudo, [attr] or > + ~.
  if (t.split(/[\s,]+/).filter(Boolean).every((part) => SELECTOR_PART.test(part))) return true;
  if (/^(https?:|shelf-file:|mailto:|data:)/.test(t)) return true;
  if (/^[\w./-]+\.(js|json|png|jpg|svg|css|html|pdf|exe)$/.test(t)) return true;
  if (/^[A-Z_][A-Z0-9_]*$/.test(t)) return true; // CONSTANT names
  if (/^(Arrow\w+|Escape|Enter|Tab|Backspace|Delete|Home|End|PageUp|PageDown|Control|Shift|Alt|Meta)$/.test(t)) return true; // key names
  if (/^(GET|POST|PATCH|PUT|DELETE)$/.test(t)) return true;
  if (/^((Ctrl|Alt|Shift|Win|Cmd)\+)+\S+$/.test(t)) return true; // a key combination, the same in every language
  return false;
}

// The words in one string piece.
function wordsIn(piece) {
  const found = [];
  const t = piece.text;
  if (/<[a-z][^>]*>|<\/[a-z]|^[^<]*["'\w]>|<[a-z][^>]*$|\b(title|aria-label|placeholder|alt)="/.test(t) && !/^[^<]*\s>\s/.test(t)) {
    // HTML-ish: attributes people read, and text between tags.
    for (const m of t.matchAll(/\b(title|aria-label|placeholder|alt|data-tip|label)="([^"$]*)"/g)) if (!codeLike(m[2])) found.push(m[2].trim());
    const between = t.replace(/<[^>]*>/g, '\u0000').replace(/<[^>]*$/g, '\u0000').replace(/^[^<]*>/, '\u0000');
    for (const part of between.split('\u0000')) {
      const p = part.replace(/&[a-z]+;|&#\d+;/g, ' ').trim();
      // Between tags only words live (never class names), so any word counts.
      if (p && WORDY.test(p) && !/^[^<>]*="[^"]*"?$/.test(p) && !/^\s*[a-z-]+="/.test(p) && !/[{}]/.test(p) && !/="/.test(p) && !/^((Ctrl|Alt|Shift|Win|Cmd)\+)+\S+$/.test(p)) found.push(p);
    }
    return found;
  }
  if (!codeLike(t) && (/\s/.test(t.trim()) || /^[A-Z][a-z]+/.test(t.trim()))) found.push(t.trim());
  return found;
}

function scanFile(file) {
  const src = fs.readFileSync(file, 'utf8');
  const lines = src.split('\n');
  const hits = [];
  for (const piece of strings(src)) {
    if (/\/\/ text-ok\b/.test(lines[piece.line - 1] || '')) continue;
    if (/\/\/ text-ok-next\b/.test(lines[piece.line - 2] || '')) continue; // a marker on the line above (for a multi-line string)
    for (const w of wordsIn(piece)) hits.push({ file, line: piece.line, text: w });
  }
  return hits;
}

function scan(files) {
  return files.flatMap(scanFile);
}

module.exports = { scan, scanFile, strings };

if (require.main === module) {
  const root = path.join(__dirname, '..', '..');
  const dir = path.join(root, 'src', 'renderer');
  const files = (process.argv.slice(2).length ? process.argv.slice(2) : fs.readdirSync(dir).filter((f) => f.endsWith('.js') && f !== 'icons.js').map((f) => path.join(dir, f)));
  const hits = scan(files);
  for (const h of hits) console.log(`${path.relative(root, h.file)}:${h.line}  ${h.text}`);
  console.log(`\n${hits.length} pieces of text in ${new Set(hits.map((h) => h.file)).size} files`);
}
