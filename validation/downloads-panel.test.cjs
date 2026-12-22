// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 下载 panel (2026-12-12): games, Japanese data and bookshelf downloads in one list with the same progress row and the same failure
   (a cause in plain words with buttons that fix it; an unknown cause asks for the log package in the QQ group).
   2026-12-16 (owner: 右上角下载不用了吧，下面不是有下载吗): no top-bar icon; pages without the library's status bar show a bottom pill
   while something runs, waits or failed. The queue moves up, down or first through the service's move.
   2026-12-16 (owner: 好丑呀 还要继续优化): a page, each part from the platform that does it best: Steam's hero (cover, big bar, speed
   graph), PS5 / Xbox rows with the work's cover, Epic / Battle.net's one stage word, Steam / Xbox's row end (one control, then ⋯),
   PS5 / Xbox's failed row (the cause, one fix), 需要你处理 under the hero; no search box or filter on the page.
   2026-12-16 round 4 (owner: 还是好丑 / 不要强行把什么都模块化): one list like Steam's and Xbox's — no box around a row or a group,
   a faint rule between rows, only the running download on a plate; the top bar's sans for every word; red only on the failure's mark. */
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
            { site:'files-a', libraryId:'s1', path:'/g/a-ja.7z', title:'千恋＊万花', version:'original', language:'ja', size:6.2e9, volumes:3, workId:'v19073' },
            { site:'files-d', libraryId:'s2', path:'/g/a-zh.7z', title:'千恋＊万花', version:'chinese', language:'zh', size:6.4e9, workId:'v19073' }], errors:[], done:false }
          : { items:[{ site:'files-a', libraryId:'s1', path:'/g/b.7z', title:'サノバウィッチ', version:'steam', language:'ja', size:4e9, workId:'v16044' }], errors:[{ site:'board-b', code:'HOSTED_NETWORK' }], done:true };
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
    document.body.dataset.mainKids = 'lib-manage'; /* what main-kids.js writes while the library's manage view is #main's child */
    r.library = { shown:shown(dock()), after:getComputedStyle(document.querySelector('.lm-statusbar [data-downloads]'), '::after').content };
    document.querySelector('.lm-statusbar').remove(); delete document.body.dataset.mainKids;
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
  assert.equal(out.busy.label, 'Summer Pockets', 'the work\'s name, not its archive');
  assert.equal(out.busy.meta, '30% · 2 MB/s · 等 1 项');
  assert.equal(out.busy.p, '0.3');
  assert.equal(out.busy.bar, 'block');
  assert.equal(out.busy.docks, 1, 'mounting again (language change) replaces the pill');
  assert.equal(out.library.shown, false, 'on the library page the status bar is the entry');
  assert.equal(out.library.after, '"Summer Pockets · 30% · 2 MB/s · 等 1 项"');
  assert.equal(out.opened, true, 'the pill opens the panel');
  assert.deepEqual([out.zh.label, out.en.label, out.ja.label], ['1 个下载需要处理', '1 download needs you', '1 件の対応が必要']);
  assert.equal(out.ja.shown, true, 'a failure keeps the pill up although nothing runs');
  assert.match(out.en.aria, /^Downloads · 1 download needs you/);
});

