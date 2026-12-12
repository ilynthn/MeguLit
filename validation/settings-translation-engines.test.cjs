// SPDX-License-Identifier: GPL-3.0-or-later
/* 翻译 page (2026-12-07, owner: 「翻译这边是真丑的可以。。。根本不知道该调什么 太他妈乱了」「好多东西都是盲操」). The real web/ UI in
   headless Edge on a temporary root: the engine is picked from cards grouped as 免费 / API / 本地模型 instead of a type switch and
   a dropdown that disagreed; a stored engine of any kind comes up lit on its card; a card saves the same provider value the
   dropdown did; 试译 says what went wrong; the context fold shows which lines are sent; 学习者语言 shows the translation language;
   后台准备加密剧本 moved to 内嵌与 Hook, is still found by the search and still saved as translation.scriptColdRun; the other
   translation settings still save under their own keys. */
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {openAppPage}=require('./helpers/edge-page-ready.cjs');
const {startEdge,startService,startWeb}=require('./library-views-perf.cjs');
const {fields}=require('../services/settings-schema.cjs');

const hasEdge=[process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file=>file&&fs.existsSync(file));
const providers=fields.find(f=>f.scope==='translation'&&f.key==='provider').options;
const LOCAL=['sakura','llamacpp','ollama','lmstudio','localapi'],RUNTIMES=['builtin','ollama','lmstudio','custom'];
const kindOf=v=>['google','microsoft'].includes(v)?'free':LOCAL.includes(v)||RUNTIMES.includes(v)?'local':'api';

async function open(t,prefs){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-translation-engines-'));process.env.MEGULIT_WORK=root;
 fs.mkdirSync(path.join(root,'data','config'),{recursive:true});fs.writeFileSync(path.join(root,'data','config','preferences.json'),JSON.stringify({language:'zh',...prefs}));
 const service=startService(root);let server,browser;
 t.after(async()=>{await browser?.stop();server?.close();await service.stop();await fs.promises.rm(root,{recursive:true,force:true,maxRetries:10,retryDelay:150});});
 server=await startWeb(service);browser=await startEdge(path.join(root,'edge'));
 await browser.send('Page.addScriptToEvaluateOnNewDocument',{source:"localStorage.setItem('megulit-settings-section','general')"});
 await openAppPage(browser,'home',`http://127.0.0.1:${server.address().port}/`);
 await browser.evaluate(`(async()=>{const deadline=Date.now()+60000;window.__sleep=ms=>new Promise(r=>setTimeout(r,ms));
  window.__wait=async(read,what)=>{let v;while(!(v=read())){if(Date.now()>deadline)throw Error('Timed out waiting for '+what);await __sleep(50);}return v;};
  window.__quiet=()=>document.querySelectorAll('dialog:not(.profile-panel)').forEach(d=>{try{d.close();}catch{}d.remove();});
  window.__open=async id=>{__quiet();(await __wait(()=>document.querySelector('.settings-nav [data-section="'+id+'"]'),'the '+id+' button')).click();
   await __wait(()=>document.querySelector('.settings-content form.settings-compact [data-page-panel]')&&document.querySelector('.settings-nav [data-section="'+id+'"].active'),id);await __sleep(300);__quiet();};
  await window.__megulitTest.navigate('settings');await __wait(()=>document.querySelector('.settings-nav [data-section]'),'the settings');return 1;})()`);
 const prefsNow=()=>JSON.parse(fs.readFileSync(path.join(root,'data','config','preferences.json'),'utf8'));
 return {root,browser,prefsNow};
}
const until=async(read,what)=>{for(let i=0;i<200;i++){const v=read();if(v)return v;await new Promise(r=>setTimeout(r,50));}throw Error('Timed out waiting for '+what);};

