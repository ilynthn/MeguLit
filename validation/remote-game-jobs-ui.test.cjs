// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-12 游戏获取 PR2 (online-acquire audit G3 G4 G5 G6 G8): a finished download opens its game page, an archive whose game
   program was not recognised lets the user pick it, 移除 says the files stay, progress shows speed and time left, and a file
   already downloaded from this connection is marked in the list. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { startWeb, startEdge } = require('./library-views-perf.cjs');
const edge = [process.env.MEGULIT_EDGE, ...['ProgramFiles(x86)','ProgramFiles'].map(v => path.join(process.env[v] || '', 'Microsoft/Edge/Application/msedge.exe'))].some(p => p && fs.existsSync(p));

test('job rows: 打开作品页, 选择启动程序, 从列表移除（不删文件）, speed and time left; downloaded files are marked', { skip:!edge }, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'remote-jobs-ui-'));
  let browser, web;
  t.after(async () => { await browser?.stop(); web?.close(); await fs.promises.rm(root, { recursive:true, force:true, maxRetries:10, retryDelay:200 }); });
  web = await startWeb(); browser = await startEdge(path.join(root, 'edge'));
  await browser.send('Page.navigate', { url:'http://127.0.0.1:' + web.address().port + '/remote-games.js' });
  for (let i = 0; i < 100; i++) { if (await browser.evaluate('document.readyState') === 'complete') break; await new Promise(r => setTimeout(r, 50)); }
  const out = JSON.parse(await browser.evaluate(`(async () => {
    const { openRemoteGames } = await import('/remote-games.js');
    const until = async (fn, what) => { for (let i = 0; i < 400; i++) { const v = fn(); if (v) return v; await new Promise(r => setTimeout(r, 10)); } throw Error('UI wait timed out: ' + what); };
    const r = { calls:[] };
    const jobs = [
      { id:'a', name:'senren.7z', status:'downloading', received:1048576 * 300, total:1048576 * 1200, speed:1048576 * 12, eta:75, libraryId:'nas' },
      { id:'b', name:'riddle.7z', status:'done', received:1, total:1, gameId:'game-7', libraryId:'nas', directory:'D:/Games/riddle' },
      { id:'c', name:'stella.7z', status:'unrecognized', received:1, total:1, libraryId:'nas', directory:'D:/Games/stella' }];
    const api = async (action, req) => {
      r.calls.push([req.operation, req.id, req.executable]);
      switch (req.operation) {
        case 'groups': return { groups:['games'] };
        case 'list': return { libraries:[{ id:'nas', name:'NAS', protocol:'webdav' }] };
        case 'state': return { jobs, destination:'D:/Games' };
        case 'sites': return { sites:[], accepted:false };
        case 'browse': return { items:[{ name:'riddle.7z', path:'/riddle.7z', kind:'archive', size:1 }, { name:'other.7z', path:'/other.7z', kind:'archive', size:1 }], cursor:null };
        case 'select_exe': return {};
      }
      return {};
    };
    const d = await openRemoteGames({ api, locale:'zh', invoke:async (cmd, args) => { r.picked = [cmd, args.directory]; return 'D:/Games/stella/game.exe'; }, onOpenGame:id => { r.opened = id; } });
    await until(() => d.querySelectorAll('.rg-job').length === 3 && d.querySelectorAll('.remote-entries li').length === 2, 'jobs and rows');
    const row = name => [...d.querySelectorAll('.rg-job')].find(j => j.querySelector('strong').textContent === name);
    r.speed = row('senren.7z').querySelector('small').textContent;
    r.done = [...row('riddle.7z').querySelectorAll('button')].map(b => b.textContent);
    r.unrecognized = [...row('stella.7z').querySelectorAll('button')].map(b => b.textContent);
    r.marked = [...d.querySelectorAll('.remote-entries li')].map(li => li.querySelector('.rg-had')?.textContent || '');
    [...row('stella.7z').querySelectorAll('button')].find(b => b.textContent === '选择启动程序').click();
    await until(() => r.calls.some(c => c[0] === 'select_exe'), 'select_exe');
    r.select = r.calls.find(c => c[0] === 'select_exe');
    [...row('riddle.7z').querySelectorAll('button')].find(b => b.textContent === '打开作品页').click();
    await until(() => r.opened, 'opened');
    r.closed = !d.open;
    return JSON.stringify(r);
  })()`));
  assert.equal(out.speed, "300 MiB / 1.17 GiB · 25% · 12 MiB/s · 还剩 1 分钟");
  assert.deepEqual(out.done, ['打开作品页', '从列表移除（不删文件）']);
  assert.deepEqual(out.unrecognized, ['选择启动程序', '从列表移除（不删文件）']);
  assert.deepEqual(out.marked, ['已下载', '']);
  assert.deepEqual(out.picked, ['pick_executable', 'D:/Games/stella']);
  assert.deepEqual(out.select, ['select_exe', 'c', 'D:/Games/stella/game.exe']);
  assert.equal(out.opened, 'game-7');
  assert.equal(out.closed, true);
});
