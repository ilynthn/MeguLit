'use strict';
const {openAppPage} = require('./helpers/edge-page-ready.cjs');
/* #1104 (sugar, 2026-11-24, ファタモルガーナの館 with 中文紧随日文 on: 「鬼畜文字框会把文本一齐靠左挤在一起」). Reproduced live on
   2026-11-26 (isolated install, fata_jp.exe, new game): the line 「目の前にある事実を\n受け入れている」 kept its two rows with the option
   off and ran into one row with it on, because the inline rule set the Japanese to white-space:normal (the "\n" token collapsed to a
   space) and hid every <br> in it (the game's own row breaks). Only the translation follows on: the Japanese keeps its rows and the
   Chinese starts right after the last one. The real reader page runs in headless Edge with a stub Tauri transport. Skipped without Edge. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http');
const {startEdge}=require('./library-views-perf.cjs');
const ROOT=path.join(__dirname,'..'),WEB=path.join(ROOT,'web'),sleep=ms=>new Promise(r=>setTimeout(r,ms));
const nextFrame=cdp=>cdp.evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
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

const ROWS=`(()=>{const w=document.querySelector('.sentence-window.megulit-hook-reader'),s=w.querySelector('.sentence-text');
 const toks=[...s.querySelectorAll('.char-token')].filter(t=>t.textContent.trim()),rect=t=>t.getBoundingClientRect();
 const rows=[];for(const t of toks){const r=rect(t);const row=rows.find(x=>Math.abs(x.top-r.top)<r.height/2);if(row)row.n++;else rows.push({top:r.top,n:1});}
 const last=rect(toks.at(-1)),cn=w.querySelector('.megulit-cn-output').getClientRects()[0];
 return {inline:document.body.classList.contains('megulit-inline-translation'),rows:rows.map(r=>r.n),cnOnLastRow:!!cn&&cn.top<last.bottom&&cn.bottom>last.top,cnAfter:!!cn&&cn.left>=last.right-1};})()`;

async function reader(t,temp){
 const server=await serve(),cdp=await startEdge(path.join(temp,'edge'));
 t.after(async()=>{await cdp?.stop();server?.close();await sleep(400);try{fs.rmSync(temp,{recursive:true,force:true});}catch{}});
 await cdp.send('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
 const url=`http://127.0.0.1:${server.address().port}/reader/index.html`;
 await openAppPage(cdp, 'reader', url);
 await cdp.evaluate(`(()=>{const b=__megulitChinese;__megulitMode.set('translation');
  b.galStatus({bound:true,interfaceMode:'translation'});
  b.galLayout({clientX:80,clientY:80,clientWidth:800,clientHeight:600,readerX:120,readerY:500,readerWidth:700,readerHeight:140,surfaceWidth:1280,surfaceHeight:800});})()`);
 return cdp;
}
const line=(text,translation)=>`(()=>{const text=${JSON.stringify(text)},win=document.createElement('div');win.className='sentence-window megulit-hook-reader';
 win.innerHTML='<div class="sentence-text">'+[...text].map((c,i)=>'<span class="char-token" data-index="'+i+'">'+c+'</span>').join('')+'</div><div class="megulit-cn-row"><span class="megulit-cn-output" data-state="ready">'+${JSON.stringify(translation)}+'</span></div>';
 document.body.append(win);})()`;

test('#1104: with 中文紧随日文 a line keeps its own newline; the Chinese follows its last row',{skip:!hasEdge&&'Edge not installed',timeout:60000},async t=>{
 const cdp=await reader(t,fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-1104a-')));
 await cdp.evaluate(`__megulitChinese.restoreGalSettings({display:'bilingual',translationInline:false,translationBlur:false,furigana:false})`);
 await cdp.evaluate(line('目の前にある事実を\n受け入れている','接受了眼前的事实'));await nextFrame(cdp);
 const off=await cdp.evaluate(ROWS);assert.deepEqual(off.rows,[9,7],JSON.stringify(off));assert.equal(off.cnOnLastRow,false,JSON.stringify(off));
 await cdp.evaluate(`__megulitChinese.restoreGalSettings({display:'bilingual',translationInline:true,translationBlur:false,furigana:false})`);await nextFrame(cdp);
 const on=await cdp.evaluate(ROWS);
 assert.equal(on.inline,true);
 assert.deepEqual(on.rows,[9,7],'the Japanese keeps its two rows: '+JSON.stringify(on));
 assert.equal(on.cnOnLastRow,true,'the Chinese follows the last Japanese row: '+JSON.stringify(on));assert.equal(on.cnAfter,true,JSON.stringify(on));
});

test('#1104: the live case, the dialogue band of an anchored line, keeps the newline with 中文紧随日文',{skip:!hasEdge&&'Edge not installed',timeout:60000},async t=>{
 const cdp=await reader(t,fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-1104b-')));
 await cdp.evaluate(`__megulitChinese.restoreGalSettings({display:'bilingual',translationInline:true,translationBlur:false,furigana:false})`);
 await cdp.evaluate(line('館は数多の運命を飲み込み\n存在し続けている','这座宅邸吞噬着无数命运，继续存在'));
 /* the classes the live window had (fata_jp.exe, 2026-11-26): the fallback band of an anchored line */
 await cdp.evaluate(`document.querySelector('.sentence-window.megulit-hook-reader').classList.add('megulit-dialogue-band','megulit-anchor-window','megulit-cn-active')`);await nextFrame(cdp);
 const on=await cdp.evaluate(ROWS);
 assert.equal(on.inline,true);
 assert.deepEqual(on.rows,[12,8],'the Japanese keeps its two rows: '+JSON.stringify(on));
 assert.equal(on.cnOnLastRow,true,JSON.stringify(on));
});

