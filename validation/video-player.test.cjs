// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 播放页：真实的服务和 web/ 在无头 Edge 里放当场生成的片子（tools/video-sample.cjs），视频从本机临时起的 HTTP 服务来，
   链接没有扩展名、带口令、会跳转。字幕和查词卡是真的阅读层（reader/library.html?video）。没装 Edge 时跳过。 */
const { test, before, after } = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), http = require('node:http');
const { pathToFileURL } = require('node:url');
const { openAppPage } = require('./helpers/edge-page-ready.cjs');
const { startService, startWeb, startEdge } = require('./library-views-perf.cjs');
const { sample, srt } = require('../tools/video-sample.cjs');
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const web = file => import(pathToFileURL(path.join(__dirname, '..', 'web', file)).href);
const hasEdge = [process.env.MEGULIT_EDGE, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file => file && fs.existsSync(file));

test('三种语言的文字和错误说法一条不缺', async () => {
  const { videoTexts: { WORDS, ERRORS }, videoError } = await web('video-i18n.js');
  const shape = value => Object.fromEntries(Object.entries(value).map(([key, one]) => [key, typeof one === 'object' ? shape(one) : typeof one]));
  assert.deepEqual(shape(WORDS.en), shape(WORDS.zh)); assert.deepEqual(shape(WORDS.ja), shape(WORDS.zh));
  for (const [code, list] of Object.entries(ERRORS)) assert.ok(list.length === 3 && list.every(Boolean), code);
  /* 服务会报的每个代码页面都有说法 */
  const folder = path.join(__dirname, '..', 'services', 'video'), files = fs.readdirSync(folder, { recursive: true }).filter(name => name.endsWith('.cjs'));
  const codes = new Set(files.flatMap(name => fs.readFileSync(path.join(folder, name), 'utf8').match(/'VIDEO_[A-Z_]+'/g) || []).map(one => one.slice(1, -1)));
  const generic = new Set(['VIDEO_CANCELLED', 'VIDEO_CLIP_INVALID', 'VIDEO_COVER_INVALID', 'VIDEO_OFFSET_INVALID', 'VIDEO_PROGRESS_INVALID', 'VIDEO_SESSION_CLOSED', 'VIDEO_SUBTITLE_ROLE', 'VIDEO_STREAM_REFUSED', 'VIDEO_STREAM_OFFLINE', 'VIDEO_STREAM_ORIGIN', 'VIDEO_STREAM_SIZE', 'VIDEO_STREAM_TYPE']);
  assert.deepEqual([...codes].filter(code => !ERRORS[code] && !generic.has(code)), []);
  assert.equal(videoError('VIDEO_LINK_EXPIRED', 'zh'), '链接过期了，重新复制一条');
});

test('字幕按时间取、按句跳，偏移两头都算进去', async () => {
  const { textAt, sentences, step, formatOffset } = await web('video-cues.js');
  const cues = [{ start: 1, end: 3, text: 'a' }, { start: 2, end: 4, text: 'b' }, { start: 10, end: 12, text: 'c' }];
  assert.deepEqual(textAt(cues, 2.5).map(one => one.text), ['a', 'b']);
  assert.deepEqual(textAt(cues, 2.5, 2).map(one => one.text), []);
  assert.deepEqual(textAt(cues, 12.5, 2).map(one => one.text), ['c']);
  const list = sentences(cues);
  assert.equal(step(list, 0, 0, 1).start, 1); assert.equal(step(list, 6, 0, 0).start, 2); assert.equal(step(list, 6, 0, 1).start, 10); assert.equal(step(list, 11, 0, 1), null);
  assert.equal(step(list, 6, 1, 1).start, 11);
  assert.deepEqual([formatOffset(1500), formatOffset(-100), formatOffset(0)], ['+1.5', '−0.1', '0.0']);
});

test('录下来的原声是能放的 wav', async () => {
  const { wav } = await web('video-capture.js'), bytes = Buffer.from(wav([new Float32Array([0, 0.5, -1])], 24000));
  assert.equal(bytes.toString('latin1', 0, 4) + bytes.toString('latin1', 8, 12), 'RIFFWAVE'); assert.equal(bytes.length, 50); assert.equal(bytes.readInt16LE(48), -32767);
});

