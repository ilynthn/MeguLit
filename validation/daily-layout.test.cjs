// SPDX-License-Identifier: GPL-3.0-or-later
/* 日报的排版（v1.4.29 实测）：
   1. 文章正文里有多余的空格：「本日（2026　年　12 月3日）」「発 表し」。文字本身没有空格，是注音比底字宽，把底字撑开了。
   2. 同一行的注音「にせんにじゅうろくねんじゅうにがつみっか」连成一长串。
   3. 没有配图的新闻卡是红方块加黄圈、红三角的几何占位图。
   真实的 daily-view.js 和 daily.css；量字距的一项在无头 Edge 里跑，没装 Edge 时跳过。 */
'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), http = require('node:http');
const { pathToFileURL } = require('node:url');
const { startEdge } = require('./library-views-perf.cjs');
const WEB = path.join(__dirname, '..', 'web'), sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const hasEdge = [process.env.MEGULIT_EDGE, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file => file && fs.existsSync(file));
const esc = value => String(value).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
/* 实测那篇文章第一段的分词（服务返回的原样） */
const PARAGRAPH = { text: 'Astro Productionは本日（2026年12月3日），ホラーゲームシリーズ「残像録」の第1作となる，PC用ソフト「ぬいかつ 残像録」を発表し，Steamストアページを公開した。',
  tokens: [['Astro', ''], [' ', ''], ['Production', ''], ['は', ''], ['本日', 'ほんじつ'], ['（', ''], ['2026年', 'にせんにじゅうろくねん'], ['12月', 'じゅうにがつ'], ['3日', 'みっか'], ['）', ''],
    ['，', ''], ['ホラーゲーム', ''], ['シリーズ', ''], ['「', ''], ['残像', 'ざんぞう'], ['録', 'ろく'], ['」', ''], ['の', ''], ['第', 'だい'], ['1', ''], ['作', 'さく'], ['と', ''], ['なる', ''], ['，', ''],
    ['PC', ''], ['用', 'よう'], ['ソフト', ''], ['「', ''], ['ぬい', ''], ['かつ', ''], [' ', ''], ['残像', 'ざんぞう'], ['録', 'ろく'], ['」', ''], ['を', ''], ['発表', 'はっぴょう'], ['し', ''], ['，', ''],
    ['Steam', ''], ['ストア', ''], ['ページ', ''], ['を', ''], ['公開', 'こうかい'], ['し', ''], ['た', ''], ['。', '']].map(([s, r]) => ({ s, b: s, r })) };

test('注音：放不下的数字读音不注，放得下的照常', async () => {
  const view = await import(pathToFileURL(path.join(WEB, 'daily-view.js')).href);
  assert.equal(view.rubyHTML('2026年', 'にせんにじゅうろくねん', esc), '2026年', '年份的读音有十一个假名，压不到三个字宽的底字上');
  assert.equal(view.rubyHTML('12月', 'じゅうにがつ', esc), '12月');
  assert.equal(view.rubyHTML('3日', 'みっか', esc), '<ruby>3日<rt>みっか</rt></ruby>', '放得下的数字读音照常注（不规则读法最需要）');
  assert.equal(view.rubyHTML('1人', 'ひとり', esc), '<ruby>1人<rt>ひとり</rt></ruby>');
  assert.equal(view.rubyHTML('本日', 'ほんじつ', esc), '<ruby>本日<rt>ほんじつ</rt></ruby>', '和底字一样宽：不动');
});

