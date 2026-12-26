// The password lock for what Shelfish puts in your Google Drive (the shared
// sync copy, the daily backups and the pictures). With it on, Drive only holds
// scrambled bytes: not even Google can read them.
//
// How it works, in plain steps:
// - One random key (32 bytes) locks every file.
// - That key is itself locked twice and kept in Drive as shelf-lock.json:
//   once with your password, once with a recovery code shown to you once.
//   Either one unlocks it, so a new device needs only one of them.
// - Each device that unlocked keeps the key, sealed by Windows (drive-lock.json,
//   never in shelf.json, backups or exports). So a device that is already in
//   can set a new password without the old one ("forgot password").
//
// Standard building blocks only, so the phone app can do exactly the same
// (Web Crypto has both): PBKDF2-SHA256 (600,000 rounds) turns a password into a
// key; AES-256-GCM locks, and notices any change to a locked file.
//
// A locked file's bytes: "SHLK1" (5) + key id (8) + iv (12) + tag (16) + data.
// The first 13 bytes are also checked by AES-GCM (additional data), so the
// key id can't be swapped.
const crypto = require('crypto');

const MAGIC = Buffer.from('SHLK1'); // text-ok: bytes at the start of a locked file
const ROUNDS = 600000;
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I/L: easy to copy by hand
const MIN_PASSWORD = 8;

const newKey = () => crypto.randomBytes(32);
const keyId = (key) => crypto.createHash('sha256').update(key).digest('hex').slice(0, 16);

// 24 characters in groups of four: ABCD-EFGH-... (about 119 bits).
function newRecoveryCode() {
  let code = '';
  for (let i = 0; i < 24; i++) code += CODE_CHARS[crypto.randomInt(CODE_CHARS.length)];
  return code.match(/.{4}/g).join('-');
}
// Typed back in any case, with or without spaces and dashes.
const cleanCode = (code) => String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

const derive = (secret, salt, rounds) => new Promise((resolve, reject) => {
  crypto.pbkdf2(String(secret).normalize('NFKC'), salt, rounds, 32, 'sha256', (err, key) => (err ? reject(err) : resolve(key)));
});

// The key, locked with a password or a code: { kdf, rounds, salt, iv, tag, data } (base64).
async function wrap(key, secret) {
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', await derive(secret, salt, ROUNDS), iv);
  const data = Buffer.concat([cipher.update(key), cipher.final()]);
  const b64 = (b) => b.toString('base64');
  return { kdf: 'pbkdf2-sha256', rounds: ROUNDS, salt: b64(salt), iv: b64(iv), tag: b64(cipher.getAuthTag()), data: b64(data) };
}

// The key, or null when the secret is wrong (or the wrapping was changed).
async function unwrap(wrapped, secret) {
  try {
    if (!wrapped || wrapped.kdf !== 'pbkdf2-sha256') return null;
    const rounds = Number(wrapped.rounds);
    if (!Number.isInteger(rounds) || rounds < 100000 || rounds > 10000000) return null;
    const b = (s) => Buffer.from(String(s), 'base64');
    const decipher = crypto.createDecipheriv('aes-256-gcm', await derive(secret, b(wrapped.salt), rounds), b(wrapped.iv));
    decipher.setAuthTag(b(wrapped.tag));
    const key = Buffer.concat([decipher.update(b(wrapped.data)), decipher.final()]);
    return key.length === 32 ? key : null;
  } catch {
    return null;
  }
}

// shelf-lock.json: what Drive keeps so a new device can get the key.
async function makeLock(key, password, recovery) {
  return {
    shelfishLock: 1,
    keyId: keyId(key),
    password: await wrap(key, password),
    recovery: await wrap(key, cleanCode(recovery)),
    changedAt: new Date().toISOString(),
  };
}
const looksLikeLock = (doc) => Boolean(doc && doc.shelfishLock === 1 && typeof doc.keyId === 'string' && doc.password && doc.recovery);

// The password first, then the same words as a recovery code.
async function unlockWith(doc, secret) {
  if (!looksLikeLock(doc)) return null;
  const key = (await unwrap(doc.password, secret)) || (await unwrap(doc.recovery, cleanCode(secret)));
  return key && keyId(key) === doc.keyId ? key : null;
}

function sealBytes(bytes, key) {
  const head = Buffer.concat([MAGIC, Buffer.from(keyId(key), 'hex')]);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(head);
  const data = Buffer.concat([cipher.update(bytes), cipher.final()]);
  return Buffer.concat([head, iv, cipher.getAuthTag(), data]);
}
const isSealed = (bytes) => Buffer.isBuffer(bytes) && bytes.length >= 41 && bytes.subarray(0, 5).equals(MAGIC);
const sealedKeyId = (bytes) => (isSealed(bytes) ? bytes.subarray(5, 13).toString('hex') : '');

// The original bytes; throws when the key is another one or the file was changed.
function openBytes(bytes, key) {
  if (!isSealed(bytes) || sealedKeyId(bytes) !== keyId(key)) throw new Error('locked with another key'); // text-ok: caught by the caller
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, bytes.subarray(13, 25));
  decipher.setAAD(bytes.subarray(0, 13));
  decipher.setAuthTag(bytes.subarray(25, 41));
  return Buffer.concat([decipher.update(bytes.subarray(41)), decipher.final()]);
}

module.exports = {
  MIN_PASSWORD, newKey, keyId, newRecoveryCode, cleanCode, wrap, unwrap, makeLock, looksLikeLock, unlockWith,
  sealBytes, isSealed, sealedKeyId, openBytes,
};