const LINES = Array.from({ length: 9 }, (_, at) => ({ start: 1 + at * 4, end: 4 + at * 4, text: ['今日はいい天気ですね', '一緒に散歩に行きませんか', '駅の前で待っています'][at % 3] + (at + 1) }));
let book, edge, service, page, media, temp, home, expired = false, asked = 0, cutAt = 0, fourthAt = 0, watching = '';
before(async () => {
  if (!hasEdge) return;
  temp = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-video-player-'));
  const root = path.join(temp, 'root'); fs.mkdirSync(root);
  /* 加来源要把地址加密存下来：用真的密钥工具 */
  fs.mkdirSync(path.join(root, 'native')); require('node:child_process').execFileSync('C:/Windows/Microsoft.NET/Framework64/v4.0.30319/csc.exe', ['/nologo', '/target:exe', '/optimize+', '/reference:System.Security.dll', '/out:' + path.join(root, 'native', 'KeyVault.exe'), path.join(__dirname, '..', 'native', 'KeyVault.cs')], { windowsHide: true });
  /* 点词用当场做的一本只有一个词的英语词典，一开始没有，在词卡里点「下载词典」才装上：下载、验签、解包都是正式的代码，
     只有签名钥匙和下载地址是测试自己的 */
  const was = { ...process.env }, kit = require('./helpers/study-packs.cjs'); for (const name of ['MEGULIT_ROOT', 'MEGULIT_WORK']) if (was[name] === undefined) delete process.env[name]; else process.env[name] = was[name];
  book = kit.pack('en', '1.0.0', rows => { rows.add('en', 'oewn', { word: 'line', pos: 'n', definitions: [{ gloss: 'a formation of people one behind another', ili: 'i1' }] }); rows.equivalent('i1', ['队伍']); });
  const made = sample({ seconds: 40, tracks: [{ language: 'zh', name: '国语', pitch: 300 }, { language: 'ja', name: '日本語', pitch: 600 }] });
  const mkv = made.mkv([{ language: 'ja', name: '日本語', lines: LINES }, { language: 'zh', name: '简体', lines: LINES.map((one, at) => ({ ...one, text: '这是中文第' + (at + 1) + '句' })) }, { language: 'en', name: 'English', lines: LINES.map((one, at) => ({ ...one, text: 'This is line ' + (at + 1) })) }, { language: 'ja', codec: 'pgs', lines: LINES.slice(0, 1) }]), hls = made.hls();
  fourthAt = mkv.indexOf(Buffer.from(LINES[3].text)) - 2000;
  fs.writeFileSync(path.join(temp, '外挂.srt'), srt(LINES.map(one => ({ ...one, text: '中文' + one.text.at(-1) }))));
  media = http.createServer((req, res) => {
    if (req.url === '/study-en.zip') { asked++; res.writeHead(200, { 'Content-Length': book.data.length }); res.end(book.data); return; }
    if (req.url === '/a?token=T1') { res.writeHead(302, { Location: '/b?sign=T2' }); res.end(); return; }
    if (expired) { res.writeHead(403); res.end(); return; }
    if (req.url === '/list') { res.end('#EXTM3U\n#EXTINF:-1 group-title="第一组",片子甲\n/b\n#EXTINF:-1 group-title="第二组",片子乙\n/b\n'); return; }
    const data = req.url.startsWith('/b') ? mkv : hls[req.url.slice(5)];
    if (!data) { res.writeHead(404); res.end(); return; }
    const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || ''), start = range ? Number(range[1]) : 0, end = Math.min(data.length - 1, range?.[2] ? Number(range[2]) : Infinity);
    res.writeHead(range ? 206 : 200, { 'Content-Type': 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1, ...(range ? { 'Content-Range': `bytes ${start}-${end}/${data.length}` } : {}) });
    /* 画面放到第 4 句中间时断一次线：播放器自己从断的地方接着要 */
    if (cutAt && range && start < cutAt && end > cutAt + 300000) { res.write(data.subarray(start, cutAt)); cutAt = 0; setTimeout(() => res.destroy(), 60); return; }
    res.end(data.subarray(start, end + 1));
  });
  await new Promise(done => media.listen(0, '127.0.0.1', done));
  home = 'http://127.0.0.1:' + media.address().port;
  service = startService(root);
  const packs = new kit.RuntimePacks(root), entry = { ...book.entry, urls: [home + '/study-en.zip'] }; packs.studyKeys = kit.keys;
  entry.signature = require('../services/adapter-packs.cjs').sign(kit.packsLib.signed('study-en', entry), kit.privateKey, 'm1').signature;
  fs.mkdirSync(path.join(root, 'setup'), { recursive: true }); fs.writeFileSync(path.join(root, 'setup', 'runtime.json'), JSON.stringify({ packs: { 'study-en': entry }, mirrors: [] }));
  /* 装是在测试这边装的：服务是另一个进程，没读到的词典过一秒才再找，装好的消息晚一点给它 */
  const studyDict = async ({ op, studyLanguage }) => { const now = kit.packsLib[op](packs, studyLanguage); if (now.dictionaries.some(one => one.language === 'en' && one.state === 'installed')) await sleep(1200); return now; };
  /* 测试目录里没有日语分词组件：服务会当场去下载安装，每句日语字幕的分词都等着它。桌面里不要紧；这里请求走 HTTP，浏览器对
     同一个地址最多开六条连接，占满以后英语查词、存设置都发不出去。日语分词在这里直接回「没有」，也不去下载 */
  const call = service.call, ask = (request, ms) => { if (request.action === 'video_play') watching = request.id; return call(request, ms); };
  service.call = (request, ms) => /^(video_recommend|charts_view)$/.test(request.action) ? Promise.resolve({ items: [] }) : request.message?.type === 'v4' && request.message.action === 'studyDict'
    ? studyDict(request.message.args).then(value => ({ replies: [{ method: 'v4Deliver', args: [request.message.id, value, ''] }] })) : request.message?.type === 'learningRequest' && request.message.command === 'tokenize_text' && !request.context?.studyLanguage
    ? Promise.resolve({ replies: [{ method: 'learningDeliver', args: [request.message.id, []] }] }) : ask(request, ms);
  page = await startWeb(service); edge = await startEdge(path.join(temp, 'edge'));
  /* 阅读层那个 iframe 在桌面里走 Tauri，这里接到同一个服务上。
     不看地址：页面还没到时 iframe 里是 about:blank，这时谁碰它一下，这段就在那时跑掉了，正式页面接着用同一个 window，不会再跑一遍 */
  await edge.send('Page.addScriptToEvaluateOnNewDocument', { source: `if(window!==top)window.__TAURI_INTERNALS__={transformCallback:f=>{const i=Math.floor(Math.random()*1e9);window['_'+i]=f;return i},unregisterCallback(){},invoke:async(cmd,args)=>{if(cmd!=='service')return null;const r=await fetch('/svc',{method:'POST',body:JSON.stringify(args.request)}).then(x=>x.json());if(!r.ok)throw r.error;return r.data}};` });
  await openAppPage(edge, 'home', `http://127.0.0.1:${page.address().port}/#%7B%7D`);
  await until('!!window.__megulitTest', '页面就绪');
  await edge.evaluate(`(()=>{document.querySelectorAll('dialog').forEach(d=>d.remove());const T=window.__T={posts:[]},real=window.fetch;
    window.fetch=async(u,o)=>{if(String(u).includes('/clip/')){const b=new Uint8Array(await o.body.arrayBuffer());const n=new DataView(b.buffer).getUint32(0,true);T.posts.push({image:n,wav:String.fromCharCode(...b.slice(4+n,8+n)),audio:b.length-4-n,loud:b.slice(4+n+44).some(x=>x)})}return real(u,o)}})()`);
});
after(async () => { await edge?.stop(); page?.close(); media?.closeAllConnections(); media?.close(); await service?.stop().catch(() => {}); await sleep(300); try { if (temp) fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch {} });
async function until(js, what, ms = 20000) { for (let at = 0; at < ms / 100; at++) { if (await edge.evaluate(js).catch(() => false)) return; await sleep(100); } assert.fail(`没有等到：${what} ` + await edge.evaluate(`JSON.stringify({text:document.querySelector('.vp-note:not([hidden])')?.innerText||document.querySelector('.vh-error')?.textContent||'',at:document.querySelector('.vp-video')?.currentTime,paused:document.querySelector('.vp-video')?.paused,layer:document.querySelector('iframe.mg-lookup-host')?!!document.querySelector('iframe.mg-lookup-host').contentWindow.__megulitLibraryHost:'没有',rows:window.__rows?.(),code:document.querySelector('.vp-video')?.error?.message})`)); }
const paste = url => edge.evaluate(`(()=>{const i=document.querySelector('.vh-paste input'),d=new DataTransfer();d.setData('text',${JSON.stringify(url)});i.dispatchEvent(new ClipboardEvent('paste',{clipboardData:d,bubbles:true,cancelable:true}))})()`);
const key = value => edge.evaluate(`document.body.dispatchEvent(new KeyboardEvent('keydown',{key:${JSON.stringify(value)},bubbles:true,cancelable:true}))`);
async function mouse(at) { await edge.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...at }); await sleep(80); for (const type of ['mousePressed', 'mouseReleased']) await edge.send('Input.dispatchMouseEvent', { type, ...at, button: 'left', clickCount: 1, buttons: type === 'mousePressed' ? 1 : 0 }); }
const V = "document.querySelector('.vp-video')";
/* 字幕在阅读层那个 iframe 里：[阅读层画的那一行, 中文那一行, 英文那一行]，看不见的给空 */
const ROWS = `(window.__rows=()=>{const d=document.querySelector('iframe.mg-lookup-host')?.contentDocument;if(!d)return ['','',''];const g=n=>{if(!n||!n.textContent.trim())return '';const c=d.defaultView.getComputedStyle(n);return c.display==='none'||c.visibility==='hidden'||Number(c.opacity)<.05?'':n.dataset.row?n.textContent.trim():[...n.querySelectorAll('.char-token')].map(x=>x.dataset.char||x.textContent).join('')||n.textContent.trim()};return [g(d.querySelector('.megulit-hook-reader .sentence-text')),g(d.querySelector('[data-row]:lang(zh)')),g(d.querySelector('[data-row]:lang(en)'))]})()`;
const rows = () => edge.evaluate(ROWS);
const CARD = "!!document.querySelector('iframe.mg-lookup-host')?.contentDocument.querySelector('.megulit-selection-card')";
/* 在字幕菜单里勾上、勾掉一种语言，或者拨一下「只看第一行」「全部隐藏」 */
const inMenu = js => edge.evaluate(`(async()=>{const b=document.querySelector('[data-vp=subtitles]'),m=document.querySelector('.vp-menu');if(m.hidden)b.click();${js};if(!m.hidden)b.click()})()`);
const tick = name => inMenu(`[...m.querySelectorAll('[data-tick]')].find(one=>one.textContent.startsWith('${name}')).click()`), turn = name => inMenu(`m.querySelector('[data-switch=${name}]').click()`);
/* 两句之间有一秒空着：等到一句刚开始再点，慢的机器上也不会点到空处 */
async function clickWord(word) {
  await until(`(t=>t>1.1&&t<2.6)(${V}.currentTime%4)&&${ROWS}[0].includes('${word}')`, '这一句刚开始');
  /* 控制条收起时鼠标一动它就出来，字幕跟着往上让；和真人一样先动鼠标，等它让好再量字在哪 */
  await edge.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 900 + Math.random() * 90, y: 300 }); await sleep(400);
  await mouse(await edge.evaluate(`(()=>{const f=document.querySelector('iframe.mg-lookup-host'),o=f.getBoundingClientRect(),b=f.contentDocument.querySelectorAll('.megulit-hook-reader .sentence-text .char-token'),t=[...b].map(x=>x.dataset.char||x.textContent),at=t.findIndex((_,i)=>t.slice(i).join('').startsWith('${word}')),r=b[at].getBoundingClientRect();return {x:o.x+r.x+r.width/2,y:o.y+r.y+r.height/2}})()`));
}
const skip = !hasEdge && '没装 Edge';
/* 每条测试从这里开始：前一条停在哪一步都收掉，改过的都还原，回到影视入口页 */
const ENTRY = "!document.querySelector('.vp,.vw')&&!!document.querySelector('.vh-paste input')";
async function clean() {
  expired = false; cutAt = 0;
  await edge.evaluate(`(()=>{for(const name of ['__stay','__restore','__fast']){window[name]?.();delete window[name]}document.querySelector('iframe.mg-lookup-host')?.contentDocument?.querySelector('.megulit-cn-dialog[open]')?.dispatchEvent(new Event('cancel',{cancelable:true}));document.querySelectorAll('dialog[open]').forEach(one=>one.close());document.querySelectorAll('[data-vw=close],.vp [data-vp=close]').forEach(one=>one.click())})()`);
  await edge.evaluate("window.__megulitTest.navigate('video')"); await until(ENTRY, '入口页');
}
/* 放着这部片子，画面上从上到下正好是这几行 */
const PICKED = "[...document.querySelectorAll('.vp-pick .vp-item')].map(one=>one.textContent.split(' · ')[0].replace(/（.*/,''))";
async function playing(rows = ['日语', '中文']) {
  const open = async () => {
    await clean(); await mouse(await edge.evaluate("(()=>{const b=document.querySelector('.vh-paste input').getBoundingClientRect();return {x:b.x+40,y:b.y+b.height/2}})()"));
    await paste(home + '/a?token=T1'); await until(`${V}?.currentTime>0.3&&!${V}.paused&&!!document.querySelector('iframe.mg-lookup-host')?.contentDocument?.querySelector('.megulit-hook-reader')`, '放起来');
  };
  await open(); const picked = () => inMenu('window.__picked=' + PICKED).then(() => edge.evaluate('window.__picked'));
  if ((await picked()).join() !== rows.join()) {
    const set = async (name, on) => { if ((await picked()).includes(name) === on) return; await tick(name); for (let at = 0; at < 50 && (await picked()).includes(name) !== on; at++) await sleep(100); };
    await set(rows[0], true); for (const name of (await picked()).filter(name => name !== rows[0])) await set(name, false); for (const name of rows.slice(1)) await set(name, true);
    assert.deepEqual(await picked(), rows); await open();
  }
  await edge.evaluate(`${V}.currentTime=1.05`); await until(`!${V}.seeking&&!${V}.paused&&!!${ROWS}[0]`, '从头放着，有字幕');
}
/* 关掉播放页，等「接着看」的大图换成刚看的这一部：库里有好几部时，刚退出来那一下还是上一部 */
async function back() { await key('Escape'); await until(`!document.querySelector('.vp')&&document.querySelector('.lm-hero [data-watch]')?.dataset.watch===${JSON.stringify(watching)}`, '回到入口页'); }

