// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-03 (review of #1708): the status line of the 内嵌 panel is written by core/hook-control.cjs in Chinese and shown through the
   reader's dictionary; most of its lines had no English or Japanese wording, so an English or Japanese interface showed them in
   Chinese (「上次内嵌成功的设置已恢复，从第一句开始替换」 among them). Every line the controller can send is read from its source, sent to
   the real reader page in headless Edge as the controller sends it, and read back from the panel in each interface language. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http');
const {openAppPage}=require('./helpers/edge-page-ready.cjs');
const {startEdge}=require('./library-views-perf.cjs');
const ROOT=path.join(__dirname,'..'),WEB=path.join(ROOT,'web'),sleep=ms=>new Promise(r=>setTimeout(r,ms));
const hasEdge=[process.env.MEGULIT_EDGE,'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe','C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].some(p=>p&&fs.existsSync(p));

/* The status lines of the controller: every Chinese string of a hookCheckMessage, with the two lines it builds from parts written
   out (画面未确认：<reason>, 扫描区未识别到原文，但缺少<what>，暂不判定隐藏成功). A reason that comes from outside the controller (an error
   text of the screen check, the self-check's reason behind 自检未过线…) is not a fixed line and is not listed. */
function statusLines(){
 const source=fs.readFileSync(path.join(ROOT,'core','hook-control.cjs'),'utf8'),found=new Set();
 for(const m of source.matchAll(/hookCheckMessage:([^}]*)/g))for(const q of m[1].matchAll(/'([^']*[\u4e00-\u9fff][^']*)'/g))found.add(q[1]);
 for(const name of ['HIDDEN_REDRAWN','EMBED_FEEDBACK']){const m=new RegExp('const '+name+"='([^']+)'").exec(source);assert.ok(m,name);found.add(m[1]);}
 {const m=/const READ_ON_PURPOSE=why=>why\?'[^']+'\+why:'([^']+)'/.exec(source);assert.ok(m,'READ_ON_PURPOSE');found.add(m[1]);}
 const parts=['画面未确认：','画面读取失败','扫描区未识别到原文，但缺少','原文基线','本句绘制记录','，暂不判定隐藏成功'];
 for(const p of parts)assert.ok(found.delete(p),'the controller still builds its status from 「'+p+'」');
 found.add('画面未确认：画面读取失败');found.add('画面未确认：本句画面检查已暂缓');
 for(const what of ['原文基线','本句绘制记录'])found.add('扫描区未识别到原文，但缺少'+what+'，暂不判定隐藏成功');
 return [...found];
}

const STUB=language=>`<script>window.__TAURI_INTERNALS__={transformCallback:()=>1,invoke:async(cmd,args)=>{const r=args&&args.request||{};
 if(cmd==='service'){if(r.action==='home')return {preferences:{language:'${language}',themeMode:'dark'},games:[]};if(r.action==='ui_state')return {};
  if(r.action==='reader_bootstrap')return {engines:[],native:{}};if(r.action==='reader_message')return {replies:[]};return {};}return null;}};</script>`;
const TYPES={'.js':'text/javascript','.css':'text/css','.html':'text/html; charset=utf-8','.svg':'image/svg+xml','.woff2':'font/woff2','.json':'application/json'};
function serve(language='zh'){const server=http.createServer((req,res)=>{const rel=decodeURIComponent(new URL(req.url,'http://x').pathname),file=path.join(WEB,rel);
 if(!file.startsWith(WEB)||!fs.existsSync(file)||!fs.statSync(file).isFile()){if(/^\/reader\/modules\/[a-z0-9-]+\.js$/.test(rel)){res.writeHead(200,{'content-type':'text/javascript'});return res.end('');}res.writeHead(404);return res.end();}
 let data=fs.readFileSync(file);if(rel==='/reader/index.html')data=Buffer.from(String(data).replace('<head>','<head>'+STUB(language)));
 res.writeHead(200,{'content-type':TYPES[path.extname(file)]||'application/octet-stream'});res.end(data);});
 return new Promise(r=>server.listen(0,'127.0.0.1',()=>r(server)));}

test('the controller has status lines to check',()=>{
 const lines=statusLines();assert.ok(lines.length>=40,'found '+lines.length);
 assert.ok(lines.includes('上次内嵌成功的设置已恢复，从第一句开始替换'));assert.ok(lines.includes('已识别 Naninovel，等待剧情台词流；推进一句后自动内嵌'));
});

test('every status line of the 内嵌 panel reads in the interface language: Chinese, English, Japanese',{skip:!hasEdge&&'Edge not installed',timeout:180000},async t=>{
 const temp=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-hook-status-'));
 t.after(()=>{try{fs.rmSync(temp,{recursive:true,force:true});}catch{}});
 const server=await serve();
 t.after(()=>new Promise(done=>{server.closeAllConnections?.();server.close(()=>done());}));
 const cdp=await startEdge(path.join(temp,'edge'));
 t.after(async()=>{await cdp.stop();await sleep(400);});
 await openAppPage(cdp,'reader',`http://127.0.0.1:${server.address().port}/reader/index.html`);
 await cdp.evaluate(`(async()=>{const b=__megulitChinese;{const O=window.MeguLitOnboarding;if(O)localStorage.setItem(O.KEY,JSON.stringify(O.stop(O.clean(null))));}
  __megulitMode.set('translation');b.galStatus({bound:true,interfaceMode:'translation'});b.toggleGalMenu();await new Promise(r=>setTimeout(r,500));})()`);
 const lines=statusLines();
 /* each line is sent as HookControl.status sends it: the 「暂时不能隐藏原文」 line always goes with hookEmbedUnsupported, every other line without */
 const FEEDBACK=lines.find(l=>l.startsWith('这个游戏暂时不能隐藏原文'));assert.ok(FEEDBACK);
 const shown=lang=>cdp.evaluate(`(async()=>{const w=ms=>new Promise(r=>setTimeout(r,ms)),out=[];window.__megulitI18n.set(${JSON.stringify(lang)});await w(200);
  for(const line of ${JSON.stringify(lines)}){__megulitChinese.galStatus({type:'hookCheck',hookProfile:'embed',hookEmbedUnsupported:line===${JSON.stringify(FEEDBACK)},hookCheckMessage:line});await w(40);
   const n=document.querySelector('[data-hook-message]');out.push(n?n.textContent.trim():null);}
  return out;})()`);
 const zh=await shown('zh'),en=await shown('en'),ja=await shown('ja');
 const untranslated={en:[],ja:[]};
 lines.forEach((line,i)=>{
  assert.equal(zh[i],line,'Chinese interface shows the line as the controller wrote it');
  /* English: no Chinese or Japanese character left. Japanese: not the Chinese line, and written with kana. */
  if(!en[i]||/[\u3040-\u30ff\u3400-\u9fff]/.test(en[i]))untranslated.en.push(line+' -> '+en[i]);
  if(!ja[i]||ja[i]===line||!/[\u3040-\u30ff]/.test(ja[i]))untranslated.ja.push(line+' -> '+ja[i]);
 });
 assert.deepEqual(untranslated,{en:[],ja:[]},'status lines without wording in a language');
 const at=lines.indexOf('上次内嵌成功的设置已恢复，从第一句开始替换');
 assert.equal(en[at],'The settings that embedded last time are restored. Replacement starts from the first line');
 assert.equal(ja[at],'前回埋め込みに成功した設定を復元しました。最初の一文から置き換えます');
});

/* The rest of the 内嵌 panel in an English interface: with the states a session goes through, no Chinese is left in what it shows
   (texts, tooltips, labels). A stream's own name and sample are the game's and are not counted. */
test('the 内嵌 panel shows no Chinese in an English interface',{skip:!hasEdge&&'Edge not installed',timeout:180000},async t=>{
 const temp=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-hook-panel-en-'));
 t.after(()=>{try{fs.rmSync(temp,{recursive:true,force:true});}catch{}});
 const server=await serve('en');
 t.after(()=>new Promise(done=>{server.closeAllConnections?.();server.close(()=>done());}));
 const cdp=await startEdge(path.join(temp,'edge'));
 t.after(async()=>{await cdp.stop();await sleep(400);});
 await openAppPage(cdp,'reader',`http://127.0.0.1:${server.address().port}/reader/index.html`);
 /* an English user's page: the language is stored before the page loads (parts of the panel choose their wording once, at load) */
 await cdp.evaluate(`(()=>{localStorage.setItem('megulit-ui-language','en');const O=window.MeguLitOnboarding;if(O)localStorage.setItem(O.KEY,JSON.stringify(O.stop(O.clean(null))));})()`);
 await openAppPage(cdp,'reader',`http://127.0.0.1:${server.address().port}/reader/index.html?en`);
 const left=await cdp.evaluate(`(async()=>{const w=ms=>new Promise(r=>setTimeout(r,ms)),b=__megulitChinese;
  if(document.documentElement.lang!=='en')return ['page language is '+document.documentElement.lang];
  __megulitMode.set('translation');b.galStatus({bound:true,interfaceMode:'translation'});b.toggleGalMenu();await w(600);
  const stream={id:'1:2:0',name:'TMP_Text',code:'EXHMXF2@Unity.TextMeshPro:TMPro:TMP_Text:set_text:1:JIT:UNITY',sample:'',embeddable:true,selected:true};
  const states=[
   {type:'hook',hookActive:false,hookAvailable:true,processAttached:false,hookThreads:[]},
   {type:'hook',hookActive:true,processAttached:true,streamSelected:true,receivedText:true,hookThreads:[stream,{...stream,id:'1:3:0',selected:false,embeddable:false}]},
   {type:'hookCheck',hookProfile:'embed',hookCheckState:'verified',hookVisualVerified:true,hookCheckedAt:Date.now(),hookCapturedAt:Date.now(),hookCaptureCharacters:21,hookCheckMessage:'游戏原文仍然可见'},
   {type:'hookCheck',hookProfile:'euphoria474',hookCheckState:'checking',hookVisualVerified:false,hookCheckMessage:'台词捕捉成功，正在检查游戏画面'},
   {type:'hookCheck',hookProfile:'read',hookCheckState:'reading',hookCheckMessage:'还没有台词，请在游戏里推进一句'},
   {type:'hookCheck',hookProfile:'off',hookCheckState:'stopped',hookCheckMessage:'Hook 已停止'},
   {type:'hook',textEffectsRead:false,readHint:{why:''},hookActive:true},
  ];
  const seen=new Set(),shown=el=>{for(let n=el;n&&n.nodeType===1;n=n.parentElement){const cs=getComputedStyle(n);if(cs.display==='none'||cs.visibility==='hidden'||n.hidden)return false;}return el.getClientRects().length>0;};
  const scan=()=>{for(const root of document.querySelectorAll('.megulit-hooks')){
    const walk=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);let n;while((n=walk.nextNode())){const v=n.nodeValue.trim();if(/[\u3400-\u9fff]/.test(v)&&shown(n.parentElement))seen.add('text: '+v);}
    for(const el of [root,...root.querySelectorAll('*')])for(const a of ['title','aria-label','placeholder']){const v=el.getAttribute(a)||'';if(/[\u3400-\u9fff]/.test(v)&&shown(el))seen.add(a+': '+v);}}};
  /* every tab of the menu is opened (the panel sits in one of them), every fold in the panel is opened, every state is shown */
  let panels=0;
  for(const tab of [...document.querySelectorAll('.megulit-cn-dialog[open] [data-menu-key]')]){tab.click();await w(250);
   for(const d of document.querySelectorAll('.megulit-hooks details, .megulit-cn-dialog[open] details'))d.open=true;
   if([...document.querySelectorAll('.megulit-hooks')].some(shown))panels++;
   for(const s of states){b.galStatus(s);await w(150);scan();}}
  if(!panels)return ['the panel was never visible'];
  return [...seen];})()`);
 assert.deepEqual(left,[],'Chinese left in the panel');
});

test('switching the interface language with the menu open rewords the 内嵌 panel\'s own labels, and back',{skip:!hasEdge&&'Edge not installed',timeout:180000},async t=>{
 const temp=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-hook-panel-switch-'));
 t.after(()=>{try{fs.rmSync(temp,{recursive:true,force:true});}catch{}});
 const server=await serve();
 t.after(()=>new Promise(done=>{server.closeAllConnections?.();server.close(()=>done());}));
 const cdp=await startEdge(path.join(temp,'edge'));
 t.after(async()=>{await cdp.stop();await sleep(400);});
 await openAppPage(cdp,'reader',`http://127.0.0.1:${server.address().port}/reader/index.html`);
 const seen=await cdp.evaluate(`(async()=>{const w=ms=>new Promise(r=>setTimeout(r,ms)),b=__megulitChinese,out={};{const O=window.MeguLitOnboarding;if(O)localStorage.setItem(O.KEY,JSON.stringify(O.stop(O.clean(null))));}
  __megulitMode.set('translation');b.galStatus({bound:true,interfaceMode:'translation'});b.toggleGalMenu();await w(600);
  const fold=()=>document.querySelector('.megulit-hooks .megulit-trouble summary span')?.textContent||null,auto=()=>{const l=document.querySelector('.megulit-hooks [data-hook-pref=hookAutoStart]')?.closest('label');return l?l.textContent.trim():null;};
  for(const lang of ['zh','en','ja','zh']){window.__megulitI18n.set(lang);await w(300);(out[lang]||(out[lang]=[])).push([fold(),auto()]);}
  return out;})()`);
 assert.deepEqual(seen.en,[['Wrong text or nothing happens?',seen.en[0][1]]]);assert.doesNotMatch(seen.en[0][1],/[぀-ヿ㐀-鿿]/,'English: '+seen.en[0][1]);
 assert.equal(seen.ja[0][0],'文字が違う・反応しない？');assert.match(seen.ja[0][1],/[぀-ヿ]/);
 assert.deepEqual(seen.zh[0],seen.zh[1],'back in Chinese it reads as it did at first');assert.equal(seen.zh[0][0],'文字不对或没反应？');
});

/* 2026-12-03 (owner, test pack combined-1203c, 制服カノジョ３ connected, English and Japanese interface): the 文字来源 card at the top of
   the 内嵌 panel stayed in Chinese: 「文字来源 · 读内存（Hook）」「文本流：… · 直接从游戏内存取字，最准确」「已连上游戏，读到了 40 个字」
   「读内存没取到时，用图形识别兜底」 and its hint. The card (web/reader/modules/source-indicator.js) has the three wordings and chose
   one when the page loaded, before the interface language is known. The page is loaded as the app loads it, the game is connected
   with a text stream as the bridge reports it, and the card is read in each language, in every state of the text source. */
test('the 文字来源 card of a connected game reads in the interface language, and follows a language change',{skip:!hasEdge&&'Edge not installed',timeout:180000},async t=>{
 const temp=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-source-card-'));
 t.after(()=>{try{fs.rmSync(temp,{recursive:true,force:true});}catch{}});
 const server=await serve();
 t.after(()=>new Promise(done=>{server.closeAllConnections?.();server.close(()=>done());}));
 const cdp=await startEdge(path.join(temp,'edge'));
 t.after(async()=>{await cdp.stop();await sleep(400);});
 await openAppPage(cdp,'reader',`http://127.0.0.1:${server.address().port}/reader/index.html`);
 const seen=await cdp.evaluate(`(async()=>{const w=ms=>new Promise(r=>setTimeout(r,ms)),b=__megulitChinese,out={};{const O=window.MeguLitOnboarding;if(O)localStorage.setItem(O.KEY,JSON.stringify(O.stop(O.clean(null))));}
  __megulitMode.set('translation');b.galStatus({bound:true,interfaceMode:'translation'});b.toggleGalMenu();await w(600);
  const stream={id:'1:2:0',name:'TMP_Text',code:'EXHMXF2@Unity.TextMeshPro:TMPro:TMP_Text:set_text:1:JIT:UNITY',sample:'',embeddable:true,selected:true};
  const connected={type:'hook',hookActive:true,processAttached:true,streamSelected:true,receivedText:true,hookCaptureCharacters:40,hookVisualVerified:true,hookThreads:[stream]};
  const states={
   hook:{...connected,textSource:{kind:'hook',stream:'TMP_Text'}},
   hookNoSource:{...connected,textSource:undefined},
   notHidden:{...connected,hookVisualVerified:false,textSource:{kind:'hook',stream:'TMP_Text'}},
   waiting:{...connected,receivedText:false,hookCaptureCharacters:0,textSource:{kind:'hook',stream:'TMP_Text'}},
   script:{...connected,textSource:{kind:'script'}},
   ocrNoStream:{...connected,textSource:{kind:'ocr',reason:'no-stream'}},
   ocrStalled:{...connected,textSource:{kind:'ocr',reason:'stalled'}},
   ocrGarbled:{...connected,textSource:{kind:'ocr',reason:'garbled'}},
   ocrUser:{...connected,textSource:{kind:'ocr',reason:'user'}},
   none:{type:'hook',hookActive:false,processAttached:false,receivedText:false,hookCaptureCharacters:0,hookThreads:[],textSource:{kind:'none'}},
  };
  const shown=el=>{for(let n=el;n&&n.nodeType===1;n=n.parentElement){const cs=getComputedStyle(n);if(cs.display==='none'||cs.visibility==='hidden'||n.hidden)return false;}return el.getClientRects().length>0;};
  /* what the card shows: its visible texts, its label for screen readers, and the 图形识别中 chip on the reading window */
  const read=()=>{const card=[...document.querySelectorAll('.megulit-cn-dialog[open] .megulit-src')].find(shown);if(!card)return null;const texts=[];
   const walk=document.createTreeWalker(card,NodeFilter.SHOW_TEXT);let n;while((n=walk.nextNode())){const v=n.nodeValue.trim();if(v&&shown(n.parentElement))texts.push(v);}
   texts.push('label: '+(card.getAttribute('aria-label')||''));const chip=document.querySelector('.megulit-src-chip');if(chip)texts.push('chip: '+chip.textContent.trim(),'chip tip: '+chip.title);return texts;};
  for(const tab of [...document.querySelectorAll('.megulit-cn-dialog[open] [data-menu-key]')]){tab.click();await w(250);if([...document.querySelectorAll('.megulit-cn-dialog[open] .megulit-src')].some(shown))break;}
  for(const lang of ['zh','en','ja','zh']){window.__megulitI18n.set(lang);await w(300);const pass={};
   for(const [name,s] of Object.entries(states)){b.galStatus(s);await w(120);pass[name]=read();}(out[lang]||(out[lang]=[])).push(pass);}
  return out;})()`);
 const names=Object.keys(seen.zh[0]);assert.equal(names.length,10);
 for(const name of names)assert.ok(Array.isArray(seen.zh[0][name])&&seen.zh[0][name].length>=4,'the card is on screen in state '+name+': '+JSON.stringify(seen.zh[0][name]));
 /* the state the owner looked at */
 assert.deepEqual(seen.zh[0].hook,['文字来源 · 读内存（Hook）','文本流：TMP_Text · 直接从游戏内存取字，最准确','已连上游戏，读到了 40 个字，原文已藏好','读内存没取到时，用图形识别兜底','关闭后只读内存，不会再出现识别错字；但图片里的字（标题卡等）读不到','label: 文字来源']);
 assert.deepEqual(seen.en[0].hook,['Text source · Memory hook','Stream: TMP_Text · Read straight from the game\'s memory, the most accurate','Connected, read 40 characters, original hidden','Fall back to picture recognition when memory reading gets nothing','Off: memory only, no misrecognised characters, but text inside pictures (title cards) is not read','label: Text source']);
 assert.deepEqual(seen.ja[0].hook,['テキストの取得元 · メモリ読み取り（フック）','ストリーム：TMP_Text · ゲームのメモリから直接取得。最も正確です','接続済み、40 文字を読み取りました、原文は非表示です','メモリから取れないとき画面認識で補う','オフ：メモリのみ。誤認識は出ませんが、画像内の文字（タイトルカード等）は読めません','label: テキストの取得元']);
 /* every state: English has no Chinese or Japanese character or full-width punctuation left, Japanese is
    not the Chinese text (the state the owner saw is compared word for word above), and back in Chinese the card reads as it did at first */
 const left={en:[],ja:[]};
 for(const name of names){
  seen.en[0][name].forEach(v=>{if(/[　-ヿ㐀-鿿＀-￯]/.test(v))left.en.push(name+': '+v);});
  seen.ja[0][name].forEach((v,i)=>{if(v===seen.zh[0][name][i])left.ja.push(name+': '+v);});
 }
 assert.deepEqual(left,{en:[],ja:[]},'texts of the card without wording in a language');
 assert.deepEqual(seen.zh[1],seen.zh[0],'back in Chinese');
});
