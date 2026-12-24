// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-12 review of #2161, six things a user would see wrong:
   1) a failed deploy said 游戏文件已恢复原样 whatever happened: a rollback that could not finish leaves the game half replaced, and a running
      game / a changed source / another job stops it before anything is written;
   2) a Japanese-data job waiting at its preview showed as paused, and 继续 downloaded it all again;
   3) 申请适配 was remembered as asked before anything was sent;
   4) asked from the reader while the main window was hidden, the form opened where nobody could see it;
   5) 从列表移除 on a finished Japanese-data job asked the service, which keeps finished jobs, so the row stayed;
   6) 我手上有日文原版 did nothing when importing was not offered for the game. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { startService, startWeb, startEdge } = require('./library-views-perf.cjs');
const { openAppPage } = require('./helpers/edge-page-ready.cjs');
const edge = [process.env.MEGULIT_EDGE, ...['ProgramFiles(x86)','ProgramFiles'].map(v => path.join(process.env[v] || '', 'Microsoft/Edge/Application/msedge.exe'))].some(p => p && fs.existsSync(p));
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function modulePage(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'acquire-review-'));
  let browser, web;
  t.after(async () => { await browser?.stop(); web?.close(); await fs.promises.rm(root, { recursive:true, force:true, maxRetries:10, retryDelay:200 }); });
  web = await startWeb(); browser = await startEdge(path.join(root, 'edge'));
  await browser.send('Page.navigate', { url:'http://127.0.0.1:' + web.address().port + '/japanese-fetch.js' });
  for (let i = 0; i < 100; i++) { if (await browser.evaluate('document.readyState') === 'complete') break; await sleep(50); }
  return browser;
}
const UNTIL = `const until = async (fn, what) => { for (let i = 0; i < 400; i++) { const v = fn(); if (v) return v; await new Promise(r => setTimeout(r, 10)); } throw Error('UI wait timed out: ' + what); };`;

