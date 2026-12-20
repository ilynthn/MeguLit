// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-17 库右栏的作品详情页统一到库 v3 的外壳（店主批的 9 处）。真实的服务和 web/ 在无头 Edge 里运行（临时数据目录，
   作品是虚构的，联网的接口由测试代答），断言看得到的样子：
   顶部不垫放大或模糊的封面，有合格横图就是清晰横图，没有就是清晰封面在标题左边；主按钮和次按钮 36px；标签是库的分段控件；
   数字在上、小标签在下；没有字母方块和金色胶囊；卡片是玻璃；浅色下正文对比度够 WCAG AA。没装 Edge 时跳过。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openAppPage } = require('./helpers/edge-page-ready.cjs');
const { startService, startWeb, startEdge } = require('./library-views-perf.cjs');

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
/* a plain portrait cover (60×80 PNG, two colours), written without a canvas */
function coverPng() {
  const zlib = require('node:zlib'), w = 60, h = 80, rows = [];
  for (let y = 0; y < h; y++) { const row = Buffer.alloc(1 + w * 3); for (let x = 0; x < w; x++) row.set(x < 30 ? [59, 111, 208] : [224, 160, 64], 1 + x * 3); rows.push(row); }
  const crc = buf => { let c = ~0; for (const b of buf) { c ^= b; for (let k = 0; k < 8; k++) c = c >>> 1 ^ (0xedb88320 & -(c & 1)); } return ~c >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4), sum = Buffer.alloc(4), body = Buffer.concat([Buffer.from(type), data]); len.writeUInt32BE(data.length); sum.writeUInt32BE(crc(body)); return Buffer.concat([len, body, sum]); };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))]);
}
const hasEdge = [process.env.MEGULIT_EDGE, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file => file && fs.existsSync(file));

/* 浅色纸面 #f5ede2 上每段正文（不在按钮、横图、自带底色的面上）的对比度，低于 AA 的列出来 */
const LOW_CONTRAST = `(()=>{const paper=[245,237,226];
const parse=c=>{let m=c.match(/^rgba?\\(([^)]+)\\)/);if(m){const p=m[1].split(/[ ,/]+/).filter(Boolean).map(Number);return [p[0],p[1],p[2],p.length>3?p[3]:1];}
 m=c.match(/color\\(srgb ([\\d.e-]+) ([\\d.e-]+) ([\\d.e-]+)(?: \\/ ([\\d.]+))?\\)/);return m?[m[1]*255,m[2]*255,m[3]*255,m[4]===undefined?1:Number(m[4])]:null;};
const lum=([r,g,b])=>{const f=v=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4};return .2126*f(r)+.7152*f(g)+.0722*f(b)};
const ratio=(a,b)=>{const x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)};
const onSurface=e=>{for(let p=e;p&&!p.matches('.lm-detail');p=p.parentElement){const s=getComputedStyle(p),b=parse(s.backgroundColor);if((b&&b[3]>.3)||/gradient|url/.test(s.backgroundImage)&&!p.matches('.review-drawer-inner,.panel'))return true;}return false};
const low=[];
for(const e of document.querySelectorAll('.lm-detail *')){
 if(e.closest('.dh-sticky,.dh-pop,[hidden],.dh-landscape,.dh-cover,.dh-title,button,:disabled,.is-unavailable'))continue;
 if(![...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim()))continue;
 const r=e.getBoundingClientRect(),s=getComputedStyle(e);if(!r.width||!r.height||s.visibility==='hidden'||onSurface(e))continue;
 const c=parse(s.color);if(!c)continue;let op=1;for(let p=e;p&&p!==document.body;p=p.parentElement)op*=Number(getComputedStyle(p).opacity);
 const a=c[3]*op,mix=[0,1,2].map(i=>c[i]*a+paper[i]*(1-a)),k=ratio(mix,paper),big=parseFloat(s.fontSize)>=24||(parseFloat(s.fontSize)>=18.6&&Number(s.fontWeight)>=700);
 if(k<(big?3:4.5))low.push(e.textContent.trim().slice(0,16)+' '+k.toFixed(2)+' '+s.color);}
return low;})()`;

