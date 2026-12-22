// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
require('./helpers/source-fixture.cjs');
/* 一键换成日文原版: for a release the scan is sure has no Japanese script, the list entries are searched for the work's
   Japanese original (a row the entry files under its Japanese original section), downloaded, checked, the Japanese script and data swapped in
   after a backup, and the downloaded archive and its unpacked copy deleted. Undo puts the backup back and needs nothing else.
   Stub site, temp folders only: nothing is downloaded from the network. */
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { zip } = require('./helpers/engine-fixtures.cjs');
const providers = require('../services/remote-games/providers.cjs');

const script = text => Buffer.from('﻿*define\r\ngame\r\n*start\r\n' + (text + '@\r\n').repeat(40));
const cn = script('今天的天气真好，可以出去玩了'), jp = script('今日はいい天気だから外へ遊びに行こう');

function setup(t, { consent = true, rows } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'original-switch-'));
  const dir = path.join(root, 'game'); fs.mkdirSync(dir);
  const program = path.join(dir, 'game.exe');
  fs.writeFileSync(program, 'game'); fs.writeFileSync(path.join(dir, '0.txt'), cn); fs.writeFileSync(path.join(dir, 'data.dat'), 'same');
  fs.mkdirSync(path.join(dir, 'savedata')); fs.writeFileSync(path.join(dir, 'savedata', 'save01.dat'), 'my save');
  if (consent) {
    fs.mkdirSync(path.join(root, 'data', 'remote-game-downloads'), { recursive:true });
    fs.writeFileSync(new (require('../services/remote-games/sites.cjs').Sites)(root).consentFile, JSON.stringify({ accepted:true }));
  }
  /* the scan said: Chinese only (core/japanese-absence.cjs reads this) */
  fs.mkdirSync(path.join(root, 'data', 'config'), { recursive:true });
  fs.writeFileSync(path.join(root, 'data', 'config', 'original-text.json'), JSON.stringify({ 1:{ status:'chinese-only', engine:'nscripter' } }));
  const db = require('../services/store.cjs').openStore(root);
  t.after(() => { db.close(); fs.rmSync(root, { recursive:true, force:true, maxRetries:5, retryDelay:100 }); });
  db.prepare('INSERT INTO games(id,title,executable,original) VALUES(?,?,?,?)').run('1', '沙耶之歌', program, JSON.stringify({ vndbTitle:'沙耶の唄' }));
  const row = db.prepare('SELECT * FROM games WHERE id=?').get('1');
  /* the archives the stub site serves, by name */
  const archives = { '[031226][Nitro+] 沙耶の唄.zip':zip({ '0.txt':jp, 'data.dat':'same', 'SaveData01/progress.dat':'foreign' }), '沙耶之歌 汉化.zip':zip({ '0.txt':cn }),
    '[031226][Nitro+] 沙耶の唄 (中文).zip':zip({ '0.txt':cn }) };
  const searches = [], transfers = [];
  const site = rows || [
    { path:'/pub0/2/2003年12月/[031226][Nitro+] 沙耶の唄.zip', tags:[{ kind:'original' },{ text:'日文硬盘集合' }] },
    { path:'/files-a/zd/0001-0500/沙耶之歌 汉化.zip', tags:[{ kind:'translated' },{ text:'新win汉化' }] },
    { path:'/pub0/2/[031226][Nitro+] 沙耶の唄.part1.rar', tags:[{ kind:'original' },{ text:'日文硬盘集合' }] }];
  t.mock.method(providers, 'provider', async config => {
    if (!/files-a/.test(config.address)) return { site:'files-d', patch:true, async *search() { throw Error('a patch site is not searched'); } };
    const item = r => ({ path:r.path, name:r.path.slice(r.path.lastIndexOf('/') + 1), dir:false, size:archives[r.path.slice(r.path.lastIndexOf('/') + 1)]?.length ?? 1, tags:r.tags });
    return { site:'files-a', singleFile:true, urlFor:key => 'https://www.files-a.invalid/files' + key,
      async *search(parent, query) { searches.push(query); for (const r of site) if (r.path.includes(query)) yield item(r); },
      async *list(folder) { for (const r of site) if (path.posix.dirname(r.path) === folder) yield item(r); },
      async file(r) {
        const data = archives[r.name];
        return { size:data.length, url:'https://download.invalid/' + encodeURIComponent(r.name), version:'v1', fetch:async () => {
          transfers.push(r.name); return new Response(data, { headers:{ 'Content-Length':String(data.length) } });
        } };
      } };
  });
  const { FetchJobs } = require('../services/japanese-fetch.cjs'), jobs = new FetchJobs(root);
  const importer = require('../core/japanese-import-original.cjs');
  const invoke = (action, params = {}) => jobs.handle(db, row, { action:'jp_fetch_' + action, ...params }, (op, source) =>
    op === 'jp_import_apply' ? importer.apply(dir, source, program, { dataOnly:true }) : importer.restore(dir));
  const cache = path.join(root, 'cache', 'jp-fetch');
  const leftovers = () => fs.existsSync(cache) ? fs.readdirSync(cache, { recursive:true }) : [];
  return { root, dir, program, jobs, invoke, searches, transfers, cache, leftovers };
}

