// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {launch}=require('../services/cardinal/cdp.cjs');
const {Reader}=require('../services/reader.cjs');

async function readerPage(t){
 const browser=await launch();t.after(()=>browser.close());
 const page=browser.page;
 page.route(()=>({headers:{'content-type':'text/html'},body:'<!doctype html><html lang="zh"><body><main></main></body></html>'}));
 return page;
}
async function loadReader(page){
  await page.goto('https://reader.invalid/');
  await page.evaluate(()=>{
   window.messages=[];
   window.__megulitNativePreferences={new_game_tip:false};
   window.__megulitTranslateRequest=json=>messages.push(JSON.parse(json));
   window.__megulitChinese={openSettings(){
    document.body.insertAdjacentHTML('beforeend','<dialog open class="megulit-cn-dialog"><form><label><input name="apiKey"></label><label><input name="enabled"></label><label><input name="contextLines"></label><button type="button" data-cancel>Cancel</button></form></dialog>');
   },setTranslationVisible(){}};
  });
  for(const name of ['game-style','game-profile','gal','game-style-sync-ui']){
   await page.evaluate(fs.readFileSync(path.join(__dirname,'../web/reader/modules',name+'.js'),'utf8'));
  }
}

test('closing Alt+T saves only size controls the reader edited',async t=>{
 const page=await readerPage(t);
 for(const edit of ['cancel','preview','manual']){
  await loadReader(page);
  const result=await page.evaluate(async edit=>{
   const b=window.__megulitChinese;
   b.galStatus({bound:true});
   b.gameStyleStatus({gameStyleState:'profile',gameStyleKey:'a'.repeat(64),gameStyleIdentity:'1|1',
    gameStyleEffectivePrefs:{japaneseSize:34,translationSize:30}});
   const measured={japaneseSize:22.1,translationSize:22.1};
   if(edit==='cancel')b.applyGalPreferences(measured,{preview:true});
   b.openSettings();
   const d=document.querySelector('dialog');
   if(edit==='cancel')b.cancelGameSettings();
   else b.applyGalPreferences(measured,{preview:true});
   if(edit==='manual'){
    const field=d.querySelector('[name=galJapaneseSize]');field.value=24;field.dispatchEvent(new Event('input',{bubbles:true}));
   }
   const closed=new Promise(resolve=>d.addEventListener('close',resolve,{once:true}));
   d.close();await closed;
   return messages.filter(m=>m.type==='gameStyleConfirm').map(m=>[m.prefs.japaneseSize,m.prefs.translationSize]);
  },edit);
  assert.deepEqual(result,edit==='manual'?[[24,30]]:[],edit);
 }
});

test('ending an Alt+T preview restores the host font size and keeps the active game layout',async t=>{
 const page=await readerPage(t);await loadReader(page);
 const end=await page.evaluate(async()=>{
  const b=window.__megulitChinese;
  b.galStatus({type:'bound',bound:true,interfaceMode:'translation'});
  b.openSettings();
  b.applyGalPreferences({japaneseSize:22.1},{preview:true});
  const d=document.querySelector('dialog');
  const closed=new Promise(resolve=>d.addEventListener('close',resolve,{once:true}));
  d.close();await closed;
  return messages.findLast(m=>m.type==='galPreviewEnd');
 });
 const host={active:()=>true,gal:{preferences:{interfaceMode:'normal',japaneseSize:29.1}}};
 const {replies}=await Reader.prototype.message.call(host,end);
 const visible=await page.evaluate(replies=>{
  const b=window.__megulitChinese;
  for(const {method,args} of replies)b[method](...args);
  return {gameLayout:document.body.classList.contains('megulit-game-style'),size:b.galPreferences().japaneseSize};
 },replies);
 assert.deepEqual(visible,{gameLayout:true,size:29.1});
});
