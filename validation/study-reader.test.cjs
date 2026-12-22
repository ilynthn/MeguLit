// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const {openReader} = require('./helpers/study-reader.cjs');
const original = '明日もここで会いましょう。', english = 'Let’s meet here again tomorrow.';
const top = '.megulit-hook-reader .sentence-text', lower = '.megulit-hook-reader .megulit-cn-output';

test('spaces and literal s survive a study projection onto a kana placement',async t=>{
 const rig=await openReader(t);if(!rig)return;
 const {page,send}=rig,text='Stars shine so softly.',original='星が　きれいですね。';
 await send({hookSource:text,hookActive:true,hookSequence:1,hookSourceOrigin:'hook',
  studyLine:{text,original,languages:['en','ja'],assist:{text:original}}});
 await page.waitForFunction(text=>window.__megulitChinese.studyLine?.text===text,text);
 const garbled=await page.evaluate(async original=>{
  const b=window.__megulitChinese;
  b.textPlaceMode({on:true,game:'test'});
  b.textPlace({id:1,text:original,client:[1088,640],rects:[...original].map((_,i)=>[90+i*28,440,28,28])});
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  return document.body.classList.contains('megulit-place-garbled');
 },original);
 assert.equal(garbled,false);
 assert.equal(await page.locator(top).innerText(),text);
});

test('Japanese tools follow the displayed fallback language, including unknown originals',async t=>{
 const calls=[];
 const {Reader}=require('../services/reader.cjs');
 const fs=require('node:fs'),root=fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(),'study-tools-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const reader=new Reader({root,folder:root,launchChoice:{id:'story',mode:'learn',languages:['ja','en']},
  config:()=>({}),learning:()=>({request:async command=>{calls.push(command);return [];}}),
  studyLearning:{request:()=>[]}});
 reader.gameId='story';
 const rig=await openReader(t,r=>r.type==='learningRequest'?reader.message(r):{replies:[]});
 if(!rig)return;
 const {page}=rig;
 const probe=displayLanguage=>{
  reader.studyLine={languages:['ja','en'],displayLanguage};
  return page.evaluate(async tag=>{
  const b=window.__megulitChinese;
  b.studyLine={languages:['ja','en'],displayLanguage:tag};
  b.applyGalPreferences({furigana:true},{preview:true});
  b.prefetchRuby('銀行');
  await b.localLookup('lookup_at_position',{text:'銀行',position:0});
  },displayLanguage);
 };
 for(const tag of ['zh-Hant','fr',''])await probe(tag);
 assert.deepEqual(calls,[]);
 await probe('ja-JP');
 assert.ok(calls.includes('lookup_at_position'));
 assert.ok(calls.includes('tokenize_text'));
});

