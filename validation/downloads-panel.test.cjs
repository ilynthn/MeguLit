// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 下载 panel (2026-12-12): games, Japanese data and bookshelf downloads in one list with the same progress row (a real bar, the step
   it is on, speed and time left, the volume being unpacked) and the same failure box (a cause in plain words with buttons that fix
   it; an unknown cause asks for the log package in the QQ group). One search on top finds games (grouped by work, each version a
   card with 安装) and books; download-site results wait for the third-party notice. The top-bar entry rings while something runs. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { startWeb, startEdge } = require('./library-views-perf.cjs');
const edge = [process.env.MEGULIT_EDGE, ...['ProgramFiles(x86)','ProgramFiles'].map(v => path.join(process.env[v] || '', 'Microsoft/Edge/Application/msedge.exe'))].some(p => p && fs.existsSync(p));

const PAGE = `(async () => {
  const m = await import('/downloads-panel.js');
  for (const href of ['/remote-connections.css','/remote-games.css','/downloads-panel.css']) { const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = href; await new Promise(done => { css.onload = css.onerror = done; document.head.append(css); }); }
  window.__until = async (fn, what) => { for (let i = 0; i < 400; i++) { const v = fn(); if (v) return v; await new Promise(r => setTimeout(r, 10)); } throw Error('UI wait timed out: ' + what); };
  window.__fake = ({ jobs = [], jp = [], books = [], accepted = false } = {}) => {
    const calls = []; let ok = accepted;
    const api = async (action, req = {}) => {
      calls.push([action, req.operation || '', JSON.stringify(req)]);
      if (action === 'jp_fetch_status') return jp.find(j => j.id === req.id) || { status:'idle' };
      if (action === 'novel_downloads') return { tasks:books, concurrency:3, active:0 };
      if (action === 'novel_search_sources') return { sources:[{ id:'syosetu', name:'小説家になろう' }] };
      if (action === 'novel_search_all') return { items:[{ title:'無職転生', author:'理不尽な孫の手', kind:'novel', readable:true, task:{ source:'syosetu', id:'n9669bk' } }, { title:'ぼっち・ざ・ろっく！', author:'はまじあき', kind:'comic', task:{ source:'syosetu', id:'c1' } }] };
      switch (req.operation) {
        case 'state': return { jobs };
        case 'sites': return { sites:[], accepted:ok };
        case 'sites_consent': ok = req.accepted; return { accepted:ok };
        case 'search': return req.query ? { cursor:'c2', items:[
            { site:'shinnku', libraryId:'s1', path:'/g/a-ja.7z', title:'千恋＊万花', version:'original', language:'ja', size:6.2e9, volumes:3, workId:'v19073' },
            { site:'moyu', libraryId:'s2', path:'/g/a-zh.7z', title:'千恋＊万花', version:'chinese', language:'zh', size:6.4e9, workId:'v19073' }], errors:[], done:false }
          : { items:[{ site:'shinnku', libraryId:'s1', path:'/g/b.7z', title:'サノバウィッチ', version:'steam', language:'ja', size:4e9, workId:'v16044' }], errors:[{ site:'touchgal', code:'HOSTED_NETWORK' }], done:true };
        case 'detail': return { description:'穂織の町に伝わる神刀を抜いてしまった少年の物語。', files:[{ name:'a-ja.part1.rar', size:2e9 }, { name:'a-ja.part2.rar', size:2e9 }] };
        case 'install': jobs.push({ id:'new', name:'a-ja.7z', libraryId:req.libraryId, path:req.path, status:'downloading', received:0, total:6.2e9 }); return { id:'new' };
      }
      return {};
    };
    return { api, calls };
  };
  return m;
})()`;

async function page(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'downloads-panel-'));
  let browser, web;
  t.after(async () => { await browser?.stop(); web?.close(); await fs.promises.rm(root, { recursive:true, force:true, maxRetries:10, retryDelay:200 }); });
  web = await startWeb(); browser = await startEdge(path.join(root, 'edge'));
  await browser.send('Page.navigate', { url:'http://127.0.0.1:' + web.address().port + '/downloads-panel.js' });
  for (let i = 0; i < 100; i++) { if (await browser.evaluate('document.readyState') === 'complete') break; await new Promise(r => setTimeout(r, 50)); }
  await browser.evaluate(PAGE.replace('return m;', 'window.__m = m; return 1;'));
  return browser;
}

