// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 首页混合推荐（2027-01-02 店主）：大卡把游戏、影视、漫画、小说混着推荐。在无头 Edge 里打开真实 web/ 界面，联网的回答都是假的，不联网。看用户看得到的：
   默认停在「全部」，只推荐正在学的那种语言，四种类型轮流出；牌上写清是番剧、日剧、电影还是游戏；右栏没有例句，没数据的行不出现，简介最多四行、都是整句；
   四种类型的进度在同一个位置、同一种样子，没开始的没有；「已适配」写在标题下面那行，没适配的不写；影视分区能直接点番剧、日剧、电影，只列有内容的；
   语言分区用键盘也能换，换了大卡和下面各排都跟着换，重新打开还停在那儿，用户的学习语言设置不动。 */
const assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), test = require('node:test');
const { openAppPage } = require('./helpers/edge-page-ready.cjs');
const { startService, startWeb, startEdge, png } = require('./library-views-perf.cjs');
const sleep = ms => new Promise(done => setTimeout(done, ms));
const cover = 'data:image/png;base64,' + png(120, 160, [110, 60, 70], [230, 200, 170]).toString('base64'), wide = 'data:image/png;base64,' + png(160, 90, [70, 60, 110], [230, 200, 170]).toString('base64');
const LONG = Array.from({ length: 9 }, (_, i) => `第${i + 1}句写的是主角在陌生的城市里一点一点学会和别人相处的那段日子。`).join('');

let serial = 100;
const online = (kind, form, lang, title, extra = {}) => { const sid = String(serial++); return { kind, form, key: 'bgm' + sid, sid, lang, title, zh: '', summary: LONG, cover: `https://lain.bgm.tv/pic/${sid}.jpg`, big: `https://lain.bgm.tv/pic/l/${sid}.jpg`, year: 2015,
  score: 8, votes: 900, count: 12, minutes: 24, author: kind === 'video' ? '' : '作者甲', publisher: '', studio: kind === 'video' ? '制作公司' : '', director: '', tags: ['恋爱', '校园'], ...extra }; };
const WORKS = {
  video: [online('video', 'anime', 'ja', 'アニメその一'), online('video', 'anime', 'ja', 'アニメその二'), online('video', 'jdrama', 'ja', 'ドラマその一'), online('video', 'jdrama', 'ja', 'ドラマその二'), online('video', 'film', 'ja', 'えいがその一', { count: 1, minutes: 107 }),
    online('video', 'usdrama', 'en', 'Drama One'), online('video', 'usdrama', 'en', 'Drama Two'), online('video', 'film', 'en', 'Film One', { count: 1 })],
  manga: [online('manga', 'manga', 'ja', 'まんがその一'), online('manga', 'manga', 'ja', 'なにもないまんが', { summary: '', year: 0, score: 0, votes: 0, count: 0, minutes: 0, author: '', tags: [] })],
  novel: [online('novel', 'novel', 'ja', 'しょうせつその一'), online('novel', 'novel', 'en', 'Novel One'), online('novel', 'novel', 'en', 'Novel Two'), online('novel', 'novel', '', '三体')]
};
const NO_IMAGE = WORKS.video[1].sid; /* アニメその二：封面取不到 */
const game = (vndb, title, extra) => ({ vndb, title, latin: title, zh: '', dev: '会社', devLatin: '', year: 2012, released: '2012-04-01', rating: 8, votes: 900, chinese: false, genres: ['drama'], themes: [], cover: `https://t.vndb.org/cv/${vndb}.jpg`,
  shots: [1, 2, 3, 4].map(i => ({ url: `https://t.vndb.org/sf/${vndb}${i}.jpg`, thumb: `https://t.vndb.org/st/${vndb}${i}.jpg` })), seed: false, ...extra });
const now = Math.floor(Date.now() / 1000);
const book = (id, title, kind, extra) => ({ id, title, author: '作者乙', cover, addedAt: 100, lastOpenedAt: now - 7200, chapterCount: 20, chars: 0, classification: { kind, genres: [], themes: [] }, progress: { chapterIdx: 2, percent: .12, page: 4, updatedAt: now - 7200 }, ...extra });

