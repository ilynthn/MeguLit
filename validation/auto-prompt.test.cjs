// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {openAppPage} = require('./helpers/edge-page-ready.cjs');
/* 2026-11-29 the per-game prompt written from the game profile (core/game-prompt.cjs). Owner: 「启用api的话自动根据游戏写好提示词
   写进独立提示词里面啊」. Written when the box is empty (or still holds the last one written, unedited); what the user wrote is never
   replaced, new lines are offered in Alt+T to append. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const tmp=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'megulit-auto-prompt-'));
test.after(()=>fs.rmSync(tmp,{recursive:true,force:true,maxRetries:10,retryDelay:300}));
const memory=require('../core/game-memory.cjs'),prompts=require('../core/game-prompt.cjs');

const PROFILE={schema:1,title:{ja:'WHITE ALBUM2'},characters:[
 {id:'c1',name:'春希',reading:'はるき',gender:'m',firstPerson:['俺'],calls:{'雪菜':'雪菜','かずさ':'かずさ'},lines:900},
 {id:'c2',name:'雪菜',reading:'せつな',gender:'f',firstPerson:['わたし'],calls:{'春希':'春希くん'},tics:['よね'],lines:700},
 {id:'c3',name:'かずさ',gender:'f',firstPerson:['あたし'],calls:{'春希':'春希'},lines:600},
 {id:'c4',name:'通行人',lines:0}],
 terms:[{id:'t1',ja:'峰城大付属',kind:'org',count:40},{id:'t2',ja:'大崩落',reading:'グラン・フォルテ',kind:'term',count:30},{id:'t3',ja:'ベッド',kind:'',count:90},{id:'t4',ja:'軽音楽同好会',zh:'轻音乐同好会',kind:'org',count:5}]};
const view=v=>memory.view(memory.clean(v,'w1'));

test('the draft names the main cast with how they speak and address each other, the fixed renderings, and no loanwords',()=>{
 const zh=prompts.draft(view(PROFILE),{title:'WHITE ALBUM2'});
 assert.match(zh,/^【由游戏档案自动生成，可直接修改】/);assert.match(zh,/游戏：WHITE ALBUM2/);
 assert.match(zh,/- 春希（はるき，男）：自称「俺」；称呼雪菜为「雪菜」、かずさ为「かずさ」/);
 assert.match(zh,/- 雪菜（せつな，女）：自称「わたし」；称呼春希为「春希くん」；口癖「よね」/);
 assert.doesNotMatch(zh,/通行人/,'a name never heard speaking is left out');
 assert.match(zh,/轻音乐同好会/);assert.match(zh,/峰城大付属/);assert.match(zh,/大崩落（グラン・フォルテ）/);
 assert.doesNotMatch(zh,/ベッド/,'an untyped katakana word (a loanword) is not a term');
 const en=prompts.draft(view(PROFILE),{lang:'en'});
 assert.match(en,/refers to self as 「わたし」/);assert.doesNotMatch(en,/[\u4e00-\u9fff]{2,}为|称呼/,'English instructions');
 assert.equal(prompts.draft(view({schema:1,characters:[],terms:[]})),'','nothing to say: no prompt');
 const big=view({schema:1,characters:Array.from({length:40},(_,i)=>({id:'c'+i,name:'登場人物'+i,firstPerson:['私'],style:'とても丁寧に話す。'.repeat(10),lines:100-i})),terms:Array.from({length:60},(_,i)=>({id:'t'+i,ja:'用語'+i,kind:'place',count:5}))});
 assert.ok(prompts.draft(big).length<=prompts.LIMITS.chars,'kept short');
});

test('written when empty or unedited; never over the user\'s text, and what they removed or turned down stays out',()=>{
 assert.deepEqual(prompts.decide('',{},'A\nB'),{action:'write',text:'A\nB'});
 assert.deepEqual(prompts.decide('A\nB',{text:'A\nB'},'A\nB\nC'),{action:'write',text:'A\nB\nC'},'the last draft, unedited: updated');
 assert.deepEqual(prompts.decide('A\nB',{text:'A\nB'},'A\nB'),{action:'none'});
 assert.deepEqual(prompts.decide('',{text:'A\nB'},'A\nB\nC'),{action:'none'},'emptied after a draft was written: cleared on purpose, not written again');
 assert.deepEqual(prompts.decide('my own\nB',{text:'A\nB'},'A\nB\nC'),{action:'suggest',lines:['C']},'A was deleted from the draft: not offered back');
 assert.deepEqual(prompts.decide('my own\nB',{text:'A\nB',ignored:['C']},'A\nB\nC'),{action:'none'},'turned down before');
 assert.deepEqual(prompts.decide('my own\nB',{text:'A\nB',ignored:['C']},'A\nB\nC\nD'),{action:'suggest',lines:['D']},'only the new line, not the turned-down one again');
 assert.deepEqual(prompts.decide('mine\n- 春希（はるき）：自称「俺」',{text:'x'},'人物：\n- 春希（はるき）：自称「俺」；口癖「な」\n- かずさ：自称「あたし」'),{action:'suggest',lines:['人物：','- かずさ：自称「あたし」']},'a changed line about someone already described is not added next to it');
 assert.deepEqual(prompts.decide('x',{},''),{action:'none'});
 assert.deepEqual(prompts.newLines('人物：\n- a',['人物：','- a','- b','术语对照：','专有名词：','- y'].join('\n')),['- b','专有名词：','- y'],'a heading only with something new under it');
});

/* the reader's host side: a Reader with only what these methods use */
function reader(provider='deepseek'){
 const root=fs.mkdtempSync(path.join(tmp,'r-')),folder=path.join(root,'data','config');fs.mkdirSync(folder,{recursive:true});
 const {Reader}=require('../services/reader.cjs'),events=[];
 const r=Object.create(Reader.prototype);Object.assign(r,{root,folder,workKey:'',events,emit:(_,e)=>events.push(e),prefs:()=>({provider,learnerLanguage:'zh'})});
 r.setWorkPrompt('w1');memory.save(root,'w1',PROFILE);return r;
}
const stored=r=>JSON.parse(fs.readFileSync(path.join(r.folder,'game-translation-prompts.json'),'utf8'))['w1'];