test('the top-bar entry is quiet when idle and rings with the overall progress while something runs', { skip:!edge }, async t => {
  const browser = await page(t);
  const out = JSON.parse(await browser.evaluate(`(async () => {
    const r = {};
    for (const locale of ['zh','en','ja']) {
      document.body.innerHTML = '<nav class="top-tabs-util"></nav>';
      const idle = window.__fake();
      const a = window.__m.mountDownloadsEntry({ host:document.querySelector('nav'), api:idle.api, locale });
      await new Promise(r => setTimeout(r, 120));
      r[locale] = { label:a.button.getAttribute('aria-label'), busy:a.button.dataset.busy };
    }
    document.body.innerHTML = '<nav class="top-tabs-util"></nav>';
    const busy = window.__fake({ jobs:[{ id:'1', name:'a', status:'downloading', received:30, total:100 }, { id:'2', name:'b', status:'extracting', received:90, total:100 }] });
    const b = window.__m.mountDownloadsEntry({ host:document.querySelector('nav'), api:busy.api, locale:'zh' });
    await window.__until(() => b.button.dataset.busy === 'true', 'busy');
    r.busy = { p:b.button.style.getPropertyValue('--p'), title:b.button.title, ring:getComputedStyle(b.button.querySelector('.dl-ring')).opacity, entries:document.querySelectorAll('[data-top-downloads]').length };
    return JSON.stringify(r);
  })()`));
  assert.deepEqual([out.zh.label, out.en.label, out.ja.label], ['下载', 'Downloads', 'ダウンロード']);
  assert.equal(out.zh.busy, 'false', 'nothing running: no ring');
  assert.equal(out.busy.p, '0.6', 'the ring is the mean of the running tasks');
  assert.equal(out.busy.title, '2 个下载进行中');
  assert.equal(out.busy.entries, 1, 'mounting again (language change) replaces the entry');
});

test('one list for every kind: real bar, the step, speed, time left and the volume; controls by state', { skip:!edge }, async t => {
  const browser = await page(t);
  const out = JSON.parse(await browser.evaluate(`(async () => {
    document.body.replaceChildren();
    const f = window.__fake({
      jobs:[{ id:'g1', name:'千恋＊万花', status:'downloading', received:1.5e9, total:6e9, speed:12.5e6, eta:372 },
        { id:'g2', name:'サノバウィッチ', status:'extracting', received:4e9, total:4e9, volume:2, volumes:3 },
        { id:'g3', name:'RIDDLE JOKER', status:'done', received:3e9, total:3e9, gameId:'game-1' }],
      jp:[{ id:'jp1', status:'verifying', received:5, total:10 }],
      books:[{ id:'b1', phase:'downloading', received:3, total:4, display:{ title:'無職転生' } }] });
    sessionStorage.clear(); window.__m.trackJapanese('jp1', '喫茶ステラと死神の蝶');
    const d = await window.__m.openDownloads({ api:f.api, locale:'zh' });
    await window.__until(() => d.querySelectorAll('.dl-task').length === 5, 'five rows');
    const row = id => d.querySelector('.dl-task[data-id="' + id + '"]');
    const marks = el => [...el.querySelectorAll('.dl-steps li')].map(li => li.dataset.step + ':' + (li.dataset.mark || ''));
    return JSON.stringify({
      kinds:[...d.querySelectorAll('.dl-task')].map(r => r.dataset.kind),
      g1:{ line:row('g1').querySelector('.dl-task-line').textContent, bar:row('g1').querySelector('.dl-bar').getAttribute('aria-valuenow'), marks:marks(row('g1')), ops:[...row('g1').querySelectorAll('[data-op]')].map(b => b.dataset.op) },
      g2:{ line:row('g2').querySelector('.dl-task-line').textContent, marks:marks(row('g2')) },
      g3:{ line:row('g3').querySelector('.dl-task-line').textContent, ops:[...row('g3').querySelectorAll('[data-op]')].map(b => b.textContent) },
      jp:row('jp1').querySelector('.dl-task-line').textContent, jpTitle:row('jp1').querySelector('strong').textContent, idle:d.querySelector('[data-dl-idle]').hidden });
  })()`));
  assert.deepEqual(out.kinds, ['game', 'game', 'game', 'jp', 'book']);
  assert.match(out.g1.line, /^下载 · 1\.4 GB \/ 5\.59 GB · 11\.9 MB\/s · 还剩 6 分钟$/);
  assert.equal(out.g1.bar, '25');
  assert.deepEqual(out.g1.marks, ['queued:done', 'download:now', 'verify:', 'extract:', 'deploy:']);
  assert.deepEqual(out.g1.ops, ['pause']);
  assert.match(out.g2.line, /^解压 · 第 2 \/ 3 卷/);
  assert.deepEqual(out.g2.marks.slice(2), ['verify:done', 'extract:now', 'deploy:']);
  assert.match(out.g3.line, /完成 · 已加入游戏库/);
  assert.deepEqual(out.g3.ops, ['打开作品页', '从列表移除（不删文件）']);
  assert.match(out.jp, /^校验/);
  assert.equal(out.jpTitle, '喫茶ステラと死神の蝶', 'Japanese-data jobs are asked per game the window started one for');
  assert.equal(out.idle, true);
});

