// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {findBrowser,launch}=require('../services/cardinal/cdp.cjs');
const {openAppPage}=require('./helpers/edge-page-ready.cjs');
const {startWeb}=require('./library-views-perf.cjs');
const Profiles=require('../core/profiles/index.cjs');

const first='「今度、歌詞とかちゃんと聴いてみてよ、イカしてるから」';
const second='「だって、俺、ラグビー部側だぜ？」';

async function reader(t){
 const server=await startWeb();
 t.after(()=>new Promise(resolve=>server.close(resolve)));
 const url='http://127.0.0.1:'+server.address().port;
 const browser=await launch({viewport:{width:1243,height:933}});
 t.after(()=>browser.close());
 const {page}=browser;
 await page.c.send('Emulation.setDeviceMetricsOverride',{width:1243,height:933,screenWidth:1920,screenHeight:1080,deviceScaleFactor:1,mobile:false});
 page.route(request=>request.startsWith(url+'/')?null:'abort');
 await page.addInitScript('window.__testLayout='+JSON.stringify(Profiles.DEFAULTS.layout));
 await page.addInitScript(()=>{
  window.__TAURI_INTERNALS__={transformCallback:()=>1,invoke:async(cmd,args)=>{
   const req=args?.request||{};
   if(cmd==='service'&&req.action==='home')return {preferences:{language:'zh',themeMode:'dark'},games:[]};
   if(cmd==='service'&&req.action==='reader_bootstrap')return {engines:[],native:{},readerLayout:window.__testLayout};
   return {replies:[]};
  }};
 });
 await openAppPage(page,'reader',url+'/reader/index.html');
 const profile=Profiles.profileFor({engine:'siglus',exe:'SiglusEngine_Steam.exe',title:'CLANNAD',exeSha256:'116a1b6ab5902bb6dc49e25086b1ef6f07d941dbb090b497fb7a158e997dea2d'});
 await page.evaluate(data=>{
  const b=window.__megulitChinese;
  window.MeguLitProfile={data,get:(key,fallback)=>key.split('.').reduce((v,k)=>v?.[k],data)??fallback};
  b.localTokenize=async text=>Object.entries({'今度':'コンド','歌詞':'カシ','聴':'キ','俺':'オレ','部':'ブ','側':'ガワ','時':'トキ','岡崎':'オカザキ','僕':'ボク','背中':'セナカ','任':'マカ'})
   .filter(([surface])=>text.includes(surface)).map(([surface,reading])=>({surface,reading,start:text.indexOf(surface),end:text.indexOf(surface)+surface.length,source:'SudachiDict Full'}));
  window.__megulitMode.set('translation');
  b.galLayout({readerX:260,readerY:736,readerWidth:745,readerHeight:197,clientX:0,clientY:0,clientWidth:1243,clientHeight:933,surfaceWidth:1243,surfaceHeight:933});
  b.galStatus({bound:true,hookActive:true,dialogVisible:true,interfaceMode:'translation'});
  b.applyGalPreferences({japaneseSize:35,translationSize:30,sizeSource:'user',autoScale:true,width:60,
   paddingX:0,paddingY:0,gap:-2,translationWidth:75,lineHeight:null,furigana:true,typewriter:false,japaneseOutline:false,
   japaneseFont:'originalGothic',chineseFont:'yahei'},{preview:true});
 },{layout:profile.layout,placement:profile.placement});
 return page;
}

async function show(page,hookSource,hookSequence=1,zh='“下次听听歌词吧，很带劲的。”'){
 await page.evaluate(([hookSource,hookSequence])=>window.__megulitChinese.galStatus({
  hookActive:true,dialogVisible:true,hookSequence,hookSourceOrigin:'live',hookSource}),[hookSource,hookSequence]);
 await page.waitForFunction(text=>window.__megulitChinese.current===text&&document.querySelector('.megulit-hook-reader [data-megulit-reading]'),hookSource);
 await page.evaluate(([jp,zh])=>window.__megulitChinese.deliverBackfill(jp,zh,'better',{source:'machine',target:'zh'}),[hookSource,zh]);
 await page.waitForFunction(text=>document.querySelector('.megulit-hook-reader .megulit-cn-output')?.textContent===text,zh);
 await page.evaluate(async()=>{
  await document.fonts.ready;
  await Promise.allSettled(document.getAnimations().filter(a=>a.effect?.getComputedTiming().endTime<600).map(a=>a.finished));
 });
}

