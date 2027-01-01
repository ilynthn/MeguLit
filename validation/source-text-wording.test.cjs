// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2027-01-01 (maintainer: Alt+T 「译文位置」 says 日文下面 / 日文上面; it should say 原文): MeguLit also reads English and other games, so the
   line the game shows is 原文 / Original / 原文 and its translation 译文 / Translation / 訳文. The Alt+T text page and 设置 → 文字与注音 are opened
   in the three languages and every label, option, tab, title and hint on them is read. Former names still find the settings in the search. */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {withReader,openMenu,hasEdge,menu}=require('./helpers/altt-reader.cjs');
const {openAppPage}=require('./helpers/edge-page-ready.cjs');
const {startEdge,startService,startWeb}=require('./library-views-perf.cjs');
const {fields}=require('../services/settings-schema.cjs');
const LANGS=['zh','en','ja'],NAMED=/日文|日语|中文|日本語|中国語|Japanese|Chinese/;
/* the kind of a Japanese font, not the language of the game's line: MS Mincho is a 日文明朝 face whatever the game */
const ALLOWED=[/^MS Mincho（日文明朝）/,/^MS Gothic（日文黑体）/,/系统字体 · 日文(黑体|明朝体)/,/system font · Japanese (Gothic|Mincho)/];
const named=texts=>[...new Set(texts)].filter(text=>NAMED.test(text)&&!ALLOWED.some(ok=>ok.test(text)));
/* every own text and tooltip under the element, hidden tabs and folded parts included */
const READ=`root=>[root,...root.querySelectorAll('*')].filter(n=>!n.closest('style,script')).flatMap(n=>[...[...n.childNodes].filter(c=>c.nodeType===3).map(c=>c.data.trim()),n.title,n.dataset.tooltip,n.getAttribute('aria-label')]).filter(Boolean)`;
const shots=process.env.MEGULIT_WORDING_SHOTS;
const shot=async(cdp,name)=>{if(shots)fs.writeFileSync(path.join(shots,name+'.png'),Buffer.from((await cdp.send('Page.captureScreenshot',{format:'png'})).data,'base64'));};
const wide=async cdp=>{await cdp.send('Emulation.setFocusEmulationEnabled',{enabled:true});await cdp.send('Emulation.setDeviceMetricsOverride',{width:1920,height:1080,deviceScaleFactor:1,mobile:false,screenWidth:1920,screenHeight:1080});};

test('Alt+T text page names the original and the translation, not one language',{skip:!hasEdge&&'Edge not installed',timeout:120000},async()=>{
 await withReader(async(cdp,load)=>{
  await load();await wide(cdp);await openMenu(cdp,'text');
  const found={},untranslated={};let chinese;
  for(const lang of LANGS){
   await cdp.evaluate(`(async()=>{window.__megulitI18n.set('${lang}');await new Promise(r=>setTimeout(r,500));})()`);
   const texts=await cdp.evaluate(`(${READ})(document.querySelector('${menu} [data-menu-category=text]:not(button)'))`);
   assert.ok(texts.length>150,lang+': the page was read');
   found[lang]=named(texts);
   /* the hints under the fonts: none may stay the same Chinese sentence in the other languages */
   const hints=await cdp.evaluate(`[...document.querySelectorAll('${menu} [data-menu-category=text]:not(button) :is([data-text-japanese],[data-text-chinese],[data-text-game-font]) small')].flatMap(n=>[...n.childNodes]).filter(n=>n.nodeType===3&&n.data.trim()).map(n=>n.data.trim())`);
   if(lang==='zh'){chinese=hints;assert.ok(hints.some(text=>text.startsWith('带「原版」字样的')),'the hint under the font is on the page');}else untranslated[lang]=hints.filter(text=>chinese.includes(text));
   if(shots)for(const key of ['japanese','chinese','spacing']){
    await cdp.evaluate(`(async()=>{[...document.querySelectorAll('${menu} .mg-subtabs[data-ac-id=text] button')].at(${['japanese','chinese','ruby','colours','spacing'].indexOf(key)}).click();await new Promise(r=>setTimeout(r,400));})()`);
    for(const at of ['top','bottom']){await cdp.evaluate(`(async()=>{document.querySelector('${menu} .megulit-menu-content').scrollTo({top:${at==='top'?0:99999},behavior:'instant'});await new Promise(r=>setTimeout(r,300));})()`);await shot(cdp,`altt-${lang}-${key}-${at}`);}
   }
  }
  assert.deepEqual(found,{zh:[],en:[],ja:[]});
  assert.deepEqual(untranslated,{en:[],ja:[]},'every hint is translated, 带「原版」字样的… under the fonts included');
 });
});