test('the hero and the rows: the running game on top with its cover, one stage word with that stage\'s bar; the five steps open with the row; covers from the library, else a title banner; no search on the page', { skip:!edge }, async t => {
  const browser = await page(t);
  const out = JSON.parse(await browser.evaluate(`(async () => {
    document.body.replaceChildren();
    document.documentElement.style.setProperty('--nav-sans', '"Test Sans"'); document.documentElement.style.setProperty('--mgc-serif', '"Test Serif"');
    /* the app sets every body descendant to var(--g-zh), a serif, with !important: the page has to swap the variable, not just set a font */
    const site = document.createElement('link'); site.rel = 'stylesheet'; site.href = '/grimoire-controls.css'; await new Promise(done => { site.onload = site.onerror = done; document.head.append(site); });
    const pic = fill => 'data:image/svg+xml,' + encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' width='3' height='4'><rect width='3' height='4' fill='" + fill + "'/></svg>");
    const games = [{ id:'game-1', title:'RIDDLE JOKER', cover:pic('red') }, { id:'game-9', title:'サノバウィッチ', cover:pic('blue') }];
    const f = window.__fake({
      jobs:[{ id:'g1', name:'senren-ja.7z', work:'千恋＊万花', cover:pic('gold'), status:'downloading', received:1.5e9, total:6e9, speed:12.5e6, eta:372 },
        { id:'g2', name:'サノバウィッチ.7z', status:'extracting', received:4e9, total:4e9, volume:2, volumes:3 },
        { id:'g3', name:'riddle.zip', status:'done', received:3e9, total:3e9, gameId:'game-1' }],
      jp:[{ id:'jp1', status:'verifying', received:5, total:10 }],
      books:[{ id:'b1', phase:'downloading', received:3, total:4, display:{ title:'無職転生' } }] });
    sessionStorage.clear(); window.__m.trackJapanese('jp1', '喫茶ステラと死神の蝶');
    const d = await window.__m.openDownloads({ api:f.api, locale:'zh', games:() => games, onLaunch:() => {} });
    await window.__until(() => d.querySelectorAll('.dl-task').length === 5, 'five rows');
    const row = id => d.querySelector('.dl-task[data-id="' + id + '"]');
    await window.__until(() => row('g3').querySelector('.dl-thumb img') && row('g2').querySelector('.dl-thumb img'), 'local covers');
    const thumb = id => { const box = row(id).querySelector('.dl-thumb'); return box.querySelector('img')?.getAttribute('src') || 'title:' + box.textContent; };
    const stage = id => row(id).querySelector('.dl-stage').textContent;
    const hero = d.querySelector('[data-dl-hero]');
    const r = {
      hero:{ shown:!hero.hidden, id:hero.querySelector('.dl-task')?.dataset.id, name:row('g1').querySelector('strong').textContent, kind:row('g1').querySelector('.dl-task-kind').textContent,
        stage:stage('g1'), pct:row('g1').querySelector('.dl-pct').textContent, line:row('g1').querySelector('.dl-task-line').textContent, bar:row('g1').querySelector('.dl-bar').getAttribute('aria-valuenow'),
        graph:!!hero.querySelector('.dl-graph svg'), speed:hero.querySelector('.dl-graph [data-sum="speed"] dd').textContent },
      groups:[...d.querySelectorAll('.dl-group:not([hidden])')].map(g => g.dataset.group + ':' + g.querySelector('h3').firstChild.textContent + ':' + [...g.querySelectorAll('.dl-task')].map(r => r.dataset.id).join('|')),
      sum:[...d.querySelectorAll('.dl-sum > div, .dl-stats > div')].map(x => (x.closest('[data-dl-hero]') ? 'hero:' : 'head:') + x.querySelector('dt').textContent + '=' + x.querySelector('dd').firstChild.textContent),
      layout:{ title:!!d.querySelector('h2, .dl-head'), label:d.getAttribute('aria-label'), controls:hero.querySelectorAll('[data-dl-all], [data-dl-close]').length,
        width:row('g3').querySelector('.dl-thumb').offsetWidth, height:row('g3').querySelector('.dl-thumb').offsetHeight,
        labelFirst:hero.querySelector('dt').getBoundingClientRect().top < hero.querySelector('dd').getBoundingClientRect().top,
        statsFirst:hero.querySelector('figcaption').getBoundingClientRect().bottom <= hero.querySelector('.dl-graph svg').getBoundingClientRect().top },
      fonts:[...new Set(['h3', '.dl-task-hero strong', '.dl-group .dl-task strong', '.dl-stage', '.dl-stats dd', '.dl-thumb span'].map(q => getComputedStyle(d.querySelector(q)).fontFamily))],
      covers:{ g1:thumb('g1').includes('gold') ? 'job' : thumb('g1'), g2:thumb('g2').includes('blue') ? 'library' : thumb('g2'), g3:thumb('g3').includes('red') ? 'library' : thumb('g3'), jp1:thumb('jp1'), b1:thumb('b1') },
      g2:{ stage:stage('g2'), bar:row('g2').querySelector('.dl-bar').getAttribute('aria-valuenow') },
      jp:{ stage:stage('jp1'), moving:row('jp1').querySelector('.dl-bar').dataset.indeterminate },
      g3:{ stage:stage('g3'), line:row('g3').querySelector('.dl-task-line').textContent },
      ops:{ g1:[...row('g1').querySelectorAll('.dl-task-actions [data-op]')].map(b => b.dataset.op), g3:[...row('g3').querySelectorAll('.dl-task-actions [data-op]')].map(b => b.dataset.op) },
      search:d.querySelectorAll('input[type=search], [role=search], [data-dl-type], [data-dl-query]').length,
      /* owner 12-16: no blurred cover behind the page (太丑了); covers only as the sharp thumbnails */
      blurred:[d, ...d.querySelectorAll('*')].filter(e => !e.closest('.dl-thumb') && (getComputedStyle(e).backgroundImage.includes('url(') || /blur/.test(getComputedStyle(e).filter))).map(e => e.className),
      idle:d.querySelector('[data-dl-idle]').hidden };
    const steps = () => getComputedStyle(row('g2').querySelector('.dl-steps')).display;
    r.stepsBefore = steps();
    row('g2').querySelector('[data-dl-toggle]').click();
    r.stepsOpen = steps();
    r.marks = [...row('g2').querySelectorAll('.dl-steps li')].map(li => li.dataset.step + ':' + (li.dataset.mark || ''));
    return JSON.stringify(r);
  })()`));
  assert.deepEqual(out.hero, { shown:true, id:'g1', name:'千恋＊万花', kind:'游戏 · senren-ja.7z', stage:'下载中', pct:'25%', line:'1.4 GB / 5.59 GB · 11.9 MB/s · 还剩 6 分钟', bar:'25', graph:true, speed:'11.9 MB/s' },
    'Steam: the running game is the hero — its name, one stage word, a big percentage, how much and how long, the speed graph');
  assert.deepEqual(out.groups, ['active:同时在下载:g2|jp1|b1', 'done:已完成:g3'], 'the other running tasks under the hero, the finished one in its own group');
  assert.deepEqual(out.sum, ['hero:速度=11.9 MB/s', 'hero:峰值=11.9 MB/s', 'hero:还剩=6 分钟', 'hero:下载位置可用=383.7 GB'], 'Steam: one line above the graph — now, peak, how long, disk');
  assert.deepEqual(out.layout, { title:false, label:'下载', controls:1, width:184, height:86, labelFirst:true, statsFirst:true }, 'no repeated heading, no duplicate batch controls in the band, labels and values over the graph, large landscape art');
  assert.deepEqual(out.fonts, ['"Test Sans"'], 'every word on the page in the top bar\'s sans, no serif');
  assert.deepEqual(out.covers, { g1:'job', g2:'library', g3:'library', jp1:'title:喫茶ステラと死神の蝶', b1:'title:無職転生' }, 'the library cover by game or title, the picked work\'s cover, else a title banner');
  assert.deepEqual(out.g2, { stage:'解压中 2/3', bar:'33' }, 'the bar measures this stage (the volumes), not the download');
  assert.deepEqual(out.jp, { stage:'校验中', moving:'true' });
  assert.deepEqual(out.g3, { stage:'已完成', line:'已加入库' });
  assert.deepEqual(out.ops, { g1:['pause', 'more'], g3:['launch', 'more'] }, 'the row ends in one control and ⋯');
  assert.equal(out.search, 0, 'no search box and no type filter on the page');
  assert.deepEqual(out.blurred, [], 'the page has a plain ground: no cover image or blur behind it');
  assert.equal(out.stepsBefore, 'none', 'the five steps stay folded');
  assert.equal(out.stepsOpen, 'flex');
  assert.deepEqual(out.marks, ['queued:done', 'download:done', 'verify:done', 'extract:now', 'deploy:']);
  assert.equal(out.idle, true);
});