test('a sure absence finds the Japanese original in the list entries, then download, check, back up, replace, delete the download, undo', async t => {
  const s = setup(t);
  assert.equal((await s.invoke('absence')).absent, true, 'the button is only offered when the scan is sure');
  /* without the request from the 一键换成日文原版 window the list entries are not searched */
  assert.equal((await s.invoke('find')).sources.some(x => x.source === 'sites'), false);
  assert.deepEqual(s.searches, []);
  const found = await s.invoke('find', { sites:true });
  assert.deepEqual(s.searches, ['沙耶の唄'], 'the Japanese-script name is searched first, and one match is enough');
  assert.deepEqual(found.candidates.map(c => [c.source, c.name, c.trust]), [['sites', '[031226][Nitro+] 沙耶の唄.zip', 'unverified']],
    'only the single-file archive the entry files as the Japanese original: not the 汉化 one, not a split volume');
  assert.equal(found.selectedId, found.candidates[0].candidateId, 'the one Japanese original archive is preselected');
  assert.equal(found.candidates[0].address, 'https://www.files-a.invalid/files');
  await s.invoke('start', { candidateId:found.selectedId }); await s.jobs.jobs.get('1').running;
  const preview = await s.invoke('status');
  assert.equal(preview.status, 'preview', JSON.stringify(preview));
  assert.deepEqual([...new Set(s.transfers)], ['[031226][Nitro+] 沙耶の唄.zip'], 'only the chosen archive is downloaded');
  assert.deepEqual(fs.readFileSync(path.join(s.dir, '0.txt')), cn, 'nothing is written before the user confirms');
  assert.ok(s.leftovers().length > 0, 'the download waits in the cache for the confirmation');
  const done = await s.invoke('apply', { confirmed:true });
  assert.equal(done.status, 'done', JSON.stringify(done));
  assert.deepEqual(fs.readFileSync(path.join(s.dir, '0.txt')), jp, 'the Japanese script is in the game folder');
  assert.equal(fs.existsSync(path.join(s.dir, 'SaveData01')), false, 'the download’s save folder is not copied');
  assert.equal(fs.readFileSync(path.join(s.dir, 'savedata', 'save01.dat'), 'utf8'), 'my save');
  assert.deepEqual(fs.readFileSync(path.join(s.dir, '.megulit-japanese-import', 'files', '0.txt')), cn, 'the original is backed up in the game folder');
  assert.deepEqual(s.leftovers(), [], 'the downloaded archive and the unpacked copy are gone');
  /* undo needs only the backup */
  const undone = await s.invoke('restore');
  assert.deepEqual(undone.skipped, []);
  assert.deepEqual(fs.readFileSync(path.join(s.dir, '0.txt')), cn);
  assert.equal(fs.existsSync(path.join(s.dir, '.megulit-japanese-import')), false);
  assert.equal(fs.readFileSync(path.join(s.dir, 'savedata', 'save01.dat'), 'utf8'), 'my save');
});

