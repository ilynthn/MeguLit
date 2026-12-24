// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-23 没有种子、没人校准过的 Majiro（旧版）游戏：以前正文靠 GDI 字形藏，重复的字藏不掉，位置要靠校准。
   引擎文件的未校准层打开 draw.sourceHide（只有正文）和 draw.engineBody：剧本交给引擎的这一句，每一段照画，但画的是等宽空白，
   字的位置由引擎的字体对象报出来。记录行由 native/megulithook/MajiroBody.h 发出（selftest/majiromessage-off.cpp 断言同样的格式）；
   这里走真实的 HookNative → OverlayPlacement，断言阅读层收到的内容。 */
const test=require('node:test'),assert=require('node:assert/strict');
const Profiles=require('../core/profiles/index.cjs'),ED=require('../core/engine-draw.cjs'),B=require('../core/engine-body.cjs');
const {live,throughBridge}=require('./helpers/engine-body-live.cjs');
const P='ToMe_DRAWRUN engine=majiro ';
const UNSEEDED=Profiles.profileFor({engine:'majiro',exe:'game.exe'});
const feed=(g,...lines)=>{for(const l of lines)B.receive(g.hook,P+l);};
const row=(n,x,y)=>Array.from({length:n},(_,i)=>`${x+i*24},${y},24`).join(';');
const body=(m,at,n,x,y,text)=>`body=${m} at=${at} canvas=1024,768 size=24 color=ffddeeff pen=${row(n,x,y)} text=${text}`;

test('没有种子的 Majiro 游戏：控制文件只要求藏正文并上报位置；选项、名字、历史的开关都不动',()=>{
 assert.match(UNSEEDED.layers,/engine-uncalibrated/);
 assert.equal(ED.krkrControlText(ED.settings(UNSEEDED)).split('\r\n')[0],'#cfg roles=0 embed=0 zh=1 srcHide=1 body=1');
 const {HookNative}=require('../core/hook-native.cjs'),h=Object.create(HookNative.prototype);h.profile=UNSEEDED;h.profileInput={};h.state={};
 assert.equal(h.bridgeProfile().bodyStream,'Majiro');
});

test('有种子的 STARLESS（STARLESS）与原来一字不差',()=>{
 const p=Profiles.profileFor({engine:'majiro',exe:'starless.exe',title:'STARLESS'});
 assert.doesNotMatch(p.layers,/engine-uncalibrated/);
 assert.equal(Profiles.get(p,'draw.engineBody',null),false);
 assert.doesNotMatch(ED.krkrControlText(ED.settings(p)),/ body=| srcHide=/);
});

test('一句分两行画：阅读层画成一句，位置和颜色是引擎的',t=>{
 const g=live(t,UNSEEDED,{client:[1024,768]});
 feed(g,body(1,0,3,100,600,'「春の'),body(1,3,3,100,640,'風。」'));
 const p=g.page();
 assert.equal(p.engineRows,true);
 assert.deepEqual(p.lines.map(l=>l.text),['「春の風。」']);
 assert.deepEqual(p.lines[0].rects.map(r=>r.slice(0,2)),[[100,600],[124,600],[148,600],[100,640],[124,640],[148,640]]);
});

test('全屏文字页：几句同时在页上；剧本清页时整页收走，再画出来的重新报',t=>{
 const g=live(t,UNSEEDED,{client:[1024,768]});
 feed(g,body(1,0,2,100,60,'朝。'),body(2,0,2,100,100,'夜。'));
 assert.deepEqual(g.page().lines.map(l=>[l.text,l.rects[0][1]]),[['朝。',60],['夜。',100]]);
 feed(g,'cleared=2');assert.deepEqual(g.page().lines,[]);
 feed(g,body(2,0,2,100,60,'夜。'));assert.deepEqual(g.page().lines.map(l=>[l.text,l.rects[0][1]]),[['夜。',60]]);
});