test('a failed deploy says what happened to the game files: half replaced, not started, or put back', { skip:!edge }, async t => {
  const browser = await modulePage(t);
  const out = JSON.parse(await browser.evaluate(`(async () => {
    const m = await import('/japanese-fetch.js'); ${UNTIL}
    let undone = 0, changed = 0;
    const run = async (failure, undo) => {
      let job = { status:'idle' };
      const api = async (action, req = {}) => {
        if (action === 'remote_game_library') return req.operation === 'list' ? { libraries:[] } : { sites:[], accepted:true };
        if (action === 'jp_fetch_status') return job;
        if (action === 'jp_fetch_find') return { candidates:[{ candidateId:'c1', source:'catalog', trust:'high', name:'ja.7z', size:1e8 }], sources:[{ source:'catalog', count:1 }], selectedId:'c1' };
        if (action === 'jp_fetch_start') { job = { status:'preview', preview:{ replace:[{ file:'data.xp3', size:1e8 }], add:[], remove:[] } }; return job; }
        if (action === 'jp_fetch_apply') { job = { status:'error', ...failure }; return job; }
        if (action === 'jp_fetch_restore') { undone++; if (undone === 1) throw Error('GAME_RUNNING'); return { restored:3, skipped:undone === 2 ? ['data.xp3'] : [] }; }
        return {};
      };
      const d = await m.openJapaneseFetch({ api, locale:'zh', id:'g1', title:'雨音カレイドスコープ', onHave:() => {}, onChanged:() => { changed++; } });
      await until(() => d.querySelector('.jf-candidates'), 'choose');
      [...d.querySelectorAll('[data-jf-actions] button')].find(b => b.textContent === '下载并部署').click();
      await until(() => d.querySelector('.jf-preview'), 'preview');
      [...d.querySelectorAll('[data-jf-actions] button')].find(b => b.textContent === '备份并换成日文').click();
      const box = await until(() => d.querySelector('.dl-fail'), 'failure');
      const r = { reason:box.dataset.reason, text:box.textContent, buttons:[...box.querySelectorAll('button')].map(b => b.textContent), footer:[...d.querySelectorAll('[data-jf-actions] button')].map(b => b.textContent) };
      if (undo) {
        const press = () => [...d.querySelectorAll('[data-jf-actions] button')].find(b => b.textContent === '还原成原来的版本').click(), title = () => box.querySelector('strong').textContent;
        press(); r.waiting = [...d.querySelectorAll('[data-jf-actions] button')].find(b => b.textContent === '还原成原来的版本').disabled; r.refused = await until(() => /正在运行/.test(title()) && title(), 'refused');
        press(); r.partly = await until(() => /没能把文件全部放回去/.test(title()) && title(), 'partly put back'); changed = 0;
        press(); r.undone = await until(() => title() === '已还原' && box.textContent, 'undone'); r.after = [...d.querySelectorAll('[data-jf-actions] button')].map(b => b.textContent); r.changed = changed;
      }
      d.close(); d.remove(); return r;
    };
    return JSON.stringify({
      half:await run({ reasonCode:'incompatible', diagnostic:'IMPORT_ROLLBACK_INCOMPLETE', details:{ zh:'游戏正在运行或数据与当前版本不匹配' } }, true),
      running:await run({ reasonCode:'busy', details:{ zh:'文件正在使用中，请关闭相关程序或等待任务完成' } }),
      jobBusy:await run({ reasonCode:'busy', diagnostic:'JP_BUSY', details:{ zh:'文件正在使用中，请关闭相关程序或等待任务完成' } }),
      changed:await run({ reasonCode:'changed', diagnostic:'JP_SOURCE_CHANGED', details:{ zh:'文件已变化，请重新确认' } }),
      check:await run({ reasonCode:'incompatible', diagnostic:'IMPORT_SOURCE_MISMATCH', details:{ zh:'游戏正在运行或数据与当前版本不匹配' } }),
      written:await run({ reasonCode:'disk_full', details:{ zh:'磁盘空间不足' } })
    });
  })()`));
  assert.equal(out.half.reason, 'rollback-incomplete');
  assert.match(out.half.text, /没能把文件全部放回去/);
  assert.match(out.half.text, /\.megulit-japanese-import/, 'says where the backup of the original files is');
  assert.doesNotMatch(out.half.text, /已恢复原样/);
  assert.deepEqual(out.half.buttons, ['打开帮助 · 提取日志']);
  assert.ok(!out.half.footer.includes('我手上有日文原版'), 'no second import over a half replaced game');
  assert.ok(out.half.footer.includes('还原成原来的版本'), '#2190: the import kept a record, so the undo is one click');
  assert.equal(out.half.waiting, true, 'a second press does not start a second undo'); assert.match(out.half.refused, /游戏正在运行/);
  assert.match(out.half.partly, /没能把文件全部放回去/, 'a file that stays behind is not called undone');
  assert.doesNotMatch(out.half.undone, /一部分/); assert.equal(out.half.changed, 1, 'the library is told');
  assert.deepEqual(out.half.after, ['关闭']);
  assert.ok(!out.running.footer.includes('还原成原来的版本'), 'nothing was written, nothing to undo');
  assert.ok(out.running.footer.includes('我手上有日文原版'));
  for (const k of ['running', 'jobBusy']) {
    assert.equal(out[k].reason, 'busy', k);
    assert.match(out[k].text, /游戏正在运行，或这部游戏还有别的任务没做完/, k);
    assert.match(out[k].text, /游戏文件没有改动/, k);
    assert.doesNotMatch(out[k].text, /部署中途出错/, k);
  }
  assert.equal(out.changed.reason, 'changed');
  assert.match(out.changed.text, /日文数据在你确认之后有变化/);
  assert.doesNotMatch(out.changed.text, /部署中途出错/);
  assert.doesNotMatch(out.check.text, /已恢复原样|部署中途出错/, 'a named check before writing does not claim a rollback');
  assert.match(out.written.text, /部署中途出错，游戏文件已恢复原样/, 'a file error while writing was rolled back');
});

