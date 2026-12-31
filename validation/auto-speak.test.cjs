'use strict';
// Auto read-aloud after a lookup or selection (user, 2026-11-09): a voice setting, off by default, saved like the
// others; the word card says where to turn it on without taking extra space.
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {cleanV4}=require('../core/v4-config.cjs');

test('aivisAutoSpeak is a saved boolean that defaults to off',()=>{
 assert.equal(cleanV4({}).aivisAutoSpeak,false);
 assert.equal(cleanV4({aivisAutoSpeak:true}).aivisAutoSpeak,true);
 assert.equal(cleanV4({aivisAutoSpeak:'yes'}).aivisAutoSpeak,false);
});

test('the voice page has the switch, the card speaks once and hints where the switch is',async t=>{
 const field=require('../services/settings-schema.cjs').fields.find(f=>f.scope==='speech'&&f.key==='aivisAutoSpeak');
 assert.equal(field.type,'boolean');
 let chromium;
 try{({chromium}=require('./helpers/playwright.cjs'));}catch{return t.skip('playwright-core unavailable');}
 const browser=await chromium.launch({channel:'msedge',headless:true});
 t.after(()=>browser.close());
 const page=await browser.newPage();
 await page.route('**/*',route=>route.fulfill({contentType:'text/html',body:'<div class="megulit-learning-panel"></div>'}));
 await page.goto('http://speech.test/');
 await page.clock.install({time:new Date('2026-01-01T00:00:00Z')});
 await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
 await page.evaluate(()=>{
  const b=window.__megulitChinese={};
  window.spoken=[];
  window.Audio=class {play(){window.spoken.push(window.spokenWord);}pause(){}};
  window.__megulitTranslateRequest=raw=>{
   const {type,action,id,args}=JSON.parse(raw);
   if(type!=='v4')return;
   if(action==='speak')window.spokenWord=[args.studyLanguage,args.text,args.start,args.end];
   const result={load:{aivisAutoSpeak:false,ankiGameMedia:false},configure:args,word:{surface:args.text},speak:{data:'AA=='},speakersCached:[]};
   b.v4Deliver(id,result[action]||{},'');
  };
 });
 await page.addScriptTag({path:path.resolve(__dirname,'../web/reader/modules/v4.js')});
 const toggle=page.getByRole('checkbox',{name:'点读或选中单词后自动朗读'});
 assert.equal(await toggle.isChecked(),false);
 const lookup=async(studyLanguage,start=0)=>{
  await page.evaluate(args=>{
   document.querySelector('.megulit-selection-card')?.remove();
   const card=document.createElement('div');card.className='megulit-selection-card';
   card.innerHTML='<header><span>词典</span></header><div class="megulit-word-heading"><strong>行</strong></div><footer></footer>';
   document.body.append(card);
   window.__megulitChinese.decorateWordActions(card,args,{entries:[{id:1}]});
  },{text:'行行',start,end:start+1,studyLanguage});
  await page.clock.runFor(1);
  return page.evaluate(()=>window.spoken);
 };
 assert.deepEqual(await lookup('ja'),[]);
 assert.equal(await page.locator('.megulit-autospeak-hint').innerText(),'Alt+T → 语音 可开启自动朗读');
 /* the card is filled a second time once a study dictionary arrives */
 await page.evaluate(()=>{const card=document.querySelector('.megulit-selection-card');window.__megulitChinese.decorateWordActions(card,{text:'行行',start:0,end:1,studyLanguage:'ja'},{entries:[{id:1}]});});
 assert.equal(await page.locator('.megulit-autospeak-hint').count(),1,'said once in a card');
 await page.evaluate(()=>{window.__heldI18n=window.__megulitI18n;window.__megulitI18n={...window.__heldI18n,get:()=>'en'};});
 await lookup('ja');
 assert.match(await page.locator('.megulit-autospeak-hint').innerText(),/^Alt\+T → Voice/);
 await page.evaluate(()=>{window.__megulitI18n=window.__heldI18n;});
 await toggle.check();
 const first=['ja','行行',0,1];
 assert.deepEqual(await lookup('ja'),[first]);
 assert.deepEqual(await lookup('ja'),[first],'redrawing the same card must not repeat speech');
 assert.deepEqual(await lookup('zh'),[first,['zh','行行',0,1]],'a different language has its own reading');
 assert.deepEqual(await lookup('zh',1),[first,['zh','行行',0,1],['zh','行行',1,2]]);
});