test('Watanagashi places the Japanese and translation inside the window with a desktop-sized reader', {skip:!hasEdge&&'Edge not installed',timeout:60000},async t=>{
 const cdp=await reader(t,fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-wata-dialogue-')));
 const settings=require('../core/profiles/index.cjs').profileFor({engine:'unity',exe:'HigurashiEp02.exe'});
 await cdp.send('Emulation.setDeviceMetricsOverride',{width:1920,height:1080,deviceScaleFactor:1,mobile:false});
 await cdp.evaluate(`window.MeguLitProfile={get:(key,def)=>key.split('.').reduce((o,k)=>o?.[k],${JSON.stringify(settings)})??def};
  __megulitChinese.galLayout({clientX:320,clientY:180,clientWidth:1280,clientHeight:720,readerX:420,readerY:727,readerWidth:1080,readerHeight:164,surfaceWidth:1920,surfaceHeight:1080});
  __megulitChinese.restoreGalSettings({display:'bilingual',translationInline:false,furigana:true});
  __megulitChinese.textPlaceMode({on:true,game:'watanagashi'});
  __megulitChinese.textPosition({type:'hookTextPos',engine:'unity_tmp_adv_v1',line:1,x0:232,y0:39,x1:1048,y1:520,size:26,sw:1280,sh:720})`);
 await cdp.evaluate(line('先生といっしょに歩いた。'.repeat(5),'我和老师走过了这段路。'.repeat(6)));
 await cdp.evaluate(`(()=>{const win=document.querySelector('.megulit-hook-reader');
  __megulitChinese.textPlaceFirstPaint?.(win,win.querySelector('.sentence-text'));})()`);
 await cdp.evaluate(`(async()=>{
  const root=document.documentElement;
  const settled='.megulit-ui-translation:not(.megulit-mode-cover,.megulit-mode-in-translation)';
  if(!root.matches(settled))await new Promise(resolve=>{
   const observer=new MutationObserver(()=>{
    if(!root.matches(settled))return;
    observer.disconnect();resolve();
   });
   observer.observe(root,{attributes:true,attributeFilter:['class']});
  });
  const win=document.querySelector('.megulit-hook-reader');
  await Promise.all(win.getAnimations().filter(a=>a instanceof CSSTransition).map(a=>a.finished));
 })()`);
 await cdp.evaluate('document.fonts.ready.then(()=>true)');
 await nextFrame(cdp);
 const boxes=await cdp.evaluate(`['.char-token','.megulit-cn-output'].map(sel=>{
  const {x,y,right,bottom,width,height}=document.querySelector('.megulit-hook-reader '+sel).getBoundingClientRect();
  return {x,y,right,bottom,width,height};})`);
 t.diagnostic(JSON.stringify(boxes));
 for(const r of boxes){
  assert.ok(r.width>0&&r.height>0&&r.x>=320&&r.right<=1600&&r.y>=180&&r.bottom<=900,JSON.stringify(boxes));
 }
 // (232,68) is the game's visible ink. A 26 px TMP glyph's font box includes space above it.
 const ink=await cdp.evaluate(`(()=>{const glyph=document.querySelector('.megulit-hook-reader .char-token');
  const range=document.createRange();range.selectNodeContents(glyph);
  const box=range.getBoundingClientRect(),style=getComputedStyle(glyph),ctx=document.createElement('canvas').getContext('2d');
  ctx.font=style.fontWeight+' '+style.fontSize+' '+style.fontFamily;
  const m=ctx.measureText(glyph.textContent);
  return {x:box.left-m.actualBoundingBoxLeft,y:box.top+m.fontBoundingBoxAscent-m.actualBoundingBoxAscent};})()`);
 assert.ok(Math.abs(ink.x-552)<8&&Math.abs(ink.y-248)<10,JSON.stringify(ink));
});
