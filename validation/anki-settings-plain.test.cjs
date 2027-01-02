'use strict';
// SPDX-License-Identifier: GPL-3.0-or-later
/* 2026-12-12 设置 → 学习 → Anki 制卡 in plain words: the deck and note type are 「卡片存进哪个单词本」 and 「卡片模板」 in all three languages,
   the page opens with what Anki is and the 「连上 Anki」 guide, the template sits under 高级, and with Anki not reachable the word book
   and template pickers say so and offer 「连接 Anki」 (real main window in headless Edge; Anki's address is a closed port). */
const {openAppPage}=require('./helpers/edge-page-ready.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),test=require('node:test'),{pathToFileURL}=require('node:url');
const {startService,startWeb,startEdge}=require('./library-views-perf.cjs');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const SHOTS=process.env.MEGULIT_SHOTS||'';

test('the deck and template are named in plain words in Chinese, English and Japanese',async()=>{
 const {fields}=require('../services/settings-schema.cjs'),field=key=>fields.find(f=>f.scope==='anki'&&f.key===key).label;
 assert.deepEqual(field('ankiDeck'),{zh:'卡片存进哪个单词本',en:'Word book for new cards',ja:'カードを入れる単語帳'});
 assert.deepEqual(field('ankiModel'),{zh:'卡片模板（正反面长什么样）',en:'Card template (what the front and back show)',ja:'カードのテンプレート（表と裏の見た目）'});
 const {fieldHelp}=await import(pathToFileURL(path.join(__dirname,'..','web','settings-help.js')).href);
 for(const [key,words] of [['ankiDeck',['相当于一本单词本','word book','単語帳']],['ankiModel',['笔记类型','note type','ノートタイプ']],['ankiPath',['通常会自动找到','Usually found','通常は自動']],['ankiUrl',['MeguLit 靠它和 Anki 说话','talk to Anki','やり取り']]])
  ['zh','en','ja'].forEach((l,i)=>assert.ok(String(fieldHelp('anki',key,l)).includes(words[i]),`${key} ${l}: ${fieldHelp('anki',key,l)}`));
 const {ANKI_PLAIN}=await import(pathToFileURL(path.join(__dirname,'..','web','anki-settings-plain.js')).href);
 for(const [name,value] of Object.entries(ANKI_PLAIN)){const v=typeof value==='function'?value('6'):value;for(const l of ['zh','en','ja'])assert.ok(String(v[l]||'').trim(),`${name}.${l}`);}
 assert.match(ANKI_PLAIN.intro.zh,/Anki 是一个背单词软件/);
});

test('with Anki not reachable the word book and template pickers say so and offer to connect',async t=>{
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'megu-anki-plain-'));const root=path.join(temp,'root');fs.mkdirSync(root);
 const service=startService(root);let web,edge;
 t.after(async()=>{await edge?.stop();web?.close();await service.stop();await sleep(300);fs.rmSync(temp,{recursive:true,force:true,maxRetries:3,retryDelay:200});});
 await service.call({action:'settings_save',scope:'anki',values:{ankiUrl:'http://127.0.0.1:9/',ankiAutoStart:false,ankiPath:''}});
 web=await startWeb(service);
 try{edge=await startEdge(path.join(temp,'edge'));}catch(error){if(error.message==='EDGE_NOT_FOUND')return t.skip('Edge unavailable');throw error;}
 const {send,evaluate}=edge;
 const until=async(what,expr,ms=60000)=>{const end=Date.now()+ms;for(;;){const v=await evaluate(expr).catch(()=>false);if(v)return v;assert.ok(Date.now()<end,what);await sleep(200);}};
 await openAppPage(edge,'home',`http://127.0.0.1:${web.address().port}/#%7B%7D`);await sleep(1200);
 await evaluate(`(()=>{document.querySelectorAll('dialog').forEach(d=>{try{d.close();}catch{}d.remove();});return 1;})()`);
 await until('the settings tab',`(()=>{const b=[...document.querySelectorAll('button,a')].find(e=>/^(设置|Settings)$/.test(e.textContent.trim()));if(!b)return false;b.click();return true;})()`);
 await until('Anki 制卡',`(()=>{const b=document.querySelector('.settings-nav [data-section=anki]');if(!b)return false;b.click();return true;})()`);
 const page=await until('the offline hint',`(()=>{const c=document.querySelector('.main .settings-content'),hint=c?.querySelector('[data-anki-offline]');if(!hint)return false;
  const form=c.querySelector('#advanced-settings-form'),deck=c.querySelector('select[data-anki-pick=ankiDeck]'),model=c.querySelector('select[data-anki-pick=ankiModel]'),intro=c.querySelector('.anki-plain-intro');
  return {hint:hint.textContent,connect:!!hint.querySelector('[data-anki-connect]'),deck:deck&&{disabled:deck.disabled,value:deck.value},model:model&&{disabled:model.disabled,folded:!!model.closest('details')},
   introFirst:!!intro&&intro.compareDocumentPosition(form)===Node.DOCUMENT_POSITION_FOLLOWING,guideAfterIntro:intro?.nextElementSibling?.classList.contains('settings-guide')||false,
   text:c.textContent.includes('制卡牌组')||c.textContent.includes('笔记类型 MeguLit'),gold:c.querySelector('.pv-deck-name')?.textContent||''};})()`);
 if(SHOTS){fs.mkdirSync(SHOTS,{recursive:true});const r=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(SHOTS,'anki-offline.png'),Buffer.from(r.data,'base64'));}
 assert.match(page.hint,/Anki 没打开或还没连上/);assert.equal(page.connect,true,'连接 Anki button');
 assert.deepEqual(page.deck,{disabled:true,value:'MeguLit'},'the word book picker shows the current one and waits for Anki');
 assert.deepEqual(page.model,{disabled:true,folded:true},'the template picker is under 高级');
 assert.equal(page.introFirst,true,'the note on what Anki is comes before the settings');
 assert.equal(page.guideAfterIntro,true,'the 连上 Anki guide follows it');
 assert.equal(page.text,false,'no 制卡牌组 / 笔记类型 jargon on the page');
 assert.equal(page.gold,'存进单词本「MeguLit › 游戏 › 作品名」');
 /* 检查 Anki 连接 answers in plain words */
 await evaluate(`(()=>{[...document.querySelectorAll('.anki-tools button')].find(b=>/检查 Anki 连接/.test(b.textContent)).click();return 1;})()`);
 const said=await until('the check result',`document.querySelector('.anki-check-result[data-state=bad]')?.textContent||''`);
 assert.match(said,/没连上 Anki：Anki 没有打开，或者 Anki 里还没装 AnkiConnect 插件/);
});