test('failures say why in plain words with buttons that fix it; an unknown cause asks for the logs in the QQ group', { skip:!edge }, async t => {
  const browser = await page(t);
  const out = JSON.parse(await browser.evaluate(`(async () => {
    const r = {};
    const all = { retry(){}, source(){}, browser(){}, space(){}, password(){}, exe(){} };
    for (const [code, reason] of [['NETWORK','HOSTED_NETWORK'],['LOGIN','HOSTED_CAPTCHA'],['SPACE','HOSTED_SPACE'],['PASSWORD','HOSTED_PASSWORD'],['VOLUMES','HOSTED_PARTS'],['CORRUPT','HOSTED_CHANGED'],['NOEXE','HOSTED_UNRECOGNIZED'],['unknown','HOSTED_WHATEVER']]) {
      const box = window.__m.failureBox(reason, { locale:'zh', actions:all });
      r[code] = { reason:box.dataset.reason, title:box.querySelector('strong').textContent, fixes:[...box.querySelectorAll('[data-fix]')].map(b => b.textContent) };
    }
    for (const locale of ['en','ja']) r[locale] = window.__m.failureBox('X', { locale }).querySelector('p').textContent;
    /* the service's own shape (failure.cjs): reasonCode in snake case, its words in details */
    r.service = ['disk_full','site_blocked','volumes_missing','no_exe','password'].map(code => window.__m.failureBox({ reasonCode:code }, { locale:'zh' }).dataset.reason);
    const named = window.__m.failureBox({ reasonCode:'engine_mismatch' }, { locale:'zh', details:{ zh:'引擎不匹配，未部署', en:'Engine mismatch', ja:'エンジン不一致' } });
    r.named = { reason:named.dataset.reason, title:named.querySelector('strong').textContent, logs:!!named.querySelector('[data-fix=logs]') };
    const pw = window.__m.failureBox('HOSTED_PASSWORD', { locale:'zh', actions:{ password:v => { r.used = v; } } });
    document.body.append(pw); pw.querySelector('[data-fix=password]').click(); pw.querySelector('input').value = 'abc'; pw.querySelector('form').requestSubmit();
    const f = window.__fake({ jobs:[{ id:'u', name:'x.7z', status:'unrecognized', received:1, total:1, directory:'D:/Games/x' }] });
    const d = await window.__m.openDownloads({ api:f.api, locale:'zh', invoke:async () => 'D:/Games/x/game.exe' });
    await window.__until(() => d.querySelector('.dl-task[data-state=failed] [data-fix=exe]'), 'exe fix');
    d.querySelector('[data-fix=exe]').click();
    await window.__until(() => f.calls.some(c => c[1] === 'select_exe'), 'select_exe');
    r.select = f.calls.find(c => c[1] === 'select_exe')[2];
    return JSON.stringify(r);
  })()`));
  assert.deepEqual(out.NETWORK, { reason:'NETWORK', title:'网络不通', fixes:['重试'] });
  assert.deepEqual(out.LOGIN.fixes, ['在浏览器里打开', '重试', '换一个来源']);
  assert.equal(out.LOGIN.title, '站点要求登录或有验证码');
  assert.deepEqual(out.SPACE, { reason:'SPACE', title:'磁盘空间不足', fixes:['更改下载位置', '重试'] });
  assert.deepEqual(out.PASSWORD.fixes, ['输入密码']);
  assert.deepEqual(out.VOLUMES.fixes, ['重试', '换一个来源']);
  assert.equal(out.CORRUPT.title, '文件损坏');
  assert.deepEqual(out.NOEXE, { reason:'NOEXE', title:'找不到游戏程序', fixes:['手动选择启动程序'] });
  assert.equal(out.unknown.reason, 'unknown');
  assert.deepEqual(out.unknown.fixes, ['重试', '打开反馈 · 提取日志']);
  assert.match(out.en, /QQ group 1131267542 and @lazydoll/);
  assert.match(out.ja, /QQ グループ 1131267542.*@lazydoll/);
  assert.deepEqual(out.service, ['SPACE', 'LOGIN', 'VOLUMES', 'NOEXE', 'PASSWORD']);
  assert.deepEqual(out.named, { reason:'named', title:'引擎不匹配，未部署', logs:false }, 'a cause the service names is shown in its words, not as unknown');
  assert.equal(out.used, 'abc');
  assert.deepEqual(JSON.parse(out.select), { operation:'select_exe', id:'u', executable:'D:/Games/x/game.exe' });
});

