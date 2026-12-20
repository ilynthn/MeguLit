// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 自动获取日文数据 (2026-12-12): the 换成日文 window's card for a release without Japanese, and the six-step window behind it:
   找 lists every source with its own status, 选 preselects the only trusted candidate, 下载与校验 shows the shared progress row,
   预览 says what changes and that saves are not touched, nothing is written before 备份并换成日文, 结果 offers start and undo.
   When nothing is found the download sites are buttons (third-party notice first) and the work can be requested. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { startWeb, startEdge } = require('./library-views-perf.cjs');
const edge = [process.env.MEGULIT_EDGE, ...['ProgramFiles(x86)','ProgramFiles'].map(v => path.join(process.env[v] || '', 'Microsoft/Edge/Application/msedge.exe'))].some(p => p && fs.existsSync(p));

test('card, six steps, preview before writing, result with start and undo; nothing found falls back to the sites', { skip:!edge }, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'japanese-fetch-'));
  let browser, web;
  t.after(async () => { await browser?.stop(); web?.close(); await fs.promises.rm(root, { recursive:true, force:true, maxRetries:10, retryDelay:200 }); });
  web = await startWeb(); browser = await startEdge(path.join(root, 'edge'));
  await browser.send('Page.navigate', { url:'http://127.0.0.1:' + web.address().port + '/japanese-fetch.js' });
  for (let i = 0; i < 100; i++) { if (await browser.evaluate('document.readyState') === 'complete') break; await new Promise(r => setTimeout(r, 50)); }
  const out = JSON.parse(await browser.evaluate(`(async () => {
    const m = await import('/japanese-fetch.js');
    const until = async (fn, what) => { for (let i = 0; i < 400; i++) { const v = fn(); if (v) return v; await new Promise(r => setTimeout(r, 10)); } throw Error('UI wait timed out: ' + what); };
    const r = {};
    for (const locale of ['zh','en','ja']) { const c = m.japaneseFetchCard({ locale, evidence:['steam-language-pack'] }); r['card_' + locale] = [c.querySelector('strong').textContent, c.querySelector('p').textContent, c.querySelector('[data-jf-auto]').textContent]; }
    let job = { status:'idle' }, calls = [];
    const api = async (action, req = {}) => {
      calls.push(action + (req.operation ? ':' + req.operation : ''));
      if (action === 'remote_game_library') return req.operation === 'sites' ? { sites:[{ id:'shinnku', hosts:['shinnku.invalid'] }], accepted:true } : req.operation === 'list' ? { libraries:[] } : {};
      if (action === 'jp_fetch_status') return job;
      if (action === 'jp_fetch_find') return r.empty ? { candidates:[], sources:[{ source:'local', count:0, reasonCode:'no_match' }, { source:'catalog', count:0, reasonCode:'no_match' }] }
        : { candidates:[{ candidateId:'c1', source:'catalog', trust:'high', name:'senren-ja-data.7z', size:3e8, release:'DL' }, { candidateId:'c2', source:'agent', trust:'unverified', name:'other.zip' }],
            sources:[{ source:'local', count:0, reasonCode:'no_match' }, { source:'catalog', count:1 }, { source:'agent', count:1 }], selectedId:'c1' };
      if (action === 'jp_fetch_start') { r.started = req.candidateId; job = { status:'downloading', received:1e8, total:3e8, speed:5e6, eta:40 }; return job; }
      if (action === 'jp_fetch_apply') { r.applied = req.confirmed; job = { status:'done', source:'catalog' }; return job; }
      if (action === 'jp_fetch_restore') { r.restored = true; return {}; }
      if (action === 'feedback_send') { r.request = req; return { ok:true }; }
      return {};
    };
    const d = await m.openJapaneseFetch({ api, locale:'zh', id:'g1', title:'千恋＊万花', onLaunch:() => { r.launched = true; } });
    await until(() => d.querySelector('.jf-candidates'), 'choose');
    r.sources = [...d.querySelectorAll('.jf-sources li')].map(li => li.dataset.jfSource + ':' + li.dataset.state);
    r.checked = d.querySelector('.jf-candidates input:checked')?.value;
    r.trust = [...d.querySelectorAll('.jf-candidate em')].map(e => e.textContent);
    r.stepChoose = d.querySelector('[data-jf-step][data-mark=now]').textContent;
    [...d.querySelectorAll('[data-jf-actions] button')].find(b => b.textContent === '下载并部署').click();
    await until(() => d.querySelector('.dl-task'), 'progress');
    r.stepDownload = d.querySelector('[data-jf-step][data-mark=now]').textContent;
    r.line = d.querySelector('.dl-stage').textContent + ' · ' + d.querySelector('.dl-task-line').textContent;
    job = { status:'preview', preview:{ replace:[{ file:'data.xp3', size:2e8 }], add:[{ file:'patch.xp3' }], remove:[] } };
    await until(() => d.querySelector('.jf-preview'), 'preview');
    r.preview = d.querySelector('.jf-preview').textContent;
    r.writtenBeforeConfirm = calls.includes('jp_fetch_apply');
    [...d.querySelectorAll('[data-jf-actions] button')].find(b => b.textContent === '备份并换成日文').click();
    await until(() => d.querySelector('.jf-result'), 'result');
    r.result = d.querySelector('.jf-result').textContent;
    r.resultButtons = [...d.querySelectorAll('[data-jf-actions] button')].map(b => b.textContent);
    [...d.querySelectorAll('[data-jf-actions] button')].find(b => b.textContent === '还原成原来的版本').click();
    await until(() => r.restored, 'restore');
    d.close();
    r.empty = true; job = { status:'idle' };
    const e = await m.openJapaneseFetch({ api, locale:'zh', id:'g2', title:'サノバウィッチ' });
    await until(() => e.querySelector('.jf-none .jf-site'), 'fallback');
    r.sites = [...e.querySelectorAll('.jf-site')].map(b => b.textContent);
    [...e.querySelectorAll('[data-jf-actions] button')].find(b => b.textContent === '申请收录这部作品的日文数据').click();
    await until(() => r.request, 'request');
    e.querySelector('.jf-site').click();
    await until(() => calls.includes('remote_game_library:site_open'), 'site opens');
    return JSON.stringify(r);
  })()`));
  assert.deepEqual(out.card_zh, ['这个版本里没有日文剧本', '这是 Steam 中文版，日文剧本要另外装语言包。', '✦ 自动获取日文数据']);
  assert.equal(out.card_en[0], 'This release has no Japanese script');
  assert.equal(out.card_ja[0], 'この版には日本語のシナリオが入っていません');
  assert.deepEqual(out.sources, ['local:none', 'catalog:found', 'agent:found']);
  assert.equal(out.checked, 'c1', 'the only trusted candidate is preselected');
  assert.deepEqual(out.trust, ['可信', '待校验']);
  assert.equal(out.stepChoose, '选');
  assert.equal(out.started, 'c1');
  assert.equal(out.stepDownload, '下载与校验');
  assert.match(out.line, /^下载中 · 95\.4 MB \/ 286\.1 MB · 4\.8 MB\/s · 还剩 40 秒$/, 'one stage word, then how much and how long');
  assert.match(out.preview, /将替换 1 个文件、新增 1 个。存档目录不会动。/);
  assert.equal(out.writtenBeforeConfirm, false, 'nothing is written before the user confirms');
  assert.match(out.result, /已换成日文，可以开始玩/);
  assert.match(out.result, /已从「MeguLit 资源清单」换成日文/);
  assert.deepEqual(out.resultButtons, ['还原成原来的版本', '启动游戏']);
  assert.deepEqual(out.sites, ['shinnku.invalid']);
  assert.equal(out.request.kind, 'game');
  assert.match(out.request.text, /サノバウィッチ/);
});
