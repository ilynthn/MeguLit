// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-03 (owner, ひぐらしのなく頃に奉 綿流し編, Chinese-patched Unity build, test pack combined-1201b). With the game's own text box
   reported (hookTextPos unity_tmp_adv_v1) the reader put the Japanese and its translation into a band as high as that box and made
   both smaller until they fitted. reader-host.log of that session, Japanese font px per line: 34 (「……あれ。」), 34, 22.4 (51 characters,
   two rows), 34, 24.3, 28.8 (「電話？！」), 28.8, 22.4. At 22 px the default MS Gothic is drawn from its bitmap strikes, which the owner saw
   as another, monospaced font. In the same session 「校准当前句」 answered 「正在跟随本作品的引擎坐标」 and measured nothing.
   The real reader page runs in headless Edge with a stub transport; the lines are the ones of that log. Skipped without Edge. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http');
const {openAppPage}=require('./helpers/edge-page-ready.cjs');
const {startEdge}=require('./library-views-perf.cjs');
const WEB=path.join(__dirname,'..','web'),sleep=ms=>new Promise(r=>setTimeout(r,ms));
const hasEdge=[process.env.MEGULIT_EDGE,'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe','C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].some(p=>p&&fs.existsSync(p));
const STUB=`<script>window.__sent=[];window.__TAURI_INTERNALS__={transformCallback:()=>1,invoke:async(cmd,args)=>{const r=args&&args.request||{};
 if(cmd==='service'){if(r.action==='home')return {preferences:{language:'zh',themeMode:'dark'},games:[]};if(r.action==='ui_state')return {};
  if(r.action==='reader_bootstrap')return {engines:[],native:{}};if(r.action==='reader_message'){window.__sent.push(r.message);return {replies:[]};}return {};}return null;}};</script>`;
const TYPES={'.js':'text/javascript','.css':'text/css','.html':'text/html; charset=utf-8','.svg':'image/svg+xml','.woff2':'font/woff2','.json':'application/json'};
function serve(){const server=http.createServer((req,res)=>{const rel=decodeURIComponent(new URL(req.url,'http://x').pathname),file=path.join(WEB,rel);
 if(!file.startsWith(WEB)||!fs.existsSync(file)||!fs.statSync(file).isFile()){if(/^\/reader\/modules\/[a-z0-9-]+\.js$/.test(rel)){res.writeHead(200,{'content-type':'text/javascript'});return res.end('');}res.writeHead(404);return res.end();}
 let data=fs.readFileSync(file);if(rel==='/reader/index.html')data=Buffer.from(String(data).replace('<head>','<head>'+STUB));
 res.writeHead(200,{'content-type':TYPES[path.extname(file)]||'application/octet-stream'});res.end(data);});
 return new Promise(r=>server.listen(0,'127.0.0.1',()=>r(server)));}
const nextFrame=cdp=>cdp.evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
/* the game client is 1280 x 720 at (320,180) on a 1920 x 1080 surface; its ADV text box as the Mono plugin reports it */
const CLIENT={left:320,top:180,right:1600,bottom:900};
const BOX=`{type:'hookTextPos',engine:'unity_tmp_adv_v1',line:1,x0:230,y0:552,x1:1049,y1:705,size:26,sw:1280,sh:720}`;
async function reader(t,name,size={}){
 const temp=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),name)),server=await serve(),cdp=await startEdge(path.join(temp,'edge'));
 t.after(async()=>{await cdp?.stop();server?.close();await sleep(400);try{fs.rmSync(temp,{recursive:true,force:true});}catch{}});
 await cdp.send('Emulation.setDeviceMetricsOverride',{width:1920,height:1080,deviceScaleFactor:1,mobile:false});
 await openAppPage(cdp,'reader',`http://127.0.0.1:${server.address().port}/reader/index.html`);
 const settings=require('../core/profiles/index.cjs').profileFor({engine:'unity',exe:'HigurashiEp02.exe'});
 await cdp.evaluate(`(()=>{const b=__megulitChinese;__megulitMode.set('translation');
  window.MeguLitProfile={get:(key,def)=>key.split('.').reduce((o,k)=>o?.[k],${JSON.stringify(settings)})??def};
  b.galStatus({bound:true,interfaceMode:'translation'});
  b.galLayout({clientX:320,clientY:180,clientWidth:1280,clientHeight:720,readerX:420,readerY:727,readerWidth:1080,readerHeight:164,surfaceWidth:1920,surfaceHeight:1080});
  b.restoreGalSettings({display:'bilingual',translationInline:false,furigana:true,japaneseSize:34,translationSize:30,lineHeight:0});
  b.applyGalPreferences({...${JSON.stringify(size)},translationAutoShrink:true,translationAutoPlace:true},{preview:true});
  b.textPlaceMode({on:true,game:'watanagashi'});b.textPosition(${BOX});})()`);
 return cdp;
}
const show=(text,translation)=>`(()=>{for(const old of document.querySelectorAll('.sentence-window.megulit-hook-reader'))old.remove();
 const text=${JSON.stringify(text)},win=document.createElement('div');win.className='sentence-window megulit-hook-reader';
 win.innerHTML='<div class="sentence-text">'+[...text].map((c,i)=>'<span class="char-token" data-index="'+i+'">'+c+'</span>').join('')+'</div><div class="megulit-cn-row"><span class="megulit-cn-output" data-state="${translation ? 'ready' : 'pending'}">'+${JSON.stringify(translation)}+'</span></div>';
 document.body.append(win);__megulitChinese.textPlaceFirstPaint?.(win,win.querySelector('.sentence-text'));})()`;
