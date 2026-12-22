// 3.4.0: manga links in Edit (editor.js chapterInLink, readLinkChapter,
// seriesName, autoCover, drawLinkNote). Found with a real Haikyuu link: Edit
// never read the chapter from the link and never looked for a cover by itself.
// Real typing and clicks on a copy of the shelf; pages and covers come from the
// fake internet (nopic.* pages have no picture of their own).
const { start } = require('./lib/kit');

const base = { notes: [], characters: [], tags: [], time: 'long', createdAt: '2026-11-01T10:00:00.000Z', updatedAt: '2026-11-01T10:00:00.000Z' };

start('manga-link', {
  prepare(data) {
    data.items.unshift(
      { ...base, id: 'ml-old', title: 'Old Manga', kind: 'manga', unit: 'chapter', at: 0, total: 0, status: 'want', category: 'read', url: 'https://nopic.test/comic/old-manga-chapter-40/' },
      { ...base, id: 'ml-home', title: 'Home Manga', kind: 'manga', unit: 'chapter', at: 12, total: 0, status: 'doing', category: 'read', url: 'https://nopic.test/' },
    );
  },
}).then(async (t) => {
  const { js, click, key, type, step, until, go, wait, saved } = t;
  const field = (name) => js(`$('#editor-form [name=${name}]')?.value`);
  const note = () => js(`(() => { const n = $('#ed-link-note'); return n && !n.hidden ? n.textContent.trim() : ''; })()`);
  const newFromLink = async (url) => {
    await t.closeDialogs();
    await js(`openEditor(null, {}); 1`);
    await until(`$('#editor').open`);
    await click('#editor-form [name=url]');
    await type(url);
  };
  try {
    await go('home');

    await step(null, 'the chapter is read from the link: a new manga at ch 293', async () => {
      await newFromLink('https://nopic.test/comic/haikyuu-chapter-293/');
      const ok = await until(`$('#editor-form [name=at]')?.value === '293'`);
      return [ok && (await js('editor.item.kind')) === 'manga' && (await js('editor.item.category')) === 'read', `${await field('at')} ${await js('editor.item.kind')}`];
    });

    await step(null, 'it says so under the place', async () => {
      await until(`!$('#ed-link-note').hidden`);
      return [/Found ch 293/.test(await note()), await note()];
    });

    await step(null, 'the page title loses the chapter and the site words', async () => {
      const ok = await until(`$('#editor-form [name=title]').value === 'Page haikyuu'`);
      return [ok, await field('title')];
    });

    await step(null, 'with no picture on the page, the cover is found by itself (and the others stay to choose from)', async () => {
      const ok = await until(`!!editor.item.image && editor.covers.length > 1`, 10000);
      return [ok && (await js(`document.querySelectorAll('#ed-cover-results [data-pick]').length`)) > 1, await js('editor.item.image')];
    });

    await step(null, 'a found total smaller than your place never moves you back', async () => {
      return [(await field('at')) === '293' && !(Number(await js('editor.item.total')) > 0 && Number(await js('editor.item.total')) < 293), `${await field('at')} / ${await js('editor.item.total')}`];
    });

    await step(null, 'Save keeps ch 293, and the link follows the chapter', async () => {
      await key('Enter', ['control']);
      const ok = await t.savedSoon((d) => d.items.some((i) => i.url === 'https://nopic.test/comic/haikyuu-chapter-293/' && i.at === 293 && i.kind === 'manga'));
      const it = saved().items.find((i) => i.url === 'https://nopic.test/comic/haikyuu-chapter-293/');
      return [ok && (await js(`linkFollows(findItem('${it && it.id}'))`)), JSON.stringify(it && { at: it.at, status: it.status })];
    });

    await step(null, 'a number you typed first is never replaced by the link', async () => {
      await t.closeDialogs();
      await js(`openEditor(null, { kind: 'manga' }); 1`);
      await until(`$('#editor').open && !!$('#editor-form [name=at]')`);
      await click('#editor-form [name=at]');
      await type('7');
      await click('#editor-form [name=url]');
      await type('https://nopic.test/comic/other-chapter-88/');
      await wait(900);
      return [(await field('at')) === '7', await field('at')];
    });

    await step(null, 'a picture the page has is kept (no cover search over it)', async () => {
      await newFromLink('https://manga.test/comic/pictured-chapter-5/');
      await until(`!!editor.item.image`);
      await wait(1200);
      return [/img\.test\/pictured-chapter-5/.test(await js('editor.item.image')), await js('editor.item.image')];
    });

    await step(null, 'a bare number in a link is never taken for a chapter', async () => {
      await newFromLink('https://nopic.test/manga/12345/');
      await wait(900);
      const at = await field('at');
      return [(at === '' || at === '0') && (await js('editor.item.kind')) === 'manga', `${at}`];
    });

    await step(null, 'a code in a link (MangaDex style) is not a chapter', async () => {
      await newFromLink('https://nopic.test/manga/chapter/32a51b2c-77/');
      await wait(900);
      const at = await field('at');
      await newFromLink('https://nopic.test/manga/chapter/12345678-9d1e/');
      await wait(900);
      const long = await field('at');
      return [(at === '' || at === '0') && (long === '' || long === '0'), `${at} / ${long}`];
    });

    await step(null, 'a corrected link replaces the chapter the first link gave', async () => {
      await newFromLink('https://nopic.test/comic/wrong-chapter-12/');
      await until(`$('#editor-form [name=at]')?.value === '12'`);
      await t.retype('#editor-form [name=url]', 'https://nopic.test/comic/right-chapter-57/');
      const moved = await until(`$('#editor-form [name=at]')?.value === '57'`);
      await t.retype('#editor-form [name=url]', 'https://nopic.test/comic/right/');
      const cleared = await until(`!$('#editor-form [name=at]')?.value || $('#editor-form [name=at]').value === '0'`);
      return [moved && cleared, await field('at')];
    });

    await step(null, 'a manga link with no chapter shows the tip', async () => {
      await newFromLink('https://nopic.test/manga/12345/');
      await wait(900);
      return [/no chapter number/.test(await note()), await note()];
    });

    await step(null, 'an ordinary link (not manga) stays an ordinary link', async () => {
      await newFromLink('https://example.test/some-article-2026');
      await wait(900);
      return [!(await js('editor.item.kind')) && !(await js(`!!$('#ed-link-note') && !$('#ed-link-note').hidden`)), String(await js('editor.item.kind'))];
    });

    await step('ed:link-chapter', 'a manga saved at 0 gets "Use ch 40 from the link", and it saves', async () => {
      await t.closeDialogs();
      await js(`openEditor(findItem('ml-old')); 1`);
      await until(`$('#editor').open && !!$('[data-ed="link-chapter"]')`);
      const label = await js(`$('[data-ed="link-chapter"]').textContent.trim()`);
      await click('[data-ed="link-chapter"]');
      const filled = (await field('at')) === '40' && /Found ch 40/.test(await note());
      await key('Enter', ['control']);
      const kept = await t.savedSoon((d) => d.items.find((i) => i.id === 'ml-old').at === 40);
      return [/Use ch 40/.test(label) && filled && kept, `${label} | filled ${filled} | saved ${kept} | at ${saved().items.find((i) => i.id === 'ml-old').at}`];
    });

    await step(null, 'opening a saved manga changes nothing by itself', async () => {
      await t.closeDialogs();
      await js(`openEditor(findItem('ml-home')); 1`);
      await until(`$('#editor').open`);
      await wait(600);
      return [(await field('at')) === '12' && /no chapter number/.test(await note()), `${await field('at')} ${await note()}`];
    });
    await t.closeDialogs();
  } catch (err) {
    t.check('manga-link test ran to the end', false, err.stack);
  }
  await t.finish();
});