test('我手上有日文原版 is offered only where importing is offered', { skip:!edge }, async t => {
  const browser = await modulePage(t);
  const out = JSON.parse(await browser.evaluate(`(async () => {
    const m = await import('/japanese-fetch.js'); ${UNTIL}
    const r = { cardWith:!!m.japaneseFetchCard({ locale:'zh', onHave:() => {} }).querySelector('[data-jf-have]'), cardWithout:!!m.japaneseFetchCard({ locale:'zh' }).querySelector('[data-jf-have]') };
    const api = async (action, req = {}) => action === 'jp_fetch_find' ? { candidates:[], sources:[{ source:'catalog', count:0, reasonCode:'no_match' }] }
      : action === 'jp_fetch_status' ? { status:'idle' } : action === 'remote_game_library' ? (req.operation === 'list' ? { libraries:[] } : { sites:[], accepted:true }) : {};
    const d = await m.openJapaneseFetch({ api, locale:'zh', id:'g1', title:'雨音カレイドスコープ' });
    await until(() => d.querySelector('.jf-none'), 'nothing found');
    const actions = d.querySelector('[data-jf-actions]');
    r.noneButtons = [...actions.querySelectorAll('button')].map(b => b.textContent); r.noneText = actions.textContent;
    return JSON.stringify(r);
  })()`));
  assert.equal(out.cardWith, true);
  assert.equal(out.cardWithout, false, 'no button that would do nothing');
  assert.ok(!out.noneButtons.includes('我手上有日文原版'), JSON.stringify(out.noneButtons));
  assert.doesNotMatch(out.noneText, /null|undefined/);
});

test('下载 panel: a Japanese-data job at its preview waits for the user; a finished one leaves the list when removed', { skip:!edge }, async t => {
  const browser = await modulePage(t);
  const out = JSON.parse(await browser.evaluate(`(async () => {
    const p = await import('/downloads-panel.js'); ${UNTIL}
    const calls = [], jobs = { g1:{ status:'preview', preview:{ replace:[{ file:'data.xp3', size:1e8 }], add:[], remove:[] } }, g2:{ status:'done', source:'catalog' } };
    const api = async (action, req = {}) => {
      calls.push(action);
      if (action === 'jp_fetch_status') return jobs[req.id] || { status:'idle' };
      if (action === 'novel_downloads') return { tasks:[], concurrency:3, active:0 };
      if (action === 'remote_game_library') return req.operation === 'state' ? { jobs:[] } : req.operation === 'list' ? { libraries:[] } : { sites:[], accepted:true };
      return {};
    };
    sessionStorage.clear(); p.trackJapanese('g1', '雨音カレイドスコープ'); p.trackJapanese('g2', '星屑ノート');
    const d = await p.openDownloads({ api, locale:'zh' });
    const row = id => d.querySelector('.dl-task[data-id="' + id + '"]');
    await until(() => row('g1') && row('g2'), 'rows');
    /* 2026-12-16: the row's end is one control and ⋯; a row that waits for the user has its button on its own line */
    const menu = async id => { row(id).querySelector('[data-op="more"]').click(); return until(() => d.querySelector('.lm-menu'), 'menu'); };
    const r = { waiting:row('g1').querySelector('.dl-stage').textContent, fix:[...row('g1').querySelectorAll('[data-fix]')].map(b => b.textContent), waitingOps:[...(await menu('g1')).querySelectorAll('[data-menu]')].map(b => b.textContent) };
    d.querySelector('.lm-menu [data-menu]').focus(); d.querySelector('.lm-menu').dispatchEvent(new KeyboardEvent('keydown', { key:'Escape', bubbles:true }));
    await until(() => !d.querySelector('.lm-menu'), 'menu closed');
    (await menu('g2')).querySelector('[data-menu="remove"]').click();
    await until(() => !JSON.parse(sessionStorage.getItem('megulit-jp-fetch-jobs') || '{}').g2, 'forgotten');
    await until(() => !row('g2') || row('g2').dataset.leaving !== undefined || !row('g2').isConnected, 'row gone');
    r.cancelAsked = calls.includes('jp_fetch_cancel');
    row('g1').querySelector('[data-fix="review"]').click();
    const w = await until(() => document.querySelector('dialog.jf-dialog[open]'), 'fetch window');
    await until(() => w.querySelector('.jf-preview'), 'preview step');
    r.preview = w.querySelector('.jf-preview').textContent; r.panelOpen = d.open; r.resumed = calls.includes('jp_fetch_resume');
    return JSON.stringify(r);
  })()`));
  assert.match(out.waiting, /^待确认/);
  assert.deepEqual(out.fix, ['去部署']);
  assert.deepEqual(out.waitingOps, ['取消下载'], 'not 继续, which would download it again');
  assert.equal(out.cancelAsked, false, 'a finished job is only taken off this list');
  assert.match(out.preview, /将替换 1 个文件/, '去部署 continues at the preview');
  assert.equal(out.panelOpen, false);
  assert.equal(out.resumed, false);
});

