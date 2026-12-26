// Full app test 3 of 5: the Add / Edit window. Every field, chip and button,
// for a link and for a book (cover search, size, colour), then saving,
// checking what was saved, deleting, cancelling and the checks on bad input.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { start } = require('./lib/kit');

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'full-editor-'));
const pdf = path.join(scratch, 'Course notes.pdf');
fs.writeFileSync(pdf, '%PDF-1.4 test file');

start('full-editor').then(async (t) => {
  const { js, click, key, type, step, until, saved, savedSoon, toasts, clearToasts, go, wait } = t;
  const ed = (sel) => `#editor ${sel}`;
  const draft = (expr) => js(`editor.item.${expr}`);
  const segOn = (field) => js(`(document.querySelector('#editor .seg[data-field="${field}"] .on') || {}).dataset?.value ?? null`);
  const newest = () => saved().items.slice().sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))[0];
  try {
    await go('shelf');
    t.png && fs.writeFileSync(path.join(scratch, 'picture.png'), t.png);

    // --- A new link, every field ------------------------------------------------------------
    t.clip.text = 'https://example.test/my-article';
    await step('action:add', 'Add opens with the copied link; the page title fills in', async () => {
      await click('.page-head [data-action="add"]');
      return [await until(`$('#editor').open && $('#editor [name=title]').value === 'Page my article'`), await js(`$('#editor [name=title]').value`)];
    });
    await step('ed:preview', 'the page\'s picture shows in the preview', async () => until(`!!document.querySelector('#ed-preview img')`));
    await step('ed:title', 'typing a title of your own', async () => {
      await t.retype(ed('[name=title]'), 'My own title');
      return (await draft('title')) === 'My own title';
    });
    await step('ed:note', 'Why I saved it', async () => {
      await click(ed('[name=note]'));
      await type('A friend said so');
      return (await draft('note')) === 'A friend said so';
    });
    const cats = await js(`[...document.querySelectorAll('#editor .seg[data-field="category"] [data-value]')].map((b) => b.dataset.value)`);
    for (const c of cats) {
      await step('ed:category', `category chip "${c}"`, async () => {
        await click(ed(`.seg[data-field="category"] [data-value="${c}"]`));
        return (await draft('category')) === c && (await segOn('category')) === c;
      });
    }
    await step('ed:new-cat', '+ New: type a name, Enter: a new category, chosen', async () => {
      await click(ed('[data-ed="new-cat"]'));
      await type('Bansuri');
      await key('Enter');
      const ok = await until(`state.data.categories.some((c) => c.name === 'Bansuri') && editor.item.category === state.data.categories.find((c) => c.name === 'Bansuri').id`);
      return [ok && (await js(`$('#editor').open`)), 'the window must stay open'];
    });
    // "Not now" (owned) is only offered for books: it must be hidden here.
    await step('ed:status-owned-hidden', '"Not now" isn\'t offered for a link', async () => js(`document.querySelector('#editor .seg[data-field="status"] [data-value="owned"]').offsetParent === null`));
    for (const s of await js(`[...document.querySelectorAll('#editor .seg[data-field="status"] [data-value]')].filter((b) => b.offsetParent).map((b) => b.dataset.value)`)) {
      await step('ed:status', `status chip "${s}"`, async () => {
        await click(ed(`.seg[data-field="status"] [data-value="${s}"]`));
        return (await draft('status')) === s && (await js(`$('#editor-form').dataset.status`)) === s;
      });
    }
    await click(ed('.seg[data-field="status"] [data-value="doing"]'));
    await step('ed:progress', 'In progress shows "Where I am"', async () => {
      await click(ed('[name=progress]'));
      await type('ep 2');
      return (await draft('progress')) === 'ep 2';
    });
    for (const time of await js(`[...document.querySelectorAll('#editor .seg[data-field="time"] [data-value]')].map((b) => b.dataset.value)`)) {
      await step('ed:time', `how long "${time}"`, async () => {
        await click(ed(`.seg[data-field="time"] [data-value="${time}"]`));
        return (await draft('time')) === time;
      });
    }
    await click(ed('.seg[data-field="status"] [data-value="want"]'));
    const laters = await js(`[...document.querySelectorAll('#editor .seg[data-field="later"] [data-value]')].map((b) => b.dataset.value)`);
    for (const day of laters) {
      await step('ed:later', `come back "${day || 'any time'}"`, async () => {
        await click(ed(`.seg[data-field="later"] [data-value="${day}"]`));
        return (await draft('later')) === day;
      });
    }
    await step('ed:later-day', 'or pick any day in the calendar (3.4.0: no browser date box)', async () => {
      await click(ed('[data-ed="later-day"]'));
      await until(`!!document.querySelector('#editor .day-pick')`);
      const day = await js(`(() => { const d = new Date(); d.setDate(d.getDate() + 12); return dayKey(d); })()`);
      if (!(await js(`!!document.querySelector('.day-pick [data-pick-day="${day}"]')`))) await click('.day-pick [data-pick-month="1"]');
      await click(`.day-pick [data-pick-day="${day}"]`);
      return [(await draft('later')) === day, day];
    });
    await click(ed('.seg[data-field="later"] [data-value=""]'));

    t.answers.open = [pdf];
    await step('ed:attach', 'Attach a file', async () => {
      await click(ed('[data-ed="attach"]'));
      return until(`editor.item.fileName === 'Course notes.pdf' && !!document.querySelector('#editor [data-ed="open-file"]')`);
    });
    await step('ed:open-file', 'Open the attached file', async () => {
      t.calls.openPath.length = 0;
      await click(ed('[data-ed="open-file"]'));
      return [t.calls.openPath.some((p) => p.endsWith('.pdf')), t.calls.openPath.join()];
    });
    await step('ed:remove-file', 'remove the file', async () => {
      await click(ed('[data-ed="remove-file"]'));
      return until(`!editor.item.file && !!document.querySelector('#editor [data-ed="attach"]')`);
    });
    await click(ed('[data-ed="attach"]'));
    await click(ed('[name=tags]'));
    await type('maps, history');

    t.answers.open = [path.join(scratch, 'picture.png')];
    await step('ed:pick-image', 'Change picture: one from the PC', async () => {
      await click(ed('[data-ed="pick-image"]'));
      return until(`editor.item.image.startsWith('shelf-file://')`);
    });
    await step('ed:reset-image', 'No picture', async () => {
      await click(ed('[data-ed="reset-image"]'));
      return until(`editor.item.image === ''`);
    });
    await step('ed:paste-image', 'Paste picture with nothing copied says so', async () => {
      t.clip.image = null;
      await clearToasts();
      await click(ed('[data-ed="paste-image"]'));
      return until(`[...document.querySelectorAll('.toast')].some((x) => x.textContent.includes('No picture on the clipboard'))`);
    });
    await step('ed:paste-image', 'Paste picture with a screenshot copied', async () => {
      t.clip.image = t.png;
      await click(ed('[data-ed="paste-image"]'));
      t.clip.image = null;
      return until(`editor.item.image.startsWith('shelf-file://')`);
    });
    await step('ed:open-link', 'Open link', async () => {
      t.calls.external.length = 0;
      await click(ed('[data-ed="open-link"]'));
      return t.calls.external.includes('https://example.test/my-article');
    });
    await click(ed('.seg[data-field="status"] [data-value="done"]'));
    await step('ed:rate', 'Done shows the stars: 4, then 4 again clears, then 5', async () => {
      await click(ed('[data-rate="4"]'));
      const four = (await draft('rating')) === 4;
      await click(ed('[data-rate="4"]'));
      const none = (await draft('rating')) === 0;
      await click(ed('[data-rate="5"]'));
      return four && none && (await draft('rating')) === 5;
    });
    await step('ed:takeaway', 'One line to remember it by', async () => {
      await click(ed('[name=takeaway]'));
      await type('Read it twice');
      return (await draft('takeaway')) === 'Read it twice';
    });
    await step('ed:save-keys', 'Ctrl+Enter saves', async () => {
      await key('Enter', ['control']);
      return until(`!$('#editor').open`);
    });
    await step('ed:saved', 'everything typed and picked is saved', async () => {
      const it = saved().items.find((i) => i.title === 'My own title');
      const bansuri = saved().categories.find((c) => c.name === 'Bansuri');
      const ok = it && bansuri && it.category === bansuri.id && it.status === 'done' && it.rating === 5 && it.takeaway === 'Read it twice'
        && it.note === 'A friend said so' && it.tags.join() === 'maps,history' && it.fileName === 'Course notes.pdf'
        && it.url === 'https://example.test/my-article' && /^shelf-file:/.test(it.image) && fs.existsSync(path.join(t.dir, 'files', it.file));
      return [ok, JSON.stringify(it && { cat: it.category, status: it.status, rating: it.rating, tags: it.tags, file: it.fileName, image: it.image })];
    });

    // --- Checks on bad input, and the ways out ------------------------------------------------
    t.clip.text = '';
    await step('ed:bad-link', 'a link that isn\'t one is refused, the box marked', async () => {
      await click('.page-head [data-action="add"]');
      await until(`$('#editor').open`);
      await click(ed('[name=url]'));
      await type('not a link at all');
      await click(ed('button[type=submit]'));
      return [await js(`$('#editor').open && $('#editor [name=url]').classList.contains('invalid')`), await js(`$('#ed-status').textContent`)];
    });
    await step('ed:no-title', 'with no link and no title, Title is marked', async () => {
      await t.retype(ed('[name=url]'), ' ');
      await js(`(() => { const u = $('#editor [name=url]'); u.value = ''; u.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`);
      await click(ed('button[type=submit]'));
      return js(`$('#editor').open && $('#editor [name=title]').classList.contains('invalid')`);
    });
    await step('ed:close', 'Cancel closes without saving', async () => {
      const before = saved().items.length;
      await click(ed('.sheet-foot [data-ed="close"]'));
      return !(await js(`$('#editor').open`)) && saved().items.length === before;
    });
    await step('ed:close', 'the x closes', async () => {
      await click('.page-head [data-action="add"]');
      await until(`$('#editor').open`);
      await click(ed('.sheet-head [data-ed="close"]'));
      return !(await js(`$('#editor').open`));
    });
    await step('dialog:esc', 'Esc closes', async () => {
      await click('.page-head [data-action="add"]');
      await until(`$('#editor').open`);
      await key('Escape');
      return !(await js(`$('#editor').open`));
    });
    await step('dialog:backdrop', 'a click outside the window closes it', async () => {
      await click('.page-head [data-action="add"]');
      await until(`$('#editor').open`);
      await t.mouse(6, 6);
      return !(await js(`$('#editor').open`));
    });
    await step('ed:save', 'Save button saves a new thing', async () => {
      await click('.page-head [data-action="add"]');
      await until(`$('#editor').open`);
      await click(ed('[name=title]'));
      await type('Saved with the button');
      await click(ed('button[type=submit]'));
      return savedSoon((d) => d.items.some((i) => i.title === 'Saved with the button'));
    });
    await step('ed:delete', 'Delete (in Edit) moves it to the Trash, with Undo', async () => {
      const id = saved().items.find((i) => i.title === 'Saved with the button').id;
      await js(`openEditor(findItem(${JSON.stringify(id)})); 1`);
      await until(`$('#editor').open`);
      await clearToasts();
      await click(ed('[data-ed="delete"]'));
      const gone = await savedSoon((d) => !d.items.some((i) => i.id === id) && d.trash.some((i) => i.id === id));
      await click('.toast button', { text: 'Undo' });
      return gone && (await savedSoon((d) => d.items.some((i) => i.id === id)));
    });

    // --- A book: place, cover search, size, colour ----------------------------------------------
    await go('reading');
    await step('action:add-book', 'Reading\'s Add a book opens Add as a book', async () => {
      await js(`state.readingTab = 'reading'; state.readingKind = 'all'; render(); 1`);
      await click('[data-action="add-book"]');
      return until(`$('#editor').open && editor.item.kind`);
    });
    await click(ed('[name=title]'));
    await type('Dune');
    await step('ed:kind', 'Keep my place: Book, then Manga, then No, then Book again', async () => {
      const seen = [];
      for (const k of ['book', 'manga', '', 'book']) {
        await click(ed(`.seg[data-field="kind"] [data-value="${k}"]`));
        seen.push(await draft('kind'));
      }
      return [seen.join(',') === 'book,manga,,book' && (await draft('unit')) === 'page', seen.join(',')];
    });
    for (const unit of ['chapter', 'volume', 'page']) {
      await step('ed:unit', `counting in ${unit}s`, async () => {
        await click(ed(`.seg[data-field="unit"] [data-value="${unit}"]`));
        return (await draft('unit')) === unit;
      });
    }
    await step('ed:at-total', 'I\'m at 50 of 400', async () => {
      // The typed title may already have brought a length: type over it, as a person would.
      await t.retype(ed('[name=total]'), '400');
      await t.retype(ed('[name=at]'), '50');
      return Number(await draft('at')) === 50 && Number(await draft('total')) === 400;
    });
    await step('ed:find-cover', 'cover search finds covers', async () => {
      await t.retype('#ed-cover-q', 'dune');
      await click(ed('[data-ed="find-cover"]'));
      return until(`document.querySelectorAll('#ed-cover-results [data-pick]').length >= 2`);
    });
    await step('ed:use-cover', 'picking a cover uses it and fills in the author', async () => {
      await click(ed('#ed-cover-results [data-pick]'), { index: 1 });
      return [await until(`editor.item.image && editor.item.author === 'Fake Author'`), await draft('image')];
    });
    await step('ed:trim-image', 'Trim edges answers (cut or nothing to cut)', async () => {
      await clearToasts();
      const has = await js(`!!document.querySelector('#editor [data-ed="trim-image"]')`);
      if (!has) return [false, 'no Trim edges button for a book with a cover'];
      await click(ed('[data-ed="trim-image"]'));
      return until(`document.querySelectorAll('.toast').length > 0`);
    });
    const sizes = await js(`[...document.querySelectorAll('#ed-look [data-size]')].map((b) => b.dataset.size)`);
    for (const s of sizes) {
      await step('ed:size', `size preset "${s}"`, async () => {
        await click(ed(`#ed-look [data-size="${s}"]`));
        return js(`!!editor.item.size && document.querySelector('#ed-look [data-size="${s}"]').classList.contains('on')`);
      });
    }
    await step('ed:size-paste', 'pasting Amazon\'s size line sets the size', async () => {
      await t.retype('#ed-size', '19.5 x 12.5 x 2 cm');
      return until(`editor.item.size && editor.item.size.h === 19.5 && editor.item.size.w === 12.5`);
    });
    await step('ed:color', 'choosing a colour shows Automatic', async () => {
      await js(`(() => { const c = $('#ed-color'); c.value = '#123456'; c.dispatchEvent(new Event('input', { bubbles: true })); c.dispatchEvent(new Event('change', { bubbles: true })); return 1; })()`);
      return until(`editor.item.color === '#123456' && !!document.querySelector('#editor [data-ed="color-auto"]')`);
    });
    await step('ed:color-auto', 'Automatic goes back to the cover\'s colour', async () => {
      await click(ed('[data-ed="color-auto"]'));
      return until(`editor.item.color === ''`);
    });
    await step('ed:status', 'a book is offered "Not now"', async () => {
      await click(ed('.seg[data-field="status"] [data-value="owned"]'));
      return (await draft('status')) === 'owned';
    });
    await click(ed('.seg[data-field="status"] [data-value="done"]'));
    await step('ed:done-year', 'a finished book asks which year (for the Library)', async () => {
      const ok = await until(`!!document.querySelector('#editor [name=doneYear]')`);
      await js(`(() => { const s = $('#editor [name=doneYear]'); s.value = s.options[s.options.length - 1].value; s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true })); return 1; })()`);
      return ok;
    });
    await step('ed:save-book', 'the book is saved with its place, cover, size and author', async () => {
      await click(ed('button[type=submit]'));
      const ok = await savedSoon((d) => {
        const b = d.items.find((i) => i.title === 'Dune');
        return b && b.kind === 'book' && b.unit === 'page' && b.total === 400 && b.at === 400 && b.status === 'done' && b.author === 'Fake Author'
          && /^shelf-file:/.test(b.image) && b.size && b.size.h === 19.5;
      });
      const b = saved().items.find((i) => i.title === 'Dune');
      return [ok, JSON.stringify(b && { kind: b.kind, unit: b.unit, at: b.at, total: b.total, status: b.status, author: b.author, image: b.image, size: b.size })];
    });
    await t.shot('full-editor');
  } catch (err) {
    t.check('full-editor crashed', false, err.stack);
  }
  fs.rmSync(scratch, { recursive: true, force: true });
  await t.finish();
});