const measure=page=>page.evaluate(async()=>{
 await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
 const win=document.querySelector('.megulit-hook-reader'),jp=win.querySelector('.sentence-text'),cn=win.querySelector('.megulit-cn-output');
 const glyphs=[...jp.querySelectorAll('.char-token')].map(n=>n.getBoundingClientRect()).filter(r=>r.height);
 return {pitch:glyphs.at(-1).top-glyphs[0].top,last:glyphs.at(-1).bottom,cn:cn.getBoundingClientRect().top,bottom:cn.getBoundingClientRect().bottom};
});

test('CLANNAD（克兰娜德）两行日文下方能放一行译文，春原的名牌和窗口底部都不遮挡',{skip:!findBrowser()},async t=>{
 const page=await reader(t);
 await page.c.send('Emulation.setDeviceMetricsOverride',{width:1920,height:1079,screenWidth:1920,screenHeight:1080,deviceScaleFactor:1,mobile:false});
 await page.evaluate(()=>{
  const b=window.__megulitChinese;
  b.galLayout({readerX:588,readerY:827,readerWidth:768,readerHeight:211,clientX:320,clientY:71,clientWidth:1280,clientHeight:960,surfaceWidth:1920,surfaceHeight:1079});
  b.applyGalPreferences({x:20.9,y:78.8,height:22,lineHeight:-.45,lineHeightMode:'pitch',japaneseSpacingPx:0},{preview:true});
 });
 await show(page,'「そん時は、岡崎、僕の背中はおまえに任せるぜっ」',1,'“那好，冈崎，我就把背交给你了！”');
 const box=await measure(page);
 t.diagnostic(JSON.stringify(box));
 assert.ok(box.pitch>50&&box.pitch<55,'两行日文的间距 '+box.pitch);
 assert.ok(box.cn>=box.last&&box.bottom<=1031,'译文应在第二行日文下方、游戏底边以内 '+JSON.stringify(box));
 assert.ok(Math.abs(box.cn-967.625)<2,'保留原来的译文起点 '+box.cn);
});

test('Alt+T 读回旧行距时滑条显示实际调整量，原值保存和首次微调不挤掉注音',{skip:!findBrowser()},async t=>{
 const page=await reader(t);
 await page.evaluate(()=>{
  const b=window.__megulitChinese;
  b.restoreGalSettings({lineHeight:.25,lineHeightMode:'offset',furigana:true});
  b.toggleGalMenu();
  dispatchEvent(new CustomEvent('megulit-region-applied',{detail:{surfaceWidth:innerWidth,surfaceHeight:innerHeight}}));
 });
 await page.waitForFunction(()=>document.querySelector('.megulit-cn-dialog[open] [name=galLineHeight]'));
 const states=await page.evaluate(()=>{
  const b=window.__megulitChinese,line=document.querySelector('.megulit-cn-dialog[open] [name=galLineHeight]');
  line.closest('dialog').querySelector('[data-menu-key=text]').click();
  const form=line.form;
  form.onsubmit=null;
  const state=()=>({thumb:line.valueAsNumber,label:line.closest('label').querySelector('.megulit-slider-value').textContent,
   pitch:+b.galLineHeight(true).toFixed(3)});
  const save=()=>{
   form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
   const {lineHeight,lineHeightMode}=JSON.parse(localStorage.getItem('megulit-gal-settings'));
   b.restoreGalSettings({lineHeight,lineHeightMode});
   return {...state(),lineHeight,lineHeightMode};
  };
  const start=state();
  line.dispatchEvent(new Event('input',{bubbles:true}));
  const unchanged=save();
  line.value=String(line.valueAsNumber+.05);
  line.dispatchEvent(new Event('input',{bubbles:true}));
  line.dispatchEvent(new Event('change',{bubbles:true}));
  const raised=save();
  b.restoreGalSettings({lineHeight:4,lineHeightMode:'offset',furigana:true});
  const maximum=save();
  return {start,unchanged,raised,maximum};
 });
 t.diagnostic(JSON.stringify(states));
 assert.deepEqual(states.start,{thumb:.85,label:'0.85',pitch:2.8});
 assert.deepEqual(states.unchanged,{...states.start,lineHeight:.25,lineHeightMode:'offset'});
 assert.deepEqual(states.raised,{thumb:.9,label:'0.90',pitch:2.85,lineHeight:.9,lineHeightMode:'pitch'});
 assert.deepEqual(states.maximum,{thumb:4.6,label:'4.60',pitch:6.55,lineHeight:4,lineHeightMode:'offset'});
});