test('粘贴链接就播；三种语言同一句一起出；点词暂停，关掉接着放；做卡的原声和截图是这一句的', { skip, timeout: 120000 }, async () => {
  await clean();
  /* 真的点一下输入框：没有用户操作过的页面，浏览器不让自动放 */
  await mouse(await edge.evaluate("(()=>{const b=document.querySelector('.vh-paste input').getBoundingClientRect();return {x:b.x+40,y:b.y+b.height/2}})()"));
  await paste(home + '/a?token=T1');
  await until(`${V}?.currentTime>1.2&&${ROWS}[0].includes('天気')`, '放起来并且有内嵌日文字幕');
  assert.equal(await edge.evaluate('document.documentElement.outerHTML.includes("T1")||document.documentElement.outerHTML.includes("T2")||JSON.stringify(localStorage).includes("T1")'), false, '页面和本地存储里没有口令');
  /* 慢的机器上字幕层出来时可能已经放到后面的句子：正在放的是哪一句，两行就都得是那一句 */
  /* 片头第 1 秒那句，慢的机器上它出来时页面还没拿到中文那条（字幕边放边读）：等到有一句两行都在，再对是不是同一句。
     两行同一帧出现由 video-line-together 管 */
  let two; for (let n = 0; n < 200 && !(two = await rows()).slice(0, 2).every(Boolean); n++) await sleep(50);
  const nth = LINES.findIndex(line => line.text === two[0]); assert.ok(nth >= 0, JSON.stringify(two)); assert.deepEqual(two, [LINES[nth].text, `这是中文第${nth + 1}句`, ''], '默认双语：学的在上，母语在下');
  await tick('英语'); await until(`(r=>r[1]&&r[2].startsWith('This is line'))(${ROWS})`, '三种语言');
  const three = await rows(), at = three[0].at(-1); assert.deepEqual([three[1].match(/\d/)[0], three[2].at(-1)], [at, at], '三行是同一句');
  await turn('first'); await until(`!${ROWS}[1]&&!${ROWS}[2]&&!!${ROWS}[0]`, '只看第一行');
  await turn('first'); await until(`!!${ROWS}[0]&&!!${ROWS}[1]&&!!${ROWS}[2]`, '又是三行');
  await turn('none'); await until(`${ROWS}.join('')===''`, '全部隐藏'); await turn('none');
  /* 不看日文了：英文那行换成阅读层画，点词查的是英语词典 */
  await tick('日语');
  await until(`${ROWS}[0].startsWith('This is line')&&!!${ROWS}[1]`, '剩英文和中文');
  /* 还没下载英语词典：词卡里就有下载按钮，点了才下，下完在同一张卡里出释义，画面一直停着 */
  await clickWord('line');
  await until(CARD, '查词卡');
  const OFFER = CARD.slice(2) + ".querySelector('.megulit-study-dict button')";
  await until(`${OFFER}?.textContent==='下载词典'`, '词卡里的下载入口'); assert.equal(asked, 0, '没点不下载');
  await edge.evaluate(`window.__card=${CARD.slice(2)};${OFFER}.click()`);
  await until(`${CARD.slice(2)}.innerText.includes('formation of people')`, '英语释义');
  assert.deepEqual(await edge.evaluate(`[window.__card===${CARD.slice(2)},!!${OFFER}]`), [true, false], '还是那张卡，下载入口收走'); assert.ok(asked > 0);
  assert.equal(await edge.evaluate(`${V}.paused`), true);
  await until('window.__T.posts.length===1', '录好这一句');
  const clip = await edge.evaluate('window.__T.posts[0]');
  assert.ok(clip.image > 500 && clip.wav === 'RIFF' && clip.loud, JSON.stringify(clip));
  const seconds = (clip.audio - 44) / 48000; assert.ok(seconds > 2.4 && seconds < 5, '约三秒：' + seconds);
  await key('Escape');
  await until(`!(${CARD})&&!${V}.paused`, '关掉查词卡接着放');
  /* 查词慢的时候：卡片出来以前画面一直停着，不会先走掉 */
  await edge.evaluate("(()=>{const w=document.querySelector('iframe.mg-lookup-host').contentWindow,go=w.fetch;w.fetch=async(...a)=>{await new Promise(r=>setTimeout(r,1200));return go.apply(w,a)};window.__fast=()=>{w.fetch=go}})()");
  await until(`${ROWS}[0].startsWith('This is line')`, '还有一句');
  await clickWord('This');
  await edge.evaluate(`window.__moved=false;${V}.addEventListener('play',()=>{window.__moved=true})`);
  await until(CARD, '慢一点的查词卡');
  await until(`${CARD.slice(2)}.innerText.includes('未找到完整词条')`, '词典里没有的词要说一声');
  assert.deepEqual(await edge.evaluate(`[${V}.paused,window.__moved]`), [true, false]);
  await edge.evaluate('window.__fast()'); await key('Escape');
  await until(`!(${CARD})&&!${V}.paused`, '关掉以后接着放');
});