async function openLibrary(t, banner) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-library-detail-v3-')), root = path.join(temp, 'root');
  fs.mkdirSync(root);
  {
    const store = require('../services/store.cjs');
    const db = store.openStore(root);
    fs.mkdirSync(path.join(root, 'data', 'assets', 'covers'), { recursive: true });
    fs.writeFileSync(path.join(root, 'data', 'assets', 'covers', 'cover.png'), coverPng());
    for (const [id, title] of [['game-a', '霧の館 -Mist Manor-'], ['game-b', '春風のソナタ']]) db.prepare('INSERT INTO games(id,title,cover,original) VALUES(?,?,?,?)').run(id, title, 'cover.png', JSON.stringify({ library: { engine: 'KiriKiri' } }));
    db.close();
  }
  const service = startService(root), real = service.call;
  /* 会联网的接口都代答：横图、开发商、评价、简介、中文版向导 */
  service.call = (request, ms) => {
    const action = request?.action || '';
    if (action === 'detail_banner') return Promise.resolve(banner(request));
    if (action === 'game_developer') return Promise.resolve({ name: 'Leaf', original: 'Leaf', pid: 'p24' });
    if (action === 'game_enrich') return real({ ...request, action: 'game_detail' }, ms);
    if (action === 'novel_shelf') return Promise.resolve({ books: [], collections: [], totals: {}, categoryLabels: {} });
    if (/^(seed_|game_reviews|review_|reviews_|first_player|cn_version_guide|jp_fetch|text_source|remote_|launch|anki_|relay|account|profile_|community|online)/.test(action)) return Promise.resolve(null);
    return real(request, ms);
  };
  let server, edge;
  t.after(async () => { await edge?.stop(); server?.close(); await service.stop().catch(() => {}); await sleep(300);
    try { fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch {} });
  server = await startWeb(service);
  edge = await startEdge(path.join(temp, 'edge'));
  await openAppPage(edge, 'home', `http://127.0.0.1:${server.address().port}/#%7B%7D`);
  const until = async (js, what) => {
    for (let i = 0; i < 80; i++) { if (await edge.evaluate(js).catch(() => false)) return; await sleep(250); }
    assert.fail('没有等到：' + what);
  };
  await until('!!window.__megulitTest', '页面就绪');
  /* 详情拿到资料后会重画一次：量的时候元素可能刚被换掉，等它们在了再量 */
  const measure = async js => {
    let last;
    for (let i = 0; i < 40; i++) { try { const value = await edge.evaluate(js); if (value) return value; } catch (error) { last = error; } await sleep(250); }
    throw last || Error('没有量到：' + js.slice(0, 80));
  };
  await edge.evaluate("localStorage.setItem('megulit-library-view','manage');document.querySelectorAll('dialog[open]').forEach(d=>d.close());window.__megulitTest.navigate('library');1");
  await until("document.querySelectorAll('.lm-side [data-open-game]').length===2", '库里两部游戏');
  return { edge, until, measure };
}

