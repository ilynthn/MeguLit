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

test('设置 › 辞典与解释 lists the dictionaries that exist, downloads one and deletes it after a second click',async t=>{
  const r=await rig(t,{en:english(),zh:chinese()});
  const ui=await openMain(t,q=>q.action==='pack_status'?r.packs.status():act(r,q),{section:'dictionary'});if(!ui)return;const {page,errors,clean}=ui;
  await page.evaluate(()=>{window.__megulitTest.navigate('settings');});
  const row=language=>page.locator(`.study-dicts [data-language=${language}]`);
  /* 设置页第一次打开要现载十几个模块，慢的机器上不止 12 秒，和首页开机同一个上限 */await row('en').waitFor({timeout:30000});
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
