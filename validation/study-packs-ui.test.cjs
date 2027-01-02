// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* The offer to download a study dictionary, on the shipped pages: the word card, 学习 › 词典 and 设置 › 辞典与解释.
   Before: the word card answered 未找到完整词条 to every English word, with no way to get the dictionary. */
const fs=require('node:fs'),test=require('node:test'),assert=require('node:assert/strict');
const {packsLib,english,chinese,rig,openMain}=require('./helpers/study-packs.cjs');
const act=(r,q)=>q.action?.startsWith('study_dict_')?packsLib[q.action.slice(11)](r.packs,q.studyLanguage):null;

for(const [locale,said,go,cancel] of [['zh',/英语词典还没下载（约 \d+ MB）/,'下载词典','取消'],['en',/The English dictionary isn't downloaded yet \(about \d+ MB\)/,'Download dictionary','Cancel'],['ja',/英語の辞書はまだダウンロードしていません/,'辞書をダウンロード','やめる']])
test(`word card (${locale}): says the dictionary is missing, downloads on the click, shows the word in the same card`,async t=>{
  const r=await rig(t,{en:english()}),{Reader}=require('../services/reader.cjs');
  const runtime={root:r.home,folder:r.home,libraryOnly:()=>false,emit(){},config:()=>({ankiGameMedia:false}),studyLearning:r.learning,launchChoice:{id:'book',mode:'learn',languages:['en','zh']},call:async q=>act(r,q)};
  const reader=new Reader(runtime);reader.gameId='book';
  const ui=await require('./helpers/study-reader.cjs').openReader(t,m=>m.type==='learningRequest'||m.type==='v4'&&['word','studyDict'].includes(m.action)?reader.message(m):{replies:[]},locale);
  if(!ui)return;const {page,send,errors}=ui,text='The issue.';
  const studyLine=reader.studyLine={original:text,text,languages:['en','zh'],displayLanguage:'en',hookSequence:1,assist:{text:'问题。',source:'script'}};
  await send({hookSource:text,hookActive:true,hookSequence:1,hookSourceOrigin:'hook',hookRecovering:true,studyLine});
  await page.waitForFunction(()=>window.__megulitChinese.studyLine?.hookSequence===1);
  await page.locator('.megulit-hook-reader .sentence-text .char-token').nth(5).click();
  const card=page.locator('.megulit-selection-card'),offer=card.locator('.megulit-study-dict'),button=offer.locator('button');
  await button.waitFor();assert.match(await offer.innerText(),said);assert.equal(await button.innerText(),go);
  assert.equal(await card.locator('.megulit-local-entry>.megulit-muted').isVisible(),false,'not both sentences at once');
  assert.equal(new Set(await card.evaluate(c=>[...c.querySelectorAll('.megulit-study-dict p,.megulit-study-dict button,.megulit-translation-origin')].map(e=>getComputedStyle(e).fontFamily))).size,1,'same typeface as the rest of the card');
  assert.equal(r.serve.ranges.length,0,'nothing is fetched before the click');
  r.serve.slow=1;await button.click();await page.waitForFunction(label=>document.querySelector('.megulit-study-dict button')?.textContent===label,cancel);
  assert.equal(await offer.locator('.megulit-study-dict-bar').isVisible(),true);
  await button.click();await page.waitForFunction(label=>document.querySelector('.megulit-study-dict button')?.textContent===label,go);
  r.serve.slow=0;await r.settle();await button.click();
  await card.getByText('an important question').waitFor({timeout:20000});
  assert.equal(await offer.count(),0);assert.match(await card.innerText(),/问题/);
  assert.equal(await card.count(),1);assert.deepEqual(errors,[]);
});

test('学习 › 词典 offers the chosen language, answers the waiting search, and does not search again for ever',async t=>{
  const r=await rig(t,{en:english(),zh:chinese()});let searches=0;
  const ui=await openMain(t,q=>{if(q.action==='dictionary'){searches++;return require('../services/study-learning.cjs').dictionary(r.home,{studyLearning:r.learning},q.query,q.studyLanguage,'zh');}return act(r,q);});
  if(!ui)return;const {page,errors,clean}=ui;
  await page.evaluate(()=>window.__megulitOpenLookup(''));await page.locator('#lookup-form').waitFor();await clean();
  const pick=language=>page.evaluate(v=>{const s=document.querySelector('#lookup-form select[name=studyLanguage]');s.value=v;s.dispatchEvent(new Event('change',{bubbles:true}));},language);
  const ask=async word=>{await page.fill('#lookup-input',word);await page.evaluate(()=>document.querySelector('#lookup-form').requestSubmit(document.querySelector('#lookup-form button[value=local]')));};
  await pick('en');const offer=page.locator('#lookup-results .megulit-study-dict');await offer.waitFor();await clean();
  await ask('issue');await offer.waitFor();assert.match(await page.locator('#lookup-results').innerText(),/英语词典还没下载/);
  await offer.locator('button').click();await page.locator('#lookup-results').getByText('an important question').first().waitFor({timeout:20000});
  const before=searches;await ask('qwertyuiop');await page.waitForTimeout(700);
  assert.equal(searches,before+1);assert.equal(await offer.count(),0);
  await pick('ja');await page.waitForTimeout(200);assert.equal(await offer.count(),0);assert.deepEqual(errors,[]);
});

/* Opens 设置 › 辞典与解释. setup runs before the page loads. A row that never comes fails with what the page shows, not only 「Timeout」 */
async function openSettings(t,r,{setup=async()=>{},answer=()=>null,meanwhile=async()=>{}}={}){
  const lost=[],said=[];
  const ui=await openMain(t,async q=>await answer(q)??(q.action==='pack_status'?r.packs.status():act(r,q)),{section:'dictionary',setup:async page=>{
    page.on('requestfailed',q=>lost.push(new URL(q.url()).pathname));page.on('console',m=>{if(['error','warning'].includes(m.type()))said.push(m.text().slice(0,300));});await setup(page);}});
  if(!ui)return null;const {page,errors}=ui,row=language=>page.locator(`.study-dicts [data-language=${language}]`);
  await page.evaluate(()=>{window.__megulitTest.navigate('settings');});await meanwhile(page);
  try{await row('en').first().waitFor({timeout:30000});}catch(error){
    const shown=await page.evaluate(()=>({route:window.__megulitRoute().route,settings:!!document.querySelector('.settings-layout'),section:document.querySelector('.settings-nav .active')?.textContent,
      panels:document.querySelectorAll('.study-dicts').length,panel:document.querySelector('.study-dicts')?.outerHTML.slice(0,300),text:document.querySelector('#main')?.innerText.slice(0,200)})).catch(e=>e.message);
    throw Error('学习词典没有出来：'+JSON.stringify({shown,lost,errors,said},null,1),{cause:error});}
  return {...ui,row};
}
/* the first request for a file fails, or comes late; every other request goes on to the page's own files */
const fault=(file,act)=>async page=>{let n=0;const route=page.route.bind(page);page.route=(url,handler)=>route(url,async r=>{if(new URL(r.request().url()).pathname===file&&!n++&&await act(r))return;return handler(r);});};

for(const [file,name] of [['/study-dictionaries.js','学习词典'],['/reader/modules/study-dictionary.js','学习词典的文字'],['/user-dicts.js','我的辞典']])
test(`设置 › 辞典与解释: ${name} still appears when its file fails to load once`,async t=>{
  const r=await rig(t,{en:english()}),ui=await openSettings(t,r,{setup:fault(file,async q=>{await q.abort();return true;})});if(!ui)return;
  await ui.page.locator('.user-dicts').waitFor({timeout:15000});
  assert.deepEqual([await ui.page.locator('.study-dicts').count(),await ui.page.locator('.user-dicts').count()],[1,1]);
  assert.equal(await ui.page.evaluate(()=>!!(document.querySelector('.study-dicts').compareDocumentPosition(document.querySelector('.user-dicts'))&Node.DOCUMENT_POSITION_FOLLOWING)),true,'学习词典 stays above 我的辞典, whichever loads first');
});

test('设置 › 辞典与解释: redrawn while its panels are still loading, each panel is there once',async t=>{
  const r=await rig(t,{en:english()});let open;const held=new Promise(done=>{open=done;});
  const ui=await openSettings(t,r,{setup:fault('/user-dicts.js',async()=>{await held;}),meanwhile:async page=>{
    const button=page.locator('.settings-nav [data-section=dictionary]');await button.waitFor({state:'attached',timeout:30000});await button.evaluate(b=>b.click());await page.waitForTimeout(600);open();}});
  if(!ui)return;await ui.page.locator('.user-dicts').first().waitFor({timeout:15000});await ui.page.waitForTimeout(500);
  assert.deepEqual([await ui.page.locator('.study-dicts').count(),await ui.page.locator('.user-dicts').count()],[1,1]);
});

test('设置: an answer that comes after the 12 s limit still draws the page',async t=>{
  const r=await rig(t,{en:english()}),bridge=require('../services/bridge.cjs');let asked=0;
  /* the page's own 12 s limit, run in 0.3 s */
  const ui=await openSettings(t,r,{setup:page=>page.addInitScript(()=>{const real=window.setTimeout;window.setTimeout=(f,ms,...a)=>real(f,ms===12000&&window.__short?300:ms,...a);}),
    answer:async q=>{if(q.action!=='settings_get')return null;asked++;const data=await bridge.dispatch(q);await new Promise(done=>setTimeout(done,2500));return data;},
    meanwhile:async page=>{await page.evaluate(()=>{window.__short=true;window.__megulitTest.navigate('settings');});await page.locator('#retry').waitFor({timeout:12000});}});
  if(!ui)return;assert.ok(asked>0);assert.equal(await ui.page.locator('#retry').count(),0,'the notice is gone once the page is drawn');
});

test('设置 › 辞典与解释 lists the dictionaries that exist, downloads one and deletes it after a second click',async t=>{
  const r=await rig(t,{en:english(),zh:chinese()});
  const ui=await openSettings(t,r);if(!ui)return;const {page,errors,clean,row}=ui;
  await clean();assert.equal(await page.locator('.study-dicts .rpk-row').count(),2,'Korean has no signed pack here, so it is not listed');
  assert.match(await row('en').innerText(),/没下载/);
  await row('en').locator('[data-sdict=download]').click();await row('en').locator('[data-sdict=remove]').waitFor({timeout:20000});
  assert.match(await row('en').innerText(),/已下载/);
  await row('en').locator('[data-sdict=remove]').click();assert.equal(r.state('en').state,'installed','one click only asks');
  await row('en').getByText('确认删除').click();await row('en').locator('[data-sdict=download]').waitFor();
  assert.equal(r.state('en').state,'missing');assert.deepEqual(errors,[]);
});

test('word card: a dictionary that fails the signature check says so and offers no pointless retry',async t=>{
  const r=await rig(t,{en:english()}),{Reader}=require('../services/reader.cjs');
  const manifest=JSON.parse(fs.readFileSync(r.manifest,'utf8'));manifest.packs['study-en'].size++;fs.writeFileSync(r.manifest,JSON.stringify(manifest));
  const runtime={root:r.home,folder:r.home,libraryOnly:()=>false,emit(){},config:()=>({ankiGameMedia:false}),studyLearning:r.learning,launchChoice:{id:'book',mode:'learn',languages:['en','zh']},call:async q=>act(r,q)};
  const reader=new Reader(runtime);reader.gameId='book';
  const ui=await require('./helpers/study-reader.cjs').openReader(t,m=>m.type==='learningRequest'||m.type==='v4'&&['word','studyDict'].includes(m.action)?reader.message(m):{replies:[]});
  if(!ui)return;const {page,send}=ui,text='The issue.';
  const studyLine=reader.studyLine={original:text,text,languages:['en','zh'],displayLanguage:'en',hookSequence:1,assist:{text:'问题。',source:'script'}};
  await send({hookSource:text,hookActive:true,hookSequence:1,hookSourceOrigin:'hook',hookRecovering:true,studyLine});
  await page.waitForFunction(()=>window.__megulitChinese.studyLine?.hookSequence===1);
  await page.locator('.megulit-hook-reader .sentence-text .char-token').nth(5).click();
  const offer=page.locator('.megulit-selection-card .megulit-study-dict'),button=offer.locator('button');
  await button.waitFor();await button.click();
  await offer.getByText('这份词典没通过检查').waitFor();assert.equal(await button.isVisible(),false);
});