test('with Anki running the word book and template pickers list what Anki has',async t=>{
 /* a stand-in AnkiConnect on a local port: the decks and note types the pickers should offer */
 const http=require('node:http');const asked=[];let profiles=['Anna'],open='Anna',back=require('../core/anki.cjs').BACK;
 const anki=http.createServer((req,res)=>{let body='';req.on('data',d=>body+=d).on('end',()=>{const {action,params}=JSON.parse(body||'{}');asked.push(action);if(action==='loadProfile')open=params.name;
  const result={version:6,deckNames:open==='Ben'?['Ben の単語']:['MeguLit','日本語::N2'],getProfiles:profiles,getActiveProfile:open,getMediaDirPath:path.join(temp,open,'collection.media'),modelNames:['MeguLit','Basic'],modelTemplates:{'日本語':{Front:'',Back:back}}}[action]??null;res.setHeader('content-type','application/json');res.end(JSON.stringify({result,error:null}));});});
 await new Promise(r=>anki.listen(0,'127.0.0.1',r));
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'megu-anki-plain-on-'));const root=path.join(temp,'root');fs.mkdirSync(root);
 const service=startService(root);let web,edge;
 t.after(async()=>{await edge?.stop();web?.close();await service.stop();anki.close();await sleep(300);fs.rmSync(temp,{recursive:true,force:true,maxRetries:3,retryDelay:200});});
 await service.call({action:'settings_save',scope:'anki',values:{ankiUrl:`http://127.0.0.1:${anki.address().port}/`,ankiAutoStart:false,ankiPath:'',ankiDeck:'日本語::N2'}});
 assert.deepEqual(await service.call({action:'anki_choices'}),{connected:true,decks:['MeguLit','日本語::N2'],models:['MeguLit','Basic']},'the service answers anki_choices');
 back='{{Word}} <b>{{Meaning}}</b>';/* and then the user writes a back of their own in Anki */
 web=await startWeb(service);
 try{edge=await startEdge(path.join(temp,'edge'));}catch(error){if(error.message==='EDGE_NOT_FOUND')return t.skip('Edge unavailable');throw error;}
 const {evaluate}=edge;
 const until=async(what,expr,ms=60000)=>{const end=Date.now()+ms;for(;;){const v=await evaluate(expr).catch(()=>false);if(v)return v;assert.ok(Date.now()<end,what);await sleep(200);}};
 await openAppPage(edge,'home',`http://127.0.0.1:${web.address().port}/#%7B%7D`);await sleep(1200);
 await evaluate(`(()=>{document.querySelectorAll('dialog').forEach(d=>{try{d.close();}catch{}d.remove();});return 1;})()`);
 await until('the settings tab',`(()=>{const b=[...document.querySelectorAll('button,a')].find(e=>/^(设置|Settings)$/.test(e.textContent.trim()));if(!b)return false;b.click();return true;})()`);
 await until('Anki 制卡',`(()=>{const b=document.querySelector('.settings-nav [data-section=anki]');if(!b)return false;b.click();return true;})()`);
 const pickers=await until('the pickers',`(()=>{const c=document.querySelector('.main .settings-content'),deck=c?.querySelector('select[data-anki-pick=ankiDeck]'),model=c?.querySelector('select[data-anki-pick=ankiModel]');
  if(!deck||!model||deck.disabled)return false;const list=s=>[...s.options].map(o=>o.textContent.trim());return {deck:list(deck),chosen:deck.value,model:list(model),offline:!!c.querySelector('[data-anki-offline]')};})()`);
 assert.deepEqual(pickers.deck.slice(0,2),['MeguLit','日本語::N2']);assert.match(pickers.deck.at(-1),/新建/);
 assert.equal(pickers.chosen,'日本語::N2','the saved word book is the one shown');
 assert.deepEqual(pickers.model.slice(0,2),['MeguLit','Basic']);
 assert.equal(pickers.offline,false,'no 「连接 Anki」 hint while Anki answers');
 /* 2026-12-31: the switch cannot change a back the user wrote, and says so when it is turned on */
 const note=`(()=>{const n=document.querySelector('.main .anki-edited-back');return n?{text:n.textContent,seen:n.getClientRects().length>0}:null;})()`;
 assert.equal((await until('the note',note)).seen,false,'nothing to say while the switch is off');
 await evaluate(`document.querySelector('.main #advanced-settings-form').elements.namedItem('ankiAutoplay').click()`);
 const said=await until('the note is shown',`(()=>{const v=${note};return v?.seen&&v;})()`,15000);
 assert.match(said.text,/改过这个卡片模板的背面。MeguLit 会原样保留/);
 if(SHOTS){fs.mkdirSync(SHOTS,{recursive:true});await edge.send('Emulation.setFocusEmulationEnabled',{enabled:true});await evaluate(`document.querySelectorAll('dialog').forEach(d=>{try{d.close();}catch{}d.remove();});document.querySelector('.main .anki-edited-back').scrollIntoView({block:'center'})`);await sleep(1500);const r=await edge.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(SHOTS,'anki-edited-back.png'),Buffer.from(r.data,'base64'));}
 /* 2027-01-02: choosing between Anki's own profiles is here and nowhere else, and only when there is something to choose */
 assert.equal(await evaluate(`!!document.querySelector('.main [data-anki-user]')`),false,'one profile: nothing about profiles');
 profiles=['Anna','Ben'];
 await evaluate(`document.querySelector('.settings-nav [data-section=study]').click()`);await sleep(300);
 await until('Anki 制卡 again',`(()=>{const b=document.querySelector('.settings-nav [data-section=anki]');if(!b)return false;b.click();return true;})()`);
 assert.deepEqual(await until('the profile select',`(()=>{const s=document.querySelector('.main [data-anki-user]');return s&&{names:[...s.options].map(o=>o.textContent),now:s.value};})()`),{names:['Anna','Ben'],now:'Anna'});
 if(SHOTS){await sleep(800);const r=await edge.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(SHOTS,'anki-user.png'),Buffer.from(r.data,'base64'));}
 const tall=await evaluate(`(c=>c.scrollHeight-c.clientHeight)(document.querySelector('.main .settings-content'))`);console.log('# scroll',tall);
 await evaluate(`(()=>{const s=document.querySelector('.main [data-anki-user]');s.value='Ben';s.dispatchEvent(new Event('change',{bubbles:true}));return 1;})()`);
 await until('the word books of the other profile',`/已切换到「Ben」/.test(document.querySelector('.main .anki-user-said')?.textContent)&&[...document.querySelectorAll('.main select[data-anki-pick=ankiDeck] option')].some(o=>o.value==='Ben の単語')`);
 assert.equal(open,'Ben');
});
