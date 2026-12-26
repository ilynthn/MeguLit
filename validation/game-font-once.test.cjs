// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-26 (first start of 真愛の百合は赤く染まる, twice of two): the game registers eleven fonts of its own, one after another. Each time the
   page was told the list with the data of every font so far, 540 MB in all; MeguLit.exe, which carries the events, answered nothing any more, the
   reader page was taken for stuck, and the game's text stayed the only one on the screen.
   Now an event names the fonts, and the page asks for the data of one font at a time, the ones in use first, each once. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http');
const {GameFonts}=require('../core/game-fonts.cjs');
const {openAppPage}=require('./helpers/edge-page-ready.cjs');
const {startEdge}=require('./library-views-perf.cjs');
const WEB=path.join(__dirname,'..','web'),sleep=ms=>new Promise(r=>setTimeout(r,ms));
const hasEdge=[process.env.MEGULIT_EDGE,'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe','C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].some(p=>p&&fs.existsSync(p));
const VENDOR=path.join(WEB,'vendor','pdfjs','standard_fonts');

test('the events that tell a game\'s fonts one by one carry no font data; the data of one font is there when asked for',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-font-once-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true,maxRetries:5}));
 const files=['a','b','c'].map((n,i)=>{const file=path.join(dir,n+'.ttf');fs.writeFileSync(file,Buffer.alloc(200000,i+1));return {id:n,lang:'ja',family:n,source:n,file};});
 let sent=0;const g=new GameFonts({config:dir,cache:dir},()=>{sent+=JSON.stringify(g.payload()).length;});
 g.current={status:'ready',root:dir,fonts:[],sources:{}};
 for(const f of files){g.current.fonts.push(f);g.note('registered',{found:g.current.fonts.length});g.onChange(g.current);}
 assert.ok(sent<20000,'six events, '+sent+' characters');
 assert.deepEqual(g.payload().fonts.map(f=>f.id),['a','b','c']);
 assert.equal(typeof g.data,'function','one font can be asked for');
 assert.ok(Buffer.from(await g.data('b'),'base64').equals(fs.readFileSync(files[1].file)));
 assert.equal(await g.data('gone'),'','a font of another game has no data');
});

const STUB=`<script>window.__sent=[];window.__fonts={};window.__open=0;window.__most=0;window.__TAURI_INTERNALS__={transformCallback:()=>1,invoke:async(cmd,args)=>{const r=args&&args.request||{};
 if(cmd==='service'){if(r.action==='home')return {preferences:{language:'zh',themeMode:'dark'},games:[]};if(r.action==='ui_state')return {};
  if(r.action==='reader_bootstrap')return {engines:[],native:{}};if(r.action==='reader_message'){window.__sent.push(r.message);
   if(r.message.type==='gameFontData'){window.__most=Math.max(window.__most,++window.__open);await new Promise(r=>setTimeout(r,60));window.__open--;return {replies:[{method:'gameFontData',args:[r.message.id,window.__fonts[r.message.id]||'']}]};}
   return {replies:[]};}return {};}return null;}};</script>`;
const TYPES={'.js':'text/javascript','.css':'text/css','.html':'text/html; charset=utf-8','.svg':'image/svg+xml','.woff2':'font/woff2','.json':'application/json'};
function serve(){const server=http.createServer((req,res)=>{const rel=decodeURIComponent(new URL(req.url,'http://x').pathname),file=path.join(WEB,rel);
 if(!file.startsWith(WEB)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);return res.end();}
 let data=fs.readFileSync(file);if(rel==='/reader/index.html')data=Buffer.from(String(data).replace('<head>','<head>'+STUB));
 res.writeHead(200,{'content-type':TYPES[path.extname(file)]||'application/octet-stream'});res.end(data);});
 return new Promise(r=>server.listen(0,'127.0.0.1',()=>r(server)));}

test('the page loads each font of the game once, one at a time, the one in use first; one that cannot be read does not stop the rest',{skip:!hasEdge&&'Edge not installed',timeout:120000},async t=>{
 const temp=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-font-once-')),server=await serve(),cdp=await startEdge(path.join(temp,'edge'));
 t.after(async()=>{await cdp?.stop();server?.close();await sleep(400);try{fs.rmSync(temp,{recursive:true,force:true});}catch{}});
 await openAppPage(cdp,'reader',`http://127.0.0.1:${server.address().port}/reader/index.html`);
 const data=n=>fs.readFileSync(path.join(VENDOR,n)).toString('base64');
 const list=n=>JSON.stringify({status:'ready',label:'g',sources:{},fonts:['0a00000001','0b00000002','0c00000003','0d00000004'].slice(0,n).map(id=>({id,lang:'ja',family:id,names:[],source:id,loaded:'mem',format:'truetype'}))});
 await cdp.evaluate(`(async()=>{const b=__megulitChinese,w=ms=>new Promise(r=>setTimeout(r,ms));
  window.__fonts={'0a00000001':${JSON.stringify(data('LiberationSans-Regular.ttf'))},'0c00000003':${JSON.stringify(data('LiberationSans-Bold.ttf'))},'0d00000004':${JSON.stringify(data('LiberationSans-Italic.ttf'))}};
  __megulitMode.set('translation');b.galStatus({bound:true,interfaceMode:'translation'});MeguLitGameStyle.japaneseFonts['game:0c00000003']='"ToMeGF-0c00000003",serif';
  b.restoreGalSettings({japaneseFont:'game:0c00000003',japaneseFontSource:'game'});
  __sent.length=0;b.gameFonts(${list(3)});await w(20);b.gameFonts(${list(4)});b.gameFonts(${list(4)});await w(1500);b.gameFonts(${list(4)});await w(300);})()`);
 const got=await cdp.evaluate(`({asked:__sent.filter(m=>m.type==='gameFontData').map(m=>m.id),most:__most,faces:[...document.fonts].filter(f=>/ToMeGF-/.test(f.family)).map(f=>f.family.replace(/["']/g,'')+' '+f.status).sort()})`);
 assert.deepEqual(got.asked,['0c00000003','0a00000001','0b00000002','0d00000004']);
 assert.equal(got.most,1,'never two fonts on the way at once');
 assert.deepEqual(got.faces,['ToMeGF-0a00000001 loaded','ToMeGF-0c00000003 loaded','ToMeGF-0d00000004 loaded']);
});
