// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-03 (owner, 魔法少女ノ魔女裁判, test pack combined-1201b): the line came up in the game's own font (FOT-筑紫明朝, found in the
   game's bundle: 「game font confirmed (bind): "game:0042affca7"」), and the moment the text size was changed in Alt+T it was drawn in
   the default font. While the game's font is followed, the 日文字体 list shows 「游戏原字体（自动）」, whose value is not a font; every
   other field that changed sent that value through the settings clean-up, which replaced it with the default font.
   The real reader page runs in headless Edge with a stub transport. Skipped without Edge. */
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
 if(!file.startsWith(WEB)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);return res.end();}
 let data=fs.readFileSync(file);if(rel==='/reader/index.html')data=Buffer.from(String(data).replace('<head>','<head>'+STUB));
 res.writeHead(200,{'content-type':TYPES[path.extname(file)]||'application/octet-stream'});res.end(data);});
 return new Promise(r=>server.listen(0,'127.0.0.1',()=>r(server)));}
const GAME='game:0042affca7',ENGINE='engine:FOT-筑紫明朝 Pr6N B';
async function reader(t,font,source){
 const temp=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-font-kept-')),server=await serve(),cdp=await startEdge(path.join(temp,'edge'));
 t.after(async()=>{await cdp?.stop();server?.close();await sleep(400);try{fs.rmSync(temp,{recursive:true,force:true});}catch{}});
 await cdp.send('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
 await openAppPage(cdp,'reader',`http://127.0.0.1:${server.address().port}/reader/index.html`);
 const prefs=require('../core/game-style.js').clean({japaneseFont:font,japaneseFontSource:source,japaneseSize:30});
 await cdp.evaluate(`(async()=>{const b=__megulitChinese,w=ms=>new Promise(r=>setTimeout(r,ms));__megulitMode.set('translation');b.galStatus({bound:true,interfaceMode:'translation'});
  b.galLayout({clientX:0,clientY:0,clientWidth:1280,clientHeight:720,readerX:100,readerY:500,readerWidth:1080,readerHeight:160,surfaceWidth:1280,surfaceHeight:800});
  MeguLitGameStyle.japaneseFonts['${GAME}']='"ToMeGF-0042affca7","MS Mincho",serif'; /* as game-fonts-ui.js registers a font file of the game */
  b.restoreGalSettings(${JSON.stringify(prefs)});
  const win=document.createElement('div');win.className='sentence-window megulit-hook-reader';
  win.innerHTML='<div class="sentence-text">'+[...'（古臭い建物なのに、オートロックなんだ）'].map(c=>'<span class="char-token">'+c+'</span>').join('')+'</div>';document.body.append(win);
  b.toggleGalMenu();await w(500);})()`);
 return cdp;
}
/* what the line is drawn with, what the page holds, and what the last settings message to the service carried */
const STATE=`(()=>{const p=__megulitChinese.galPreferences(),sent=__sent.findLast(m=>m.type==='galPreview'||m.type==='galConfigure');
 return {family:getComputedStyle(document.querySelector('.sentence-window.megulit-hook-reader .char-token')).fontFamily,font:p.japaneseFont,source:p.japaneseFontSource,size:p.japaneseSize,
  select:document.querySelector('.megulit-cn-dialog select[name=galJapaneseFont]').value,sent:sent&&{type:sent.type,font:sent.settings?.japaneseFont,size:sent.settings?.japaneseSize}};})()`;
const setSize=px=>`(async()=>{const d=document.querySelector('.megulit-cn-dialog[open]'),f=d.querySelector('[name=galJapaneseSize]');f.value='${px}';
 f.dispatchEvent(new Event('input',{bubbles:true}));f.dispatchEvent(new Event('change',{bubbles:true}));await new Promise(r=>setTimeout(r,400));})()`;

for(const [name,font] of [['a font file found in the game',GAME],['a face the engine names',ENGINE]])
test('changing the text size in Alt+T keeps the game font the line follows: '+name,{skip:!hasEdge&&'Edge not installed',timeout:120000},async t=>{
 const cdp=await reader(t,font,'game');
 const before=await cdp.evaluate(STATE);
 assert.equal(before.font,font);assert.doesNotMatch(before.family,/MS Gothic/,'drawn with the game font: '+before.family);assert.equal(before.select,'@game','the list shows 游戏原字体（自动） while the game font is followed');
 await cdp.evaluate(setSize(36));
 const after=await cdp.evaluate(STATE);
 t.diagnostic(JSON.stringify({before,after}));
 assert.equal(after.size,36,'the size changed');
 assert.equal(after.font,font,'the page still holds the game font');
 assert.equal(after.source,'game','and still follows the game');
 assert.equal(after.family,before.family,'the line is drawn with the same font as before the size change');
 assert.equal(after.sent?.size,36);
 assert.equal(after.sent?.font,font,'the service gets the same font back, so it does not take it for one picked by hand');
});

test('a font picked by hand is kept when the size changes, and picking one in the list still takes effect',{skip:!hasEdge&&'Edge not installed',timeout:120000},async t=>{
 const cdp=await reader(t,'yuMincho','user');
 const before=await cdp.evaluate(STATE);
 assert.equal(before.select,'yuMincho');assert.match(before.family,/^"Yu Mincho"/);
 await cdp.evaluate(setSize(36));
 const sized=await cdp.evaluate(STATE);
 assert.equal(sized.font,'yuMincho');assert.equal(sized.family,before.family);assert.equal(sized.sent?.font,'yuMincho');
 await cdp.evaluate(`(async()=>{const s=document.querySelector('.megulit-cn-dialog[open] select[name=galJapaneseFont]');s.value='meiryo';s.dispatchEvent(new Event('input',{bubbles:true}));s.dispatchEvent(new Event('change',{bubbles:true}));await new Promise(r=>setTimeout(r,400));})()`);
 const picked=await cdp.evaluate(STATE);
 assert.equal(picked.font,'meiryo');assert.match(picked.family,/^Meiryo/);assert.equal(picked.sent?.font,'meiryo');
});

/* Review of #1673: a font picked in the list and not saved, then 游戏原字体（自动） picked again. The page still held source 'game' (only
   the service marks a preview as picked by hand), so nothing asked for the game font back and the hand-picked font stayed under a list
   that said 自动. */
test('picking 游戏原字体（自动） again after an unsaved pick brings the game font back',{skip:!hasEdge&&'Edge not installed',timeout:120000},async t=>{
 const cdp=await reader(t,ENGINE,'game');
 const before=await cdp.evaluate(STATE);
 const pick=value=>cdp.evaluate(`(async()=>{const s=document.querySelector('.megulit-cn-dialog[open] select[name=galJapaneseFont]');s.value='${value}';s.dispatchEvent(new Event('input',{bubbles:true}));s.dispatchEvent(new Event('change',{bubbles:true}));await new Promise(r=>setTimeout(r,400));})()`);
 await pick('meiryo');
 const picked=await cdp.evaluate(STATE);
 assert.equal(picked.font,'meiryo');assert.match(picked.family,/^Meiryo/,'the pick is previewed');
 await cdp.evaluate('__sent.length=0');
 await pick('@game');
 const back=await cdp.evaluate(STATE),asked=await cdp.evaluate(`__sent.some(m=>m.type==='gameFontFollow')`);
 t.diagnostic(JSON.stringify({before,picked,back,asked}));
 assert.equal(back.select,'@game');
 assert.equal(back.font,ENGINE,'the page holds the game font again');
 assert.equal(back.family,before.family,'the line is drawn with the game font again');
 assert.equal(back.sent?.font,ENGINE,'the preview sent to the service carries the game font, not the discarded pick');
 assert.equal(asked,true,'the service is asked to follow the game font, as the 恢复为游戏原字体 button does');
 await cdp.evaluate(setSize(38));
 const sized=await cdp.evaluate(STATE);
 assert.equal(sized.font,ENGINE,'and a later size change keeps it');assert.equal(sized.family,before.family);
});