const READ=`(()=>{const win=document.querySelector('.sentence-window.megulit-hook-reader'),toks=[...win.querySelectorAll('.char-token')],cn=win.querySelector('.megulit-cn-output');
 const cs=getComputedStyle(toks[0]),rows=new Set(toks.map(n=>Math.round(n.getBoundingClientRect().top))).size,first=toks[0].getBoundingClientRect(),last=toks.at(-1).getBoundingClientRect(),c=cn.getBoundingClientRect();
 return {band:win.classList.contains('megulit-dialogue-band'),size:parseFloat(cs.fontSize),family:cs.fontFamily,color:cs.color,rows,left:first.left,top:first.top,right:Math.max(...toks.map(n=>n.getBoundingClientRect().right)),jpBottom:last.bottom,
  fit:window.__megulitChinese.gameFit.state(),display:getComputedStyle(cn).display,height:getComputedStyle(cn).maxHeight,scroll:cn.scrollHeight-cn.clientHeight,cnSize:parseFloat(getComputedStyle(cn).fontSize),cnTop:c.top,cnBottom:c.bottom,cnRight:c.right,
  seen:(()=>{const x=(last.left+last.right)/2,y=(last.top+last.bottom)/2,hit=document.elementFromPoint(x,y);return !!hit&&win.contains(hit);})()};})()`;
/* the bundled Noto Sans JP is a web font: on a runner without it installed the first line is measured in the fallback face, whose
   line box sits 2 px lower (CI, 2026-12-03). Wait until the faces the page declares are loaded before measuring. */
const settle=async cdp=>{await cdp.evaluate(`Promise.all([...document.fonts].map(f=>f.load().catch(()=>{}))).then(()=>document.fonts.ready)`);await cdp.evaluate(`Promise.all(document.getAnimations().filter(a=>a.effect?.getComputedTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{})))`);await nextFrame(cdp);await nextFrame(cdp);};

const LINES=[
 ['……あれ。','……奇怪。'],
 ['…今日は日曜日じゃなかったっけ…？','…今天不是星期天吗…？'],
 ['土曜の晩はたっぷり夜更かしをして、日曜はたっぷり午前中を寝過ごすのが俺の基本スタイルじゃなかったっけ？','星期六晚上悠闲地熬了整晚，星期日午前悠闲睡觉度过，不就是我的基本生活？'],
 ['…何だってこんな健全な時間に起きちゃったんだ。','…为什么我会在这种健康时间起来啊。'],
 ['電話？！','电话？！'],
 ['お袋が起きてきた俺に気付き、電話の相手に、「起きてきました。代わりますね。」と告げる。','老妈注意到起来了的我，对电话那头的人说：「他起来了。我让他来接。」'],
];