test('a download that fails the check says why and leaves neither the archive nor its unpacked copy behind', async t => {
  /* the entry files a Chinese build as the Japanese original: the check after the download finds no Japanese script */
  const s = setup(t, { rows:[{ path:'/pub0/2/[031226][Nitro+] 沙耶の唄 (中文).zip', tags:[{ kind:'original' },{ text:'日文硬盘集合' }] }] });
  const found = await s.invoke('find', { sites:true });
  await s.invoke('start', { candidateId:found.selectedId }); await s.jobs.jobs.get('1').running;
  const failed = await s.invoke('status');
  assert.equal(failed.status, 'error');
  assert.ok(failed.reasonCode && failed.reasonCode !== 'unknown', JSON.stringify(failed));
  assert.deepEqual(fs.readFileSync(path.join(s.dir, '0.txt')), cn, 'the game is untouched');
  assert.equal(fs.existsSync(path.join(s.dir, '.megulit-japanese-import')), false);
  assert.deepEqual(s.leftovers(), [], 'no half-done download stays in the cache');
});

test('the same holds for any source: a catalog download that fails the check is deleted too, the game untouched', async t => {
  const s = setup(t), { createHash } = require('node:crypto'), bytes = zip({ '0.txt':cn });
  t.mock.method(require('../core/fast-download.cjs'), 'download', async ({ dest }) => { fs.writeFileSync(dest, bytes); });
  s.jobs.options.set('1', [{ candidateId:'pack', source:'catalog', trust:'high', vndbId:'v1', exeSha256:createHash('sha256').update('game').digest('hex'),
    sha256:createHash('sha256').update(bytes).digest('hex'), format:'zip', kind:'langpack', engine:'nscripter', size:bytes.length, urls:['https://example.org/ja.zip'] }]);
  await s.invoke('start', { candidateId:'pack' }); await s.jobs.jobs.get('1').running;
  assert.equal((await s.invoke('status')).status, 'error');
  assert.deepEqual(s.leftovers(), [], 'the downloaded archive and what was unpacked from it are gone');
  assert.deepEqual(fs.readFileSync(path.join(s.dir, '0.txt')), cn);
});

test('no Japanese original in the list entries, or no consent: the entries line says so and nothing is downloaded', async t => {
  const none = setup(t, { rows:[{ path:'/files-a/zd/0001-0500/沙耶之歌 汉化.zip', tags:[{ kind:'translated' },{ text:'新win汉化' }] }] });
  const empty = await none.invoke('find', { sites:true });
  assert.deepEqual(empty.candidates, []);
  assert.deepEqual(empty.sources.find(x => x.source === 'sites'), { source:'sites', count:0, reasonCode:'no_match' });
  const refused = setup(t, { consent:false });
  const result = await refused.invoke('find', { sites:true });
  const line = result.sources.find(x => x.source === 'sites');
  assert.match(line.diagnostic || line.reasonCode, /CONSENT|site_blocked/, JSON.stringify(line));
  assert.deepEqual(refused.searches, []); assert.deepEqual(refused.transfers, []);
});