test('every engine is one card in its group; a stored engine comes up lit; a card saves the provider',{skip:!hasEdge,timeout:300000},async t=>{
 const {browser,prefsNow}=await open(t,{provider:'deepl'});
 const page=await browser.evaluate(`(async()=>{await __open('translation');const c=document.querySelector('.settings-content'),form=c.querySelector('form');
  const cards=[...c.querySelectorAll('.tr-card')].map(b=>({engine:b.dataset.engine||b.dataset.runtime,group:b.closest('[data-engine-group]')?.dataset.engineGroup||(b.closest('.tr-more-list')?'api':''),pressed:b.getAttribute('aria-pressed'),shown:b.checkVisibility()}));
  const more=Object.fromEntries([...c.querySelectorAll('.tr-more-title')].map(h=>[h.textContent,[...h.nextElementSibling.querySelectorAll('.tr-card')].map(b=>b.dataset.engine)]));
  const out={cards,more,provider:form.elements.namedItem('provider').value,now:c.querySelector('.tr-now').textContent,typeSwitch:!!c.querySelector('.translation-types'),
   dropdownShown:!!form.elements.namedItem('provider').closest('.select-control')?.checkVisibility(),intro:c.querySelector('.tr-intro')?.textContent||''};
  c.querySelector('.tr-card[data-runtime=builtin]').click();await __sleep(900);const litCard=c.querySelector('.tr-card[aria-pressed=true]');out.afterLocal={provider:form.elements.namedItem('provider').value,lit:litCard.dataset.engine||litCard.dataset.runtime,
   localFold:!!c.querySelector('[name=localContext]').closest('.sc-topic')?.checkVisibility(),keyPanel:!c.querySelector('.key-panel').hidden};
  c.querySelector('.tr-card[data-engine=deepseek]').click();await __sleep(900);out.afterApi={provider:form.elements.namedItem('provider').value,localFold:!!c.querySelector('[name=localContext]').closest('.sc-topic')?.checkVisibility(),keyPanel:!c.querySelector('.key-panel').hidden};
  return out;})()`);
 /* every schema option but the local ones, once, in the group its kind says; the local engines are one card for each runtime
    (2026-12-12: the runtime first, then its model) */
 const shownOptions=providers.filter(o=>(!o.hidden||o.value==='deepl')&&!LOCAL.includes(o.value));
 assert.deepEqual(page.cards.map(c=>c.engine).sort(),[...shownOptions.map(o=>o.value),...RUNTIMES].sort());
 for(const c of page.cards)assert.equal(c.group,kindOf(c.engine),`${c.engine} sits under ${c.group}`);
 /* the stored engine (DeepL, folded under 更多 API) is lit and its fold opened; only one card is lit */
 assert.deepEqual(page.cards.filter(c=>c.pressed==='true').map(c=>c.engine),['deepl']);
 assert.equal(page.cards.find(c=>c.engine==='deepl').shown,true);
 /* under 更多 API: the chat models apart from the machine translation APIs (DeepL is not a language model) */
 assert.ok(page.more['机器翻译'].includes('deepl')&&page.more['机器翻译'].includes('bing'),JSON.stringify(page.more));assert.ok(page.more['大模型'].includes('qwen')&&!page.more['大模型'].includes('deepl'),JSON.stringify(page.more));
 assert.equal(page.provider,'deepl');assert.match(page.now,/DeepL/);
 assert.equal(page.typeSwitch,false,'no type switch above the cards');assert.equal(page.dropdownShown,false,'no second engine dropdown');
 assert.match(page.intro,/游戏里字幕下方的译文/);
 assert.deepEqual(page.afterLocal,{provider:'sakura',lit:'builtin',localFold:true,keyPanel:false});
 assert.deepEqual(page.afterApi,{provider:'deepseek',localFold:false,keyPanel:true});
 await until(()=>prefsNow().provider==='deepseek','the card to save the provider');
});

test('old stored engines of each kind map to their card',{skip:!hasEdge,timeout:300000},async t=>{
 for(const provider of ['google','ollama','qwen']){
  const {browser}=await open(t,{provider});
  const lit=await browser.evaluate(`(async()=>{await __open('translation');const b=document.querySelector('.tr-card[aria-pressed=true]');return {engine:b?.dataset.engine||b?.dataset.runtime,shown:!!b?.checkVisibility()};})()`);
  assert.deepEqual(lit,{engine:provider,shown:true},provider);
 }
});

