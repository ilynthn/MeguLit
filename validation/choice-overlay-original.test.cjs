// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-05 (ピオフィオーレの晩鐘 -Ricordo-（晚钟物语 -Ricordo-）, live): the Chinese build's first story choice was located on its
   「早上好」 button, and the overlay drew the option's Japanese 「おはようございます」 invisibly over the Chinese glyphs and the
   translation 「早上好」 beside them: the player saw Chinese twice and no Japanese. When the game's caption is not the option
   (hook-native gives it as displayText), the Japanese with its furigana is drawn beside the caption and a translation equal to the
   caption is left out. A game that shows the option itself keeps the invisible copy. Real reader page in headless Edge. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http');
const {openAppPage}=require('./helpers/edge-page-ready.cjs');
const {startEdge}=require('./library-views-perf.cjs');
const ROOT=path.join(__dirname,'..'),WEB=path.join(ROOT,'web'),sleep=ms=>new Promise(r=>setTimeout(r,ms));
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

test('a located option whose caption is the translation shows its Japanese and furigana beside the caption',{skip:!hasEdge&&'Edge not installed',timeout:180000},async()=>{
 const temp=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-choice-original-'));let server,cdp;
 try{
  server=await serve();cdp=await startEdge(path.join(temp,'edge'));
  await cdp.send('Emulation.setDeviceMetricsOverride',{width:1280,height:720,deviceScaleFactor:1,mobile:false});
  await openAppPage(cdp,'reader',`http://127.0.0.1:${server.address().port}/reader/index.html`);
  // The measured box of 「早上好」 (live: 639,290 to 708,313), and a Japanese game's option box for comparison.
  await cdp.evaluate(`(()=>{const b=window.__megulitChinese;window.__megulitMode.set('translation');b.galStatus({bound:true,interfaceMode:'translation'});
   b.galLayout({clientX:0,clientY:0,clientWidth:1280,clientHeight:720,readerX:25,readerY:432,readerWidth:1228,readerHeight:280,surfaceWidth:1280,surfaceHeight:720});
   b.rubyAnnotations=t=>t==='今日は晴れ'?[{start:0,end:2,reading:'きょう'},{start:3,end:4,reading:'は'}]:[];
   b.galStatus({hookChoices:{sw:1280,sh:720,scriptGroup:true,items:[{text:'今日は晴れ',displayText:'今天晴天',x0:639,y0:290,x1:708,y1:313},{text:'帰る',x0:639,y0:420,x1:680,y1:443}]}});})()`);
  await sleep(100);
  await cdp.evaluate(`(()=>{const b=window.__megulitChinese,m=window.__sent.filter(x=>x.type==='choiceTranslations').at(-1);b.deliverChoiceTranslations(m.request,{target:b.translationTarget(),rows:[{text:'今天晴天'},{text:'回去'}]});})()`);
  let got=null;
  for(let i=0;i<40;i++){await sleep(100);got=await cdp.evaluate(`(()=>{const [a,c]=document.querySelectorAll('.megulit-choice');if(!a||!a.querySelector('rt'))return null;
   const jp=a.querySelector('.megulit-choice-jp'),cn=a.querySelector('.megulit-choice-cn'),r=jp.getBoundingClientRect();
   return {original:a.classList.contains('megulit-choice-original'),color:getComputedStyle(jp).color,left:Math.round(r.left),top:Math.round(r.top),bottom:Math.round(r.bottom),
    ruby:[...jp.querySelectorAll('rt')].map(n=>n.textContent),cnShown:!cn.hidden,
    other:{original:c.classList.contains('megulit-choice-original'),color:getComputedStyle(c.querySelector('.megulit-choice-jp')).color,cn:c.querySelector('.megulit-choice-cn').hidden?'':c.querySelector('.megulit-choice-cn').textContent}};})()`);if(got)break;}
  assert.ok(got,'the options are drawn');
  assert.equal(got.original,true);
  assert.notEqual(got.color,'rgba(0, 0, 0, 0)','the Japanese is visible');
  assert.ok(got.left>=708,'the Japanese sits right of the game caption, not over it: '+JSON.stringify(got));
  assert.ok(got.top<313&&got.bottom>290,'on the caption row: '+JSON.stringify(got));
  assert.deepEqual(got.ruby,['きょう','は']);
  assert.equal(got.cnShown,false,'the caption already is the translation');
  assert.deepEqual(got.other,{original:false,color:'rgba(0, 0, 0, 0)',cn:'回去'},'a game that shows the option itself keeps the invisible copy and the translation');
  // The reader's window region takes the pointer: the game's captions under the options stay the game's (live: a click on
  // 「早上好」 went to the reader and the game never chose); what MeguLit paints there is the reader's.
  await cdp.evaluate(`window.__sent.length=0,window.__megulitHitRegionsRefresh(true)`);
  let regions=null;for(let i=0;i<30&&!regions;i++){await sleep(100);regions=await cdp.evaluate(`window.__sent.filter(m=>m.type==='galHitRegions').at(-1)?.regions||null`);}
  assert.ok(regions,'hit regions sent');
  const inside=(x,y)=>regions.some(r=>x>=r.x&&x<r.x+r.width&&y>=r.y&&y<r.y+r.height);
  const painted=await cdp.evaluate(`(()=>{const [a,c]=document.querySelectorAll('.megulit-choice'),m=n=>{const r=n.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2];};return {jp:m(a.querySelector('.megulit-choice-jp')),cn:m(c.querySelector('.megulit-choice-cn'))};})()`);
  assert.equal(inside(673,301),false,'the 「今天晴天」 caption is not under a region: '+JSON.stringify(regions));
  assert.equal(inside(660,431),false,'the Japanese game\'s own caption under the invisible copy is not either');
  assert.equal(inside(...painted.jp),true,'the drawn Japanese is the reader\'s');
  assert.equal(inside(...painted.cn),true,'the drawn translation is the reader\'s');
 }finally{await cdp?.stop();server?.close();await sleep(400);try{fs.rmSync(temp,{recursive:true,force:true});}catch{}}
});
