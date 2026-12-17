// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {openAppPage}=require('./helpers/edge-page-ready.cjs');
/* 2026-12-06 (owner, WHITE ALBUM2 recording, 「译文那边有的时候还会突然闪一下一个长方形黑框」). The owner reads with 「译文模糊（悬停显示）」 on and the
   translation outlined in black (the defaults: white text, 1 px black outline). Blurred, the black outline spread into a grey-black slab under
   the Japanese line: it showed whenever a translation came and whenever the pointer left it (frames 1.9–2.4 s, 16.5–18 s, 19.2–19.6 s of the
   recording). While blurred only the light fill is drawn now; the reveal under the pointer brings the outline back.
   The real reader page runs in headless Edge with a stub Tauri transport over a light-blue game picture. Skipped without Edge. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http');
const {startEdge}=require('./library-views-perf.cjs');
const ROOT=path.join(__dirname,'..'),WEB=path.join(ROOT,'web'),sleep=ms=>new Promise(r=>setTimeout(r,ms));
const nextFrame=cdp=>cdp.evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
const hasEdge=[process.env.MEGULIT_EDGE,'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe','C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].some(p=>p&&fs.existsSync(p));
const STUB=`<script>window.__TAURI_INTERNALS__={transformCallback:()=>1,invoke:async(cmd,args)=>{const r=args&&args.request||{};
 if(cmd==='service'){if(r.action==='home')return {preferences:{language:'zh',themeMode:'dark'},games:[]};if(r.action==='ui_state')return {};
  if(r.action==='reader_bootstrap')return {engines:[],native:{}};if(r.action==='reader_message')return {replies:[]};return {};}return null;}};</script>`;
const TYPES={'.js':'text/javascript','.css':'text/css','.html':'text/html; charset=utf-8','.svg':'image/svg+xml','.woff2':'font/woff2','.json':'application/json'};
function serve(){const server=http.createServer((req,res)=>{const rel=decodeURIComponent(new URL(req.url,'http://x').pathname),file=path.join(WEB,rel);
 if(!file.startsWith(WEB)||!fs.existsSync(file)||!fs.statSync(file).isFile()){if(/^\/reader\/modules\/[a-z0-9-]+\.js$/.test(rel)){res.writeHead(200,{'content-type':'text/javascript'});return res.end('');}res.writeHead(404);return res.end();}
 let data=fs.readFileSync(file);if(rel==='/reader/index.html')data=Buffer.from(String(data).replace('<head>','<head>'+STUB));
 res.writeHead(200,{'content-type':TYPES[path.extname(file)]||'application/octet-stream'});res.end(data);});
 return new Promise(r=>server.listen(0,'127.0.0.1',()=>r(server)));}

/* the WHITE ALBUM2 text box: light blue (the game picture under the transparent reader) */
const GAME={r:150,g:192,b:236};
const luma=(r,g,b)=>.299*r+.587*g+.114*b,GAME_LUMA=luma(GAME.r,GAME.g,GAME.b);