test('search: the third-party notice comes first, games group by work, a failing site is named, books and comics filter, 安装 confirms', { skip:!edge }, async t => {
  const browser = await page(t);
  const out = JSON.parse(await browser.evaluate(`(async () => {
    document.body.replaceChildren();
    const f = window.__fake();
    const d = await window.__m.openDownloads({ api:f.api, locale:'zh' });
    d.querySelector('[data-dl-query]').value = '千恋';
    d.querySelector('.dl-search').requestSubmit();
    const consent = await window.__until(() => document.querySelector('dialog.rg-consent'), 'consent');
    const r = { before:f.calls.filter(c => c[1] === 'search').length, consent:consent.querySelector('[data-consent-accept]').textContent };
    consent.querySelector('[data-consent-accept]').click();
    await window.__until(() => d.querySelectorAll('.dl-version').length === 3 && d.querySelector('.dl-book'), 'results');
    r.works = [...d.querySelectorAll('.dl-work:not(.dl-book) h4')].map(h => h.textContent);
    r.versions = [...d.querySelectorAll('.dl-work:not(.dl-book)')][0].querySelectorAll('.dl-version').length;
    r.first = [...d.querySelector('.dl-version').querySelectorAll('span')].map(s => s.textContent.trim()).filter(Boolean);
    r.errors = d.querySelector('[data-dl-errors]').textContent;
    r.books = [...d.querySelectorAll('.dl-book h4')].map(h => h.textContent);
    d.querySelector('[data-dl-type=comic]').click();
    await window.__until(() => d.querySelectorAll('.dl-book').length === 1 && !d.querySelector('.dl-version'), 'comics only');
    r.comics = [...d.querySelectorAll('.dl-book h4')].map(h => h.textContent);
    d.querySelector('[data-dl-type=game]').click();
    await window.__until(() => d.querySelector('.dl-version') && !d.querySelector('.dl-book'), 'games only');
    d.querySelector('.dl-version').click();
    const card = await window.__until(() => document.querySelector('dialog.dl-version-card .dl-vc-files'), 'card');
    r.card = { files:[...card.querySelectorAll('.dl-vc-files li span')].map(s => s.textContent), about:!!document.querySelector('.dl-vc-about') };
    document.querySelector('[data-dl-vc-install]').click();
    await window.__until(() => document.querySelector('dialog.dl-version-card .dl-task'), 'progress in the card');
    r.install = JSON.parse(f.calls.find(c => c[1] === 'install')[2]);
    return JSON.stringify(r);
  })()`));
  assert.equal(out.before, 0, 'no site is searched before the notice is accepted');
  assert.equal(out.consent, '我已了解，开始使用');
  assert.deepEqual(out.works, ['千恋＊万花', 'サノバウィッチ']);
  assert.equal(out.versions, 2, 'two sites, one work');
  assert.deepEqual(out.first, ['shinnku', '原版', '日文 · 5.77 GB · 3 个分卷', '›']);
  assert.match(out.errors, /touchgal 没有响应/);
  assert.deepEqual(out.books, ['無職転生', 'ぼっち・ざ・ろっく！']);
  assert.deepEqual(out.comics, ['ぼっち・ざ・ろっく！']);
  assert.deepEqual(out.card.files, ['a-ja.part1.rar', 'a-ja.part2.rar']);
  assert.equal(out.card.about, true);
  assert.deepEqual(out.install, { operation:'install', libraryId:'s1', path:'/g/a-ja.7z', confirmed:true });
});