test('reader keeps the default Japanese DOM and draws a clear clickable study line above a blurred assist line', async t=>{
  const rig = await openReader(t);
  if (!rig) return;
  const {page,send,calls,errors} = rig;
  const source = {hookSource:original, hookActive:true,hookSequence:1,hookSourceOrigin:'hook'};
  const view = () => page.evaluate(([top,lower])=>{
    const sentence = document.querySelector(top), tr = document.querySelector(lower);
    const chars = [...sentence.querySelectorAll('.char-token')];
    return {text:chars.map(c=>c.textContent).join(''),hits:chars.filter(c=>getComputedStyle(c).pointerEvents!=='none').length,
      translation:tr.textContent,lowerHits:tr.querySelectorAll('.char-token').length,
      font:getComputedStyle(sentence).fontSize,lowerFont:getComputedStyle(tr).fontSize,leading:getComputedStyle(sentence).lineHeight,
      vertical:tr.getBoundingClientRect().top >= sentence.getBoundingClientRect().top,
      blurred:getComputedStyle(tr).filter.includes('blur('),upperBlur:getComputedStyle(sentence).filter.includes('blur(')};
  },[top,lower]);
  await send(source);
  await page.waitForFunction(()=>window.__megulitChinese.current && window.__megulitChinese.sourceText);
  await page.evaluate(()=>window.__megulitChinese.deliver(window.__megulitChinese.serial,'明天也在这里见吧。',false,'',{target:'zh',source:'official'}));
  await page.waitForFunction(()=>!document.querySelector('.megulit-hook-reader .megulit-typewriter-pending'));
  const legacy = await view();
  assert.equal(legacy.text,original);
  assert.equal(legacy.hits,[...original].length);
  assert.equal(legacy.translation,'明天也在这里见吧。');
  assert.equal(legacy.blurred,false);
  const shots = process.env.MEGULIT_STUDY_SHOTS;
  const shot = name => shots && page.screenshot({path:require('node:path').join(shots,name+'.png'),clip:{x:0,y:320,width:1088,height:320}});
  await shot('study-before');
  await page.evaluate(()=>window.__megulitChinese.restoreGalSettings({translationBlur:true}));
  const previous = calls.filter(c=>c.text && c.id && !c.type).length;
  for (let index=0;index<20;index++) {
    const sequence = index+2;
    const languages = index%2 ? ['ja','en'] : ['en','ja'];
    const [text,translation] = index%2 ? [original,english] : [english,original];
    const studyLine = {original,text,languages,hookSequence:sequence,source:'script',assist:{text:translation,source:'script'}};
    await send({...source,hookSource:text,hookSequence:sequence,studyLine,hookRecovering:true});
    await page.waitForFunction(value=>document.querySelector('.megulit-hook-reader .megulit-cn-output')?.textContent===value,translation,{timeout:2500});
    const visible = await view();
    assert.deepEqual(visible,{...legacy,text,translation,hits:[...text].length,blurred:true,lowerHits:0,upperBlur:false,vertical:true});
    if (index===0) {
      await shot('study-en-ja');
      await send({type:'call',method:'deliverBackfill',args:[text,'wrong','better',{target:'ja'}]});
      assert.equal((await view()).translation,translation);
      const box = await page.locator(lower).boundingBox();
      await page.mouse.move(box.x+12,box.y+box.height/2);
      await page.waitForFunction(()=>!getComputedStyle(document.querySelector('.megulit-hook-reader .megulit-cn-output')).filter.includes('blur('));
      await shot('study-revealed');
      await page.mouse.move(8,8);
      await page.waitForFunction(()=>getComputedStyle(document.querySelector('.megulit-hook-reader .megulit-cn-output')).filter.includes('blur('));
    }
  }
  assert.equal(calls.filter(c=>c.text && c.id && !c.type).length,previous);
  await page.evaluate(()=>window.__megulitChinese.restoreGalSettings({translationBlur:false}));
  await send({...source,hookSequence:30,hookRecovering:true});
  await page.waitForFunction(()=>!document.documentElement.classList.contains('megulit-translation-blur'));
  assert.equal((await view()).blurred,false);
  assert.deepEqual(errors,[]);
});

test('学习模式实时预览译文模糊开关，下一句继续使用所选状态',async t=>{
 const rig=await openReader(t);if(!rig)return;
 const {page,send}=rig;
 await page.evaluate(()=>window.__megulitChinese.restoreGalSettings({translationBlur:true}));
 const next=async (text,n)=>send({hookSource:text,hookActive:true,hookSequence:n,hookSourceOrigin:'hook',
  studyLine:{original:text,text,languages:['ja','zh'],hookSequence:n,assist:{text:'明天见',source:'patch'}}});
 await next(original,1);
 await page.waitForFunction(()=>document.documentElement.classList.contains('megulit-translation-blur'));
 await page.evaluate(()=>window.__megulitChinese.toggleGalMenu());
 await page.waitForFunction(()=>document.querySelector('[name=galTranslationBlur]'));
 await page.evaluate(()=>document.querySelector('[name=galTranslationBlur]').click());
 assert.equal(await page.evaluate(()=>document.documentElement.classList.contains('megulit-translation-blur')),false);
 await next('またね。',2);
 await page.waitForFunction(()=>window.__megulitChinese.studyLine?.hookSequence===2);
 assert.equal(await page.evaluate(()=>document.documentElement.classList.contains('megulit-translation-blur')),false);
});

test('学习模式对话记录保留配对译文和来源，迟到的配对只更新同一句',async t=>{
 const rig=await openReader(t);if(!rig)return;
 const {page,send}=rig;
 for(const [n,text,tr] of [[1,original,'明天也在这里见吧。'],[2,'またね。','']]){
  await send({hookSource:text,hookActive:true,hookSequence:n,hookSourceOrigin:'hook',
   studyLine:{original:text,text,languages:['ja','zh'],hookSequence:n,assist:{text:tr,source:'patch'}}});
  await page.waitForFunction(v=>window.__megulitChinese.sourceText===v,text);
 }
 await page.evaluate(()=>{const b=window.__megulitChinese;
  b.studyAssist(2,'またね。',{text:'下次见。',source:'patch'});
  b.studyAssist(1,'またね。',{text:'错句',source:'patch'});b.openBacklog();});
 await page.waitForFunction(()=>document.querySelectorAll('.megulit-log-tr').length>=2);
 assert.deepEqual(await page.evaluate(()=>[...document.querySelectorAll('.megulit-log-tr')].map(n=>n.textContent)),['明天也在这里见吧。','下次见。']);
 await page.waitForFunction(()=>localStorage.getItem('megulit-backlog-session'));
 assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('megulit-backlog-session')).map(e=>e.origin?.source)),['patch','patch']);
});