test('groups and controls: 需要你处理 under the hero, the queue in the order it runs moves through ⋯, pause / resume / cancel / folder reach the existing calls, a failed row says why with one fix in colour, every row button is the same glass circle with its name', { skip:!edge }, async t => {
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
    /* the page's own order, top to bottom: the hero, then the groups */
    const sections = [...d.querySelectorAll('[data-dl-hero]:not([hidden]), .dl-group:not([hidden])')].map(s => s.dataset.group || 'hero');
    const menu = async id => { row(id).querySelector('[data-op="more"]').click(); return window.__until(() => d.querySelector('.lm-menu'), 'menu ' + id); };
    const items = async id => { const m = await menu(id); const list = [...m.querySelectorAll('[data-menu]')].map(b => b.dataset.menu + (b.disabled ? '-' : '')); m.querySelector('[data-menu]').focus(); m.dispatchEvent(new KeyboardEvent('keydown', { key:'Escape', bubbles:true })); await window.__until(() => !d.querySelector('.lm-menu'), 'menu closed'); return list; };
    const r = { sections, order:['active','attention','queued','paused','done'].map(g => g + ':' + ids(g).join('|')), hero:d.querySelector('[data-dl-hero] .dl-task').dataset.id,
      heads:[...d.querySelectorAll('.dl-group:not([hidden]) h3')].map(h => h.firstChild.textContent),
      places:['q1','q2','q3'].map(id => row(id).querySelector('.dl-stage').textContent) };
    r.q2 = await items('q2'); r.q1 = await items('q1'); r.q3 = await items('q3'); r.runMenu = await items('run'); r.doneMenu = await items('ok');
    r.menuText = [...(await menu('q2')).querySelectorAll('[data-menu]')].map(b => b.textContent); document.querySelector('.lm-menu [data-menu]').focus(); document.querySelector('.lm-menu').dispatchEvent(new KeyboardEvent('keydown', { key:'Escape', bubbles:true }));
    await window.__until(() => !d.querySelector('.lm-menu'), 'closed');
    const fail = row('bad').querySelector('.dl-fail'), failStyle = getComputedStyle(fail);
    r.fail = { title:fail.querySelector('strong').textContent, fixes:[...row('bad').querySelectorAll('[data-fix]')].map(b => b.textContent + (b.classList.contains('dl-primary') ? '*' : '')),
      edge:getComputedStyle(row('bad')).boxShadow.includes('inset'), flat:failStyle.borderTopWidth === '0px' && failStyle.backgroundColor === 'rgba(0, 0, 0, 0)', stage:getComputedStyle(row('bad').querySelector('.dl-task-status')).display,
      word:row('bad').querySelector('.dl-stage').textContent, why:!!(row('bad').querySelector('.dl-stage').title || row('bad').querySelector('.dl-stage').dataset.tooltip), mark:getComputedStyle(row('bad').querySelector('.dl-stage'), '::before').content, plainWords:getComputedStyle(fail.querySelector('strong')).color === getComputedStyle(row('held').querySelector('strong')).color,
      plainHead:getComputedStyle(group('attention').querySelector('h3')).color === getComputedStyle(group('queued').querySelector('h3')).color };
    /* Steam / Xbox: rows and groups stand on the ground with nothing around them; only the running download sits on a plate */
    const boxed = e => { const c = getComputedStyle(e); return c.borderTopWidth !== '0px' || c.backgroundColor !== 'rgba(0, 0, 0, 0)' || c.boxShadow !== 'none'; };
    r.boxes = { rows:[...d.querySelectorAll('.dl-group-list > .dl-task')].filter(boxed).map(e => e.dataset.id), groups:[...d.querySelectorAll('.dl-group, .dl-group-list, .dl-tasks')].filter(boxed).length,
      hero:boxed(d.querySelector('[data-dl-hero]')), ruled:getComputedStyle(row('q2'), '::before').height };
    const buttons = [...d.querySelectorAll('.dl-task-actions button:not(.dl-play)')];
    r.buttons = { sizes:[...new Set(buttons.map(b => Math.round(b.getBoundingClientRect().width) + 'x' + Math.round(b.getBoundingClientRect().height)))], named:buttons.every(b => b.getAttribute('aria-label') && b.dataset.tip),
      tip:getComputedStyle(row('run').querySelector('[data-op="pause"]'), '::after').content, play:row('ok').querySelector('.dl-play')?.textContent };
    const sent = () => f.calls.filter(c => c[0] !== 'jp_fetch_status' && c[0] !== 'detail_banner' && c[1] !== 'state' && c[0] !== 'novel_downloads').map(c => { const q = JSON.parse(c[2]); return c[0] === 'remote_game_open_directory' ? 'folder:' + q.id : [q.operation, q.id, q.to, q.directory].filter(Boolean).join(':'); });
    const press = async (id, op) => {
      const before = sent().length, direct = row(id).querySelector('.dl-task-actions [data-op="' + op + '"]');
      if (direct) direct.click(); else (await menu(id)).querySelector('[data-menu="' + op + '"]').click();
      await window.__until(() => sent().length > before, op);
    };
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
  assert.deepEqual(out.sections, ['hero', 'attention', 'queued', 'paused', 'done'], 'PS5: what needs you right under the running download, above the queue');
  assert.equal(out.hero, 'run');
  assert.deepEqual(out.order, ['active:', 'attention:bad', 'queued:q1|q2|q3', 'paused:held', 'done:ok'], 'the queue reads in the order it runs (oldest first)');
  assert.deepEqual(out.heads, ['需要你处理', '排队中', '已暂停', '已完成']);
  assert.deepEqual(out.places, ['下一个', '第 2 个', '第 3 个'], 'Xbox: a queued row says its place in line');
  assert.deepEqual(out.q2, ['first', 'up', 'down', 'cancel'], 'reordering and cancel live in ⋯');
  assert.deepEqual(out.q1, ['first-', 'up-', 'down', 'cancel'], 'the next one cannot go further up');
  assert.deepEqual(out.q3, ['first', 'up', 'down-', 'cancel'], 'the last one cannot go further down');
  assert.deepEqual(out.runMenu, ['cancel', 'folder'], 'cancel and open folder are in ⋯, pause is on the row');
  assert.deepEqual(out.doneMenu, ['openWork', 'folder', 'remove']);
  assert.deepEqual(out.menuText, ['下一个就下它', '往前排', '往后排', '取消下载']);
  assert.deepEqual(out.fail, { title:'磁盘空间不足', fixes:['更改下载位置*', '重试'], edge:false, flat:true, stage:'grid', word:'磁盘空间不足', why:true, mark:'none', plainWords:true, plainHead:true },
    'Steam: the status column says the cause (why on hover), the fix sits where the other rows keep their controls; no badge, no red edge, no red heading');
  assert.deepEqual(out.boxes, { rows:[], groups:0, hero:true, ruled:'1px' }, 'no box around a row or a group, a hairline between rows; only the running download on a plate');
  assert.deepEqual(out.buttons.sizes, ['32x32'], 'every row button the same size');
  assert.equal(out.buttons.named, true);
  assert.equal(out.buttons.play, '开始游戏', 'Steam: a finished game ends in a worded Play');
  assert.equal(out.buttons.tip, '"暂停"', 'its name shows on hover');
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

test('review fixes: no dead Play where the opener cannot start a game, cancelling a running book download stops it, resume all keeps the queue order', { skip:!edge }, async t => {
  const browser = await page(t);
  const out = JSON.parse(await browser.evaluate(`(async () => {
    document.body.replaceChildren(); sessionStorage.clear();
    /* the service lists jobs newest first: c was added last, a first, so a runs first */
    const f = window.__fake({ jobs:[{ id:'c', name:'c.7z', status:'paused', step:'download', received:1, total:4 }, { id:'b', name:'b.7z', status:'paused', step:'download', received:1, total:4 },
      { id:'a', name:'a.7z', status:'paused', step:'download', received:1, total:4 }, { id:'ok', name:'ok.zip', status:'done', received:1, total:1, gameId:'game-ok' }],
      books:[{ id:'bk', phase:'downloading', received:1, total:4, display:{ title:'無職転生' } }] });
    let opened = '';
    /* opened the way the online search opens it: it can show a work but not start a game */
    const d = await window.__m.openDownloads({ api:f.api, locale:'zh', onOpenGame:id => { opened = id; } });
    await window.__until(() => d.querySelectorAll('.dl-task').length === 5, 'five rows');
    const row = id => d.querySelector('.dl-task[data-id="' + id + '"]');
    const r = { doneOps:[...row('ok').querySelectorAll('.dl-task-actions [data-op]')].map(b => b.dataset.op) };
    const sent = () => f.calls.filter(c => ['novel_downloads', 'remote_game_library'].includes(c[0]) && !['state', 'list', ''].includes(c[1])).map(c => { const q = JSON.parse(c[2]); return q.operation + ':' + q.id; });
    f.calls.length = 0;
    d.querySelector('[data-dl-all="resume"]').click();
    await window.__until(() => sent().length >= 3, 'resume all');
    r.resumeAll = sent();
    f.calls.length = 0;
    row('bk').querySelector('[data-op="more"]').click();
    (await window.__until(() => d.querySelector('.lm-menu [data-menu="cancel"]'), 'menu')).click();
    await window.__until(() => sent().length >= 2, 'cancel book');
    r.cancelBook = sent();
    row('ok').querySelector('[data-op="openWork"]').click();
    r.opened = opened;
    return JSON.stringify(r);
  })()`));
  assert.deepEqual(out.doneOps, ['openWork', 'more'], 'without a way to start the game the row offers its page, not a Play that does nothing');
  assert.equal(out.opened, 'game-ok');
  assert.deepEqual(out.resumeAll, ['resume:a', 'resume:b', 'resume:c'], 'resume all starts the oldest first, as the queue would');
  assert.deepEqual(out.cancelBook, ['cancel:bk', 'remove:bk'], 'a running book download is cancelled before it leaves the list');
});

test('only an identified work supplies art, never a sequel or an ambiguous title', { skip:!edge }, async t => {
  const browser = await page(t);
  const out = JSON.parse(await browser.evaluate(`(() => {
    const games=[{ id:'a', title:'Orbit', cover:'first' }, { id:'b', title:'Orbit II', cover:'second' }];
    const pick = (title,gameId) => window.__m.coverFor({ title,gameId,cover:'source' },games);
    const exact=pick('Orbit II.zip'), other=pick('Orbit III.zip');
    games.push({ id:'c', title:'Orbit', cover:'other' });
    return JSON.stringify([exact,other,pick('Orbit'),pick('Orbit','c')]);
  })()`));
  assert.deepEqual(out,['second','source','source','other']);
});

test('a paused download keeps its artwork, position, history and one resume action without refetching', { skip:!edge }, async t => {
  const browser = await page(t);
  const out = JSON.parse(await browser.evaluate(`(async () => {
    const job = { id:'a', gameId:'one', work:'One', name:'[Studio] One.zip', status:'downloading', received:35, total:100, speed:5000 };
    const fake = window.__fake({ jobs:[job] }), calls = [];
    const canvas = document.createElement('canvas'), png = { mime:'image/png', data:canvas.toDataURL().split(',')[1] };
    const api = async (a, q) => {
      if (a !== 'detail_banner') return fake.api(a, q);
      calls.push(q); return { ...png, logo:png };
    };
    const hub = window.__m.createTaskHub(api), d = await window.__m.openDownloads({ api, hub });
    const band = d.querySelector('[data-dl-hero]');
    await window.__until(() => band.querySelector('.dl-logo')?.naturalWidth, 'logo');
    const row = band.querySelector('.dl-task'), graph = band.querySelector('svg.dl-graph, .dl-graph svg');
    const bars = band.querySelector('.dl-graph-bars').getAttribute('d');
    job.status = 'paused';
    await hub.refresh(); await hub.refresh();
    const rect = q => band.querySelector(q).getBoundingClientRect();
    return JSON.stringify({ calls, name:rect('.dl-task-head').width > 1 && row.querySelector('.dl-task-title').textContent, retained:row === band.querySelector('.dl-task') && !!row.querySelector('.dl-logo'),
      once:d.querySelectorAll('.dl-task').length, visible:[...band.querySelectorAll('[data-op]')].map(b => b.dataset.op),
      pct:row.querySelector('.dl-pct').textContent, stage:row.querySelector('.dl-stage').textContent,
      graph:!!bars && band.querySelector('.dl-graph-bars').getAttribute('d') === bars,
      columns:rect('.dl-thumb').left < graph.getBoundingClientRect().left && graph.getBoundingClientRect().right <= rect('.dl-bar').left,
      clear:d.querySelector('[data-dl-all="resume"]').hidden && d.querySelector('[data-dl-all="pause"]').hidden });
  })()`));
  assert.deepEqual(out, { calls:[{ id:'one', format:'lead' }], name:'One', retained:true, once:1, visible:['resume','more'],
    pct:'35%', stage:'已暂停', graph:true, columns:true, clear:true });
});

test('a portrait without a header follows detail near either edge, preserving the original cover', { skip:!edge }, async t => {
  const browser = await page(t);
  const results = JSON.parse(await browser.evaluate(`(async () => {
    document.body.replaceChildren();
    const result = [];
    for (const offset of [20, 280]) {
      const canvas = document.createElement('canvas'); canvas.width=200; canvas.height=400;
      const ctx=canvas.getContext('2d'); ctx.fillStyle='#20242b'; ctx.fillRect(0,0,200,400);
      ctx.fillStyle='#ffc193';
      for (let y=0;y<90;y+=8) for (let x=36;x<164;x+=8) ctx.fillRect(x,y+offset,5,5);
      const src=canvas.toDataURL(), row=window.__m.progressRow({ id:'portrait', title:'Portrait', state:'paused', kind:'game', step:'download', cover:src });
      document.body.append(row);
      const image=row.querySelector('.dl-thumb img');
      image.loading='eager'; await image.decode();
      await window.__until(() => image.style.objectPosition, 'cover with automatic framing');
      result.push([image.src===src && image.offsetWidth===row.querySelector(".dl-thumb").offsetWidth,parseFloat(image.style.objectPosition.split(' ')[1])]);
      row.remove();
    }
    return JSON.stringify(result);
  })()`));
  assert.ok(results.every(([original, y]) => original && Number.isFinite(y)), JSON.stringify(results));
  assert.ok(results[0][1] < 30 && results[1][1] > 70, JSON.stringify(results));
});

test('下载中心取消后，聚合搜索不透出，也不留下暂停的任务', { skip:!edge }, async t => {
  const browser = await page(t);
  const result = await browser.evaluate(`(async () => {
    const {openRemoteGames} = await import('/remote-games.js');
    const jobs = [{id:'held',name:'sample.zip',status:'paused',received:2,total:10}];
    const f = window.__fake({jobs});
    const api = async (action, req = {}) => {
      if (req.operation === 'list') return { libraries:[] };
      if (req.operation === 'dismiss') jobs.length = 0;
      return f.api(action,req);
    };
    const search = await openRemoteGames({api, locale:'zh', invoke:async()=>[]});
    const panel = await window.__m.openDownloads({api,locale:'zh'});
    const more = await window.__until(()=>panel.querySelector('[data-op=more]'),'menu');
    const covered = getComputedStyle(search).visibility === 'hidden';
    more.click();
    (await window.__until(()=>panel.querySelector('[data-menu=cancel]'),'cancel')).click();
    await window.__until(()=>!panel.querySelector('.dl-task'),'dismissed');
    panel.close();
    await window.__until(()=>!panel.isConnected,'closed');
    const result = { covered, restored:getComputedStyle(search).visibility === 'visible', remaining:search.querySelectorAll('.rg-job').length };
    search.close();
    return result;
  })()`);
  assert.deepEqual(result, { covered:true, restored:true, remaining:0 });
});

test('迟到的任务快照不能让已取消的下载重回队列', async () => {
  const {createTaskHub} = await import('../web/downloads-panel.js');
  let release;
  const stale = new Promise(resolve => { release = resolve; });
  let calls = 0;
  const hub = createTaskHub(async (action, req) => action === 'remote_game_library' && ++calls === 1 ? stale : { jobs:[],tasks:[] });
  const pending = hub.refresh();
  await hub.refresh();
  release({jobs:[{id:'old',name:'old.zip',status:'paused'}]});
  await pending;
  assert.deepEqual(hub.tasks, []);
});