async function reader(t){
 const temp=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-blur-slab-'));
 const server=await serve(),cdp=await startEdge(path.join(temp,'edge'));
 t.after(async()=>{await cdp?.stop();server?.close();await sleep(400);try{fs.rmSync(temp,{recursive:true,force:true});}catch{}});
 await cdp.send('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
 await openAppPage(cdp,'reader',`http://127.0.0.1:${server.address().port}/reader/index.html`);
 await cdp.evaluate(`(()=>{const b=__megulitChinese;__megulitMode.set('translation');
  b.galStatus({bound:true,interfaceMode:'translation'});
  b.galLayout({clientX:80,clientY:80,clientWidth:800,clientHeight:600,readerX:120,readerY:500,readerWidth:700,readerHeight:140,surfaceWidth:1280,surfaceHeight:800});})()`);
 await cdp.evaluate(`__megulitChinese.restoreGalSettings({display:'bilingual',translationBlur:true,furigana:false,textColor:'#ffffff',chineseOutline:true,chineseOutlineColor:'#000000',chineseOutlineWidth:1,translationSize:24})`);
 const text='とうとう、降ってきた。';
 await cdp.evaluate(`(()=>{const text=${JSON.stringify(text)},win=document.createElement('div');win.className='sentence-window megulit-hook-reader';win.id='blur-line';
  win.innerHTML='<div class="sentence-text">'+[...text].map((c,i)=>'<span class="char-token" data-index="'+i+'">'+c+'</span>').join('')+'</div><div class="megulit-cn-row"><span class="megulit-cn-output" data-state="ready">终于，还是下起来了。</span></div>';
  const picture=document.createElement('div');picture.id='game-picture';picture.style.cssText='position:fixed;inset:0;z-index:0;pointer-events:none;background:rgb(${GAME.r},${GAME.g},${GAME.b})';
  document.body.prepend(picture);document.body.append(win);})()`);
 await sleep(500);await nextFrame(cdp);
 return cdp;
}
/* the pixels of the translation's box (and the blur's spread around it) */
async function pixels(cdp,compare=false){
 const box=await cdp.evaluate(`(()=>{const r=document.querySelector('#blur-line .megulit-cn-output').getBoundingClientRect();return {x:Math.max(0,r.left-10),y:Math.max(0,r.top-10),width:r.width+20,height:r.height+20};})()`);
 assert.ok(box.width>40&&box.height>20,'the translation is laid out: '+JSON.stringify(box));
 const capture=async()=>(await cdp.send('Page.captureScreenshot',{format:'png',clip:{...box,scale:1},captureBeyondViewport:false})).data;
 const data=await capture();
 // The 10 px halo also contains the bottom of the Japanese shadow. Compare the same pixels
 // without the translation, preserving the layout, to isolate darkening caused by the blur.
 let background;
 if(compare){
  await cdp.evaluate(`document.querySelector('#blur-line .megulit-cn-output').style.visibility='hidden'`);
  await nextFrame(cdp);
  background=await capture();
 }
 return {box,...await cdp.evaluate(`(async()=>{
  async function pixels(data){
   const img=new Image();img.src='data:image/png;base64,'+data;await img.decode();
   const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const g=c.getContext('2d');g.drawImage(img,0,0);
   return g.getImageData(0,0,c.width,c.height).data;
  }
  const d=await pixels('${data}'),base=${background?`await pixels('${background}')`:'null'};
  const luma=(d,i)=>.299*d[i]+.587*d[i+1]+.114*d[i+2];
  let dark=0,darkest=255,sum=0,drop=0;
  for(let i=0;i<d.length;i+=4){
   const l=luma(d,i);sum+=l;darkest=Math.min(darkest,l);
   if(l<${GAME_LUMA}-40)dark++;
   if(base)drop=Math.max(drop,luma(base,i)-l);
  }
  return {dark,drop,darkest:Math.round(darkest),mean:Math.round(sum/(d.length/4)),total:d.length/4};})()`)};
}

test('blurred translation: no dark slab under the Japanese, only a light haze',{skip:!hasEdge&&'Edge not installed',timeout:60000},async t=>{
 const cdp=await reader(t);
 const state=await cdp.evaluate(`(()=>{const o=document.querySelector('#blur-line .megulit-cn-output'),s=getComputedStyle(o);return {blur:document.documentElement.classList.contains('megulit-translation-blur'),filter:s.filter};})()`);
 assert.equal(state.blur,true,'translation blur is on: '+JSON.stringify(state));assert.match(state.filter,/blur/,JSON.stringify(state));
 const veiled=await pixels(cdp,true);
 assert.ok(veiled.drop<=3,`the blurred translation darkens the game picture by ${veiled.drop}`);
 assert.ok(veiled.mean>=GAME_LUMA-1,`the blurred translation is a darker band: mean ${veiled.mean}, picture ${Math.round(GAME_LUMA)}`);
 assert.ok(veiled.mean>GAME_LUMA+2,`a light haze still shows that a translation is there: mean ${veiled.mean}`);
});

test('revealed under the pointer, the translation keeps its black outline',{skip:!hasEdge&&'Edge not installed',timeout:60000},async t=>{
 const cdp=await reader(t);
 await cdp.evaluate(`document.querySelector('#blur-line .megulit-cn-output').classList.add('megulit-reveal')`);
 await sleep(400);await nextFrame(cdp);
 const shown=await pixels(cdp);
 assert.ok(shown.darkest<80,`the outline is drawn again: darkest ${shown.darkest}`);
 assert.ok(shown.dark>20,`outline pixels: ${shown.dark}`);
});

/* 2026-12-18 (player, 魔法少女ノ魔女裁判 recording: with 「译文模糊（悬停显示）」 on, the translation stayed sharp after the pointer had moved
   away, 「鼠标移到最上面才能恢复模糊」). The reader window takes the pointer only over MeguLit's own text and panels; leaving onto the game,
   Chromium sends the page a pointerout without a related target and no mousemove, so the reveal of the last move used to stay. */
test('the translation blurs again once the pointer leaves the reader window',{skip:!hasEdge&&'Edge not installed',timeout:60000},async t=>{
 const cdp=await reader(t);
 const centre=await cdp.evaluate(`(()=>{const r=document.querySelector('#blur-line .megulit-cn-output').getBoundingClientRect();return {x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)};})()`);
 /* a move the reader window received (a page event, so the CSS :hover of a real cursor does not mask the result) */
 const move=(x,y)=>cdp.evaluate(`document.dispatchEvent(new MouseEvent('mousemove',{bubbles:true,clientX:${x},clientY:${y}}))`);
 await move(centre.x,centre.y);
 await sleep(300);
 const state=()=>cdp.evaluate(`(()=>{const o=document.querySelector('#blur-line .megulit-cn-output');return {reveal:o.classList.contains('megulit-reveal'),filter:getComputedStyle(o).filter};})()`);
 const over=await state();
 assert.equal(over.reveal,true,'the pointer over the translation shows it: '+JSON.stringify(over));
 /* what Chromium dispatches when the pointer leaves the window (WM_MOUSELEAVE): pointerout from the element under it, no related target */
 await cdp.evaluate(`document.querySelector('#blur-line .megulit-cn-output').dispatchEvent(new PointerEvent('pointerout',{bubbles:true,composed:true,relatedTarget:null,pointerType:'mouse'}))`);
 await sleep(300);await nextFrame(cdp);
 const left=await state();
 assert.equal(left.reveal,false,'the pointer left the reader: the translation is blurred again: '+JSON.stringify(left));
 assert.match(left.filter,/blur/,JSON.stringify(left));
 /* moving inside the window between MeguLit elements (a related target) keeps the hover rule as before */
 await move(centre.x,centre.y+1);
 await sleep(200);
 await cdp.evaluate(`document.querySelector('#blur-line .megulit-cn-output').dispatchEvent(new PointerEvent('pointerout',{bubbles:true,composed:true,relatedTarget:document.querySelector('#blur-line .sentence-text'),pointerType:'mouse'}))`);
 assert.equal((await state()).reveal,true,'a move to another element of the reader is no leave');
});