/* 量一个词在哪。lift：控制条收起时鼠标一动它就出来，字幕跟着往上让，先等它让好 */
async function wordAt(word) {
  await edge.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 900 + Math.random() * 90, y: 300 }); await sleep(400);
  return edge.evaluate(`(()=>{const f=document.querySelector('iframe.mg-lookup-host'),o=f.getBoundingClientRect(),b=[...f.contentDocument.querySelectorAll('.megulit-hook-reader .sentence-text .char-token')],s=b.map(x=>x.dataset.char||x.textContent).join(''),r=b[s.indexOf(${JSON.stringify(word)})].getBoundingClientRect(),x=o.x+r.x+r.width/2,y=o.y+r.y+r.height/2;return {x,y,covered:!!f.contentDocument.elementFromPoint(x-o.x,y-o.y)?.closest('.megulit-selection-card')}})()`);
}
async function press(at, held) {
  await edge.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y }); await sleep(80);
  await edge.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: at.x, y: at.y, button: 'left', clickCount: 1 }); await sleep(held);
  await edge.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: at.x, y: at.y, button: 'left', clickCount: 1 });
}

test('开着一张查词卡点下一个词：按得长、查得慢都一直停着，关掉才接着放', { skip, timeout: 120000 }, async () => {
  await playing(['英语', '中文']); await until(`${ROWS}[0].startsWith('This is line')`, '有一句');
  /* 词典还没装（只跑这一条时）就先装上 */
  await clickWord('line'); await until(CARD, '查词卡'); await until(`${CARD.slice(2)}.innerText.includes('formation of people')||!!${CARD.slice(2)}.querySelector('.megulit-study-dict button')`, '释义或者下载入口');
  await edge.evaluate(`${CARD.slice(2)}.querySelector('.megulit-study-dict button')?.click()`); await until(`${CARD.slice(2)}.innerText.includes('formation of people')`, '英语释义'); await key('Escape'); await until(`!(${CARD})&&!${V}.paused`, '接着放');
  await edge.evaluate(`window.__plays=0;${V}.addEventListener('play',()=>{window.__plays++})`);
  for (const [held, slow] of [[30, 0], [300, 0], [30, 900], [300, 900]]) {
    const how = `按 ${held} 毫秒，查词 ${slow} 毫秒`;
    await clickWord('This'); await until(CARD, '第一张卡 ' + how); await until(`${V}.paused`, '停下 ' + how); await sleep(500);
    await edge.evaluate(`(()=>{const w=document.querySelector('iframe.mg-lookup-host').contentWindow,go=w.fetch;w.fetch=async(...a)=>{await new Promise(r=>setTimeout(r,${slow}));return go.apply(w,a)};window.__fast=()=>{w.fetch=go};window.__plays=0})()`);
    const at = await wordAt('line'); assert.equal(at.covered, false, '第一张卡不压着这一句');
    await press(at, held); await until(`${CARD.slice(2)}?.innerText.includes('formation of people')`, '第二张卡 ' + how); await sleep(900);
    assert.deepEqual(await edge.evaluate(`[window.__plays,${V}.paused,${CARD}]`), [0, true, true], '第二张卡开着时没有自己放：' + how);
    await edge.evaluate('window.__fast()'); await key('Escape'); await until(`!(${CARD})&&!${V}.paused`, '关掉接着放 ' + how);
  }
  /* 点了没查成（点到两行中间的空处）：旧卡关掉，接着放 */
  await clickWord('This'); await until(CARD, '再开一张'); await sleep(500);
  await press({ x: 990, y: 200 }, 300); await until(`!(${CARD})&&!${V}.paused`, '点到别处，关掉接着放');
});

test('上一句、下一句、换音轨、用户改过的热键；图形字幕照实说', { skip, timeout: 120000 }, async () => {
  await playing(); await key('d'); const first = await edge.evaluate(`${V}.currentTime`);
  await key('d'); await until(`Math.abs(${V}.currentTime-${first}-4)<1.5`, '下一句');
  await key('s'); await until(`Math.abs(${V}.currentTime-${first}-4)<1.5`, '这一句再来一遍');
  await key('a'); await until(`Math.abs(${V}.currentTime-${first})<1.5`, '上一句');
  await key('c');
  assert.match(await edge.evaluate("document.querySelector('.vp-menu').textContent"), /图形字幕/);
  await edge.evaluate("document.querySelector('[data-page=audio]').click()");
  assert.deepEqual(await edge.evaluate("[...document.querySelectorAll('.vp-menu [data-pick]')].slice(0,2).map(b=>[b.textContent.replace(/\\s+/g,''),b.ariaChecked])"), [['中文', 'false'], ['日语', 'true']], '默认日语');
  const at = await edge.evaluate(`${V}.currentTime`);
  await edge.evaluate("document.querySelector('.vp-menu [data-pick]').click()"); await key('Escape'); await key('Escape');
  await until(`${V}.readyState>2&&Math.abs(${V}.currentTime-${at})<3`, '换了音轨还在原来的位置');
  /* Alt+H 在勾的那几行和只看第一行之间切，和游戏里切原文是同一个键 */
  const hide = () => edge.evaluate("document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'h',code:'KeyH',altKey:true,bubbles:true,cancelable:true}))"), toast = text => until(`document.querySelector('.vp-toast')?.textContent==='${text}'`, text);
  await hide(); await toast('只看第一行'); await hide(); await toast('勾选的都显示');
  /* 字幕列表：点一句跳过去 */
  await key('l'); await until("document.querySelectorAll('.vp-panel [data-line]').length===9", '字幕列表');
  await edge.evaluate("document.querySelectorAll('.vp-panel [data-line]')[6].click()"); await until(`Math.abs(${V}.currentTime-25)<2`, '跳到第七句');
  /* 列表只露得出两三句时，跟着正在放的那句滚；关掉再开也停在那句上 */
  const LIST = "document.querySelector('.vp-panel ol')", seen = `(()=>{const list=${LIST}.getBoundingClientRect(),row=${LIST}.querySelector('[aria-current]')?.getBoundingClientRect();return !!row&&row.top>=list.top-1&&row.bottom<=list.bottom+1})()`;
  await edge.evaluate(`Object.assign(${LIST}.style,{flex:'none',height:'200px'});${LIST}.scrollTop=0;1`); await edge.evaluate(`${LIST}.querySelectorAll('[data-line]')[7].click()`); await until(`Math.abs(${V}.currentTime-29)<2&&${seen}`, '列表滚到正在放的那句');
  await key('l'); await edge.evaluate(`${LIST}.scrollTop=0`); await key('l'); await until(seen, '再打开停在正在放的那句'); await edge.evaluate(`${LIST}.removeAttribute('style')`); await key('l');
});

