// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 下载 panel (2026-12-12): games, Japanese data and bookshelf downloads in one list with the same progress row (a real bar, the step
   it is on, speed and time left, the volume being unpacked) and the same failure box (a cause in plain words with buttons that fix
   it; an unknown cause asks for the log package in the QQ group). One search on top finds games (grouped by work, each version a
   card with 安装) and books; download-site results wait for the third-party notice.
   2026-12-16 (owner: 右上角下载不用了吧，下面不是有下载吗): no top-bar icon. The panel groups tasks (正在下载 / 需要你处理 / 排队中 /
   已暂停 / 已完成) under a speed · time left · free space line; queued games move up, down or first through the service's move; a
   finished game offers 开始游戏. Pages without the library's status bar show a bottom pill while something runs, waits or failed. */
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
        case 'state': return { jobs, destination:'D:/Games', free:412e9 };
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

test('the bottom pill: hidden when idle, shows the running download with its progress, a failure count, and the library status bar carries the same line', { skip:!edge }, async t => {
  const browser = await page(t);
  const out = JSON.parse(await browser.evaluate(`(async () => {
    const r = {}, root = document.documentElement, dock = () => document.querySelector('[data-downloads-dock]');
    const shown = el => !!el && !el.hidden && getComputedStyle(el).display !== 'none';
    document.body.replaceChildren();
    const idle = window.__fake();
    window.__m.mountDownloadsDock({ api:idle.api, locale:'zh' });
    await new Promise(r => setTimeout(r, 150));
    r.idle = { shown:shown(dock()), state:root.dataset.downloads || '' };
    const busy = window.__fake({ jobs:[{ id:'1', name:'Summer Pockets.7z', status:'downloading', received:30, total:100, speed:2097152 }, { id:'2', name:'CLANNAD.zip', status:'queued', received:0, total:0 }] });
    const mounted = window.__m.mountDownloadsDock({ api:busy.api, locale:'zh' });
    await window.__until(() => root.dataset.downloads === 'busy', 'busy');
    r.busy = { shown:shown(dock()), label:dock().querySelector('strong').textContent, meta:dock().querySelector('small').textContent, p:root.style.getPropertyValue('--dl-p'),
      docks:document.querySelectorAll('[data-downloads-dock]').length, bar:getComputedStyle(dock().querySelector('.dl-dock-bar')).display };
    /* the library's own status bar is the entry there: the pill steps aside, the 管理下载 button shows the numbers */
    document.body.insertAdjacentHTML('afterbegin', '<footer class="lm-statusbar"><button type="button" data-downloads>管理下载</button></footer>');
    r.library = { shown:shown(dock()), after:getComputedStyle(document.querySelector('.lm-statusbar [data-downloads]'), '::after').content };
    document.querySelector('.lm-statusbar').remove();
    dock().click();
    r.opened = !!(await window.__until(() => document.querySelector('dialog.dl-panel[open]'), 'panel'));
    document.querySelector('dialog.dl-panel').close();
    mounted.stop();
    for (const locale of ['zh','en','ja']) {
      const failed = window.__fake({ jobs:[{ id:'f', name:'ATRI.7z', status:'error', reason:'HOSTED_SPACE', received:1, total:4 }] });
      window.__m.mountDownloadsDock({ api:failed.api, locale });
      await window.__until(() => root.dataset.downloads === 'attention' && dock().querySelector('strong').textContent, 'attention ' + locale);
      r[locale] = { label:dock().querySelector('strong').textContent, shown:shown(dock()), aria:dock().getAttribute('aria-label') };
    }
    return JSON.stringify(r);
  })()`));
  assert.deepEqual(out.idle, { shown:false, state:'' }, 'nothing running: no pill');
  assert.equal(out.busy.shown, true);
  assert.equal(out.busy.label, 'Summer Pockets.7z');
  assert.equal(out.busy.meta, '30% · 2 MB/s · 等 1 项');
  assert.equal(out.busy.p, '0.3');
  assert.equal(out.busy.bar, 'block');
  assert.equal(out.busy.docks, 1, 'mounting again (language change) replaces the pill');
  assert.equal(out.library.shown, false, 'on the library page the status bar is the entry');
  assert.equal(out.library.after, '"30% · 2 MB/s · 等 1 项"');
  assert.equal(out.opened, true, 'the pill opens the panel');
  assert.deepEqual([out.zh.label, out.en.label, out.ja.label], ['1 个下载需要处理', '1 download needs you', '1 件の対応が必要']);
  assert.equal(out.ja.shown, true, 'a failure keeps the pill up although nothing runs');
  assert.match(out.en.aria, /^Downloads · 1 download needs you/);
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
      groups:[...d.querySelectorAll('.dl-group:not([hidden])')].map(g => g.dataset.group + ':' + g.querySelector('h3').textContent + ':' + [...g.querySelectorAll('.dl-task')].map(r => r.dataset.id).join('|')),
      sum:[...d.querySelectorAll('.dl-sum > div')].map(x => x.querySelector('dt').textContent + '=' + x.querySelector('dd').firstChild.textContent),
      g1:{ line:row('g1').querySelector('.dl-task-line').textContent, bar:row('g1').querySelector('.dl-bar').getAttribute('aria-valuenow'), marks:marks(row('g1')), ops:[...row('g1').querySelectorAll('[data-op]')].map(b => b.dataset.op) },
      g2:{ line:row('g2').querySelector('.dl-task-line').textContent, marks:marks(row('g2')) },
      g3:{ line:row('g3').querySelector('.dl-task-line').textContent, ops:[...row('g3').querySelectorAll('[data-op]')].map(b => b.textContent || b.getAttribute('aria-label')) },
      jp:row('jp1').querySelector('.dl-task-line').textContent, jpTitle:row('jp1').querySelector('strong').textContent, idle:d.querySelector('[data-dl-idle]').hidden });
  })()`));
  assert.deepEqual(out.kinds, ['game', 'game', 'jp', 'book', 'game']);
  assert.deepEqual(out.groups, ['active:正在下载4:g1|g2|jp1|b1', 'done:已完成1:g3'], 'running tasks first, the finished one in its own group, empty groups hidden');
  assert.deepEqual(out.sum, ['速度=11.9 MB/s', '还剩=6 分钟', '下载位置可用=383.7 GB'], 'Steam\'s top line: speed, time left, room on the drive');
  assert.match(out.g1.line, /^下载 · 1\.4 GB \/ 5\.59 GB · 11\.9 MB\/s · 还剩 6 分钟$/);
  assert.equal(out.g1.bar, '25');
  assert.deepEqual(out.g1.marks, ['queued:done', 'download:now', 'verify:', 'extract:', 'deploy:']);
  assert.deepEqual(out.g1.ops, ['pause', 'cancel', 'folder']);
  assert.match(out.g2.line, /^解压 · 第 2 \/ 3 卷/);
  assert.deepEqual(out.g2.marks.slice(2), ['verify:done', 'extract:now', 'deploy:']);
  assert.match(out.g3.line, /完成 · 已加入游戏库/);
  assert.deepEqual(out.g3.ops, ['开始游戏', '打开作品页', '打开所在目录', '从列表移除（不删文件）'], 'a finished game offers the next step first');
  assert.match(out.jp, /^校验/);
  assert.equal(out.jpTitle, '喫茶ステラと死神の蝶', 'Japanese-data jobs are asked per game the window started one for');
  assert.equal(out.idle, true);
});

test('groups and controls: the queue in the order it runs moves through the service, pause / resume / cancel / folder reach the existing calls, a failure says why with its fix, a finished game starts', { skip:!edge }, async t => {
  const browser = await page(t);
  const out = JSON.parse(await browser.evaluate(`(async () => {
    document.body.replaceChildren(); sessionStorage.clear();
    const f = window.__fake({ jobs:[
      { id:'run', name:'Summer Pockets.7z', status:'downloading', received:2, total:8, speed:1048576, eta:60 },
      { id:'q3', name:'CLANNAD.zip', status:'queued', received:0, total:0 },
      { id:'q2', name:'STEINS;GATE.rar', status:'queued', received:0, total:0 },
      { id:'q1', name:'ISLAND.7z', status:'queued', received:0, total:0 },
      { id:'held', name:'Flowers.7z', status:'paused', step:'download', received:1, total:4 },
      { id:'bad', name:'ATRI.7z', status:'error', reason:'HOSTED_SPACE', step:'download', received:1, total:4 },
      { id:'ok', name:'Doki Doki.zip', status:'done', received:1, total:1, gameId:'game-ok' }] });
    let launched = '';
    const d = await window.__m.openDownloads({ api:f.api, locale:'zh', invoke:async () => ['E:/Games'], onLaunch:id => { launched = id; } });
    await window.__until(() => d.querySelectorAll('.dl-task').length === 7, 'seven rows');
    const group = g => d.querySelector('.dl-group[data-group="' + g + '"]');
    const ids = g => [...group(g).querySelectorAll('.dl-task')].map(r => r.dataset.id);
    const row = id => d.querySelector('.dl-task[data-id="' + id + '"]');
    const r = { order:['active','attention','queued','paused','done'].map(g => g + ':' + ids(g).join('|')),
      heads:[...d.querySelectorAll('.dl-group:not([hidden]) h3')].map(h => h.firstChild.textContent) };
    r.queueOps = [...row('q2').querySelectorAll('[data-op]')].map(b => b.dataset.op + (b.disabled ? '-' : ''));
    r.firstOps = [...row('q1').querySelectorAll('[data-op]')].filter(b => b.disabled).map(b => b.dataset.op);
    r.lastOps = [...row('q3').querySelectorAll('[data-op]')].filter(b => b.disabled).map(b => b.dataset.op);
    r.labels = ['first','up','down','folder'].map(op => d.querySelector('[data-op="' + op + '"]').getAttribute('aria-label'));
    r.fail = { title:row('bad').querySelector('.dl-fail strong').textContent, fixes:[...row('bad').querySelectorAll('[data-fix]')].map(b => b.textContent) };
    const sent = () => f.calls.filter(c => c[0] !== 'jp_fetch_status' && c[1] !== 'state' && c[0] !== 'novel_downloads').map(c => { const q = JSON.parse(c[2]); return c[0] === 'remote_game_open_directory' ? 'folder:' + q.id : [q.operation, q.id, q.to, q.directory].filter(Boolean).join(':'); });
    const press = async (id, op) => { const before = sent().length; row(id).querySelector('[data-op="' + op + '"]').click(); await window.__until(() => sent().length > before, op); };
    await press('q2', 'up'); await press('q2', 'down'); await press('q3', 'first');
    await press('run', 'pause'); await press('held', 'resume'); await press('held', 'folder'); await press('held', 'cancel');
    row('bad').querySelector('[data-fix="space"]').click();
    await window.__until(() => sent().some(c => c.startsWith('destination')), 'destination');
    r.calls = sent();
    f.calls.length = 0;
    d.querySelector('[data-dl-all="pause"]').click();
    await window.__until(() => sent().length >= 4, 'pause all');
    r.pauseAll = sent();
    f.calls.length = 0;
    d.querySelector('[data-dl-clear]').click();
    await window.__until(() => sent().length >= 1, 'clear');
    r.clear = sent();
    row('ok').querySelector('[data-op="launch"]').click();
    r.launched = launched;
    return JSON.stringify(r);
  })()`));
  assert.deepEqual(out.order, ['active:run', 'attention:bad', 'queued:q1|q2|q3', 'paused:held', 'done:ok'], 'the queue reads in the order it runs (oldest first)');
  assert.deepEqual(out.heads, ['正在下载', '需要你处理', '排队中', '已暂停', '已完成']);
  assert.deepEqual(out.queueOps, ['first', 'up', 'down', 'cancel']);
  assert.deepEqual(out.firstOps, ['first', 'up'], 'the next one cannot go further up');
  assert.deepEqual(out.lastOps, ['down'], 'the last one cannot go further down');
  assert.deepEqual(out.labels, ['下一个就下它', '往前排', '往后排', '打开所在目录']);
  assert.deepEqual(out.fail, { title:'磁盘空间不足', fixes:['更改下载位置', '重试'] });
  assert.deepEqual(out.calls, ['move:q2:up', 'move:q2:down', 'move:q3:first', 'pause:run', 'resume:held', 'folder:held', 'dismiss:held', 'destination:E:/Games']);
  assert.deepEqual(out.pauseAll, ['pause:run', 'pause:q1', 'pause:q2', 'pause:q3'], 'pause all pauses the running one and the queue');
  assert.deepEqual(out.clear, ['dismiss:ok'], 'clear completed removes only finished rows (files stay)');
  assert.equal(out.launched, 'game-ok');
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
  assert.deepEqual(out.unknown.fixes, ['重试', '打开帮助 · 提取日志']);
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