test('after a build, an empty prompt is written and the page told; with Google nothing is written',()=>{
 const r=reader();
 assert.equal(r.applyGamePrompt('w1').action,'write');
 assert.match(stored(r),/春希（はるき，男）/);assert.equal(r.workPrompt,stored(r));
 assert.ok(r.events.some(e=>e.type==='workTranslationPrompt'&&e.prompt===stored(r)),'the open Alt+T page gets it');
 const g=reader('google');assert.equal(g.applyGamePrompt('w1'),null);assert.equal(fs.existsSync(path.join(g.folder,'game-translation-prompts.json')),false,'a free engine does not read the prompt');
 assert.equal(r.applyGamePrompt('other'),null,'only for the bound game');
});

test('the user edits it; a later build offers only the new lines; 追加 is done in the page, 不用了 keeps them from coming back',()=>{
 const r=reader();r.applyGamePrompt('w1');
 r.saveWorkPrompt('w1','我自己写的：语气要轻松');
 memory.save(r.root,'w1',{...PROFILE,characters:[...PROFILE.characters,{id:'c5',name:'小春',firstPerson:['私'],calls:{'春希':'春希先輩'},lines:300}]});
 r.events.length=0;const next=r.applyGamePrompt('w1');
 assert.equal(next.action,'suggest');assert.equal(stored(r),'我自己写的：语气要轻松','the user\'s text is untouched');
 const offer=r.events.find(e=>e.type==='workPromptSuggestion');assert.deepEqual(offer.lines,['人物（人名和称呼全篇保持一致）：','- 小春：自称「私」；称呼春希为「春希先輩」'],'only what is new since the last draft');
 assert.deepEqual(prompts.readAuto(r.folder).w1.suggestion,offer.lines,'kept for the next time Alt+T loads');
 r.answerPromptSuggestion('w1',true,offer.lines);
 assert.equal(stored(r),'我自己写的：语气要轻松','the host does not write: the page put the lines in the box, the user saves the form');
 assert.equal(prompts.readAuto(r.folder).w1.suggestion,undefined,'answered');
 /* turned down: the same lines are not offered at the next build */
 const s=reader();s.applyGamePrompt('w1');s.saveWorkPrompt('w1','mine');
 memory.save(s.root,'w1',{...PROFILE,characters:[...PROFILE.characters,{id:'c5',name:'小春',firstPerson:['私'],lines:300}]});
 const o=s.applyGamePrompt('w1');assert.equal(o.action,'suggest');
 s.answerPromptSuggestion('w1',false,o.lines);assert.equal(stored(s),'mine');
 s.events.length=0;assert.equal(s.applyGamePrompt('w1').action,'none');assert.ok(!s.events.some(e=>e.type==='workPromptSuggestion'));
 /* cleared on purpose */
 const c=reader();c.applyGamePrompt('w1');c.saveWorkPrompt('w1','');assert.equal(c.applyGamePrompt('w1').action,'none');assert.equal(stored(c),undefined,'not written again');
});