test('库右栏的游戏详情：库 v3 外壳（清晰横图或清晰封面、主按钮大一档、翻卡不被裁、分段控件、数字在上、无字母方块、玻璃卡片、浅色对比度）', { skip: !hasEdge && 'Edge not installed', timeout: 180000 }, async t => {
  let cg = null;
  const { edge, until, measure } = await openLibrary(t, request => request.format === 'cg' ? cg : null);
  const open = async id => {
    await edge.evaluate(`document.querySelector('.lm-side [data-open-game=${id}]').click();1`);
    await until(`document.querySelector('.lm-detail .dh')&&document.querySelector('.lm-detail .work-meta .dh-stats')&&document.querySelector('.lm-detail [data-dh-kind]')&&document.querySelector('.lm-detail')?.textContent.includes(${JSON.stringify(id === 'game-a' ? '霧の館' : '春風のソナタ')})`, id + ' 的详情');
    await sleep(800);
  };

  /* 没有横图的作品：清晰封面在标题左边，不放大、不模糊、不悬浮在右边 */
  await open('game-a');
  const plain = await measure(`(()=>{const q=s=>document.querySelector('.lm-detail '+s),r=s=>q(s).getBoundingClientRect();
    const blurred=[...document.querySelectorAll('.lm-detail *')].filter(e=>!e.closest('.dh-cover')).filter(e=>{const s=getComputedStyle(e);return /blur/.test(s.filter)||/url\\(/.test(s.backgroundImage)}).map(e=>e.className);
    const cover=r('.dh-cover'),title=r('.dh-title'),pane=document.querySelector('.lm-detail').getBoundingClientRect();
    return {blurred,landscapeImages:document.querySelectorAll('.lm-detail .dh-landscape img:not(.dh-logo)').length,oldBackdrop:[...document.querySelectorAll('.lm-detail .dtv-bg')].some(e=>getComputedStyle(e).display!=='none'),
      coverWidth:Math.round(cover.width),coverLeftOfTitle:cover.right<=title.left,coverAtLeft:cover.left-pane.left<64,coverTop:Math.round(cover.top-pane.top)};})()`);
  assert.deepEqual(plain.blurred, [], '详情里没有模糊或拿封面当底图的层');
  assert.equal(plain.landscapeImages, 0, '没有横图时不把封面放大铺在顶上');
  assert.equal(plain.oldBackdrop, false);
  assert.ok(plain.coverWidth >= 120 && plain.coverLeftOfTitle && plain.coverAtLeft, `清晰封面在标题左边，不是右侧悬浮的小封面（宽 ${plain.coverWidth}px）`);
  assert.ok(plain.coverTop >= 16, `封面和顶栏之间留白（${plain.coverTop}px）`);

  /* 按钮：次按钮、图标同高 36px；主按钮大一档（48px、17px 字，12-19 店主：主按钮太小看着优先级低），酒红渐变 */
  const bar = await measure(`(()=>{const h=e=>Math.round(e.getBoundingClientRect().height),q=s=>[...document.querySelectorAll('.lm-detail .dh-bar '+s)];
    const group=q('.dh-primary-group')[0];return {primary:h(group),fill:getComputedStyle(group).backgroundImage,secondary:q('.dh-secondary').map(h),icons:q('.dh-ico').map(h),label:getComputedStyle(q('.dh-primary .dh-label')[0]).fontSize};})()`);
  assert.ok(bar.primary >= 48, `主按钮明显比次按钮高（${bar.primary}px）`);
  assert.match(bar.fill, /gradient/, '主按钮是酒红渐变');
  assert.ok(bar.secondary.length >= 2 && bar.secondary.every(h => h === 36), `次按钮同高 36px（${bar.secondary}）`);
  assert.ok(bar.icons.every(h => h === 36), `图标按钮同高（${bar.icons}）`);
  assert.equal(bar.label, '17px', '主按钮字号 17px');

  /* 翻卡转起来会抬起、放大、斜过去（detail-flip.js）：库里卡外面那几层都不能裁它、也不画框（12-19 店主：翻卡被一个方框裁住了） */
  const flip = await measure(`(()=>{const flip=document.querySelector('.lm-detail .dh-cover .dtv-flip'),clips=[];
    for(let e=flip.parentElement;e&&!e.classList.contains('dh');e=e.parentElement){const s=getComputedStyle(e);if(s.overflow!=='visible'||s.clipPath!=='none')clips.push(e.className);}
    const face=getComputedStyle(flip.parentElement);return {clips,shadow:face.boxShadow,preserve:face.transformStyle};})()`);
  assert.deepEqual(flip.clips, [], `翻卡外面没有裁切的一层（${flip.clips}）`);
  assert.deepEqual([flip.shadow, flip.preserve], ['none', 'preserve-3d'], '卡外面那层不画框、保留 3D');

  /* 标签：库的分段控件，不再铺满一行 */
  const tabs = await measure(`(()=>{const t=document.querySelector('.lm-detail .detail-tabs'),r=t.getBoundingClientRect(),on=t.querySelector('[aria-selected=true]'),s=getComputedStyle(on);
    return {seg:t.classList.contains('mg-seg'),width:r.width,pane:document.querySelector('.lm-detail').getBoundingClientRect().width,height:Math.round(r.height),radius:parseFloat(getComputedStyle(t).borderTopLeftRadius),
      chosen:s.backgroundImage!=='none'||s.backgroundColor!=='rgba(0, 0, 0, 0)',underline:getComputedStyle(on,'::before').content!=='none'&&getComputedStyle(on,'::before').height==='2px',bar:!!t.querySelector('.detail-tab-bar')};})()`);
  assert.equal(tabs.seg, true, '标签是 .mg-seg 分段控件');
  assert.ok(tabs.width < tabs.pane - 48, '分段控件按内容宽度，不铺满整行');
  assert.ok(tabs.height <= 40 && tabs.radius >= tabs.height / 2, `一个胶囊框（高 ${tabs.height}px）`);
  assert.equal(tabs.chosen, true, '选中的一段是暖色玻璃胶囊');
  assert.equal(tabs.underline, false, '没有红下划线');
  assert.equal(tabs.bar, false, '分段控件不再插入隐藏的滑动条并测量标签');
  await until(`!!document.querySelector('.lm-detail [data-dh-sticky]')?.style.getPropertyValue('--dh-bleed-r')`, '紧凑栏按右栏宽度铺开');

  /* 数字在上、小标签在下 */
  const stats = await measure(`((list)=>list.length?list:null)([...document.querySelectorAll('.lm-detail .work-meta .dh-stats dt')].map(dt=>{const dd=dt.nextElementSibling;return {dt:dt.getBoundingClientRect().top,dd:dd.getBoundingClientRect().top,size:[parseFloat(getComputedStyle(dd).fontSize),parseFloat(getComputedStyle(dt).fontSize)],spacing:getComputedStyle(dt).letterSpacing}}))`);
  assert.ok(stats.length >= 2, '有统计数字');
  for (const s of stats) {
    assert.ok(s.dd < s.dt, '数字在小标签上方');
    assert.ok(s.size[0] > s.size[1], '数字比标签大');
    assert.ok(s.spacing === 'normal' || parseFloat(s.spacing) === 0, '标签不加宽字距');
  }

  /* 游戏社：没有真 logo 时不放字母方块；类型题材是朴素文字 */
  await until("!!document.querySelector('.lm-detail .dev-card:not([hidden]) .dev-logo')", '游戏社卡');
  assert.equal(await edge.evaluate("getComputedStyle(document.querySelector('.lm-detail .dev-card .dev-logo')).display"), 'none', '没有真 logo 时不显示字母方块');
  const tag = await measure(`(()=>{const box=document.querySelector('.lm-detail [data-work-tags]')||document.querySelector('.lm-detail .work-meta');const ul=document.createElement('ul');ul.className='detail-work-tags';ul.innerHTML='<li data-work-tag="genres">恋爱</li>';box.append(ul);
    const s=getComputedStyle(ul.firstChild),out={border:s.borderTopWidth,bg:s.backgroundColor,image:s.backgroundImage,radius:s.borderTopLeftRadius};ul.remove();return out;})()`);
  assert.deepEqual(tag, { border: '0px', bg: 'rgba(0, 0, 0, 0)', image: 'none', radius: '0px' }, '类型题材是朴素文字，不是金色胶囊');

  /* 卡片：评价和阅读记录的卡是库的玻璃，不是实色底 */
  const card = await measure(`(()=>{const host=document.querySelector('.lm-detail .detail-main');const d=document.createElement('div');d.className='review-drawer';d.innerHTML='<div class="review-drawer-inner">x</div>';host.append(d);
    const s=getComputedStyle(d.firstChild),a=(s.backgroundColor.match(/[\\d.]+(?=\\))/)||[1])[0],out={image:s.backgroundImage,alpha:s.backgroundColor==='rgba(0, 0, 0, 0)'?0:Number(a),blur:s.backdropFilter};d.remove();return out;})()`);
  assert.match(card.image, /gradient/, '评价卡是半透明渐变');
  assert.ok(card.alpha < .5, `评价卡不是实色底（${card.alpha}）`);
  assert.match(card.blur, /blur/, '评价卡是毛玻璃');

  /* 浅色：正文对比度够 AA */
  /* 颜色过渡在无头页面里不一定跑完，量的是切换后的终态 */
  await edge.evaluate("(()=>{const s=document.createElement('style');s.textContent='*,*::before,*::after{transition:none!important}';document.head.append(s);document.documentElement.dataset.theme='light';return 1})()");
  await sleep(600);
  assert.deepEqual(await edge.evaluate(LOW_CONTRAST), [], '浅色下正文对比度不低于 4.5:1');
  /* 没有横图时标题直接压在浅色纸面上：主标题和「-Mist Manor-」这行副标题都要用浅色的墨色，不能还是暗色那套近白字 */
  const titleInk = await edge.evaluate(`(()=>{const paper=[245,237,226],lum=([r,g,b])=>{const f=v=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4};return .2126*f(r)+.7152*f(g)+.0722*f(b)};
    const ink=e=>{const c=getComputedStyle(e).color,m=c.match(/^rgba?\\(([^)]+)\\)/),n=c.match(/color\\(srgb ([\\d.e-]+) ([\\d.e-]+) ([\\d.e-]+)(?: \\/ ([\\d.]+))?\\)/),p=m?m[1].split(/[ ,/]+/).filter(Boolean).map(Number):[n[1]*255,n[2]*255,n[3]*255,n[4]===undefined?1:Number(n[4])],a=p.length>3?p[3]:1,mix=[0,1,2].map(i=>p[i]*a+paper[i]*(1-a)),x=lum(mix),y=lum(paper);return Math.round((Math.max(x,y)+.05)/(Math.min(x,y)+.05)*100)/100};
    const q=s=>document.querySelector('.lm-detail .dh-grid:not(.dh-wide) .dh-title '+s);return q('.dh-name-sub')?{name:ink(q('.dh-name')),sub:ink(q('.dh-name-sub')),text:q('.dh-name-sub').textContent}:null;})()`);
  assert.equal(titleInk?.text, 'Mist Manor', '标题拆出副标题一行');
  assert.ok(titleInk.name >= 4.5 && titleInk.sub >= 4.5, `浅色无横图时主标题和副标题都看得清（${JSON.stringify(titleInk)}）`);
  await edge.evaluate("document.documentElement.dataset.theme='dark';1");

  /* 有合格横图（VNDB 截图，色情、暴力评级都为 0）的作品：清晰横图铺在顶上，封面仍在标题左边 */
  cg = await edge.evaluate(`(()=>{const c=document.createElement('canvas');c.width=640;c.height=240;const x=c.getContext('2d');x.fillStyle='#3b6fd0';x.fillRect(0,0,640,240);x.fillStyle='#e0a040';x.fillRect(320,0,320,240);return {source:'vndb',mime:'image/png',data:c.toDataURL('image/png').split(',')[1]};})()`);
  await open('game-b');
  await until("!!document.querySelector('.lm-detail .dh-wide .dh-landscape img.dh-cg')", '清晰横图');
  const wide = await measure(`(()=>{const img=document.querySelector('.lm-detail .dh-landscape img'),r=e=>e.getBoundingClientRect(),s=getComputedStyle(img);
    return {filter:s.filter,scale:s.transform,ratio:r(img).width/r(img).height,coverLeftOfTitle:r(document.querySelector('.lm-detail .dh-cover')).right<=r(document.querySelector('.lm-detail .dh-title')).left,
      title:getComputedStyle(document.querySelector('.lm-detail .dh-name')).color};})()`);
  assert.equal(wide.filter, 'none', '横图不模糊');
  assert.equal(wide.scale, 'none', '横图不放大');
  assert.ok(wide.ratio > 2, '横图铺满顶部');
  assert.equal(wide.coverLeftOfTitle, true, '封面并在标题左边');
});

