// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
require('./helpers/source-fixture.cjs');
/* A local list may name its own entries (labels: title, note, entry, each in zh / en / ja) and add the words names use for a
   Japanese original or a Chinese edition (marks). Both are plain text checked by site-packs.cjs; a wrong one leaves the whole
   list out. The game library window shows the list's words and falls back to its own; the release rules match the added marks. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const sitePacks = require('../services/site-packs.cjs');
const config = require('../services/source-config.cjs');
const { startWeb, startEdge } = require('./library-views-perf.cjs');
const edge = [process.env.MEGULIT_EDGE, ...['ProgramFiles(x86)','ProgramFiles'].map(v => path.join(process.env[v] || '', 'Microsoft/Edge/Application/msedge.exe'))].some(p => p && fs.existsSync(p));

const LABELS = {
  title:{ zh:'样例清单', en:'Sample list', ja:'サンプルの一覧' },
  note:{ zh:'样例清单的说明', en:'About the sample list', ja:'サンプルの一覧について' },
  entry:{ zh:'样例', en:'sample', ja:'サンプル' }
};
const MARKS = { original:['原典', 'orig'], translated:['译制'] };

function packsIn(t, pack) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'list-labels-'));
  t.after(() => fs.rmSync(root, { recursive:true, force:true }));
  fs.mkdirSync(sitePacks.folder(root), { recursive:true });
  fs.writeFileSync(path.join(sitePacks.folder(root), 'a.json'), JSON.stringify({ version:1, name:'a', ...pack }));
  const warn = console.warn; console.warn = () => {};
  try { return sitePacks.read(root); } finally { console.warn = warn; }
}

test('labels and marks in plain words are taken in', t => {
  const { packs, problems } = packsIn(t, { labels:LABELS, marks:MARKS });
  assert.deepEqual(problems, []);
  assert.deepEqual(packs[0].labels, LABELS);
  assert.deepEqual(packs[0].marks, MARKS);
});

test('a label with markup, one too long, one that is not text, or a missing language leaves the whole list out', t => {
  const cases = {
    markup:{ labels:{ title:{ ...LABELS.title, zh:'<b>样例</b>' } } },
    script:{ labels:{ note:{ ...LABELS.note, en:'javascript:alert(1)="x"' } } },
    long:{ labels:{ title:{ ...LABELS.title, en:'x'.repeat(41) } } },
    longNote:{ labels:{ note:{ ...LABELS.note, ja:'あ'.repeat(121) } } },
    number:{ labels:{ entry:{ ...LABELS.entry, zh:7 } } },
    missing:{ labels:{ title:{ zh:'样例', en:'Sample' } } },
    unknown:{ labels:{ heading:LABELS.title } },
    blank:{ labels:{ title:{ ...LABELS.title, ja:'  ' } } },
    mark:{ marks:{ original:['a{b}'] } },
    markList:{ marks:{ translated:'译制' } }
  };
  const sites = [{ id:'site-a', name:'Site A', group:'galgame', hosts:['site-a.invalid'] }];
  assert.equal(packsIn(t, { sites, labels:LABELS, marks:MARKS }).packs.length, 1, 'the same list with plain words is used');
  for (const [name, pack] of Object.entries(cases)) {
    const { packs, problems } = packsIn(t, { sites, ...pack });
    assert.equal(packs.length, 0, name + ': the list is left out');
    assert.match(problems[0].error, /^FORMAT pack\.(labels|marks)/, name + ': the reason names the field');
  }
});

test('labels: each text from the first list that gives it; marks: the words of every list; the window state carries the labels', t => {
  const saved = config.current;
  t.after(() => { config.current = saved; });
  const composed = config.compose({ packs:[{ labels:{ title:LABELS.title }, marks:{ original:['orig'] } }, { labels:{ title:{ zh:'别的', en:'Other', ja:'別の' }, note:LABELS.note }, marks:{ original:['orig','原典'], translated:['译制'] } }] });
  assert.deepEqual(composed.labels, { title:LABELS.title, note:LABELS.note });
  assert.deepEqual(composed.marks, { original:['orig','原典'], translated:['译制'] }, 'in the order the lists give them, once each');
  assert.deepEqual(config.compose({}).labels, {}, 'no list: no labels');
  config.current = composed;
  const { Sites } = require('../services/remote-games/sites.cjs');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'list-labels-state-'));
  t.after(() => fs.rmSync(root, { recursive:true, force:true }));
  assert.deepEqual(new Sites(root).state().labels, { title:LABELS.title, note:LABELS.note });
});

test('release names: a mark a list adds tells the edition and leaves the work name; without the list it is part of the name', t => {
  const saved = config.current;
  t.after(() => { config.current = saved; });
  const { parse } = require('../services/remote-games/release-name.cjs');
  config.current = config.compose({ packs:[{ marks:MARKS }] });
  assert.deepEqual([parse('サンプル作品 原典.7z', { inferLanguage:false }).title, parse('サンプル作品 原典.7z', { inferLanguage:false }).language], ['サンプル作品', 'original']);
  assert.equal(parse('[Sample] Some Game [orig].rar', { inferLanguage:false }).language, 'original');
  assert.equal(parse('[Sample] Original Game.rar', { inferLanguage:false }).language ?? null, null, 'a word that only contains a mark is not one');
  assert.equal(parse('サンプル作品 译制版.7z', { inferLanguage:false }).language, 'translated');
  config.current = config.compose({});
  const plain = parse('サンプル作品 原典.7z', { inferLanguage:false });
  assert.deepEqual([plain.title, plain.language ?? null], ['サンプル作品 原典', null]);
});

test('folder names compared when switching to Japanese: a mark written with capital letters is dropped like any other', t => {
  const saved = config.current;
  t.after(() => { config.current = saved; });
  const { workName } = require('../services/cn-version-guide.cjs');
  config.current = config.compose({ packs:[{ marks:{ original:['ORIG'], translated:['译制'] } }] });
  assert.equal(workName('Sample Game ORIG'), workName('Sample Game'));
  assert.equal(workName('サンプル作品 译制'), workName('サンプル作品'));
  assert.notEqual(workName('Original Game'), workName('inal Game'), 'a word that only contains a mark stays');
});

/* 内置规则里没有的旧标记词由本机清单补上：这里用中性的假词。原版词在名字后面或开头的方括号里都读成原版，中文版词在尾部也一样
   拿掉；作品名和 keys 都和不带标记的同一部作品一致，在线结果不会被拆成两组 */