test('Alt+T keeps the translation under two Japanese rows when the displayed ruby spacing is entered by hand',{skip:!findBrowser()},async t=>{
 const page=await reader(t);
 await show(page,first);
 const initial=await measure(page);
 assert.ok(initial.pitch>35&&initial.pitch<60&&initial.cn>initial.last,JSON.stringify(initial));
 await page.evaluate(()=>{
  window.__megulitChinese.toggleGalMenu();
  dispatchEvent(new CustomEvent('megulit-region-applied',{detail:{surfaceWidth:innerWidth, surfaceHeight:innerHeight}}));
 });
 await page.waitForFunction(()=>document.querySelector('.megulit-cn-dialog[open] [name=galLineHeight]'));
 const adjust=offset=>page.evaluate(offset=>{
  const input=document.querySelector('.megulit-cn-dialog[open] [name=galLineHeight]');
  const before=input.valueAsNumber;
  if(offset===null)input.closest('label').querySelector('[data-gal-line-spacing-reset]').click();
  else {input.value=String(before+offset);input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));}
  return before;
 },offset);
 assert.equal(await adjust(0),-.45);
 const same=await measure(page);
 assert.ok(Math.abs(same.pitch-initial.pitch)<1,JSON.stringify({initial,same}));
 assert.ok(same.cn>=same.last&&same.bottom<=933,JSON.stringify(same));
 await adjust(.05);
 const up=await measure(page);
 assert.ok(up.pitch>same.pitch&&up.pitch-same.pitch<3&&up.cn>=up.last,JSON.stringify(up));
 await adjust(null);
 const reset=await measure(page);
 assert.ok(Math.abs(reset.pitch-initial.pitch)<1&&reset.cn>=reset.last);
});

test('Alt+T exposes the text shadow choice beside the dialogue colours',{skip:!findBrowser()},async t=>{
 const page=await reader(t);
 await show(page,second);
 await page.evaluate(()=>{
  window.__megulitChinese.toggleGalMenu();
  dispatchEvent(new CustomEvent('megulit-region-applied',{detail:{surfaceWidth:innerWidth,surfaceHeight:innerHeight}}));
 });
 await page.waitForFunction(()=>document.querySelector('.megulit-cn-dialog[open] [data-menu-key=text]'));
 const result=await page.evaluate(()=>{
  const menu=document.querySelector('.megulit-cn-dialog[open]');
  menu.querySelector('[data-menu-key=text]').click();
  [...menu.querySelectorAll('[data-menu-category=text] .mg-subtabs button')].find(b=>b.textContent.trim()==='颜色').click();
  const selector=menu.querySelector('[name=galShadow]');
  const pick=value=>{
   selector.value=value;
   selector.dispatchEvent(new Event('input',{bubbles:true}));
   selector.dispatchEvent(new Event('change',{bubbles:true}));
   return getComputedStyle(document.querySelector('.megulit-hook-reader .char-token')).textShadow;
  };
  return {visible:selector.getBoundingClientRect().height>0,none:pick('none'),soft:pick('soft')};
 });
 assert.ok(result.visible,JSON.stringify(result));
 assert.equal(result.none,'none');
 assert.notEqual(result.soft,'none');
});