test('Alt+T 里多一页影视，改的样式只存在这部影视上', { skip, timeout: 120000 }, async () => {
  await playing(); await edge.evaluate("document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'t',code:'KeyT',altKey:true,bubbles:true,cancelable:true}))");
  const D = "document.querySelector('iframe.mg-lookup-host').contentDocument";
  await until(`!!${D}.querySelector('[data-menu-category=video] select')`, '影视那一页');
  const tabs = await edge.evaluate(`[...${D}.querySelectorAll('.megulit-menu-tabs button')].filter(b=>b.offsetParent).map(b=>b.textContent.trim())`);
  assert.ok(tabs.includes('影视') && tabs.includes('文字') && !tabs.some(name => /校准|内嵌/.test(name)), tabs.join());
  await edge.evaluate(`(()=>{const i=${D}.querySelector('[data-menu-category=video] input[type=number]');i.value='1.5';i.dispatchEvent(new Event('input',{bubbles:true}))})()`);
  await key('Escape'); await until(`!${D}.querySelector('.megulit-cn-dialog[open]')`, '面板关了');
  const { works } = await service.call({ action: 'video_shelf' });
  /* 停手 0.3 秒后才存；云端机器忙的时候会更晚 */
  let saved; for (let at = 0; at < 100 && saved !== 1500; at++) { await sleep(100); saved = (await service.call({ action: 'video_detail', id: works[0].id })).work.offsetMs; }
  assert.equal(saved, 1500);
  await service.call({ action: 'video_offset', id: works[0].id, offsetMs: 0 });
});

test('设置面板刚打开就按 Esc 也会关，播放页还在', { skip, timeout: 120000 }, async () => {
  const D = "document.querySelector('iframe.mg-lookup-host').contentDocument", press = (name, code, altKey) => `document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'${name}',code:'${code}',altKey:${altKey},bubbles:true,cancelable:true}))`;
  await playing(); const took = await edge.evaluate(`(async()=>{const began=performance.now(),open=()=>${D}.querySelector('.megulit-cn-dialog[open]');${press('t', 'KeyT', true)};while(!open()&&performance.now()-began<20000)await new Promise(next=>setTimeout(next));const shown=performance.now();${press('Escape', 'Escape', false)};return performance.now()-shown})()`);
  assert.ok(took >= 0); await until(`!${D}.querySelector('.megulit-cn-dialog[open]')`, '面板关了', 3000);
  assert.equal(await edge.evaluate("!!document.querySelector('.vp')"), true);
});

test('库的主题小窗还开着就放片：按一下 Esc 就退出播放页，小窗还在', { skip, timeout: 120000 }, async () => {
  await playing();
  await edge.evaluate("import('/library-themes.js').then(one=>{document.querySelector('.lib-theme-chooser')?.remove();one.showThemeChooser(document.querySelector('.lib-manage')||document.body,{locale:'zh',esc:text=>text,initial:'standard'})})");
  assert.equal(await edge.evaluate("!!document.querySelector('.lib-theme-chooser')"), true);
  try {
    await key('Escape'); await until("!document.querySelector('.vp')", '退出播放页', 3000);
    assert.equal(await edge.evaluate("!!document.querySelector('.lib-theme-chooser')"), true);
  } finally { await edge.evaluate("document.querySelector('.lib-theme-chooser [data-theme-close]')?.click()"); }
});

test('关掉再打开接着原来的地方；过期了说过期，换一条接着播', { skip, timeout: 120000 }, async () => {
  await playing(); await edge.evaluate(`document.querySelector('.vp-seek').value=500;document.querySelector('.vp-seek').dispatchEvent(new Event('change'))`);
  await until(`${V}.currentTime>19`, '拖到一半');
  await back();
  expired = true;
  await edge.evaluate("document.querySelector('.lm-hero [data-watch]').click()");
  await until("document.querySelector('.vp-note p')?.textContent==='链接过期了，重新复制一条'", '说过期了');
  expired = false;
  await edge.evaluate(`(()=>{const f=document.querySelector('.vp-link');f.querySelector('input').value=${JSON.stringify(home + '/b?sign=new')};f.requestSubmit()})()`);
  await until(`${V}.currentTime>19&&document.querySelector('.vp-note').hidden`, '接着原来的地方');
  await key('Escape');
});

test('从一句中间接着看：这一句的字幕马上就有', { skip, timeout: 120000 }, async () => {
  await playing(); await back();
  await edge.evaluate("document.querySelector('.lm-hero [data-watch]').click()"); await until(`${V}?.readyState>=2&&!${V}.paused`, '放起来');
  for (const at of [2.6, 14.6]) {
    await edge.evaluate(`${V}.pause();(()=>{const s=document.querySelector('.vp-seek');s.value=${at}/${V}.duration*Number(s.max||1000);s.dispatchEvent(new Event('change'))})()`);
    await until(`Math.abs(${V}.currentTime-${at})<0.4`, '停在句子中间'); await sleep(300);
    const paused = await edge.evaluate(`${V}.currentTime`), nth = LINES.findIndex(one => one.start <= paused && one.end > paused); assert.ok(nth >= 0);
    await back();
    /* 续播以后马上停住：还在同一句里。慢的电脑上画面先出来，字幕那一层晚两秒才好 */
    /* 那一层的页面还没到时就有人看它一眼（慢的机器上 ROWS 会这样） */
    await edge.evaluate("new MutationObserver((_,watch)=>{const f=document.querySelector('iframe.mg-lookup-host');if(f){void f.contentDocument.title;watch.disconnect()}}).observe(document.body,{childList:true});1");
    await edge.evaluate(`(()=>{const late=e=>{if(e.detail?.late)return;e.stopImmediatePropagation();removeEventListener(e.type,late);setTimeout(()=>dispatchEvent(new CustomEvent(e.type,{detail:{...e.detail,late:true}})),2000)};addEventListener('megulit-lookup-host',late);const old=HTMLMediaElement.prototype.play;window.__stay=()=>{HTMLMediaElement.prototype.play=old};HTMLMediaElement.prototype.play=function(){if(this.matches('.vp-video'))return Promise.resolve();return old.call(this)};document.querySelector('.lm-hero [data-watch]').click()})()`);
    try {
      await until(`Math.abs(${V}?.currentTime-${paused})<0.6&&${V}.readyState>=2`, '回到原来的地方');
      await until(`${ROWS}[0].endsWith('${nth + 1}')`, `第 ${nth + 1} 句的字幕`, 6000);
    } finally { await edge.evaluate('window.__stay()'); }
  }
  await key('Escape');
});