const FAKE = { original:['原装', 'oldjp'], translated:['译制'] };
test('release names: marks a list adds, original or translated, at the end or in a leading bracket, leave the title and keys alone', t => {
  const saved = config.current;
  t.after(() => { config.current = saved; });
  const { parse } = require('../services/remote-games/release-name.cjs');
  config.current = config.compose({ packs:[{ marks:FAKE }] });
  const read = name => { const r = parse(name, { inferLanguage:false }); return [r.title, r.keys, r.language ?? null]; };
  const plain = read('サンプル作品.7z');
  assert.deepEqual(plain, ['サンプル作品', ['サンプル作品'], null]);
  for (const name of ['サンプル作品 原装.7z', '[原装] サンプル作品.7z']) assert.deepEqual(read(name), [plain[0], plain[1], 'original'], name);
  for (const name of ['Sample Game oldjp.7z', '[oldjp] Sample Game.7z']) assert.deepEqual(read(name), ['Sample Game', ['samplegame'], 'original'], name);
  for (const name of ['サンプル作品 译制.7z', 'サンプル作品 译制版.7z', '[译制] サンプル作品.7z']) assert.deepEqual(read(name), [plain[0], plain[1], 'translated'], name);
});

test('switch to Japanese: a translated mark a list adds marks a Chinese build folder and drops out of the work name', t => {
  const saved = config.current;
  t.after(() => { config.current = saved; });
  const guide = require('../services/cn-version-guide.cjs');
  const signals = () => guide.chineseSignals({ exe:'D:/Games/サンプル作品 译制/game.exe', title:'サンプル作品' });
  config.current = config.compose({});
  assert.ok(!signals().includes('folder-name'), 'without the list the word means nothing');
  config.current = config.compose({ packs:[{ marks:FAKE }] });
  assert.ok(signals().includes('folder-name'), 'a translated mark in the folder name is a sign of a Chinese build');
  assert.equal(guide.workName('サンプル作品 译制'), guide.workName('サンプル作品'));
  assert.equal(guide.workName('サンプル作品 原装'), guide.workName('サンプル作品'));
});