test('reader shadow changes the painted Japanese while a transparent lookup layer stays clear',{skip:!findBrowser()},async t=>{
 const page=await reader(t);
 await show(page,second);
 const style=(shadow,readOnly=false)=>page.evaluate(([shadow,readOnly])=>{
  window.__megulitChinese.applyGalPreferences({shadow},{preview:true});
  document.body.classList.toggle('megulit-readonly-hook',readOnly);
  const token=document.querySelector('.megulit-hook-reader .char-token');
  return getComputedStyle(token).textShadow;
 },[shadow,readOnly]);
 assert.equal(await style('none'),'none');
 const soft=await style('soft');
 assert.notEqual(soft,'none');
 assert.notEqual(await style('outline'),soft);
 assert.equal(await style('soft',true),'none');
});

test('a word card above a line clears the painted furigana, including raised readings on adjacent words',{skip:!findBrowser()},async t=>{
 const page=await reader(t);
 await show(page,second);
 for(const offset of [3,-10]){
  await page.evaluate(async offset=>{
   const b=window.__megulitChinese;
   b.closeLocalSelection?.();
   b.applyGalPreferences({rubyOffsetY:offset},{preview:true});
   const sentence=document.querySelector('.megulit-hook-reader .sentence-text');
   await b.prepareRuby(sentence);
   const word='ラグビー部',start=sentence.textContent.indexOf(word);
   b.localLookup=async()=>({start,end:start+word.length,entries:[{spellings:[word],readings:['らぐびーぶ'],pos:['名詞'],definitions:['橄榄球队']}]});
   const token=[...sentence.querySelectorAll('.char-token')].find(n=>n.textContent==='グ'),r=token.getBoundingClientRect();
   token.dispatchEvent(new MouseEvent('click',{clientX:r.left+r.width/2,clientY:r.top+r.height/2,bubbles:true}));
  },offset);
  await page.waitForFunction(()=>document.querySelector('.megulit-selection-card')?.textContent.includes('橄榄球队'));
  const boxes=await page.evaluate(async()=>{
   const card=document.querySelector('.megulit-selection-card');
   await Promise.allSettled(card.getAnimations({subtree:true}).filter(a=>a.effect?.getComputedTiming().endTime<600).map(a=>a.finished));
   const glyph=[...document.querySelectorAll('.megulit-hook-reader .char-token')].find(n=>n.textContent==='グ').getBoundingClientRect();
   const readings=[...document.querySelectorAll('.megulit-hook-reader [data-megulit-reading]')].map(base=>{
    const style=getComputedStyle(base,'::before'),probe=document.createElement('span');
    probe.textContent=base.dataset.megulitReading;
    for(const name of ['position','top','left','transform','fontSize','lineHeight','letterSpacing','whiteSpace'])probe.style[name]=style[name];
    base.append(probe);
    const top=probe.getBoundingClientRect().top;
    probe.remove();
    return top;
   });
   const {top,left,right,bottom}=card.getBoundingClientRect();
   return {top,left,right,bottom,reading:Math.min(...readings),x:glyph.left+glyph.width/2};
  });
  assert.ok(boxes.top>=0&&boxes.left<boxes.x&&boxes.x<boxes.right&&boxes.bottom<boxes.reading,JSON.stringify(boxes));
 }
});
test('a larger gap cannot put the translation across the CLANNAD name plate',{skip:!findBrowser()},async t=>{
 const page=await reader(t);
 await show(page,first);
 await page.evaluate(()=>window.__megulitChinese.applyGalPreferences({lineHeight:.1,lineHeightMode:'offset',translationAutoShrink:false,translationAutoPlace:true},{preview:true}));
 const row=await measure(page);
 // The blue name plate is at y=680..737 at this client size.
 assert.ok(row.bottom<=680||row.cn>=737,JSON.stringify(row));
});