test('学习模式关了再开：屏幕上停着的那一页当场接回，不用等下一句',t=>{
 const g=live(t,UNSEEDED,{client:[1024,768]}),page=[body(1,0,2,100,60,'朝。'),body(2,0,2,100,100,'夜。')];
 for(let i=0;i<2;i++){
  feed(g,...page);assert.deepEqual(g.page().lines.map(l=>[l.text,l.rects[0][1]]),[['朝。',60],['夜。',100]]);
  feed(g,'restored=2');assert.ok(!g.sent.at(-1)?.hidden);
 }
 feed(g,...page,'cleared=2');assert.deepEqual(g.page().lines,[]);
});
test('Majiro、BGI 停着的那一页由同一个部件接回；组件进构建',()=>{
 const fs=require('node:fs'),path=require('node:path'),read=f=>fs.readFileSync(path.join(__dirname,'../native/megulithook',f),'utf8');
 for(const f of ['MajiroBody.h','BgiBody.h'])assert.match(read(f),/EngineBody::TakeOff\(/,f);
 assert.match(read('build-x86.cmd'),/EngineBodyStanding\.h/);
});

test('桥转发的记录真的走到阅读层；没在隐藏原文时不画',async t=>{
 const h=live(t,UNSEEDED,{hiding:false});feed(h,body(1,0,2,100,60,'朝。'));assert.deepEqual(h.sent,[]);
 assert.deepEqual(await throughBridge(t,UNSEEDED,[P+body(1,0,2,100,60,'朝。')]),['朝。']);
});

/* 2026-12-24 一部没有种子的 Majiro 游戏云端实测：头几句 Hook 选到的是只画名字的那一路，引擎已经把正文藏了，按引擎记录补交时却因为剧本文件里没有一字不差的一行被丢掉，画面上十秒没有字 */
test('文字流没给出正文：按引擎记录补交的那句一定给阅读层，剧本里对不上也给',async t=>{
 const {ScriptLineSync}=require('../core/script-line-sync.cjs');
 const g=live(t,UNSEEDED,{client:[1024,768]});g.hook.enabled=true;
 g.hook.scriptSync=new ScriptLineSync([{records:['別の場面の台詞です。','もう一つの台詞です。'].map((text,index)=>({text,index,kind:'narration'})),choices:[]}]);
 feed(g,body(1,0,9,100,600,'退屈なのはいやよ？'));
 await new Promise(r=>setTimeout(r,900));
 assert.deepEqual(g.events.map(m=>m.hookSource).filter(Boolean),['退屈なのはいやよ？']);
});

/* 2026-12-24 同一部游戏：一条消息分两行出，文字流在行中间断开，后半截还连着下一条消息；后半截被当成新的一句，译文盖在第一行上 */
test('文字流从一条消息的半截开始：阅读层拿到的是整条消息；整页文字里从头开始的那句不往前连',async t=>{
 const g=live(t,UNSEEDED,{client:[1024,768]});g.hook.enabled=true;const said=()=>g.events.map(m=>m.hookSource).filter(Boolean),wait=()=>new Promise(r=>setTimeout(r,1000));
 feed(g,body(1,0,10,100,600,'仕事場は風にいつもさ'));g.hook.deliverSource('仕事場は風にいつもさ','live');await wait();
 feed(g,body(1,10,6,100,640,'らされている'),body(2,0,7,100,680,'場所にあった。'));g.hook.deliverSource('らされている場所にあった。','live');await wait();
 assert.deepEqual(said(),['仕事場は風にいつもさ','仕事場は風にいつもさらされている場所にあった。']);
 feed(g,body(3,0,3,100,720,'次だ。'));g.hook.deliverSource('次だ。','live');await wait();
 assert.equal(said().length,3);assert.equal(said().at(-1),'次だ。');
});

test('一句话被剧本拆成两条消息、停一下接在下一行：连成一句；短的发信人行、说完的句子、隔开的段落不连',async t=>{
 const said=async(a,b,y=640)=>{const g=live(t,UNSEEDED,{client:[1024,768]});g.hook.enabled=true;
  feed(g,body(1,0,[...a].length,100,600,a));g.hook.deliverSource(a,'live');await new Promise(r=>setTimeout(r,1000));
  feed(g,body(2,0,[...b].length,100,y,b));g.hook.deliverSource(b,'live');await new Promise(r=>setTimeout(r,1000));return g.events.map(m=>m.hookSource).filter(Boolean);};
 const a='心臓の音、タイヤが鳴らす甲高い',b='音。俺は走る。';
 assert.deepEqual(await said(a,b),[a,a+b]);
 assert.deepEqual(await said('名無しの生徒',b),['名無しの生徒',b]);
 assert.deepEqual(await said('心臓の音が高く鳴り続ける。',b),['心臓の音が高く鳴り続ける。',b]);
 assert.deepEqual(await said(a,b,720),[a,b]);
 assert.deepEqual(await said(a,'「誰だ。」'),[a,'「誰だ。」']);
});

/* 2026-12-24 旧版 Majiro 云端实测：回想刚打开时它的整页文字被读成一句，退回正文时引擎把当前句重新放上页面，画面判断还没说回想已收起，这句被当成旧句丢掉 */
test('从回想退回正文：引擎重新放上页面的当前句马上接回；回想自己的旧句照样不读',async t=>{
 const g=live(t,UNSEEDED,{client:[1024,768]});g.hook.enabled=true;const said=()=>g.events.map(m=>m.hookSource).filter(Boolean),wait=ms=>new Promise(r=>setTimeout(r,ms));
 const read=text=>g.hook.source({text,origin:'live'},'Majiro'),old='昔の夢を見ていた気がする。',now='波の音はもう聞こえない。';
 feed(g,body(1,0,13,100,600,old));read(old);await wait(1000);
 feed(g,'cleared=1',body(2,0,12,100,600,now));read(now);await wait(1000);
 feed(g,'cleared=2');read(now+'次の頁の文字です。');await wait(2200);
 g.hook.pageOver=true;const n0=said().length;read(old);await wait(600);
 assert.equal(said().length,n0);
 feed(g,body(9,0,12,100,600,now));read(now);await wait(1000);
 assert.equal(said().length,n0+1);assert.equal(said().at(-1),now);
});

/* 2026-12-24 同一部游戏：一句占三行，没有哪一行够整句的一半，「没有层看到游戏画这句」把它扣下，只补交了最后半截，屏幕上少一行、译文只译半句 */
test('一句占三行：整句马上给阅读层；文字流没来时补交的也是整句',async t=>{
 const rows=['事故どころじゃ済まない話。乗っていた車は、','おそらく原型をとどめていないほどの勢いで','突っ込んだはずだ。'],all=rows.join('');
 for(const stream of [true,false]){
  const g=live(t,UNSEEDED,{client:[1024,768]}),h=g.hook;h.enabled=true;h.state.hookThreads=[{selected:true,embeddable:false}];
  const read=text=>h.deliverSource(text,'live','',0,{type:'hookSource',glyphWatch:true}),wait=()=>new Promise(r=>setTimeout(r,1300));
  feed(g,body(1,0,[...rows[0]].length,100,600,rows[0]));read(rows[0]);await wait();
  feed(g,body(2,0,[...rows[1]].length,100,640,rows[1]),body(3,0,[...rows[2]].length,100,680,rows[2]));if(stream)read(rows[1]+rows[2]);await wait();
  assert.deepEqual(g.events.map(m=>m.hookSource).filter(Boolean),[rows[0],all]);
 }
});

/* 2026-12-24 旧版 Majiro 云端实测：12 句里 9 次，下半句接上来的那一刻整句清空 60–280 毫秒再从头打。引擎的记录里字一直在，是接好的整句被当成了新的一句。
   位置和字宽照那次实测的引擎记录（比例字体，每个字宽窄不一）；下面的页面是真实的阅读层，无头 Edge */
const W=[18,29,26,36,29,31,31,26,36,32,36,36,36,33,29,36,31,33,29,33,36,29,31,24,33,29,34,35,26,31,33,31,24,32,34,36,28,31,32,29];
const uneven=(m,at,x,y,text,w=W)=>{let left=x;return `body=${m} at=${at} canvas=1920,1080 size=30 color=ffffffff pen=${[...text].map((_,i)=>{const p=`${left},${y},${w[i]}`;left+=w[i];return p;}).join(';')} text=${text}`;};
async function stage(t,steps){
 let chromium;try{({chromium}=require('./helpers/playwright.cjs'));}catch{t.skip('playwright-core unavailable');return null;}
 const fs=require('node:fs'),path=require('node:path'),root=path.join(__dirname,'..'),g=live(t,UNSEEDED,{client:[1920,1080]}),sent=[];g.hook.enabled=true;
 for(const s of steps){const n=[g.events.length,g.sent.length];feed(g,...s.lines);if(s.read)g.hook.deliverSource(s.read,'live');await new Promise(r=>setTimeout(r,1000));
  sent.push([...g.sent.slice(n[1]).filter(m=>/^textPlace/.test(m.type)),...g.events.slice(n[0]).filter(m=>m.hookSource)]);}
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});
 try{
  const page=await browser.newPage({viewport:{width:1920,height:1080}});
  await page.route('http://reader.test/**',route=>{const asset=path.join(root,'web',new URL(route.request().url()).pathname);return fs.existsSync(asset)?route.fulfill({path:asset}):route.fulfill({status:404});});
  await page.addInitScript(()=>{let handler;window.__TAURI_INTERNALS__={transformCallback(fn){handler=fn;return 1;},async invoke(cmd,args){if(args?.event==='reader-event'){const l=handler;window.readerEvent=m=>l({payload:m});}
   switch(args?.request?.action){case 'home':return {preferences:{language:'zh',themeMode:'dark'},games:[]};case 'reader_bootstrap':return {engines:[],native:{}};case 'reader_message':return {replies:[]};default:return {};}}};});
  await require('./helpers/edge-page-ready.cjs').openAppPage(page,'reader','http://reader.test/reader/index.html');
  return await page.evaluate(async({profile,sent})=>{const b=window.__megulitChinese,send=window.readerEvent,wait=ms=>new Promise(r=>setTimeout(r,ms));
   window.__megulitMode.set('translation');send({bound:true});send({gameProfile:profile});
   b.galLayout({clientX:0,clientY:0,clientWidth:1920,clientHeight:1080,readerX:180,readerY:840,readerWidth:1560,readerHeight:206});
   b.galStatus?.({bound:true,interfaceMode:'translation',dialogVisible:true,hookActive:true});
   b.applyGalPreferences({typewriter:true,typewriterSpeed:60},{persist:false});b.textPlaceMode({on:true,game:'1'});
   const look=()=>[...document.querySelectorAll('.sentence-window .sentence-text:not(.megulit-old-line) .char-token')].filter(e=>e.textContent.trim()&&e.getBoundingClientRect().width&&e.checkVisibility({opacityProperty:true,visibilityProperty:true}));
   const out=[];let least=Infinity,sizes=new Set(),run=true;
   const frame=()=>{const now=look();least=Math.min(least,now.length);for(const e of now)sizes.add(parseFloat(getComputedStyle(e).fontSize));if(run)requestAnimationFrame(frame);};
   for(const s of sent){const all=[...(s.filter(m=>m.hookSource).at(-1)?.hookSource||'')].length;if(out.length){least=look().length;if(out.length===1)frame();}
    for(const m of s)send(m);for(let n=0;n<300&&look().length<all;n++)await wait(20);await wait(300);out.push({all,shown:look().length,least,text:look().map(e=>e.textContent).join('')});}
   run=false;return {out,sizes:[...sizes]};
  },{profile:UNSEEDED,sent});
 }finally{await browser.close();}
}
test('下半句停一下接上来：已经出来的字一帧都不空，只接着打后面的；字号整句不变',{timeout:90000},async t=>{
 const a='心臓の音、タイヤが鳴らす甲高い',b='音。俺は走る。';
 const r=await stage(t,[{lines:[uneven(1,0,312,908,a)],read:a},{lines:[uneven(2,0,330,955,b)],read:b}]);if(!r)return;
 assert.deepEqual(r.out.map(o=>o.text),[a,a+b],JSON.stringify(r));
 assert.equal(r.out[1].least,[...a].length,'字数不许往回掉 '+JSON.stringify(r));
});
test('比例字体：同一句后面又来两个字，前面的字不变大小',{timeout:90000},async t=>{
 const a='「もう笑っちゃうほど胴体がガラ空きだったからよ、そこにズドンだよ。まあ殺しちまっ',b='たら';
 const rest='報酬が減っちまうし、咄嗟に急所を外したけどよ」',R=[36,36,36,36,29,31,32,26,28,24,36,36,34,36,36,31,36,28,33,34,32,31,18];
 const r=await stage(t,[{lines:[uneven(1,0,312,908,a)],read:a},{lines:[uneven(1,40,330,955,b,[33,29])],read:b},{lines:[uneven(2,0,330,1002,rest,R)],read:rest}]);if(!r)return;
 assert.equal(r.out[2].text,a+b+rest,JSON.stringify(r));assert.equal(r.sizes.length,1,JSON.stringify(r));
});
test('接着来的一句恰好以上一句开头，但不是同一行：照旧当新的一句',async t=>{
 const g=live(t,UNSEEDED,{client:[1024,768]});g.hook.enabled=true;const wait=()=>new Promise(r=>setTimeout(r,1000)),cont=()=>g.events.filter(m=>m.hookSource).map(m=>[m.hookSource,Number(m.hookSourceContinues)>0]);
 feed(g,body(1,0,3,100,600,'走る。'));g.hook.deliverSource('走る。','live');await wait();
 feed(g,body(2,0,7,100,640,'走る。まだだ。'));g.hook.deliverSource('走る。まだだ。','live');await wait();
 assert.deepEqual(cont(),[['走る。',false],['走る。まだだ。',false]]);
});
