// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-19 店主：库详情页「重新定位」旁边加「重新下载」：游戏文件丢了，用原来的下载来源重新下载，装回原位置。
   用 SMB 文件源读本机临时文件夹（不联网）：从 MeguLit 下载装好的游戏，删掉程序和数据后能重新下载；文件回到原来的文件夹，
   还在的文件（存档）不被覆盖，还是库里原来那一部，不多出一部；不是从 MeguLit 下载的游戏不给这个按钮。 */
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { RemoteGames } = require('../services/remote-games/index.cjs');
const { smb } = require('../services/remote-games/providers.cjs');
const crypt = (action, value) => action === 'seal' ? Buffer.from(value).toString('base64') : Buffer.from(value, 'base64').toString();
const bytes = Buffer.alloc(210000, 7);
function temp(t) { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'game-redownload-')); t.after(() => fs.rmSync(dir, { recursive:true, force:true, maxRetries:10, retryDelay:200 })); return dir; }
async function result(service, id) {
  while (service.downloads.running) await service.downloads.running.done;
  return (await service.handle({ operation:'state' })).jobs.find(j => j.id === id);
}
const games = root => { const db = require('../services/store.cjs').openStore(root); try { return db.prepare('SELECT id FROM games WHERE removed_at IS NULL').all().map(r => r.id); } finally { db.close(); } };

test('重新下载：文件丢了从原来的下载来源再下，装回原来的文件夹，存档不动，库里还是原来那一部', async t => {
  const root = temp(t), share = path.join(root, 'share');
  fs.mkdirSync(path.join(share, 'Fixture', 'savedata'), { recursive:true });
  fs.writeFileSync(path.join(share, 'Fixture', 'game.exe'), bytes); fs.writeFileSync(path.join(share, 'Fixture', 'data.xp3'), 'fixture');
  fs.writeFileSync(path.join(share, 'Fixture', 'savedata', 'save1.dat'), 'from the source');
  const service = new RemoteGames(root, { crypt, open:async config => smb({ ...config, address:share }) });
  const saved = await service.handle({ operation:'save', protocol:'smb', address:'\\\\nas\\Games' });
  const first = await result(service, (await service.handle({ operation:'download', libraryId:saved.id, path:'/Fixture' })).id);
  assert.equal(first.status, 'done', first.reason);
  const gameId = first.gameId, folder = first.directory;
  assert.ok(gameId && fs.existsSync(path.join(folder, 'game.exe')));
  /* 游戏文件丢了；用户自己的存档还在 */
  fs.rmSync(path.join(folder, 'game.exe')); fs.rmSync(path.join(folder, 'data.xp3'));
  fs.writeFileSync(path.join(folder, 'savedata', 'save1.dat'), 'my own save');
  /* 下载面板里把完成的那一条清掉了也认得出来源 */
  await service.handle({ operation:'dismiss', id:first.id });
  assert.deepEqual(await service.handle({ operation:'redownload', gameId, check:true }), { possible:true }, '从 MeguLit 下载的游戏给「重新下载」');
  const before = games(root);
  const again = await service.handle({ operation:'redownload', gameId });
  const done = await result(service, again.job.id);
  assert.equal(done.status, 'done', done.reason);
  assert.equal(done.directory, folder, '装回原来的文件夹');
  assert.equal(done.gameId, gameId, '还是库里原来那一部');
  assert.deepEqual(games(root), before, '库里没有多出一部');
  assert.equal(fs.readFileSync(path.join(folder, 'game.exe')).length, bytes.length, '程序回来了');
  assert.equal(fs.readFileSync(path.join(folder, 'data.xp3'), 'utf8'), 'fixture');
  assert.equal(fs.readFileSync(path.join(folder, 'savedata', 'save1.dat'), 'utf8'), 'my own save', '存档没被覆盖');
  assert.deepEqual(fs.readdirSync(path.dirname(folder)).filter(n => n.startsWith('Fixture')), ['Fixture'], '没有另装一份 Fixture (2)');
  assert.deepEqual(await service.handle({ operation:'redownload', gameId, check:true }), {possible:false}, '可用的游戏不会被重复安装');
  const moved=folder+'-moved';
  fs.renameSync(folder,moved);
  const outside=path.join(root,'outside');fs.mkdirSync(outside);
  fs.symlinkSync(outside,folder,process.platform==='win32'?'junction':'dir');
  await assert.rejects(service.handle({ operation:'redownload', gameId }),/HOSTED_DESTINATION/);
  assert.deepEqual(fs.readdirSync(outside),[]);
  fs.unlinkSync(folder);
  assert.deepEqual(await service.handle({ operation:'redownload', gameId:'not-downloaded', check:true }), { possible:false });
  await assert.rejects(service.handle({ operation:'redownload', gameId:'not-downloaded' }), /HOSTED_MISSING/);
});