test('Settings, text and furigana names the original and the translation, not one language',{skip:!hasEdge&&'Edge not installed',timeout:240000},async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-wording-')),found={};
 const before=process.env.MEGULIT_WORK;process.env.MEGULIT_WORK=root;
 fs.mkdirSync(path.join(root,'data'),{recursive:true});
 let service,server,browser;
 t.after(async()=>{if(before===undefined)delete process.env.MEGULIT_WORK;else process.env.MEGULIT_WORK=before;
  await browser?.stop();server?.close();await service?.stop();await fs.promises.rm(root,{recursive:true,force:true,maxRetries:10,retryDelay:150});});
 for(const lang of LANGS){
  fs.writeFileSync(path.join(root,'data','preferences.json'),JSON.stringify({language:lang}));
  service=startService(root);server=await startWeb(service);browser=await startEdge(path.join(root,'edge-'+lang));
  await wide(browser);
  await openAppPage(browser,'home',`http://127.0.0.1:${server.address().port}/`);
  const texts=await browser.evaluate(`(async()=>{const sleep=ms=>new Promise(r=>setTimeout(r,ms)),wait=async read=>{for(let i=0;i<600;i++){const v=read();if(v)return v;await sleep(50);}throw Error('timed out: '+read);};
   const quiet=()=>document.querySelectorAll('dialog').forEach(d=>{try{d.close();}catch{}d.remove();});
   await window.__megulitTest.navigate('settings');quiet();(await wait(()=>document.querySelector('.settings-nav [data-section="text"]'))).click();
   await wait(()=>document.querySelector('.settings-nav [data-section="text"].active')&&document.querySelector('.settings-content form.settings-compact [data-page-panel]'));await sleep(500);quiet();
   const out=[];for(const tab of document.querySelectorAll('.settings-content [data-page]')){tab.click();await sleep(200);}
   out.push(...(${READ})(document.querySelector('.settings-content')));return out;})()`);
  assert.ok(texts.length>100,lang+': the page was read');
  found[lang]=named(texts);
  if(shots)for(const page of ['display','spacing','effects']){
   await browser.evaluate(`(async()=>{document.querySelector('.settings-content [data-page="${page}"]').click();await new Promise(r=>setTimeout(r,600));})()`);await shot(browser,`settings-${lang}-${page}`);
   await browser.evaluate(`(async()=>{[...document.querySelectorAll('.settings-content form.settings-compact .settings-row')].filter(n=>n.checkVisibility()).at(-1).scrollIntoView({block:'end'});await new Promise(r=>setTimeout(r,400));})()`);await shot(browser,`settings-${lang}-${page}-end`);
  }
  await browser.stop();browser=null;server.close();server=null;await service.stop();service=null;
 }
 assert.deepEqual(found,{zh:[],en:[],ja:[]});
});

test('the values of 显示内容 and 译文位置 keep names of their own, and nothing in the text scope names a language',()=>{
 const text=fields.filter(field=>field.scope==='text');
 const labels=field=>[field.label,...(field.options||[]).map(option=>option.label)];
 assert.deepEqual(named(text.flatMap(labels).flatMap(label=>typeof label==='string'?[label]:Object.values(label||{}))),[]);
 for(const key of ['display','translationPlace'])for(const lang of LANGS){
  const names=text.find(field=>field.key===key).options.map(option=>option.label[lang]);
  assert.equal(new Set(names).size,names.length,key+' '+lang);
 }
});

test('the novel reader, the Anki review look and the usage estimate say original and translation too',async()=>{
 const load=file=>import(pathToFileURL(path.join(__dirname,'../web',file)).href);
 const {typePanel}=await load('novel-reader-type.js');
 for(const [lang,own,translated]of [['zh','原文','译文'],['en','Original','Translation'],['ja','原文','訳文']])for(const book of ['ja','zh']){
  const tabs=[...typePanel({type:{ja:{},zh:{}}},book,lang,String).matchAll(/data-type-tab="(\w+)"[^>]*>(.*?)<\/button>/g)].map(m=>[m[1],m[2]]);
  assert.deepEqual(tabs,[[book,own],[book==='ja'?'zh':'ja',translated]],lang+', a '+book+' book: the text first, then its translation');
 }
 const source=file=>fs.readFileSync(path.join(__dirname,'../web',file),'utf8');
 const fonts=[...source('anki-review.js').matchAll(/\b(?:jaFont|zhFont):'([^']+)'/g)].map(m=>m[1]);
 assert.equal(fonts.length,6);assert.deepEqual(named(fonts),[]);
 assert.doesNotMatch(source('translation-settings.js'),/个日文字/);
});

test('the former names still find the settings',async()=>{
 const {matchesSetting}=await import(pathToFileURL(path.join(__dirname,'../web/settings-search.js')).href);
 const finds=(query,key)=>assert.ok(matchesSetting(fields.find(field=>field.scope==='text'&&field.key===key),query),query+' → '+key);
 for(const [query,key]of [['日文','japaneseSize'],['日文字号','japaneseSize'],['riwen','japaneseSize'],['日文字体','japaneseFont'],['日文描边','japaneseOutline'],['日文原文透明度','japaneseOpacity'],['中文','translationSize'],
  ['中文字体','chineseFont'],['中文紧随日文','translationInline'],['日文原文只占一行','japaneseOneLine'],['原文字号','japaneseSize'],['Japanese size','japaneseSize'],['Japanese font','japaneseFont'],['Chinese','translationInline'],
  ['日本語の字間','japaneseSpacingPx'],['翻訳フォント','chineseFont']])finds(query,key);
 assert.equal(matchesSetting(fields.find(field=>field.scope==='text'&&field.key==='typewriter'),'日文'),false,'a setting that never named the line is not added to the results');
});