test('详情页横图：只取 VNDB 色情、暴力评级都为 0 的横版截图，存在本机，没有的一周内不再问', async t => {
  const { screenshot, pick } = require('../services/detail-cg.cjs');
  const shot = (url, sexual, violence, dims = [1280, 720]) => ({ url: 'https://t.vndb.org/sf/' + url + '.jpg', sexual, violence, dims });
  assert.equal(pick({ screenshots: [shot('a', 1, 0), shot('b', 0, 0.4), shot('c', 0, 0, [600, 800]), shot('d', 0, 0), shot('e', 0, 0)] }).url, 'https://t.vndb.org/sf/d.jpg', '跳过有评级的和竖版的，取第一张合格的');
  assert.equal(pick({ screenshots: [shot('a', 2, 0), { ...shot('b', 0, 0), url: 'https://example.invalid/b.jpg' }] }), null, '不是 VNDB 图床的不要');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-detail-cg-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
  const asked = [];
  const fetch = async (url, options) => {
    asked.push(url);
    if (url.includes('api.vndb.org')) {
      const id = JSON.parse(options.body).filters[2];
      return { ok: true, json: async () => ({ results: [{ screenshots: id === 'v7771' ? [shot('x', 1, 0), shot('y', 0, 0)] : [shot('z', 2, 2)] }] }) };
    }
    return { ok: true, arrayBuffer: async () => jpeg };
  };
  const first = await screenshot(root, 'v07771', { fetch });
  assert.deepEqual(first, { source: 'vndb', mime: 'image/jpeg', data: jpeg.toString('base64') });
  assert.deepEqual(asked, ['https://api.vndb.org/kana/vn', 'https://t.vndb.org/sf/y.jpg'], '下的是合格的那张');
  assert.deepEqual(await screenshot(root, 'v7771', { fetch }), first, '第二次读本机的');
  assert.equal(asked.length, 2, '没有再联网');
  assert.equal(await screenshot(root, 'v12', { fetch }), null, '没有合格截图');
  assert.equal(await screenshot(root, 'v12', { fetch }), null);
  assert.equal(asked.length, 3, '没有合格截图的一周内不再问');
  assert.equal(await screenshot(root, 'not-an-id', { fetch }), null);
});