test('申请适配: the main window comes forward when hidden, and 已申请 is remembered only after the request was sent', { skip:!edge, timeout:240000 }, async t => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'acquire-adapt-')), root = path.join(temp, 'root'); fs.mkdirSync(root);
  const service = startService(root);
  let web, browser;
  t.after(async () => { await browser?.stop(); web?.close(); await service.stop().catch(() => {}); await sleep(300); try { fs.rmSync(temp, { recursive:true, force:true, maxRetries:10, retryDelay:300 }); } catch {} });
  web = await startWeb(service); browser = await startEdge(path.join(temp, 'edge'));
  await openAppPage(browser, 'home', `http://127.0.0.1:${web.address().port}/#%7B%7D`);
  const ev = js => browser.evaluate(js);
  const until = async (js, what) => { for (let i = 0; i < 160; i++) { if (await ev(js).catch(() => false)) return; await sleep(250); } assert.fail('没有等到：' + what); };
  await ev(`(()=>{document.querySelectorAll('dialog').forEach(d=>{try{d.close()}catch{}d.remove()});
    const real = window.__MEGULIT_TEST_TRANSPORT__; window.__commands = []; window.__sendOk = false;
    window.__MEGULIT_TEST_TRANSPORT__ = async (command, args) => { window.__commands.push(command === 'window_action' ? 'window_action:' + args?.action : command);
      if (command === 'service' && args?.request?.action === 'feedback_send') return { ok:window.__sendOk };
      return real(command, args); };
    document.hasFocus = () => false;
    dispatchEvent(new CustomEvent('megulit-adaptation-request', { detail:{ gameId:'g9', title:'雨音カレイドスコープ', tab:'game' } })); return 1; })()`);
  await until(`document.querySelector('dialog[open] .dev-notice-game')?.value === '雨音カレイドスコープ'`, 'form with the game');
  assert.ok((await ev('window.__commands')).includes('window_action:show_home'), 'the hidden main window is shown');
  const asked = () => ev(`JSON.parse(localStorage.getItem('megulit-adapt-requested') || '{}').g9 || 0`);
  assert.equal(await asked(), 0, 'nothing remembered while the form is only open');
  const submit = () => ev(`(()=>{const f=document.querySelector('dialog[open] [data-pane="game"] form');f.requestSubmit();return 1;})()`);
  await submit();
  await until(`document.querySelector('dialog[open] [data-pane="game"] .feedback-status')?.dataset.state === 'bad'`, 'send failed');
  assert.equal(await asked(), 0, 'a failed send is not remembered');
  await ev(`window.__sendOk = true; 1`); await submit();
  await until(`document.querySelector('dialog[open] [data-pane="game"] .feedback-status')?.dataset.state === 'ok'`, 'sent');
  assert.ok(await asked() > 0, 'remembered once sent');
  await ev(`document.querySelectorAll('dialog').forEach(d=>{try{d.close()}catch{}d.remove()}); window.__commands = []; document.hasFocus = () => true;
    dispatchEvent(new CustomEvent('megulit-adaptation-request', { detail:{ gameId:'g8', title:'星屑ノート' } })); 1`);
  await until(`document.querySelector('dialog[open] .dev-notice-game')?.value === '星屑ノート'`, 'second form');
  assert.ok(!(await ev('window.__commands')).includes('window_action:show_home'), 'a focused window is left as it is');
});