test('试译, the context view, the learner language, and the moved setting',{skip:!hasEdge,timeout:300000},async t=>{
 const {browser,prefsNow}=await open(t,{provider:'deepseek',contextLines:8,contextChars:3000});
 const page=await browser.evaluate(`(async()=>{await __open('translation');const c=document.querySelector('.settings-content'),form=c.querySelector('form');
  /* no key saved: 试译 says the key is the problem */
  c.querySelector('.tr-test-button').click();await __wait(()=>c.querySelector('.tr-test-state').dataset.state!=='testing'&&c.querySelector('.tr-test-state').dataset.state!=='idle','the try');
  const out={tryState:c.querySelector('.tr-test-state').dataset.state,tryText:c.querySelector('.tr-test-state').textContent,keyNote:c.querySelector('.tr-key-state').textContent};
  /* the context view: 8 lines asked, the sample's four previous lines all sent; at 2 lines only the last two */
  const view=()=>({sent:[...c.querySelectorAll('.cv-lines li')].map(li=>li.dataset.state),ticks:c.querySelectorAll('.cv-strip i[data-state=sent]').length,caption:c.querySelector('.cv-caption').textContent});
  out.at8=view();const lines=form.elements.namedItem('contextLines');lines.value='2';lines.dispatchEvent(new Event('input',{bubbles:true}));out.at2=view();
  const on=form.elements.namedItem('contextEnabled');on.checked=false;on.dispatchEvent(new Event('change',{bubbles:true}));out.off=view();on.checked=true;on.dispatchEvent(new Event('change',{bubbles:true}));
  /* the learner language says what the translation reads like, at once */
  const sub=()=>form.elements.namedItem('learnerLanguage').closest('.settings-row').querySelector('.sc-sub').textContent;out.zh=sub();
  c.querySelector('.sc-seg[aria-label="学习者语言"] [data-value=en]').click();out.en=sub();
  out.moved=!!form.elements.namedItem('scriptColdRun');
  await __sleep(900);return out;})()`);
 assert.equal(page.tryState,'key',page.tryText);assert.match(page.tryText,/密钥/);assert.match(page.keyNote,/还没有保存密钥/);
 assert.deepEqual(page.at8.sent,['sent','sent','sent','sent','now']);assert.equal(page.at8.ticks,8);assert.match(page.at8.caption,/前面 8 句/);
 assert.deepEqual(page.at2.sent,['off','off','sent','sent','now']);assert.equal(page.at2.ticks,2);
 assert.deepEqual(page.off.sent,['off','off','off','off','now']);assert.match(page.off.caption,/上下文翻译已关闭/);
 assert.match(page.zh,/早上好/);assert.match(page.en,/Good morning/);
 assert.equal(page.moved,false,'后台准备加密剧本 is no longer on the 翻译 page');
 /* the other translation settings keep their keys and values (the form saves them as before) */
 await until(()=>prefsNow().learnerLanguage==='en'&&prefsNow().contextLines===2,'the translation form to save');
 const saved=prefsNow();assert.equal(saved.provider,'deepseek');assert.equal(saved.contextEnabled,true);assert.equal(saved.contextChars,3000);
 assert.notEqual(saved.scriptColdRun,false,'the moved setting keeps its default while the translation form saves');

 /* 后台准备加密剧本: found by the search, shown on 内嵌与 Hook, saved as translation.scriptColdRun */
 const label=fields.find(f=>f.key==='scriptColdRun').label.zh;
 const moved=await browser.evaluate(`(async()=>{__quiet();const s=document.querySelector('.settings-search');s.value=${JSON.stringify(label)};s.dispatchEvent(new Event('input'));
  const hit=await __wait(()=>[...document.querySelectorAll('.settings-search-results [data-result]')].find(b=>b.querySelector('span').textContent===${JSON.stringify(label)}),'the search hit');hit.click();
  const input=await __wait(()=>document.querySelector('.settings-content [data-search-key=scriptColdRun] input'),'the moved switch');await __sleep(300);
  const out={section:document.querySelector('.settings-nav [data-section].active')?.dataset.section,shown:input.checkVisibility(),checked:input.checked};
  input.checked=false;input.dispatchEvent(new Event('change',{bubbles:true}));await __wait(()=>!input.disabled,'the save');return out;})()`);
 assert.deepEqual(moved,{section:'embedding',shown:true,checked:true});
 await until(()=>prefsNow().scriptColdRun===false,'scriptColdRun to be saved');
});
