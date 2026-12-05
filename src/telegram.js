// Phone inbox: share links, reels, photos or a few words to your own Telegram
// bot, and they turn up in Shelf's inbox. No server: while Shelf is open it
// asks Telegram for new messages (one long-poll request at a time). Messages
// sent while the PC is off or offline wait in Telegram until then.
//
// Pairing: the first chat that sends /start to the bot becomes its owner;
// messages from anyone else are ignored.
// SHELF_TELEGRAM_API points at a fake Telegram server in tests.
const API = process.env.SHELF_TELEGRAM_API || 'https://api.telegram.org';
const POLL_SECONDS = 50; // Telegram holds the request open until a message or this many seconds
const RETRY_MS = 30000; // after an error (offline, wrong token)
const URL_RE = /https?:\/\/[^\s<>"]+/gi;
// Links whose content is inside a video the app can't read: saved as "to check".
const REEL_RE = /instagram\.com\/(reels?|p|tv)\/|tiktok\.com\/|youtube\.com\/shorts\/|facebook\.com\/(reel|watch)|fb\.watch\//i;

async function call(token, method, params = {}, timeoutMs = 15000) {
  const res = await fetch(`${API}/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(params),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const body = await res.json().catch(() => ({}));
  if (!body.ok) throw new Error(body.description || `Telegram answered ${res.status}`);
  return body.result;
}

// onSaved(items): called after new items are saved; onStatus(): the state changed.
function createTelegram({ store, onSaved, onStatus }) {
  let run = 0; // bumped on every start/stop so an old loop knows to quit
  let lastError = '';

  const settings = () => store.getAll().settings.telegram;
  const update = (changes) => store.setSetting('telegram', { ...settings(), ...changes });

  // paused: the bot still belongs to the original Shelf (set when the shelf was
  // copied over). "Use it here" in Settings clears it.
  function start() {
    const mine = ++run;
    if (settings().token && !settings().paused) loop(mine);
  }

  function stop() {
    run += 1;
  }

  async function loop(mine) {
    while (mine === run && settings().token && !settings().paused) {
      try {
        const { token, offset } = settings();
        const updates = await call(token, 'getUpdates', { offset, timeout: POLL_SECONDS, allowed_updates: ['message'] }, (POLL_SECONDS + 15) * 1000);
        if (mine !== run) return;
        const saved = [];
        for (const u of updates) {
          if (u.message) saved.push(...(await handle(token, u.message)));
          update({ offset: u.update_id + 1 });
        }
        if (lastError) {
          lastError = '';
          onStatus();
        }
        if (saved.length) onSaved(saved);
      } catch (err) {
        if (mine !== run) return;
        lastError = err.message;
        onStatus();
        await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
      }
    }
  }

  async function reply(token, chatId, text) {
    await call(token, 'sendMessage', { chat_id: chatId, text }).catch(() => {});
  }

  async function handle(token, msg) {
    const owner = settings().chatId;
    const text = (msg.text || msg.caption || '').trim();
    if (!owner) {
      if (!text.startsWith('/start')) return [];
      update({ chatId: msg.chat.id });
      onStatus();
      await reply(token, msg.chat.id, 'Connected to Shelf. Share links, reels, photos or a few words here and they appear in your Shelf inbox.');
      return [];
    }
    if (msg.chat.id !== owner) return []; // not your chat
    if (text.startsWith('/start')) {
      await reply(token, owner, 'Already connected. Share anything here and it goes to your Shelf inbox.');
      return [];
    }
    const saved = await saveMessage(token, msg, text);
    if (saved.length) await reply(token, owner, `Saved to Shelf: ${saved.map((item) => item.title || item.url).join(', ')}`);
    return saved;
  }

  async function saveMessage(token, msg, text) {
    const urls = [...new Set(text.match(URL_RE) || [])];
    const words = text.replace(URL_RE, ' ').replace(/\s+/g, ' ').trim();
    const base = { category: store.getAll().categories[0].id, status: 'want', time: 'quick', inbox: true };
    const saved = [];

    if (msg.photo && msg.photo.length) {
      const photo = await downloadPhoto(token, msg.photo[msg.photo.length - 1].file_id);
      if (photo) {
        saved.push(store.saveItem({
          ...base, ...photo, image: `shelf-file://files/${encodeURIComponent(photo.file)}`,
          title: words.slice(0, 120) || 'Photo from your phone', note: words.length > 120 ? words : '',
        }));
      }
    }
    for (const url of urls) {
      if (store.getAll().items.some((item) => item.url === url)) continue; // already on the shelf
      const reel = REEL_RE.test(url);
      saved.push(store.saveItem({
        ...base, url, note: words,
        title: reel ? (words.slice(0, 120) || 'Reel to check') : '',
        tags: reel ? ['reel'] : [],
      }));
    }
    if (!urls.length && !(msg.photo && msg.photo.length) && words) {
      saved.push(store.saveItem({ ...base, title: words.slice(0, 120), note: words.length > 120 ? words : '' }));
    }
    return saved;
  }

  async function downloadPhoto(token, fileId) {
    try {
      const file = await call(token, 'getFile', { file_id: fileId });
      const res = await fetch(`${API}/file/bot${token}/${file.file_path}`, { signal: AbortSignal.timeout(30000) });
      if (!res.ok) return null;
      const found = (file.file_path.match(/\.\w+$/) || ['.jpg'])[0].toLowerCase();
      const ext = ['.jpg', '.jpeg', '.png', '.webp', '.gif'].includes(found) ? found : '.jpg'; // only picture types
      return store.addPhoto(Buffer.from(await res.arrayBuffer()), ext);
    } catch {
      return null;
    }
  }

  return {
    start,

    // Checks the token with Telegram, then starts listening. Throws if it's wrong.
    async connect(token) {
      const clean = String(token || '').trim();
      const me = await call(clean, 'getMe');
      stop();
      update({ token: clean, bot: me.username, chatId: 0, offset: 0, paused: false });
      lastError = '';
      start();
      return this.status();
    },

    // Takes the bot over from the original Shelf (disconnect it there first).
    resume() {
      stop();
      update({ paused: false });
      lastError = '';
      start();
      return this.status();
    },

    disconnect() {
      stop();
      update({ token: '', bot: '', chatId: 0, offset: 0, paused: false });
      lastError = '';
      return this.status();
    },

    // A message from Shelf itself (what you saved for today). Only when the bot
    // is connected here, knows your chat, and isn't paused. True if sent.
    async notify(text) {
      const { token, chatId, paused } = settings();
      if (!token || !chatId || paused) return false;
      await reply(token, chatId, text);
      return true;
    },

    status() {
      const { token, bot, chatId, paused } = settings();
      return { connected: Boolean(token), bot, paired: Boolean(chatId), paused: Boolean(token && paused), error: lastError };
    },
  };
}

module.exports = { createTelegram };