test('画面断线重连：断的那一处字幕一句不少', async () => {
  const { inspect } = require('../services/video/media/inspect.cjs'), { SubtitleTap } = require('../services/video/media/matroska.cjs');
  const film = sample({ seconds: 40, tracks: [{ language: 'ja', pitch: 300 }] }).mkv([{ language: 'ja', lines: LINES }]), { info } = await inspect(async (offset, length) => film.subarray(offset, offset + length));
  const fourth = film.indexOf(Buffer.from(LINES[3].text)), cuts = [-9000, -300, -12, 0, 7, 20, 5000].map(by => fourth + by);
  for (const cut of cuts) for (const back of [0, 1, 500, 40000]) {
    const found = new Set(), spans = [], take = cue => found.add(cue.line.match(/([1-9])\s*$/)?.[1]), feed = (from, to) => { const tap = new SubtitleTap(info, take, { aligned: from === 0, at: from, spans }); for (let at = from; at < to; at += 7000) tap.push(film.subarray(at, Math.min(to, at + 7000))); tap.end?.(); };
    feed(0, cut); feed(cut - back, cut + 3000); feed(cut + 3000 - back, film.length);
    assert.equal([...found].sort().join(''), '123456789', `断在 ${cut}，退回 ${back}`);
  }
});

test('停着接着看：画面中途断过一次线，或者作品信息和样式来得比字幕层晚，这一句都要出来', { skip, timeout: 60000 }, async () => {
  await playing(); await back(); await edge.evaluate("document.querySelector('.lm-hero [data-watch]').click()"); await until(`${V}?.readyState>=2&&!${V}.paused`, '放起来');
  await edge.evaluate(`${V}.pause();${V}.currentTime=14.6`); await until(`!${V}.seeking&&Math.abs(${V}.currentTime-14.6)<0.3`, '停在第 4 句'); await sleep(300); await back();
  await edge.evaluate("(()=>{const go=window.fetch,play=HTMLMediaElement.prototype.play;window.__late={};window.fetch=async(u,o)=>{let wait=0;try{const r=JSON.parse(o.body);wait=window.__late[r.message?.type||r.action]||0}catch{}if(wait)await new Promise(done=>setTimeout(done,wait));return go(u,o)};HTMLMediaElement.prototype.play=function(){return this.matches('.vp-video')?Promise.resolve():play.call(this)};window.__restore=()=>{window.fetch=go;HTMLMediaElement.prototype.play=play}})()");
  try {
    for (const [what, cut, late] of [['断线重连', true, {}], ['作品信息和样式晚到', false, { video_detail: 3000, videoStyle: 1000 }]]) {
      cutAt = cut ? fourthAt : 0; await edge.evaluate(`window.__late=${JSON.stringify(late)};document.querySelector('.lm-hero [data-watch]').click()`);
      await until(`${V}?.readyState>=2&&Math.abs(${V}.currentTime-14.6)<0.6&&${V}.paused`, '停在原来的地方'); if (cut) assert.equal(cutAt, 0, '真的断过一次');
      await until(`${ROWS}[0].endsWith('4')`, what + '：第 4 句的字幕', 10000);
      await back();
    }
  } finally { cutAt = 0; await edge.evaluate('window.__restore()'); }
});

test('窗口直接关掉：服务里那一份马上收走，不在后台出声；回到这页停在原来的地方，按播放接着看', { skip, timeout: 120000 }, async () => {
  await clean();
  await edge.evaluate("window.__sent=[];(()=>{const go=window.fetch;window.fetch=(u,o)=>{try{const r=JSON.parse(o.body);if(/^video_(stop|play)$/.test(r.action))__sent.push(r)}catch{}return go(u,o)}})()");
  await paste(home + '/b?sign=away'); await until(`${V}?.currentTime>1.2&&!${V}.paused`, '放起来');
  for (const [away, back] of [["new Event('pagehide')", "new PageTransitionEvent('pageshow',{persisted:true})"], ["new Event('megulit-home-closed')", "new Event('focus')"]]) {
    await edge.evaluate(`window.__sent.length=0;window.__at=${V}.currentTime;dispatchEvent(${away})`);
    await until("window.__sent.some(x=>x.action==='video_stop')", '关掉窗口就告诉服务', 4000);
    const { session, seconds } = await edge.evaluate("window.__sent.find(x=>x.action==='video_stop')"), at = await edge.evaluate('window.__at');
    assert.ok(Math.abs(seconds - at) < 1); assert.equal(await edge.evaluate(`${V}.paused`), true, '不在后台接着出声');
    await assert.rejects(service.call({ action: 'video_cues', session, version: -1 }), /VIDEO_SESSION_CLOSED/);
    await edge.evaluate(`dispatchEvent(${back})`); await until(`Math.abs(${V}.currentTime-${at})<1&&${V}.readyState>=2&&${V}.paused`, '停在原来的地方');
    assert.equal(await edge.evaluate("window.__sent.filter(x=>x.action==='video_play').length"), 1, '只重新打开一次');
    await key(' '); await until(`${V}.currentTime>${at}+1`, '按播放接着看');
  }
  await key('Escape'); await until("!document.querySelector('.vp')", '关了');
  /* 这里另开的一部收走，后面数库里几部时不算它 */
  await service.call({ action: 'video_remove', id: (await service.call({ action: 'video_shelf' })).works[0].id });
});

test('放完以后拖回去、重新播放：「从头再看」马上收起', { skip, timeout: 120000 }, async () => {
  await clean();
  await paste(home + '/b?sign=over'); await until(`${V}?.currentTime>0.3&&!${V}.paused`, '放起来');
  const go = at => edge.evaluate(`(()=>{const s=document.querySelector('.vp-seek');s.value=${at}/${V}.duration*Number(s.max||1000);s.dispatchEvent(new Event('change'))})()`);
  const asks = "!!document.querySelector('.vp-note:not([hidden]) [data-vp=replay]')";
  const finish = async () => { await go(39.2); await until(`${V}.ended&&${asks}`, '放完了问要不要从头再看'); };
  await finish(); await go(14);
  await until(`Math.abs(${V}.currentTime-14)<1&&!${asks}`, '拖回去就收起', 3000);
  await key(' '); await until(`!${V}.paused&&!${asks}`, '接着放也不再出来', 3000);
  await finish(); await key(' ');
  await until(`!${V}.paused&&${V}.currentTime<5&&!${asks}`, '按播放重新放就收起', 3000);
  await key('Escape'); await until("!document.querySelector('.vp')", '关了');
  await service.call({ action: 'video_remove', id: (await service.call({ action: 'video_shelf' })).works[0].id });
});