test('首页把四种类型混着推荐：只有正在学的语言、类型写清楚、进度和已适配各在其位；换语言能记住', { timeout: 180000 }, async t => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'megu-home-mixed-')), root = path.join(temp, 'root'); fs.mkdirSync(root);
  const service = startService(root); let web, edge;
  t.after(async () => { await edge?.stop(); web?.close(); await service.stop(); await sleep(300); try { fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch { /* 临时目录，删不掉不算失败 */ } });
  const exe = path.join(temp, 'g', 'game.exe'); fs.mkdirSync(path.dirname(exe)); fs.writeFileSync(exe, 'MZ'); await service.call({ action: 'save_game', title: 'あそんでいるゲーム', executable: exe });
  const call = service.call, asked = [];
  const answers = {
    home_works: r => ({ items: WORKS[r.kind] || [], pending: false, offline: false }),
    home_feed: r => r.manga ? { manga: [] } : r.genres?.length ? { genre: [] } : r.lang === 'en' ? { spotlight: [], hot: [game('v90', 'English Game', { lang: 'en' })], fresh: [], top: [], offline: false }
      : { spotlight: [game('v1', 'てきおうずみゲーム', { seed: true }), game('v2', 'ふつうのゲーム')], hot: [game('v2', 'ふつうのゲーム'), game('v3', 'ふうめんなしゲーム', { cover: '', zh: '没封面的游戏' })], fresh: [], top: [], manga: [], offline: false },
    home_games: () => ({ facts: { v50: game('v50', 'あそんでいるゲーム', { lang: 'ja', minutes: 600 }) }, seeds: ['v50'] }), home_books: () => ({}), home_volumes: () => ({ covers: [] }),
    home_videos: () => ({ works: [{ id: 'video-1', title: 'みているばんぐみ', original: 'みているばんぐみ', cover, started: true, openedAt: now - 60, progress: .3, left: 880, episodes: 12, number: 2, at: 2, kindForm: 'anime', lang: 'ja', work: null }] }),
    novel_shelf: () => ({ books: [book('n1', 'よんでいるしょうせつ', 'novel'), book('c1', 'よんでいるまんが', 'comic')], collections: [], totals: {}, categoryLabels: {} }),
    novel_progress_excerpt: () => ({ chapterIdx: 2, chapterTitle: '第三話', paragraphs: [{ text: 'これは本文です。', ruby: [] }] }),
    charts_view: () => ({ state: 'ok', items: [] }), home_image: r => r.url.includes(`/${NO_IMAGE}.jpg`) ? null : /vndb\.org\/s/.test(r.url) ? wide : cover, home_synopsis: () => ({ text: LONG, lang: 'zh' }), home_subject: () => null, home_scenes: () => ({ files: [] }),
    learning_languages: () => [{ language: 'ja' }], novel_wish_find: () => ({}), video_detail: () => null, detail_banner: () => null
  };
  service.call = (r, ms) => { const a = r?.action || ''; asked.push(r);
    if (a === 'home') return call(r, ms).then(m => { for (const g of m.games || []) Object.assign(g, { cover, vndbId: 'v50', lastPlayedAt: now - 120, readingSeconds: 2160, characters: 4731 }); return m; });
    return answers[a] ? Promise.resolve(answers[a](r)) : call(r, ms); };
  web = await startWeb(service);
  try { edge = await startEdge(path.join(temp, 'edge')); } catch (error) { if (error.message === 'EDGE_NOT_FOUND') return t.skip('Edge unavailable'); throw error; }
  const { send, evaluate } = edge;
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await openAppPage(edge, 'home', `http://127.0.0.1:${web.address().port}/#%7B%7D`);
  const until = async (js, label) => { const end = Date.now() + 45000; while (!await evaluate(js).catch(() => false)) { if (Date.now() > end) assert.fail(label + '：' + await evaluate(`JSON.stringify({cards:[...document.querySelectorAll('.hc-card')].map(c=>c.getAttribute('aria-label')),open:document.querySelector('.hc-card.is-info .hc-text')?.innerText})`).catch(() => '')); await sleep(100); } };
  const OPEN = `!!document.querySelector('.hc-card.is-info .hc-acts')&&!document.querySelector('.hc-card.is-info').getAnimations({subtree:true}).some(a=>a.playState==='running')`;
  await until(OPEN + `&&document.querySelectorAll('.hd-langs button').length>1`, '首页发牌，语言分区列出来');
  await evaluate(`document.querySelectorAll('dialog').forEach(d=>{try{d.close();}catch{}d.remove();});localStorage.setItem('megulit-learning-language','ja');1`);

  /* 作品下面的小字：拿出每一项、两项之间隔多远、有没有串起来的标点 */
  const check = `window.metaCheck=()=>{const lines=[...document.querySelectorAll('.hc-card.is-info :is(.hc-by,.hc-facts dd,.hc-now dd),.hd-item em,.hd-cap-sub,.hd-line,.hd-pc small,.hd-go-card small')].filter(n=>n.getClientRects().length&&n.textContent.trim());
    return {many:lines.filter(n=>n.querySelectorAll('.meta-line>span').length>1).length,joined:lines.map(n=>n.textContent).filter(x=>/[，、·・|]|, /.test(x)),
      gaps:[...new Set(lines.flatMap(n=>{const all=[...n.querySelectorAll('.meta-line>span')].map(x=>x.getBoundingClientRect());return all.slice(1).filter((r,i)=>Math.abs(r.top-all[i].top)<2).map((r,i)=>Math.round(r.left-all[i].right));}))]};};1`; await evaluate(check);
  const spaced = (small, where) => { assert.deepEqual(small.joined, [], where + '小字不用逗号、点号串起来'); assert.ok(small.many > 3, where + '有几项的小字：' + JSON.stringify(small)); assert.ok(small.gaps.length && small.gaps.every(gap => gap >= 10 && gap <= 14), where + '每项隔开约 12px：' + small.gaps); };
  const state = () => evaluate(`(()=>{const all=s=>[...document.querySelectorAll(s)].filter(n=>n.getClientRects().length),txt=s=>all(s).map(n=>n.textContent.trim());
    return {part:txt('.hd-parts [aria-selected="true"]')[0],langs:txt('.hd-langs button'),lang:txt('.hd-langs [aria-selected="true"]')[0],forms:txt('.hd-forms button'),
      cards:[...document.querySelectorAll('.hc-card')].map(c=>c.getAttribute('aria-label').split('，')),tags:[...document.querySelectorAll('.hc-card .hc-tag')].map(n=>n.textContent),items:txt('.hd-item b'),lines:txt('.hd-item em'),go:txt('.hd-go-card small'),small:window.metaCheck()};})()`);
  const first = await state();
  assert.deepEqual([first.part, first.lang, first.langs], ['全部', '日语', ['日语', '英语']], '默认混着推荐，停在正在学的语言；只列有内容的语言');
  assert.ok(first.cards.every(([title]) => /[ぁ-ヿ]/.test(title)), '只推荐日语的；看不出原文语言的「三体」不冒充：' + JSON.stringify(first.cards));
  assert.deepEqual(first.cards.slice(0, 4).map(([, kind]) => kind).sort(), ['小说', '漫画', '游戏', '番剧'].sort(), '前四张四种类型各一张');
  assert.deepEqual([...new Set(first.tags)].sort(), ['小说', '日剧', '漫画', '游戏', '电影', '番剧'].sort(), '牌上写清楚具体是什么，不笼统写影视');
  assert.ok(first.lines.every(line => /^(游戏|番剧|日剧|电影|漫画|小说)/.test(line)), '下面的列表也写具体类型：' + first.lines);
  assert.ok(first.go.some(line => /^番剧 第 2 集 还剩 14:40$/.test(line)), '接着上次的写着看到哪了：' + first.go);
  spaced(first.small, '中文');

  /* 列表：每一行都是一样大的竖封面，标题对齐，不放截图；没有封面、封面取不到的写作品名；没有译名的副标题空着 */
  await evaluate(`document.querySelectorAll('.hd-item,.hd-pc').forEach(n=>n.scrollIntoView());1`); await until(`[...document.querySelectorAll('.hd-item')].filter(n=>n.getClientRects().length).every(n=>n.querySelector('.nv-spine')||n.querySelector('.hd-cap-img>img').getAttribute('src'))`, '列表里每一行都有封面或作品名');
  const rows = await evaluate(`[...document.querySelectorAll('.hd-item')].filter(n=>n.getClientRects().length).map(n=>{const p=n.querySelector('.hd-cap-img'),r=p.getBoundingClientRect(),i=p.querySelector('img');return {title:n.querySelector('b').textContent,size:[Math.round(r.width),Math.round(r.height)],text:Math.round(n.querySelector('b').getBoundingClientRect().left-r.left),url:i.dataset.url||'',name:p.querySelector('.nv-spine')?.dataset.initial||''};})`);
  assert.equal(new Set(rows.map(r => r.size + '|' + r.text)).size, 1, '封面同尺寸、标题对齐：' + JSON.stringify(rows)); assert.ok(rows[0].size[0] < rows[0].size[1], '竖封面');
  assert.ok(rows.every(r => !/vndb\.org\/s/.test(r.url)), '列表里不放截图');
  assert.deepEqual(rows.filter(r => r.name).map(r => [r.title, r.name]).sort(), [['ふうめんなしゲーム', 'ふ'], ['アニメその二', 'ア']], '没有封面和取不到封面的写作品名，不留空块');
  const cells = await evaluate(`[...document.querySelectorAll('.hd-like .hd-pc,.hd-genres .hd-pc')].filter(n=>n.getClientRects().length).map(n=>[n.querySelector('b').textContent,n.querySelector('small')?.textContent||''])`);
  assert.ok(cells.length > 3 && cells.every(([title, small]) => small === (title === 'ふうめんなしゲーム' ? '没封面的游戏' : '')), '没有译名的副标题空着，不写制作公司、作者：' + JSON.stringify(cells));
  await evaluate(`document.querySelector('.hd').scrollIntoView();1`);

  const open = async title => { await evaluate(`[...document.querySelectorAll('.hc-card')].find(c=>c.getAttribute('aria-label').startsWith(${JSON.stringify(title)}))?.click(),1`);
    await until(`document.querySelector('.hc-card.is-info .hc-title')?.textContent===${JSON.stringify(title)}&&` + OPEN, '翻开 ' + title); await sleep(300);
    return evaluate(`(()=>{const c=document.querySelector('.hc-card.is-info'),t=c.querySelector('.hc-text'),b=t.getBoundingClientRect(),now=c.querySelector('.hc-now'),syn=c.querySelector('.hc-syn'),strong=now?.querySelector('strong'),s=strong&&getComputedStyle(strong);
      return {blocks:[...t.children].map(n=>n.classList[0]),ruby:!!t.querySelector('ruby,rt'),by:[...c.querySelectorAll('.hc-by .meta-line>span')].map(n=>n.textContent),facts:[...c.querySelectorAll('.hc-facts>div')].map(n=>n.dataset.fact),
        syn:syn.hidden?'':syn.textContent,lines:syn.hidden?0:Math.round(syn.offsetHeight/parseFloat(getComputedStyle(syn).lineHeight)),mask:getComputedStyle(syn).maskImage,fits:t.scrollHeight<=t.clientHeight+1,
        now:now?{text:[strong.textContent,now.querySelector('dd').textContent.slice(strong.textContent.length)],at:[Math.round(strong.getBoundingClientRect().left-b.left),Math.round(b.bottom-now.getBoundingClientRect().bottom)],look:[s.fontSize,s.fontWeight,s.color].join(' '),bar:!!now.querySelector('progress,[role=progressbar],i')}:null};})()`); };

  const started = {}; for (const title of ['あそんでいるゲーム', 'みているばんぐみ', 'よんでいるまんが', 'よんでいるしょうせつ']) started[title] = await open(title);
  const progress = Object.values(started).map(one => one.now);
  assert.deepEqual(progress.map(one => one?.text), [['36 分钟', '读了 4,731 字'], ['第 2 集', '还剩 14:40'], ['第 3 话', '第 5 页'], ['12%', '第三話']], '四种类型各写自己走到哪了');
  assert.equal(new Set(progress.map(one => one.look)).size, 1, '进度同一种样子：' + JSON.stringify(progress));
  assert.ok(progress.every(one => progress[0].at.every((v, i) => Math.abs(v - one.at[i]) <= 1)), '进度在同一个位置：' + JSON.stringify(progress.map(one => one.at)));
  assert.ok(progress.every(one => !one.bar), '不硬画进度条');
  assert.deepEqual(started['あそんでいるゲーム'].by, ['游戏', '2012', '已适配'], '「已适配」和类型、年份在一行');

  const plain = await open('ふつうのゲーム');
  assert.deepEqual([plain.by, plain.now], [['游戏', '2012'], null], '没适配的什么都不写，没开始的没有进度');
  const drama = await open('ドラマその一');
  assert.deepEqual([drama.by, drama.facts], [['日剧', '2015'], ['score', 'length', 'genre', 'maker']]);
  assert.ok(drama.lines >= 2 && drama.lines <= 4 && /。$/.test(drama.syn) && drama.mask === 'none', '简介最多四行，都是整句，不渐隐：' + JSON.stringify(drama));
  const empty = await open('なにもないまんが');
  assert.deepEqual([empty.by, empty.facts, empty.syn, empty.now], [['漫画'], [], '', null], '几乎没资料时，没有的行都不出现');
  for (const one of [...Object.values(started), plain, drama, empty]) { assert.equal(one.ruby, false, '右栏没有例句'); assert.ok(one.fits, '放得下：' + JSON.stringify(one)); assert.ok(one.blocks.every(name => ['hc-head', 'hc-facts', 'hc-syn', 'hc-foot'].includes(name)), '没有多出来的块：' + one.blocks); }
  assert.ok(!asked.some(r => r.action === 'sentences'), '也不去取例句');
  assert.ok(!asked.some(r => r.action === 'work_difficulty') && !await evaluate(`/难度/.test(document.querySelector('.hd').textContent)`), '首页不问、也不写难度');

  /* 影视分区：番剧、日剧、电影直接点，只列有内容的 */
  await evaluate(`document.querySelector('.hd-parts [data-part="video"]').click()`);
  await until(`document.querySelectorAll('.hd-forms button').length>1&&[...document.querySelectorAll('.hc-card')].length>1&&![...document.querySelectorAll('.hc-card .hc-tag')].some(n=>['游戏','漫画','小说'].includes(n.textContent))&&` + OPEN, '换到影视');
  assert.deepEqual((await state()).forms, ['全部', '番剧', '日剧', '电影'], '没有内容的美剧、韩剧不列');
  await evaluate(`document.querySelector('.hd-forms [data-form="jdrama"]').click()`);
  await until(`[...document.querySelectorAll('.hc-card')].length>0&&[...document.querySelectorAll('.hc-card .hc-tag')].every(n=>n.textContent==='日剧')&&` + OPEN, '只看日剧');
  {const only = await state(); assert.deepEqual(only.items.sort(), ['ドラマその一', 'ドラマその二'], '下面的列表也只有日剧');}
  await evaluate(`document.querySelector('.hd-forms [data-form=""]').click()`);
  await evaluate(`document.querySelector('.hd-parts [data-part="all"]').click()`);
  await until(`[...document.querySelectorAll('.hc-card .hc-tag')].some(n=>n.textContent==='游戏')&&` + OPEN, '回到全部');

  /* 换语言：键盘操作；大卡和列表都换成英语的，日语的一部也不留 */
  const english = `[...document.querySelectorAll('.hc-card')].length>0&&[...document.querySelectorAll('.hc-card')].every(c=>/^[ -~]+，/.test(c.getAttribute('aria-label')))&&document.querySelector('.hd-langs [data-language="en"]')?.getAttribute('aria-selected')==='true'&&` + OPEN;
  await evaluate(`document.querySelector('.hd-langs [data-language="en"]').focus()`);
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
  await until(english, '换成英语的作品');
  await until(`[...document.querySelectorAll('.hd-item b')].some(n=>n.getClientRects().length)`, '英语的列表');
  const en = await state();
  assert.ok(en.items.length && en.items.every(title => /^[ -~]+$/.test(title)), '列表里只有英语的：' + en.items);
  assert.deepEqual([...new Set(en.tags)].sort(), ['小说', '游戏', '电影', '美剧'].sort(), '类型标签跟着换');
  assert.ok(asked.some(r => r.action === 'home_feed' && r.lang === 'en'), '游戏也按英语问');
  assert.equal(await evaluate(`localStorage.getItem('megulit-learning-language')`), 'ja', '不改用户的学习语言');
  await evaluate('location.reload()'); await sleep(500);
  await until(english, '重新打开还停在英语');
  /* 英文、日文界面的小字也一样 */
  await evaluate(`document.querySelectorAll('dialog').forEach(d=>{try{d.close();}catch{}d.remove();});localStorage.setItem('megulit.homeLanguage','ja');1`);
  for (const [language, tag] of [['en', 'en'], ['ja', 'ja']]) {
    await service.call({ action: 'save_preferences', values: { language } }); await evaluate('location.reload()'); await sleep(500);
    await until(`document.documentElement.lang.startsWith('${tag}')&&document.querySelectorAll('.hd-item em .meta-line').length>1&&` + OPEN, '界面换成 ' + language);
    await evaluate(check); spaced((await state()).small, language);
  }
});