test('comic pairing: a translated mark a list adds makes a Chinese edition and drops out of the pairing key', t => {
  const saved = config.current;
  t.after(() => { config.current = saved; });
  const comics = require('../services/novel/comic-pair.cjs');
  config.current = config.compose({});
  assert.equal(comics.languageOf({ title:'サンプル漫画 译制 第1巻' }), '', 'without the list the word means nothing');
  config.current = config.compose({ packs:[{ marks:FAKE }] });
  assert.equal(comics.languageOf({ title:'サンプル漫画 译制 第1巻' }), 'zh');
  assert.equal(comics.languageOf({ title:'サンプル漫画 原装 第1巻' }), 'ja');
  assert.equal(comics.comicTitle('サンプル漫画 译制 第1巻').key, comics.comicTitle('サンプル漫画 第1巻').key);
});

test('game library window: the list title and note in each language, and the window\'s own words without them', { skip:!edge }, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'list-labels-ui-'));
  let browser, web;
  t.after(async () => { await browser?.stop(); web?.close(); await fs.promises.rm(root, { recursive:true, force:true, maxRetries:10, retryDelay:200 }); });
  web = await startWeb(); browser = await startEdge(path.join(root, 'edge'));
  await browser.send('Page.navigate', { url:'http://127.0.0.1:' + web.address().port + '/remote-games.js' });
  const sites = JSON.stringify([{ id:'site-a', group:'galgame', name:'Site A', hosts:['site-a.invalid'], url:'https://site-a.invalid/', connect:false, nativeHosts:[], storefront:false }]);
  const out = JSON.parse(await browser.evaluate(`(async () => {
    const { openRemoteGames } = await import('/remote-games.js');
    const until = async (fn, what) => { for (let i = 0; i < 300; i++) { if (fn()) return; await new Promise(r => setTimeout(r, 10)); } throw Error('UI wait timed out: ' + what); };
    const out = {};
    for (const locale of ['zh','en','ja']) for (const labels of [${JSON.stringify(LABELS)}, undefined]) {
      document.body.replaceChildren();
      const api = async (action, req) => {
        switch (req.operation) {
          case 'groups': return { groups:['games'] };
          case 'list': return { libraries:[] };
          case 'state': return { jobs:[], destination:'D:/Games' };
          case 'sites': return { sites:${sites}, accepted:true, labels, packProblems:[], configProblems:[] };
        }
        return {};
      };
      const d = await openRemoteGames({ api, locale, invoke:async () => [] });
      await until(() => d.dataset.mode === 'empty' && d.querySelector('.rg-sites'), 'site block');
      out[locale + (labels ? ':list' : ':own')] = [d.querySelector('.rg-sites-head .rg-label').textContent, d.querySelector('.rg-sites-head small').textContent];
      d.querySelector('[data-close]').click();
    }
    return JSON.stringify(out);
  })()`));
  const own = { zh:['清单入口', '来自你安装的本机清单，与 MeguLit 无关'], en:['List entries', 'From local lists you installed, not part of MeguLit'],
    ja:['リストの入口', 'インストールしたローカルリストの項目で、MeguLit とは無関係です'] };
  for (const locale of ['zh','en','ja']) {
    assert.deepEqual(out[locale + ':list'], [LABELS.title[locale], LABELS.note[locale]], locale + ': the list\'s own words');
    assert.deepEqual(out[locale + ':own'], own[locale], locale + ': the window\'s words when the list gives none');
  }
});