test('没有配图的新闻用默认图：标题开头两个字加来源，不再是几何占位图', async () => {
  const view = await import(pathToFileURL(path.join(WEB, 'daily-view.js')).href);
  assert.deepEqual(['記憶を失った魂と子犬が死後の世界を冒険する', '正気度が下がるとゲーム内のUIが変わる。', '「神隷心中」のキャスト情報など', 'サイバーノワールADV「MoonHack」', 'Steam Next Fest'].map(view.plateGlyphs),
    ['記憶', '正気', '神隷', 'サイ', 'ST']);
  const front = await import(pathToFileURL(path.join(WEB, 'community-front.js')).href);
  const shown = [{ title: '絵のある記事', link: 'https://a.test/1', source: 'Game*Spark', image: 'data:image/png;base64,AA==', summary: '' },
    { title: '記憶を失った魂と子犬が死後の世界を冒険する', link: 'https://a.test/2', source: '4Gamer.net', image: '', summary: '' }];
  const html = shown.map(n => view.figure(n, esc)).join('');
  const plate = html.match(/<span class="dl-fig dl-fig-fail"><span class="dl-plate"[^>]*>(.*?)<\/span><\/span>/)?.[1];
  assert.equal(plate, '<b>記憶</b><i>4Gamer.net</i>', '默认图上是标题开头两个字和来源');
  assert.doesNotMatch(html, /<i><\/i><i><\/i><i><\/i>/, '红方块、黄圈、三角的几何图形没有了');
  assert.match(html, /<img src="data:image\/png;base64,AA=="/, '有配图的新闻照常用配图');
  const top = front.topHTML(shown, { locale: 'zh', esc });
  assert.match(top, /cf-item is-plain/, '社区「今日」里没有配图的就只排字');
  assert.equal((top.match(/class="dl-fig/g) || []).length, 1);
});

test('正文一行里：「発表」「2026年12月3日」不被注音撑开，注音不连成一长串', { skip: !hasEdge && 'Edge not installed', timeout: 120000 }, async t => {
  const temp = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'megulit-daily-layout-'));
  const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.ttf': 'font/ttf' };
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (rel === '/') return res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end('<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/daily.css"><body style="margin:0;background:#16171b;color:#eee"><div class="dl"><div class="rd-text" style="width:1300px"><div class="rd-p" id="p"></div></div></div><script src="/reader/modules/furigana.js"></script>');
    /* 页面用到的另一层在这里用不到：换成空模块 */
    if (rel === '/lookup-host.js') return res.writeHead(200, { 'content-type': 'text/javascript' }).end('export const bindTextLookup=()=>{},lookupHost={capsule(){}};');
    const file = path.join(WEB, rel);
    if (!file.startsWith(WEB) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }); res.end(fs.readFileSync(file));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const cdp = await startEdge(path.join(temp, 'edge'));
  t.after(async () => { try { await cdp.stop(); } finally { server.close(); await sleep(300); fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 }); } });
  await cdp.send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/` });
  await sleep(600);
  const measured = await cdp.evaluate(`(async()=>{
    const view=await import('/daily-view.js');
    const esc=value=>String(value).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
    const p=document.querySelector('#p');p.innerHTML='<p class="rd-ja" lang="ja">'+view.paragraphHTML(${JSON.stringify(PARAGRAPH)},esc)+'</p>';
    await document.fonts.ready;
    /* 阅读页排好正文后做的那一步 */
    view.fitRuby?.(p);
    const ja=p.querySelector('.rd-ja'),size=parseFloat(getComputedStyle(ja).fontSize);
    /* 正文里（不算注音）一段字从第一个字的左边到最后一个字的右边有多宽 */
    const nodes=[];let text='';const walker=document.createTreeWalker(ja,NodeFilter.SHOW_TEXT,{acceptNode:n=>n.parentElement.closest('rt')?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT});
    for(let n;(n=walker.nextNode());){nodes.push([n,text.length]);text+=n.data;}
    const edge=i=>{const [n,s]=nodes.filter(([,start])=>start<=i).at(-1),r=document.createRange();r.setStart(n,i-s);r.setEnd(n,i-s+1);return r.getBoundingClientRect();};
    const span=word=>{const i=text.indexOf(word),a=edge(i),b=edge(i+word.length-1);return a.top===b.top?(b.right-a.left)/size:null;};
    /* 同样的字不带注音排出来有多宽 */
    const plain=word=>{const probe=document.createElement('p');probe.className='rd-ja';probe.style.cssText='position:absolute;visibility:hidden;white-space:nowrap';probe.textContent=word;p.append(probe);const r=document.createRange();r.selectNodeContents(probe);const w=r.getBoundingClientRect().width/size;probe.remove();return w;};
    const rts=[...ja.querySelectorAll('rt')].map(rt=>rt.getBoundingClientRect()).sort((a,b)=>a.top-b.top||a.left-b.left);
    /* 同一行里连在一起（间隔不到 2px）的注音最长连了多少个假名 */
    let longest=0,run=0,last=null;for(const rt of [...ja.querySelectorAll('rt')]){const r=rt.getBoundingClientRect(),n=[...rt.textContent].length;run=last&&Math.abs(r.top-last.top)<2&&r.left-last.right<2?run+n:n;longest=Math.max(longest,run);last=r;}
    return {text,happyo:span('発表'),happyoPlain:plain('発表'),phrase:span('を発表し'),phrasePlain:plain('を発表し'),date:span('2026年12月3日'),datePlain:plain('2026年12月3日'),longest};})()`);
  assert.equal(measured.text, PARAGRAPH.text, '正文文字和原文一致，没有多出来的空格字符');
  const same = (got, want) => got !== null && Math.abs(got - want) < 0.08;
  assert.ok(same(measured.happyo, measured.happyoPlain), '「発表」两个字挨在一起，和不带注音时一样宽（之前被撑到两个半字宽，看着像「発 表」）：' + JSON.stringify(measured));
  assert.ok(same(measured.phrase, measured.phrasePlain), '「を発表し」前后也没有多出来的空隙：' + JSON.stringify(measured));
  /* 「3日」上的「みっか」和底字差不多宽，差多少随字体而定：留半个字的余量。之前整段日期多出一个多字宽 */
  assert.ok(measured.date !== null && measured.date - measured.datePlain < 0.5, '「2026年12月3日」基本和不带注音时一样宽（之前被撑成「2026　年　12 月3日」）：' + JSON.stringify(measured));
  assert.ok(measured.longest <= 9, '同一行的注音不连成一长串（之前「にせんにじゅうろくねんじゅうにがつみっか」连了 20 个假名）：' + measured.longest);
});