test('the build job hands the finished profile to the reader',async()=>{
 const job=require('../services/game-memory-job.cjs'),calls=[];
 const r={root:path.join(tmp,'job'),workKey:'w1',emit:()=>{},applyGamePrompt:key=>calls.push(key)};
 job.schedule(r,{key:'w1',exe:'',game:null},{delay:1,build:async()=>({characters:[],terms:[]})});
 await new Promise(res=>setTimeout(res,50));assert.deepEqual(calls,['w1']);
});

/* the Alt+T card, in the real reader page in headless Edge */
const hasEdge=[process.env.MEGULIT_EDGE,'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe','C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].some(p=>p&&fs.existsSync(p));
const STUB=`(()=>{window.__sent=[];localStorage.clear();
 window.__TAURI_INTERNALS__={transformCallback:()=>1,invoke:async(cmd,args)=>{if(cmd!=='service')return null;const r=args&&args.request||{};
  if(r.action==='home')return {preferences:{language:'zh',themeMode:'dark'},games:[]};if(r.action==='ui_state')return {};
  if(r.action==='reader_bootstrap')return {engines:[],native:{}};
  if(r.action==='reader_message'){window.__sent.push(r.message||{});return {replies:[]};}return {};}};})();`;
test('Alt+T shows the offer under the prompt box; 追加 answers the host and hides it',{skip:!hasEdge&&'Edge unavailable',timeout:120000},async t=>{
 const {startService,startWeb,startEdge}=require('./library-views-perf.cjs'),sleep=ms=>new Promise(r=>setTimeout(r,ms));
 const temp=fs.mkdtempSync(path.join(tmp,'edge-')),root=path.join(temp,'root');fs.mkdirSync(root);
 const service=startService(root);let web,edge;
 t.after(async()=>{await edge?.stop();web?.close();await service.stop();await sleep(300);});
 web=await startWeb(service);edge=await startEdge(path.join(temp,'edge'));
 const {send,evaluate}=edge;
 const until=async(js,ms=60000)=>{
  const end=Date.now()+ms;
  while(Date.now()<end){
   const value=await evaluate(js);
   if(value)return value;
   await sleep(200);
  }
  throw new Error('timed out waiting for '+js);
 };
 await send('Emulation.setFocusEmulationEnabled',{enabled:true}).catch(()=>{});
 await send('Page.addScriptToEvaluateOnNewDocument',{source:STUB});
 await openAppPage(edge, 'reader', `http://127.0.0.1:${web.address().port}/reader/index.html`);
 await evaluate('window.__megulitChinese.galStatus({bound:true,interfaceMode:"translation"});window.__megulitChinese.workTranslationPrompt("work-1","我自己写的：语气要轻松")');
 /* the offer arrives at startup, before Alt+T was ever opened (the replay on loadGalPreferences) */
 await evaluate("window.__megulitChinese.workPromptSuggestion({key:'work-1',lines:['人物（人名和称呼全篇保持一致）：','- 小春：自称「私」；称呼春希为「春希先輩」']})");
 await evaluate('window.__megulitChinese.toggleGalMenu()');
 // A pending surface already has a form. Wait for the menu to finish unfolding before scrolling or aiming a click.
 await until("document.querySelector('.megulit-cn-dialog[open]:not([data-surface-pending], .megulit-menu-enter) [data-menu-key=translate]')?.checkVisibility({visibilityProperty:true})");
 await evaluate('document.querySelector(".megulit-cn-dialog[open] [data-menu-key=translate]").click()');
 await until("!!document.querySelector('.megulit-cn-dialog[open] [name=provider]')");
 await evaluate("(()=>{const s=document.querySelector('.megulit-cn-dialog[open] [name=provider]');s.value='deepseek';s.dispatchEvent(new Event('change',{bubbles:true}));})()");
 await until("document.querySelector('[data-prompt-suggestion] button')?.checkVisibility({visibilityProperty:true})");
 const card=await evaluate("(()=>{const c=document.querySelector('[data-prompt-suggestion]'),r=c.getBoundingClientRect();return {hidden:c.hidden,h:r.height,text:c.textContent,afterBox:!!c.previousElementSibling?.querySelector?.('[name=galTranslationPrompt]')}})()");
 assert.equal(card.hidden,false,'the offer made before the menu opened is shown');assert.ok(card.h>40);assert.match(card.text,/2 条新内容/);assert.match(card.text,/小春/);assert.ok(card.afterBox,'right under the prompt box, outside its label');
 /* typing not yet saved survives a prompt the host sends meanwhile */
 await evaluate("(()=>{const t=document.querySelector('[name=galTranslationPrompt]');t.value='我自己写的：语气要轻松\\n正在打字';t.dispatchEvent(new Event('input',{bubbles:true}));})()");
 await evaluate('window.__megulitChinese.workTranslationPrompt("work-1","【由游戏档案自动生成，可直接修改】")');
 assert.equal(await evaluate("document.querySelector('[name=galTranslationPrompt]').value"),'我自己写的：语气要轻松\n正在打字','the typing is kept');
 const b=await until(`(()=>{
  const button=document.querySelector('[data-prompt-suggestion] button');
  button.scrollIntoView({block:'center',behavior:'instant'});
  const r=button.getBoundingClientRect(), x=r.x+r.width/2, y=r.y+r.height/2;
  return document.elementFromPoint(x,y)===button && {x,y};
 })()`);
 if(process.env.MEGULIT_SHOT){const shot=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(process.env.MEGULIT_SHOT,Buffer.from(shot.data,'base64'));}
 await send('Input.dispatchMouseEvent',{type:'mousePressed',x:b.x,y:b.y,button:'left',buttons:1,clickCount:1});await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:b.x,y:b.y,button:'left',buttons:0,clickCount:1});
 assert.equal(await evaluate("document.querySelector('[name=galTranslationPrompt]').value"),'我自己写的：语气要轻松\n正在打字\n人物（人名和称呼全篇保持一致）：\n- 小春：自称「私」；称呼春希为「春希先輩」','追加 appends after what is in the box, typing included');
 const answer=await until("window.__sent.find(m=>m.type==='workPromptSuggestionAnswer')");
 assert.deepEqual({key:answer.key,accept:answer.accept,lines:answer.lines.length},{key:'work-1',accept:true,lines:2},'the host is told which lines were taken');
 assert.equal(await evaluate("document.querySelector('[data-prompt-suggestion]').hidden"),true,'and the card goes away');
 /* an offer for one game goes when another is bound */
 await evaluate("window.__megulitChinese.workPromptSuggestion({key:'work-1',lines:['- x']})");assert.equal(await evaluate("document.querySelector('[data-prompt-suggestion]').hidden"),false);
 await evaluate('window.__megulitChinese.workTranslationPrompt("work-2","")');assert.equal(await evaluate("document.querySelector('[data-prompt-suggestion]').hidden"),true,'another game: the old offer is gone');
 // Finish the new game's profile only after the open form has displayed its empty prompt.
 const boxValue="document.querySelector('.megulit-cn-dialog[open] [name=galTranslationPrompt]').value";
 assert.equal(await evaluate(boxValue),'');
 const host=reader();
 host.setWorkPrompt('work-2');
 memory.save(host.root,'work-2',PROFILE);
 assert.equal(host.applyGamePrompt('work-2').action,'write');
 const draft=host.events.at(-1);
 assert.equal(draft.type,'workTranslationPrompt');
 await evaluate(`window.__megulitChinese.workTranslationPrompt(${JSON.stringify(draft.key)},${JSON.stringify(draft.prompt)})`);
 assert.match(await evaluate(boxValue),/人物（人名和称呼全篇保持一致）：\n- 春希（はるき，男）：自称「俺」/,'the open Alt+T field receives the late cast');
});
