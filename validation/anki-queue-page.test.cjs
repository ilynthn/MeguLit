// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-31 cards made while Anki was closed wait on this PC (services/card-queue.cjs). 学习 → 复习 says how many, names the ones Anki
   refused with the reason, and lets each be sent again or deleted. The real app page in headless Edge, the service stubbed. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http');
const hasEdge=[process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(p=>p&&fs.existsSync(p));
const WEB=path.join(__dirname,'..','web'),MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.json':'application/json','.webp':'image/webp','.png':'image/png','.woff2':'font/woff2'};
const LINES={zh:['有 3 张等 Anki 打开后存进去','有 2 张 Anki 没收','选的卡片模板在 Anki 里找不到了'],en:['3 cards go in once Anki is open','Anki did not take 2 cards','is no longer in Anki'],ja:['3 枚は Anki が開いたら入れます','2 枚は Anki に入りませんでした','カードテンプレートが Anki にありません']};
test('复习 names the waiting cards and the refused ones, in three languages, with 重试 and 删除',{skip:!hasEdge&&'Edge not installed',timeout:120000},async t=>{
 const {startEdge}=require('./library-views-perf.cjs'),{openAppPage}=require('./helpers/edge-page-ready.cjs');
 const server=http.createServer((q,r)=>{const p=decodeURIComponent(new URL(q.url,'http://x').pathname),file=path.resolve(WEB,p==='/'?'index.html':p.replace(/^\/+/,''));if(!file.startsWith(WEB+path.sep)||!fs.existsSync(file)||fs.statSync(file).isDirectory()){r.writeHead(404);return r.end();}r.writeHead(200,{'content-type':MIME[path.extname(file)]||'application/octet-stream'});fs.createReadStream(file).pipe(r);});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const root=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-queue-page-'));let browser;
 t.after(async()=>{await browser?.stop();server.close();await fs.promises.rm(root,{recursive:true,force:true,maxRetries:10,retryDelay:150});});
 browser=await startEdge(path.join(root,'edge'));
 await browser.send('Emulation.setDeviceMetricsOverride',{width:1920,height:1080,deviceScaleFactor:1,mobile:false});
 const ev=expr=>browser.evaluate(expr),until=async(expr,label)=>{for(let i=0;i<300;i++){if(await ev(expr).catch(()=>false))return;await new Promise(r=>setTimeout(r,50));}throw Error('timed out: '+label);};
 let script=null;
 for(const language of ['en','ja','zh']){
  if(script)await browser.send('Page.removeScriptToEvaluateOnNewDocument',{identifier:script});
  ({identifier:script}=await browser.send('Page.addScriptToEvaluateOnNewDocument',{source:`window.asked=[];
   window.queue={waiting:3,refused:[{id:'a',word:'約束',sentence:'約束だよ',code:'MODEL',reason:'model was not found'},{id:'b',word:'<b>空</b>',sentence:'空',code:'',reason:'AnkiConnect：odd'}]};
   const STUB=()=>({home:{games:[],stats:{readingSeconds:0,words:0,lookups:0},preferences:{language:'${language}',accent:'#ad1539'}},anki_status:{connected:false,reason:'ANKI_OFFLINE',url:'http://127.0.0.1:8765',queue},anki_current:{done:true},update_required_status:null,vocabulary:[],unknown_words:[],learning_activity:[]});
   window.__MEGULIT_TEST_TRANSPORT__=async(c,a)=>{if(c!=='service')return {};const q=a?.request||{};
    if(q.action==='anki_queue_retry'){asked.push(['retry',q.id||null]);queue={waiting:4,refused:queue.refused.filter(x=>x.id!==q.id)};return structuredClone(queue);}
    if(q.action==='anki_queue_delete'){asked.push(['delete',q.id]);queue={...queue,refused:queue.refused.filter(x=>x.id!==q.id)};return structuredClone(queue);}
    const s=STUB();return q.action in s?structuredClone(s[q.action]):{};};`}));
  await openAppPage(browser,'home','http://127.0.0.1:'+server.address().port+'/');
  await ev("document.querySelectorAll('dialog').forEach(d=>{try{d.close()}catch{}d.remove()}),1");
  await ev("document.querySelector('[data-route=\"learning\"]').click(),1");
  await until("!!document.querySelector('.anki-queue [data-queue-waiting]')",'the waiting line '+language);
  const [waiting,refused,why]=LINES[language],text=await ev("document.querySelector('.anki-queue').textContent");
  assert.equal(await ev("document.querySelector('[data-queue-waiting]').textContent"),waiting);
  assert.ok(text.includes(refused)&&text.includes(why),text);
 }
 assert.equal(await ev("document.querySelector('.anki-queue details').open"),false,'the list opens when asked for');
 await ev("document.querySelector('.anki-queue summary').click(),1");
 assert.equal(await ev("document.querySelector('[data-card=b] b').textContent"),'<b>空</b>','a word is text');
 assert.match(await ev("document.querySelector('[data-card=b] span').textContent"),/odd/,'an unknown reason is told in Anki\'s words');
 await ev("document.querySelector('[data-card=b] [data-remove]').focus(),document.querySelector('[data-card=b] [data-remove]').click(),1");
 assert.deepEqual(await ev('asked'),[],'one press deletes nothing');
 const label=()=>ev("document.querySelector('.anki-queue:last-of-type [data-card=b] [data-remove]').textContent");
 assert.equal(await label(),'确定删除');
 await ev("document.activeElement.blur(),window.dispatchEvent(new Event('blur')),1");
 assert.equal(await label(),'确定删除','losing the focus is not a change of mind');
 assert.deepEqual(await ev("import('/anki-queue.js').then(({mountQueue})=>{const again=document.createElement('div');again.className='anki-queue';mountQueue(again,{api:async()=>null,esc:String,locale:'zh'}).update({queue});return [again.querySelector('details').open,again.querySelector('[data-card=b] [data-remove]').textContent,again.querySelector('[data-card=a] [data-remove]').textContent];})"),[true,'确定删除','删除'],'the page drawn again keeps the list open and the question asked');
 await ev("document.body.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true})),1");
 assert.equal(await label(),'删除','pressing something else takes the question back');
 await ev("document.querySelector('[data-card=b] [data-remove]').click(),1");assert.deepEqual(await ev('asked'),[]);
 await ev("document.querySelector('[data-card=b] [data-remove]').click(),1");await until("!document.querySelector('[data-card=b]')",'deleted');
 await ev("document.querySelector('[data-card=a] [data-retry]').click(),1");await until("!document.querySelector('.anki-queue details')",'sent again');
 assert.deepEqual(await ev('asked'),[['delete','b'],['retry','a']]);
 assert.equal(await ev("document.querySelector('[data-queue-waiting]').textContent"),'有 4 张等 Anki 打开后存进去');
});
