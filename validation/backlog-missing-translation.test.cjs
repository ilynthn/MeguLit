'use strict';
const {openAppPage} = require('./helpers/edge-page-ready.cjs');
/* #1129 (external log: some lines, narration among them, never got a translation): the log asks for every line it holds without a translation
   (the reader's translateGuard) and keeps every late answer. The real reader page runs in headless Edge, stub transport; skipped without Edge. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http');
const {startEdge}=require('./library-views-perf.cjs');
const WEB=path.join(__dirname,'..','web');
const hasEdge=[process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(p=>p&&fs.existsSync(p));
const now=Date.now();
const entries=[{src:'千春\n「おはよう」',tr:'早上好',at:now-9000},{src:'雨が降り始めた。',tr:'',at:now-6000},{src:'誰もいない教室に、足音だけが響いた。',tr:'',at:now-3000},{src:'「行こう」',tr:'',at:now}];
const stubFor=list=>`window.__seedState=${JSON.stringify({'megulit-backlog-session':JSON.stringify(list)})};window.__TAURI_INTERNALS__={transformCallback:()=>1,invoke:async(cmd,args)=>{const r=args&&args.request||{};
 if(cmd==='service'){
  if(r.action==='home')return {preferences:{language:'zh',themeMode:'dark'},games:[]};if(r.action==='ui_state')return window.__seedState;
  if(r.action==='reader_bootstrap')return {engines:[],native:{}};if(r.action==='reader_message')return {replies:[]};return {};}return null;}};`;
const TYPES={'.js':'text/javascript','.css':'text/css','.html':'text/html; charset=utf-8','.svg':'image/svg+xml','.woff2':'font/woff2','.json':'application/json'};
const serve=()=>new Promise(res=>{const server=http.createServer((req,r)=>{const rel=decodeURIComponent(new URL(req.url,'http://x').pathname),file=path.join(WEB,rel);
 if(!file.startsWith(WEB)||!fs.existsSync(file)||!fs.statSync(file).isFile()){r.writeHead(404);return r.end();}
 r.writeHead(200,{'content-type':TYPES[path.extname(file)]||'application/octet-stream'});r.end(fs.readFileSync(file));});server.listen(0,'127.0.0.1',()=>res(server));});
async function openReader(cdp,server,list){
 await cdp.send('Page.addScriptToEvaluateOnNewDocument',{source:stubFor(list)});
 await openAppPage(cdp, 'reader', `http://127.0.0.1:${server.address().port}/reader/index.html`);
}
test('LOG keeps script narration, names and full translation keys when the live line changes',{skip:!hasEdge&&'Edge not installed',timeout:60000},async()=>{
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-log-script-')),cdp=await startEdge(temp),server=await serve();
 try{
  await openReader(cdp,server,[]);
  const out=await cdp.evaluate(`(async()=>{
   const wait=ms=>new Promise(r=>setTimeout(r,ms)),b=window.__megulitChinese,sent=[];
   window.__megulitMode.set('translation');
   window.__megulitTranslateRequest=m=>sent.push(JSON.parse(m));
   let sequence=0,copy='';
   Object.defineProperty(navigator,'clipboard',{value:{writeText:t=>{copy=t;}}});
   function read(text,name){
    b.galStatus({hookActive:true,hookSource:text,hookSequence:++sequence,hookSpeaker:name,hookScriptReading:true,
     hookScriptFields:{text,kind:name?'dialogue':'narration',speaker:name||'unknown'}});
    b.onSourceText(text);
   }
   read('本には「春」','');
   b.onLateSpeaker('推測名');
   read('題は「春」','葵');
   read('【序章】今日は【晴れ】','');
   read('次の行へ','');
   b.backlogAskMissing();
   const asked=sent.filter(m=>m.type==='translateGuard'&&m.detached).map(m=>[m.text,m.speaker]);
   b.deliverBackfill('本には「春」','书中写着春','guard',null);
   b.openBacklog();await wait(350);
   const rows=[...document.querySelectorAll('.megulit-backlog .megulit-log-item')].map(r=>[
     r.querySelector('.megulit-log-name b')?.textContent||'',r.querySelector('.megulit-log-src').textContent]);
   b.closeBacklog();
   // ui-behavior removes buttons starting with "Copy" or "复制". Use the available Japanese action.
   window.__megulitI18n.set('ja');
   const menu=document.createElement('div');menu.className='megulit-cn-dialog';
   menu.innerHTML='<div data-menu-category="log"></div>';document.body.prepend(menu);await wait(50);
   const btn=[...menu.querySelectorAll('button')].find(x=>x.textContent==='全件コピー');
   btn.click();
   return {rows,asked,copy,translations:b.backlogEntries().map(e=>e.tr)};
  })()`);
  assert.deepEqual(out.rows,[['','本には「春」'],['葵','題は「春」'],['','【序章】今日は【晴れ】'],['','次の行へ']]);
  assert.deepEqual(out.asked,[['【序章】今日は【晴れ】',''],['題は「春」','葵'],['本には「春」','']]);
  assert.deepEqual(out.translations,['书中写着春','','','']);
  assert.equal(out.copy,'本には「春」\n书中写着春\n\n葵：題は「春」\n\n【序章】今日は【晴れ】\n\n次の行へ');
 }finally{server.close();await cdp.stop();}
});
test('the log asks for lines without a translation and keeps late answers',{skip:!hasEdge&&'Edge not installed',timeout:60000},async()=>{
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-log-missing-')),cdp=await startEdge(temp),server=await serve();
 try{
  await openReader(cdp,server,entries);
  const out=await cdp.evaluate(`(async()=>{const w=ms=>new Promise(r=>setTimeout(r,ms)),b=window.__megulitChinese,sent=[];window.__megulitMode.set('translation');
   window.__megulitTranslateRequest=m=>{try{sent.push(JSON.parse(m));}catch{}};
   b.openBacklog();await w(300);
   const asked=sent.filter(m=>m.type==='translateGuard').map(m=>m.text);
   b.deliverBackfill('雨が降り始めた。','雨开始下了。','guard',null);await w(300);
   b.deliverBackfill('誰もいない教室に、足音だけが響いた。','空无一人的教室里，只回荡着脚步声。','late',null);await w(300);
   const rows=[...document.querySelectorAll('.megulit-log-item')].map(r=>({src:r.querySelector('.megulit-log-src').textContent,tr:r.querySelector('.megulit-log-tr').textContent}));
   return {asked,rows};})()`);
  assert.deepEqual(out.asked.sort(),['誰もいない教室に、足音だけが響いた。','雨が降り始めた。'].sort(),'the two untranslated lines (not the newest) are asked');
  assert.equal(out.rows.find(r=>/雨が/.test(r.src)).tr,'雨开始下了。');
  assert.match(out.rows.find(r=>/誰もいない/.test(r.src)).tr,/脚步声/);
 }finally{server.close();await cdp.stop();}
});
/* Codex #1176: more than six lines missing a translation: the first batch of six is followed by the rest a moment later */
test('a log with more than six untranslated lines asks for all of them in batches',{skip:!hasEdge&&'Edge not installed',timeout:60000},async()=>{
 const many=Array.from({length:10},(_,i)=>({src:'これは'+(i+1)+'番目の地の文である。',tr:'',at:now-(10-i)*1000}));
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-log-batches-')),cdp=await startEdge(temp),server=await serve();
 try{
  await openReader(cdp,server,many);
  const out=await cdp.evaluate(`(async()=>{const w=ms=>new Promise(r=>setTimeout(r,ms)),b=window.__megulitChinese,sent=[];window.__megulitMode.set('translation');
   window.__megulitTranslateRequest=m=>{try{sent.push(JSON.parse(m));}catch{}};
   b.openBacklog();await w(300);const first=sent.filter(m=>m.type==='translateGuard').length;await w(4600);
   return {first,all:[...new Set(sent.filter(m=>m.type==='translateGuard').map(m=>m.text))].length};})()`);
  assert.equal(out.first,6,'one bounded batch first');
  assert.equal(out.all,9,'then every untranslated line but the newest');
 }finally{server.close();await cdp.stop();}
});
/* User report 2026-12-31: with the log open (500 lines) the game drops frames whenever a translation arrives. */
test('a translation or a new line redraws only its own rows of the open log',{skip:!hasEdge&&'Edge not installed',timeout:60000},async()=>{
 const many=Array.from({length:120},(_,i)=>({src:'これは'+(i+1)+'番目の台詞である。',tr:i===100?'':'第'+(i+1)+'句',at:now-(120-i)*1000}));
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-log-rows-')),cdp=await startEdge(temp),server=await serve();
 try{
  await openReader(cdp,server,many);
  const out=await cdp.evaluate(`(async()=>{const w=ms=>new Promise(r=>setTimeout(r,ms)),b=window.__megulitChinese;window.__megulitMode.set('translation');window.__megulitTranslateRequest=()=>{};
   let asked=0;b.rubyAnnotations=async()=>{asked++;return [{start:0,end:1,reading:'よみ'}];};
   b.openBacklog();await w(300);const list=document.querySelector('.megulit-log-list');
   for(let i=0;i<4;i++){list.querySelector(':scope>button')?.click();await w(60);}
   list.scrollTop=list.scrollHeight;await w(200);
   const items=()=>[...list.querySelectorAll('.megulit-log-item')],text=r=>r.querySelector('.megulit-log-src').textContent,before=items(),asks=asked;
   b.deliverBackfill('これは101番目の台詞である。','补上的译文','guard',null);await w(200);
   const filled=items(),answer={count:filled.length,redrawn:filled.filter(r=>!before.includes(r)).map(text),tr:filled[100].querySelector('.megulit-log-tr').textContent,readings:asked-asks};
   b.onSourceText('新しい台詞が来た。');await w(200);
   const after=items();
   const search=document.querySelector('.megulit-log-search input');search.value='補上'.replace('補','补');search.dispatchEvent(new Event('input'));await w(300);
   const found=items().map(text);search.value='';search.dispatchEvent(new Event('input'));await w(300);
   return {before:before.length,answer,line:{redrawn:after.filter(r=>!filled.includes(r)).map(text),last:text(after.at(-1)),end:list.scrollHeight-list.scrollTop-list.clientHeight},found,order:items().map(text)};})()`);
  assert.equal(out.before,120);
  assert.deepEqual([out.answer.count,out.answer.redrawn,out.answer.tr],[120,['これは101番目の台詞である。'],'补上的译文']);
  assert.ok(out.answer.readings<=1,'the other rows keep their furigana: '+out.answer.readings);
  assert.deepEqual(out.line.redrawn,['これは120番目の台詞である。','新しい台詞が来た。'],'the former newest row and the new one');
  assert.equal(out.line.last,'新しい台詞が来た。');assert.ok(out.line.end<40,'the log stays at its end');
  assert.deepEqual(out.found,['これは101番目の台詞である。'],'search still works');
  assert.deepEqual(out.order.slice(-2),['これは120番目の台詞である。','新しい台詞が来た。']);
 }finally{server.close();await cdp.stop();}
});