/* 界面：库详情里文件丢了的游戏，「重新定位」旁边有「重新下载」（三语），点了交给服务重新下载；来源不可用时保留搜索入口 */
test('库详情：文件丢了、当初从 MeguLit 下载的游戏，「重新定位」旁边有「重新下载」', { timeout:180000 }, async t => {
  const { openAppPage } = require('./helpers/edge-page-ready.cjs');
  const { startService, startWeb, startEdge } = require('./library-views-perf.cjs');
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'game-redownload-ui-')), root = path.join(dir, 'root'); fs.mkdirSync(root);
  { const db = require('../services/store.cjs').openStore(root);
    for (const [id, title] of [['game-a', '霧の館'], ['game-b', '春風のソナタ']]) db.prepare('INSERT INTO games(id,title,original) VALUES(?,?,?)').run(id, title, '{}');
    db.close(); }
  const service = startService(root), real = service.call, asked = [];
  service.call = (request, ms) => {
    const action = request?.action || '';
    if (action === 'remote_game_library' && request.operation === 'redownload') { asked.push({ gameId:request.gameId, check:!!request.check }); return Promise.resolve(request.check ? { possible:request.gameId === 'game-a' } : { job:{ id:'job-1' } }); }
    if (action === 'novel_shelf') return Promise.resolve({ books:[], collections:[], totals:{}, categoryLabels:{} });
    if (/^(detail_banner|game_developer|seed_|game_reviews|review_|reviews_|first_player|cn_version_guide|jp_fetch|text_source|remote_|launch|anki_|relay|account|profile_|community|online)/.test(action)) return Promise.resolve(null);
    return real(request, ms);
  };
  let server, edge;
  /* Edge 先关再删临时目录（Edge 还开着时删会 EBUSY） */
  t.after(async () => { await edge?.stop(); server?.close(); await service.stop().catch(() => {}); await sleep(300); try { fs.rmSync(dir, { recursive:true, force:true, maxRetries:10, retryDelay:300 }); } catch {} });
  server = await startWeb(service);
  try { edge = await startEdge(path.join(dir, 'edge')); } catch (error) { if (error.message === 'EDGE_NOT_FOUND') return t.skip('Edge unavailable'); throw error; }
  await openAppPage(edge, 'home', `http://127.0.0.1:${server.address().port}/#%7B%7D`);
  const until = async (js, what) => { for (let i = 0; i < 120; i++) { if (await edge.evaluate(js).catch(() => false)) return; await sleep(250); } assert.fail('没有等到：' + what); };
  await edge.evaluate("localStorage.setItem('megulit-library-view','manage');document.querySelectorAll('dialog[open]').forEach(d=>d.close());window.__megulitTest.navigate('library');1");
  await until("document.querySelectorAll('.lm-side [data-open-game]').length===2", '库里两部游戏');
  const open = async id => { await edge.evaluate(`document.querySelector('.lm-side [data-open-game=${id}]').click();1`); await until(`!!document.querySelector('.lm-detail [data-relocate]')`, '重新定位'); await sleep(1500); };
  await open('game-a');
  await until(`!!document.querySelector('.lm-detail [data-redownload]')`, '重新下载按钮');
  const row = await edge.evaluate(`(()=>{const p=document.querySelector('.lm-detail [data-relocate]').closest('.dh-primary-group').getBoundingClientRect(),b=document.querySelector('.lm-detail [data-redownload]'),r=b.getBoundingClientRect();return {text:b.textContent.trim(),beside:r.left>=p.right&&r.left-p.right<=24&&Math.abs((r.top+r.bottom)/2-(p.top+p.bottom)/2)<=2};})()`);
  assert.deepEqual(row, { text:'重新下载', beside:true }, '紧挨在「重新定位」（连同它的下拉圆钮）右边、同一行');
  await edge.evaluate(`document.querySelector('.lm-detail [data-redownload]').click();1`);
  await until(`/已加入下载/.test(document.querySelector('.lm-detail [data-redownload]')?.textContent||'')`, '点了以后说明已加入下载');
  assert.deepEqual(asked.filter(a => !a.check), [{ gameId:'game-a', check:false }]);
  await open('game-b');
  assert.equal(await edge.evaluate(`document.querySelector('.lm-detail [data-redownload]')?.textContent.trim()`), '重新下载', '没有记录时保留搜索入口');
});