const { startWeb, startEdge } = require('./library-views-perf.cjs');
const edge = [process.env.MEGULIT_EDGE, ...['ProgramFiles(x86)','ProgramFiles'].map(v => path.join(process.env[v] || '', 'Microsoft/Edge/Application/msedge.exe'))].some(p => p && fs.existsSync(p));
test('the game page offers the button only for a sure absence; the local list notice comes first and cancelling it stops everything', { skip:!edge }, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'original-switch-ui-'));
  let browser, web;
  t.after(async () => { await browser?.stop(); web?.close(); await fs.promises.rm(root, { recursive:true, force:true, maxRetries:10, retryDelay:200 }); });
  web = await startWeb(); browser = await startEdge(path.join(root, 'edge'));
  await browser.send('Page.navigate', { url:'http://127.0.0.1:' + web.address().port + '/game-detail.js' });
  for (let i = 0; i < 100; i++) { if (await browser.evaluate('document.readyState') === 'complete') break; await new Promise(r => setTimeout(r, 50)); }
  const out = JSON.parse(await browser.evaluate(`(async () => {
    const { renderGamePage } = await import('/game-detail.js');
    const until = async (fn, what) => { for (let i = 0; i < 400; i++) { const v = fn(); if (v) return v; await new Promise(r => setTimeout(r, 10)); } throw Error('UI wait timed out: ' + what); };
    const empty = () => {}, r = {};
    const mount = async (locale, absent, calls, library = false, available = true) => {
      document.body.innerHTML = library ? '<main class="lm-detail"></main>' : '<main></main>';
      const api = async (action, req = {}) => {
        calls.push([action, req.operation || '', req.sites === true]);
        if (action === 'game_detail') return { game:{ id:'g1', title:'沙耶之歌', engine:'NScripter', available, readingSeconds:0, learnedWords:0, characters:0 }, info:{}, counts:{ sessions:0 }, sessions:[], reception:{ reviews:[] }, synopsis:{ text:'', source:'' } };
        if (action === 'game_enrich') return new Promise(() => {});
        if (action === 'jp_fetch_absence') return { absent, evidence:absent ? ['chinese-only'] : [] };
        if (action === 'remote_game_library') return req.operation === 'list' ? { libraries:[] } : req.operation === 'sites_consent' ? { accepted:true } : {};
        if (action === 'jp_fetch_status') return { status:'idle' };
        if (action === 'jp_fetch_find') return { candidates:[{ candidateId:'c1', source:'sites', trust:'unverified', name:'[031226][Nitro+] 沙耶の唄.rar', size:312644578 }], sources:[{ source:'local', count:0, reasonCode:'no_match' }, { source:'sites', count:1 }], selectedId:'c1' };
        return null;
      };
      await renderGamePage({ main:document.querySelector('main'), locale, id:'g1', api, esc:s => String(s ?? ''), icon:() => '', cover:() => '', number:String, datetime:String, relativeTime:() => '', isCurrent:() => true,
        onBack:empty, onRemove:empty, onEdit:id=>calls.push(['edit',id]), onLaunch:()=>calls.push(['play']), onJapaneseRestore:({id})=>calls.push(['restore',id]), toast:empty });
      if (library) {
        await import('/japanese-fetch.js');
        await new Promise(res => setTimeout(res, 100));
        document.querySelector('.dh-bar [data-jp-restore]').click();
        if (!available) document.querySelector('.dh-bar .dh-primary').click();
        return [document.querySelectorAll('.dh-actions > button').length, !!document.querySelector('.work-meta [data-xp-work]'),
          !!document.querySelector('.dh-notes .settings-help'),calls.filter(c=>['play','edit','restore'].includes(c[0]))];
      }
      await until(() => calls.some(c => c[0] === 'jp_fetch_absence'), 'absence asked');
      /* 12-14 (CI of #2297): the page loads japanese-fetch.js and its imports only after a sure absence, and on a busy runner that
         took longer than the fixed 300 ms this used to wait, so a button that was on its way read as missing. A sure absence now waits
         for the button itself; the other answers keep the pause, with the module already loaded so a wrong button would be in by then. */
      if (absent === true) return until(() => document.querySelector('[data-jp-original]'), 'switch button');
      await import('/japanese-fetch.js');
      await new Promise(res => setTimeout(res, 300));
      return document.querySelector('[data-jp-original]');
    };
    for (const locale of ['zh','en','ja']) {
      const calls = [], button = await mount(locale, true, calls);
      r[locale] = { button:button?.textContent || null, next:button?.previousElementSibling?.hasAttribute('data-jp-restore') };
      button.click();
      const box = await until(() => document.querySelector('dialog.jf-raw-consent'), 'notice');
      r[locale].notice = [box.querySelector('h2').textContent, ...[...box.querySelectorAll('li')].map(li => li.textContent), box.querySelector('[data-original-accept]').textContent];
      box.querySelector('[data-original-cancel]').click();
      /* the notice leaves in its close event, a task of its own: wait for that, then give a wrong window or call time to show up */
      await until(() => !box.isConnected, 'notice closed');
      await new Promise(res => setTimeout(res, 100));
      r[locale].afterCancel = [!!document.querySelector('dialog.jf-raw-consent'), !!document.querySelector('.jf-dialog'), calls.filter(c => c[0] !== 'jp_fetch_absence' && c[0] !== 'game_detail' && c[0] !== 'game_enrich' && !c[0].startsWith('game_') && c[0].startsWith('jp_fetch') || c[1] === 'sites_consent').length];
    }
    for (const absent of [null, false]) { const calls = []; r['absent_' + absent] = !!(await mount('zh', absent, calls)); }
    const calls = [], button = await mount('zh', true, calls);
    button.click();
    (await until(() => document.querySelector('dialog.jf-raw-consent [data-original-accept]'), 'accept')).click();
    const d = await until(() => document.querySelector('.jf-dialog .jf-candidates') && document.querySelector('.jf-dialog'), 'window');
    r.accepted = { order:calls.filter(c => c[1] === 'sites_consent' || c[0] === 'jp_fetch_find').map(c => c[0] + ':' + (c[1] || c[2])),
      line:d.querySelector('[data-jf-source=sites] span')?.textContent, checked:d.querySelector('.jf-candidates input:checked')?.value };
    r.offline = await mount('zh', null, [], true, false);
    r.installed = await mount('zh', true, [], true);
    return JSON.stringify(r);
  })()`));
  assert.deepEqual(out.offline,[2,true,false,[['restore','g1'],['edit','g1']]],'可直接重新指定启动文件，经验随阅读统计显示');
  assert.deepEqual(out.installed,[2,true,false,[['restore','g1']]],'库内仅保留一个日文原版入口并打开原有恢复流程');
  const words = { zh:['一键换成日文原版', '换成日文原版之前', /不是 MeguLit 提供的，和 MeguLit 没有任何关系/, /你自己负责/, /删掉下载的压缩包/, '我已了解，同意并继续'],
    en:['Switch to the Japanese original in one step', 'Before switching to the Japanese original', /MeguLit does not provide them and has nothing to do with them/, /your own responsibility/, /archive and its unpacked copy are deleted/, 'I understand, agree and continue'],
    ja:['日本語原版に切り替える', '日本語原版に切り替える前に', /MeguLit とは一切関係がありません/, /ご自身の責任/, /一時ファイルを削除/, '理解しました。同意して続ける'] };
  for (const [locale, [button, title, unrelated, own, cleanup, accept]] of Object.entries(words)) {
    const r = out[locale];
    assert.equal(r.button, button, locale); assert.equal(r.next, true, locale + ': next to 换成日文');
    assert.equal(r.notice[0], title, locale); assert.equal(r.notice.at(-1), accept, locale);
    const points = r.notice.slice(1, -1).join(' ');
    for (const pattern of [unrelated, own, cleanup]) assert.match(points, pattern, locale);
    assert.deepEqual(r.afterCancel, [false, false, 0], locale + ': cancelling the notice opens nothing and asks nothing');
  }
  assert.equal(out.absent_null, false, 'not sure is not enough'); assert.equal(out.absent_false, false);
  assert.deepEqual(out.accepted.order, ['remote_game_library:sites_consent', 'jp_fetch_find:true'], 'agreeing records the consent, then the sites are searched');
  assert.equal(out.accepted.line, '清单入口里的日文原版'); assert.equal(out.accepted.checked, 'c1');
});