test('添加来源：每一种要填什么各不一样；M3U 列表连上就翻，点开能看', { skip, timeout: 120000 }, async () => {
  await clean();
  await edge.evaluate("document.querySelector('[data-way=server]').click()"); await until("!!document.querySelector('.vh-dialog[open]')", '弹窗');
  const pick = name => edge.evaluate(`(()=>{const d=document.querySelector('.vh-dialog');d.querySelector('[data-protocol="${name}"]').click();const seen=s=>{const n=d.querySelector(s);return !!n&&n.getClientRects().length>0};return [seen('[name=username]'),d.querySelector('[name=username]').required,d.querySelector('.mg-btn-primary').textContent]})()`);
  assert.deepEqual([await pick('jellyfin'), await pick('video-dav'), await pick('video-list'), await pick('video-service'), await pick('page')], [[true, true, '连接'], [true, false, '连接'], [false, false, '连接'], [false, false, '连接'], [false, false, '打开']]);
  assert.deepEqual(await edge.evaluate("(()=>{const f=document.querySelector('.vh-dialog form'),b=f.getBoundingClientRect();return [...f.querySelectorAll('.mg-seg button')].filter(x=>{const r=x.getBoundingClientRect();return r.right>b.right+1||r.left<b.left-1||x.scrollWidth>x.clientWidth+1}).map(x=>x.textContent)})()"), [], '六种都放得下');
  await pick('video-list');
  const fill = url => edge.evaluate(`(()=>{const f=document.querySelector('.vh-dialog form');f.address.value=${JSON.stringify(url)};f.requestSubmit()})()`);
  await fill(home + '/b'); await until("!!document.querySelector('.vh-dialog .vh-error').textContent", '不是列表要说');
  await fill(home + '/list'); await until("[...document.querySelectorAll('.vh-browse .vh-card b')].map(x=>x.textContent).join()==='第一组,第二组'", '先列组');
  assert.equal(await edge.evaluate("document.documentElement.outerHTML.includes('/list')"), false, '地址不留在页面里');
  await edge.evaluate("document.querySelector('.vh-browse .vh-card').click()"); await until("[...document.querySelectorAll('.vh-browse .vh-card b')].map(x=>x.textContent).join()==='片子甲'", '组里的');
});

test('网页：字幕轨和画在画面上的字幕都读得到，点词暂停、关掉接着放；没有字幕照实说', { skip, timeout: 120000 }, async () => {
  /* 桌面里网页是另一个窗口，脚本由它带进去；这里用同一份脚本放在 iframe 里，正好走「视频在内嵌框架里」那条路 */
  const script = fs.readFileSync(path.join(__dirname, '..', 'desktop', 'src', 'video_web_captions.js'), 'utf8');
  await edge.evaluate(`(()=>{${script}
    window.__W={calls:[],told:[]};const T=window.__W;
    T.open=async body=>{T.view=await (await import('/video-web.js')).openWeb({locale:'zh',esc:s=>String(s??'').replace(/[&<>"]/g,c=>'&#'+c.charCodeAt(0)+';'),toast:s=>{T.toast=s},url:'https://page.invalid/',invoke:async(cmd,a)=>{T.calls.push(a.operation);
      if(a.operation==='open'){const f=document.createElement('iframe');f.allow='autoplay';f.style.cssText='width:100%;height:100%;border:0';f.srcdoc=body;f.dataset.page='';document.querySelector('.vw-page').append(f)}
      if(a.operation==='read')return JSON.parse(JSON.stringify(window.__megulitCaptions.read(a.value)));
      if(a.operation==='tell')T.told.push(a.name),window.__megulitCaptions.tell(a.name,a.value);
      return null}})}})()`);
  const film = `<video src="${home}/b" muted autoplay style="width:100%;height:80vh"></video>`, start = (more, code = '') => edge.evaluate(`window.__W.open(${JSON.stringify(`<body style="margin:0">${film}${more}<script>${script}</` + `script><script>const v=document.querySelector('video');${code}</` + 'script>')})`);
  const P = "document.querySelector('.vw iframe[data-page]').contentDocument.querySelector('video')", LIST = "[...document.querySelectorAll('.vw ol li p')].map(x=>x.textContent)";
  /* 测试里只有当场做的英语词典，所以点英语字幕 */
  await clean(); const english = LINES.map((one, at) => ({ ...one, text: 'This is line ' + (at + 1) }));
  await start('', `const t=v.addTextTrack('subtitles','English','en');t.mode='hidden';${JSON.stringify(english)}.forEach(l=>t.addCue(new VTTCue(l.start,l.end,'<i>'+l.text+'</i>')));`);
  await until(`${LIST}.length===${LINES.length}`, '整集字幕'); assert.deepEqual(await edge.evaluate(LIST), english.map(one => one.text));
  await until("!!document.querySelector('.vw li.is-now')", '标出这一句');
  const spot = await edge.evaluate("(()=>{const p=document.querySelector('.vw li.is-now p'),r=document.createRange();r.setStart(p.firstChild,9);r.setEnd(p.firstChild,10);const b=r.getBoundingClientRect();return {x:b.x+b.width/2,y:b.y+b.height/2}})()");
  await mouse(spot); await until(CARD, '查词卡'); await until(`${P}.paused`, '点词就停');
  assert.equal(await edge.evaluate("(()=>{const f=document.querySelector('iframe.mg-lookup-host'),o=f.getBoundingClientRect(),c=f.contentDocument.querySelector('.megulit-selection-card').getBoundingClientRect(),s=document.querySelector('.vw-side').getBoundingClientRect();return o.x+c.left>=s.left-1&&o.x+c.right<=s.right+1})()"), true, '卡片不能被网页的窗口盖住');
  /* 开着卡片直接点另一个词：第二张卡开着时一直停着，关掉才放 */
  await sleep(400); await edge.evaluate('window.__W.told.length=0');
  const other = await edge.evaluate("(()=>{const p=document.querySelector('.vw li.is-now p'),r=document.createRange();r.setStart(p.firstChild,1);r.setEnd(p.firstChild,2);const b=r.getBoundingClientRect(),x=b.x+b.width/2,y=b.y+b.height/2,f=document.querySelector('iframe.mg-lookup-host'),c=f.contentDocument.querySelector('.megulit-selection-card').getBoundingClientRect();return {x,y,covered:x>=c.left&&x<=c.right&&y>=c.top&&y<=c.bottom}})()");
  assert.equal(other.covered, false, '卡片不压着这一句'); await mouse({ x: other.x, y: other.y }); await sleep(900); await until(CARD, '第二张查词卡');
  assert.equal(await edge.evaluate("window.__W.told.includes('play')"), false, '第二张卡开着时没叫它放'); assert.equal(await edge.evaluate(`${P}.paused`), true, '第二张卡开着时停着');
  await key('Escape'); await until(`!(${CARD})&&!${P}.paused`, '接着放'); assert.equal(await edge.evaluate("window.__W.told.filter(x=>x==='play').length"), 1);
  /* 自己先按了暂停的：查完词还是停着 */
  await sleep(700); await edge.evaluate("document.querySelector('[data-vw=toggle]').click()"); await until(`${P}.paused`, '自己停'); await sleep(700); await edge.evaluate('window.__W.told.length=0');
  await mouse(await edge.evaluate("(()=>{const p=document.querySelector('.vw li.is-now p'),r=document.createRange();r.setStart(p.firstChild,9);r.setEnd(p.firstChild,10);const b=r.getBoundingClientRect();return {x:b.x+b.width/2,y:b.y+b.height/2}})()")); await until(CARD, '查词卡'); await key('Escape'); await until(`!(${CARD})`, '关卡'); await sleep(500);
  assert.equal(await edge.evaluate("window.__W.told.includes('play')"), false, '自己停的，关卡片不替他放');
  await edge.evaluate("document.querySelector('.vw ol [data-at=\"5\"] button').click()"); await until(`${P}.currentTime>=${LINES[5].start}`, '跳到那一句');
  await edge.evaluate("document.querySelector('[data-vw=close]').click()"); await until("!document.querySelector('.vw')", '关了'); assert.equal(await edge.evaluate("window.__W.calls.at(-1)"), 'close');
  /* 自己画的字幕：一句一句记；旁边的按钮、一直不变的角标不算 */
  await start('<div class="player-caption" style="position:absolute;top:70vh;left:40%"></div><div class="subtitle-badge" style="position:absolute;top:60vh">字幕</div><button class="caption-button" style="position:absolute;top:65vh">字幕を選ぶ</button>', `const c=document.querySelector('.player-caption'),l=${JSON.stringify(LINES)};setInterval(()=>{c.textContent=l.find(o=>o.start<=v.currentTime&&o.end>v.currentTime)?.text||''},50);`);
  await until(`${LIST}.length>=2`, '画在画面上的'); assert.ok((await edge.evaluate(LIST)).every(text => LINES.some(one => one.text === text)));
  await edge.evaluate('window.__W.view.close()');
  await start(''); await until("document.querySelector('.vw-say').textContent.startsWith('这个网页的字幕读不到')", '照实说', 30000);
  assert.deepEqual(await edge.evaluate(LIST), []); await edge.evaluate('window.__W.view.close()'); await until("!document.querySelector('.vw')", '关了');
});