test('Unity TMP box: the Japanese keeps one size and one font from short to two-row sentences and wraps instead of shrinking',{skip:!hasEdge&&'Edge not installed',timeout:120000},async t=>{
 const cdp=await reader(t,'megulit-tmp-box-size-');
 const seen=[];
 for(const [text,translation] of LINES){await cdp.evaluate(show(text,translation));await settle(cdp);seen.push({text,...await cdp.evaluate(READ)});}
 t.diagnostic(JSON.stringify(seen.map(s=>[s.text.length,s.size,s.rows,s.cnSize])));
 const short=seen[0];
 assert.equal(short.band,true,'the line is placed on the game text box');
 assert.equal(short.rows,1);
 for(const s of seen)assert.equal(s.size,short.size,'the Japanese font size does not change from line to line: '+JSON.stringify(seen.map(x=>x.size)));
 assert.equal(short.size,26,'the em the game reports for its own text, not the 34 px default');
 assert.ok(Math.abs(short.left-(CLIENT.left+230))<8&&short.top>=CLIENT.top+552&&short.top<CLIENT.top+552+34,'the first glyph is on the first row of the box, as before the fix: '+JSON.stringify([short.left,short.top]));
 for(const s of seen){
  assert.equal(s.size,short.size,'Japanese font size of 「'+s.text.slice(0,12)+'」: '+JSON.stringify(seen.map(x=>x.size)));
  assert.equal(s.family,short.family,'Japanese font family');
  assert.ok(Math.abs(s.left-short.left)<1&&Math.abs(s.top-short.top)<1,'the first glyph stays on the box\'s first row: '+JSON.stringify([s.left,s.top,short.left,short.top]));
  assert.ok(s.right<=CLIENT.left+1049+1,'the Japanese wraps at the box\'s right edge: '+s.right);
  assert.equal(s.seen,true,'the last Japanese character is drawn, not clipped away');
  if(s.rows===1)assert.ok(s.cnTop>=s.jpBottom-1,'room below '+JSON.stringify(s));
  else assert.ok(s.cnBottom<=s.top,'two rows leave less than one translation row below '+JSON.stringify(s));
  assert.ok(s.jpBottom<=CLIENT.bottom&&s.cnTop>=CLIENT.top&&s.cnBottom>s.cnTop&&s.cnBottom<=CLIENT.bottom-26*1.5+1&&s.cnRight<=CLIENT.right,'clear of buttons in the game client: '+JSON.stringify(s));
 }
 const long=seen.filter(s=>s.text.length>40);
 assert.equal(long.length,2);
 for(const s of long)assert.equal(s.rows,2,'a long sentence wraps to a second row: '+s.rows);
 // Both a short line below and the long line placed above fit at the full size.
 for(const s of seen)assert.equal(s.cnSize,30,'translation size of 「'+s.text.slice(0,12)+'」: '+JSON.stringify(seen.map(x=>x.cnSize)));
});

test('Unity TMP box: a size the user set by hand is kept for every line, the short ones as before the fix',{skip:!hasEdge&&'Edge not installed',timeout:120000},async t=>{
 const cdp=await reader(t,'megulit-tmp-box-user-',{sizeSource:'user'});
 const seen=[];
 for(const [text,translation] of LINES){await cdp.evaluate(show(text,translation));await settle(cdp);seen.push({text,...await cdp.evaluate(READ)});}
 t.diagnostic(JSON.stringify(seen.map(s=>[s.text.length,s.size,s.rows,s.cnSize,Math.round(s.top)])));
 for(const s of seen){
  assert.equal(s.size,34,'Japanese font size of 「'+s.text.slice(0,12)+'」: '+JSON.stringify(seen.map(x=>x.size)));
  assert.equal(s.family,seen[0].family);assert.equal(s.seen,true,'the last Japanese character is drawn');
  assert.ok(s.jpBottom<=CLIENT.bottom&&s.top>=CLIENT.top,'the Japanese stays inside the game client: '+JSON.stringify(s));
 }
});

test('Unity TMP box: with 自动同步游戏原文样式 off the Japanese keeps the size in the settings',{skip:!hasEdge&&'Edge not installed',timeout:120000},async t=>{
 const cdp=await reader(t,'megulit-tmp-box-nosync-',{autoGameStyle:false});
 const seen=[];
 for(const [text,translation] of LINES.slice(0,3)){await cdp.evaluate(show(text,translation));await settle(cdp);seen.push({text,...await cdp.evaluate(READ)});}
 for(const s of seen)assert.equal(s.size,34,'Japanese font size with the sync off: '+JSON.stringify(seen.map(x=>x.size)));
});

test('Unity TMP box: only a translation that would cross the game\'s bottom edge is made smaller, and the next line is full size again',{skip:!hasEdge&&'Edge not installed',timeout:120000},async t=>{
 // Raise the box by 5 % of the client height to leave one whole scrollable row below two Japanese rows.
 const cdp=await reader(t,'megulit-tmp-box-fit-',{anchorDY:-5});
 await cdp.evaluate(show(LINES[2][0],''));await settle(cdp);
 const pending=await cdp.evaluate(READ);
 await cdp.evaluate(`(()=>{const cn=document.querySelector('.megulit-dialogue-band .megulit-cn-output');
  cn.dataset.state='ready';cn.textContent=${JSON.stringify(LINES[2][1].repeat(4))};})()`);await settle(cdp);
 const crowded=await cdp.evaluate(READ);
 const position=s=>[s.left,s.top].map(Math.round);
 t.diagnostic(JSON.stringify({pending:position(pending),ready:position(crowded),size:crowded.size,cnSize:crowded.cnSize}));
 assert.deepEqual(position(crowded),position(pending),'a late translation keeps the first Japanese glyph at its original position');
 assert.equal(crowded.size,26,'the Japanese is not what gives way');assert.equal(crowded.seen,true);
 assert.ok(crowded.cnSize<30&&crowded.cnSize>=30*.6-.01,'the translation is made smaller, not below 60 %: '+crowded.cnSize);
 assert.ok(crowded.cnTop>=crowded.jpBottom-1&&crowded.cnBottom<=CLIENT.bottom-26*1.5+1,'the translation fits under the original '+JSON.stringify(crowded));
 assert.ok(crowded.scroll>0&&Math.abs(crowded.cnBottom-crowded.cnTop-18*1.65)<.1,'one complete scrollable row '+JSON.stringify(crowded));
 await cdp.evaluate(show(...LINES[0]));await settle(cdp);
 const next=await cdp.evaluate(READ);
 assert.equal(next.size,26);assert.equal(next.cnSize,30,'the next line starts at the set size');
});

