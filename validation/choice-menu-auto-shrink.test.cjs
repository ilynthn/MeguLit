// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {launch,findBrowser}=require('../services/cardinal/cdp.cjs');
const {startWeb}=require('./library-views-perf.cjs');
const {openAppPage}=require('./helpers/edge-page-ready.cjs');

test('the current choice or menu keeps its own translation size when auto-shrink is off',
 {skip:!findBrowser(),timeout:90000},async t=>{
 const web=await startWeb({call(){}});
 t.after(()=>web.close());
 const browser=await launch({viewport:{width:1040,height:720}});
 t.after(()=>browser.close());
 const {page}=browser;
 await page.addInitScript(()=>{
  window.__TAURI_INTERNALS__={transformCallback:()=>1,invoke:async(cmd,args)=>{
   const action=args?.request?.action;
   if(action==='home')return {preferences:{language:'zh',themeMode:'dark'},games:[]};
   if(action==='reader_bootstrap')return {engines:[],native:{}};
   return {replies:[]};
  }};
 });
 await openAppPage(page,'reader','http://127.0.0.1:'+web.address().port+'/reader/index.html');
 const results=await page.evaluate(async()=>{
  const b=window.__megulitChinese,sw=800,sh=520;
  window.__megulitMode.set('translation');
  b.galStatus({bound:true,interfaceMode:'translation'});
  b.galLayout({clientX:100,clientY:60,clientWidth:sw,clientHeight:sh,readerX:140,readerY:480,
   readerWidth:700,readerHeight:90,surfaceWidth:1040,surfaceHeight:720});
  b.rubyAnnotations=()=>[];
  const frame=()=>new Promise(r=>requestAnimationFrame(r));
  const apply=async(on,place='auto')=>{
   b.applyGalPreferences({...b.galPreferences(),translationAutoShrink:on,choiceCnScale:150,
    menuCnScale:150,menuCnPlace:place,translationBlur:false},{persist:false});
   await frame();await frame();await frame();
  };
  const results={};
  const capture=(selector)=>{
   const node=document.querySelector(selector);
   if(!node)throw Error('translation missing '+selector);
   const r=node.getBoundingClientRect(),s=getComputedStyle(node);
   const range=document.createRange();range.selectNodeContents(node);const ink=range.getBoundingClientRect();
   return {font:parseFloat(s.fontSize),text:node.textContent.slice(0,24),width:r.width,height:r.height,
    left:ink.left,right:ink.right,top:ink.top,bottom:ink.bottom,hidden:node.hidden||s.visibility==='hidden'};
  };
  const toggle=async(name,selector,place='auto')=>{
   const values=results[name]=[];
   for(const on of [true,false,true]){await apply(on,place);values.push(capture(selector));}
  };
  let request;
  const send=window.__megulitTranslateRequest;
  window.__megulitTranslateRequest=payload=>{
   const m=JSON.parse(payload);
   if(m.type==='choiceTranslations'){request=m.request;return;}
   return send(payload);
  };
  const choices=(value,rows)=>{
   b.choiceOverlay.accept(value);
   b.deliverChoiceTranslations(request,{target:b.translationTarget(),rows:rows.map(text=>({text}))});
  };
  await apply(true);
  const button=(text,y)=>({text,box:{sw,sh,button:[150,y-8,590,y+48],size:30,
    glyphs:[...text].map((_,i)=>[280+30*i,y,310+30*i,y+30])}});
  choices({buttonGeometry:true,items:[button('続ける',120),button('戻る',186)]},['继续','返回']);
  await toggle('buttons','.megulit-choice-cn');
  choices({sw,sh,unboxed:1,items:[{text:'駅に向かう',x0:460,y0:130,x1:646,y1:166}]},['前往车站吧']);
  await toggle('side','.megulit-choice-cn');
  b.choiceOverlay.clear();
  const art=m=>b.artText({sw,sh,source:'ocr',visible:true,...m});
  for(const place of ['side','below']){
   art({id:'list',rowTranslations:['查看已保存的全部进度'],rows:[{text:'ロード',x:place==='side'?300:640,y:80,w:120,h:30}]});
   await toggle('row-'+place,'.megulit-art-cn-row',place);
   b.artText({clear:true});
  }
  art({id:'image',image:true,translation:'在海边回想那个晴朗的夏日。',rows:[{text:'夏の日',x:280,y:215,w:240,h:90}]});
  await toggle('image','.megulit-art-cn');
  b.artText({clear:true});
  b.gameProfile={...b.gameProfile,draw:{...b.gameProfile?.draw,catalogFacingPages:true}};
  art({id:'menu:page:1',source:'engine',role:'menu',paragraph:true,paragraphEnd:true,entryText:'記録',
   view:[20,16,380,485],text:'記録を確認する',rows:[{text:'記録を確認する',x:32,y:136,w:338,h:26}],
   translation:'查看旅途中留下的记录。'.repeat(42)});
  await toggle('page','.megulit-art-block');
  return results;
 });
 const expected={buttons:30*.7*1.5,side:36*.86*.8*1.5,'row-side':30*.85*1.5,'row-below':30*.85*1.5,image:90*.8*1.5,page:26*.8*1.5};
 for(const [name,size] of Object.entries(expected))await t.test(name,()=>{
  const [on,off,reset]=results[name],detail=JSON.stringify({name,on,off,reset});
  assert.ok(off.text&&off.text===on.text&&!off.hidden&&off.width>0&&off.height>0,detail);
  assert.ok(Math.abs(off.font-size)<.05,detail);
  assert.ok(on.font<off.font&&Math.abs(on.font-reset.font)<.05,detail);
  if(name!=='page')assert.ok(off.left>=99&&off.right<=901&&off.top>=59&&off.bottom<=581,detail);
 });
});