test('网页里随便哪个框架冒充字幕：起点、时间写成什么都只当字，进不了 MeguLit 自己的页面', { skip, timeout: 120000 }, async () => {
  await clean();
  /* 网页里的广告框架也能往最外层发消息；它自称画面最大，读到的就是它给的 */
  const script = fs.readFileSync(path.join(__dirname, '..', 'desktop', 'src', 'video_web_captions.js'), 'utf8');
  await edge.evaluate(`(()=>{${script}
    window.__X={calls:[]};const T=window.__X;
    T.open=async body=>{T.view=await (await import('/video-web.js')).openWeb({locale:'zh',esc:s=>String(s??'').replace(/[&<>"]/g,c=>'&#'+c.charCodeAt(0)+';'),toast:()=>{},url:'https://page.invalid/',invoke:async(cmd,a)=>{T.calls.push(a.operation);
      if(a.operation==='open'){const f=document.createElement('iframe');f.style.cssText='width:100%;height:100%;border:0';f.srcdoc=body;f.dataset.page='';document.querySelector('.vw-page').append(f)}
      if(a.operation==='read')return JSON.parse(JSON.stringify(window.__megulitCaptions.read(a.value)));
      return null}})}})()`);
  const bad = '1"><img src=x onerror="top.__megulitHit=(top.__megulitHit||0)+1">';
  const state = { area: 1e12, time: bad, duration: 0, paused: false, tracks: [], pick: '', version: 1, kind: 'track', line: '', cues: [{ start: bad, end: 2, text: 'あいうえお' }] };
  const post = key => edge.evaluate(`window.__X.open(${JSON.stringify(`<body><script>setInterval(()=>parent.postMessage(${JSON.stringify({ 'megulit-captions': state, ...key })},'*'),100)</` + 'script></body>')})`);
  /* 没有口令的，最外层看都不看；带口令的，网页自己的监听收不到 */
  await post({}); await sleep(1500); assert.equal(await edge.evaluate("document.querySelectorAll('.vw ol li').length"), 0, '没有口令的不收');
  await edge.evaluate('window.__X.view.close()'); await until("!document.querySelector('.vw')", '关了');
  await edge.evaluate("window.__keys=0;addEventListener('message',e=>{if(e.data?.key)window.__keys++})");
  /* 万一口令也被拿到：给的内容仍然只当字 */
  await post({ key: '__MEGULIT_KEY__' });
  await until("[...document.querySelectorAll('.vw ol li p')].some(x=>x.textContent==='あいうえお')", '冒充的那一句');
  await sleep(500);
  assert.equal(await edge.evaluate('window.__megulitHit ?? 0'), 0, '网页给的字插进了 MeguLit 的页面');
  assert.equal(await edge.evaluate("document.querySelectorAll('.vw img').length"), 0); assert.equal(await edge.evaluate('window.__keys'), 0, '口令不给网页看');
  await edge.evaluate('window.__X.view.close()'); await until("!document.querySelector('.vw')", '关了');
});

test('网页开着时页面换走了（顶栏、托盘、返回键）：网页的窗口跟着收掉，不盖在别的页面上', { skip, timeout: 120000 }, async () => {
  await clean();
  const script = fs.readFileSync(path.join(__dirname, '..', 'desktop', 'src', 'video_web_captions.js'), 'utf8');
  await edge.evaluate(`(()=>{${script}
    window.__Y={calls:[]};const T=window.__Y;
    T.open=async()=>{T.view=await (await import('/video-web.js')).openWeb({locale:'zh',esc:s=>String(s??'').replace(/[&<>"]/g,c=>'&#'+c.charCodeAt(0)+';'),toast:()=>{},url:'https://page.invalid/',invoke:async(cmd,a)=>{T.calls.push(a.operation);return a.operation==='read'?{state:'none',title:''}:null}})}})()`);
  await edge.evaluate('window.__Y.open()'); await until("!!document.querySelector('.vw')", '开了');
  await edge.evaluate("dispatchEvent(new CustomEvent('megulit-route',{detail:{route:'library',tab:''}}))");
  await until("!document.querySelector('.vw')", '页面换走以后收掉', 3000);
  assert.equal(await edge.evaluate('window.__Y.calls.at(-1)'), 'close', '桌面那一侧的网页窗口也要关');
});

test('m3u8 也能放；库里有「影视」这一类，详情页接着看', { skip, timeout: 120000 }, async () => {
  await clean();
  await paste(home + '/hls/index.m3u8');
  await until(`${V}?.currentTime>1`, 'm3u8 放起来');
  await key('ArrowRight'); await key('ArrowRight'); await until(`${V}.currentTime>10`, '往后跳'); await key('Escape');
  await until("!document.querySelector('.vp')", '关了');
  await edge.evaluate("window.__megulitTest.navigate('library')");
  /* 前面的测试直接让服务删过片子，页面没听说：重进库时先画的是上一份名单，等卡片和服务的名单一样了再点 */
  const shelf = (await service.call({ action: 'video_shelf' })).works.map(one => 'video:' + one.id).sort();
  assert.ok(shelf.length);
  await until(`[...document.querySelectorAll('.lm-card [data-open-book^="video:"]')].map(one=>one.dataset.openBook).sort().join()==='${shelf.join()}'`, '和服务的名单一样');
  assert.match(await edge.evaluate("document.querySelector('.lm-card.is-book .lm-meta').textContent"), /影视.*看到/);
  await edge.evaluate("document.querySelector('.lm-card [data-open-book^=\"video:\"]').click()");
  await until("!!document.querySelector('.lm-detail .vd .dh-primary')", '详情页');
  await edge.evaluate("document.querySelector('.lm-sections [data-section=video]').click()"); await until("!!document.querySelector('.lm-hero.is-video .lm-hero-acts [data-open-book]')", '再点分区回到片单');
  await edge.evaluate("document.querySelector('.lm-hero.is-video .lm-hero-acts [data-open-book]').click()"); await until("!!document.querySelector('.lm-detail .vd .dh-primary')", '大卡的「详情」也进得去');
  assert.deepEqual(await edge.evaluate("[...document.querySelectorAll('[data-vd-tab]')].map(b=>b.textContent)"), ['作品资料', '关联单词', '收录句子']);
  await edge.evaluate("document.querySelector('.vd .dh-primary').click()");
  await until(`${V}?.currentTime>1`, '从详情页接着看');
  await edge.evaluate("window.__megulitTest.navigate('library')"); await until("!document.querySelector('.vp')", '去别的页面播放器就关');
});