test('Unity TMP box: 校准当前句 follows the box and still measures the current line; 仅校准位置 only follows',{skip:!hasEdge&&'Edge not installed',timeout:120000},async t=>{
 const cdp=await reader(t,'megulit-tmp-box-calibrate-');
 const text=LINES[1][0];
 await cdp.evaluate(`__megulitChinese.gameStyleStatus({gameStyleState:'profile',gameStyleKey:'${'a'.repeat(64)}',gameStyleIdentity:'1|1',gameStyleEffectivePrefs:{x:20,y:76,width:60,japaneseSize:34,translationSize:30}})`);
 await cdp.evaluate(`__megulitChinese.galStatus({hookActive:true,processAttached:true,hookSource:${JSON.stringify(text)},hookSequence:1})`);await sleep(400);
 await cdp.evaluate(`__megulitChinese.textPosition(${BOX})`);await settle(cdp);
 const before=await cdp.evaluate(READ);
 assert.equal(before.band,true);
 const r=await cdp.evaluate(`(async()=>{const w=ms=>new Promise(r=>setTimeout(r,ms)),b=__megulitChinese,out={};
  b.toggleGalMenu();await w(400);const d=document.querySelector('.megulit-cn-dialog[open]');d.querySelector('[data-menu-key=calibrate]').click();await w(300);
  const requests=[],transport=window.__megulitTranslateRequest;window.__megulitTranslateRequest=raw=>{requests.push(JSON.parse(raw));return transport(raw);};
  const notice=()=>d.querySelector('[data-game-style-state]').textContent,syncs=()=>requests.filter(m=>m.type==='gameStyleSync');
  const buttons=[...d.querySelectorAll('button')],position=buttons.find(n=>n.textContent.trim()==='仅校准位置');
  position.click();await w(100);out.position={requests:syncs().length,notice:notice()};
  d.querySelector('[data-game-style-sync]').click();await w(100);
  const start=syncs()[0];out.sync={requests:syncs().length,part:start?.part,notice:notice()};
  if(start){b.gameStyleStatus({gameStyleState:'measured',gameStyleKey:start.key,gameStyleOwner:start.owner,gameStylePurpose:start.part,
   gameStyle:{width:1280,height:720,inkLeft:232,inkTop:548,style:{x:18,y:76,width:64,japaneseSize:26,japaneseSpacing:0,textColor:'#ffe0a0'}}});await w(300);}
  out.after=notice();out.color=getComputedStyle(document.querySelector('.sentence-window.megulit-hook-reader .char-token')).color;window.__megulitTranslateRequest=transport;d.close?.();await w(200);return out;})()`);
 t.diagnostic(JSON.stringify(r));
 assert.equal(r.position.requests,0,'the position comes from the box: nothing to measure');
 assert.match(r.position.notice,/正在跟随本作品的引擎坐标/);
 assert.equal(r.sync.requests,1,'校准当前句 asks for a measurement of the current line: '+JSON.stringify(r.sync));
 assert.equal(r.sync.part,'text','the box keeps supplying the place');
 assert.doesNotMatch(r.sync.notice,/正在跟随本作品的引擎坐标/,'the panel shows the measurement, not the standing follow note');
 assert.match(r.after,/测量结果已预览/);
 await settle(cdp);
 const after=await cdp.evaluate(READ);
 assert.equal(after.band,true,'the line stays on the game text box');
 assert.equal(before.color,'rgb(255, 250, 242)');assert.equal(r.color,'rgb(255, 224, 160)','the colour measured on the game text is previewed on the line');
 assert.equal(after.size,before.size,'the size keeps following the em the box reports');
 assert.ok(Math.abs(after.left-before.left)<1,'the first glyph stays on the box column');
});
