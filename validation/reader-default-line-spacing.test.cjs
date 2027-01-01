// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {openAppPage} = require('./helpers/edge-page-ready.cjs');

const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const test=require('node:test');
const Profiles=require('../core/profiles/index.cjs');
const {findBrowser,launch}=require('../services/cardinal/cdp.cjs');
const {startWeb}=require('./library-views-perf.cjs');

const executable=findBrowser();
const modules=path.join(__dirname,'../web/reader/modules');
const origin='https://reader-line-spacing.invalid/';
const shots=process.env.MEGULIT_LINE_SPACING_SHOTS;
const reading={星:'ほし',旅:'たび',夢:'ゆめ',朝:'あさ',川:'かわ',光:'ひかり',森:'もり',空:'そら'};
const rows=['星の光を頼りに旅を続ける。','朝になれば川の先へ向かう。','森を抜けた先で空を見上げた。'];

async function snapshot(page,settings,file){
 const result=await page.evaluate(async settings=>{
  const bridge=window.__megulitChinese;
  bridge.applyGalPreferences(settings,{preview:true});
  const sentence=document.querySelector('.sentence-text');
  await document.fonts.ready;
  if(settings.furigana)await bridge.prepareRuby(sentence);
  await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
  const rowBoxes=[...sentence.querySelectorAll('[data-first-glyph]')].map(n=>n.getBoundingClientRect());
  const canvas=document.createElement('canvas').getContext('2d');
  const glyphs=[...sentence.querySelectorAll('[data-row]')].map(n=>{
   const range=document.createRange();
   range.selectNodeContents(n);
   const {left,right,top,height}=range.getBoundingClientRect(),style=getComputedStyle(n);
   canvas.font=style.fontWeight+' '+style.fontSize+' '+style.fontFamily;
   const m=canvas.measureText(n.textContent),scale=height/(m.fontBoundingBoxAscent+m.fontBoundingBoxDescent);
   const baseline=top+m.fontBoundingBoxAscent*scale;
   return {row:Number(n.dataset.row),rect:{left,right,top:baseline-m.actualBoundingBoxAscent*scale,bottom:baseline+m.actualBoundingBoxDescent*scale}};
  });
  const overlaps=(a,b)=>a.left<b.right&&b.left<a.right&&a.top<b.bottom&&b.top<a.bottom;
  const readings=[...sentence.querySelectorAll('[data-megulit-reading]')].map(node=>{
   // The reader paints ruby with ::before. Measure an rt with the same computed geometry.
   const style=getComputedStyle(node,'::before'),rt=document.createElement('rt');
   for(const name of ['position','left','top','transform','fontFamily','fontSize','fontWeight','lineHeight','letterSpacing','marginLeft','whiteSpace'])
    rt.style[name]=style[name];
   rt.textContent=node.dataset.megulitReading;
   node.append(rt);
   const rect=rt.getBoundingClientRect(),row=Number(node.firstElementChild.dataset.row);
   rt.remove();
   return {text:node.dataset.megulitReading,row,height:rect.height,overlap:glyphs.some(g=>g.row===row-1&&overlaps(g.rect,rect))};
  });
  const style=getComputedStyle(sentence),unit=parseFloat(style.fontSize);
  return {pitch:(rowBoxes[1].top-rowBoxes[0].top)/unit,height:parseFloat(style.lineHeight)/unit,readings};
 },settings);
 if(shots&&file){
  fs.mkdirSync(shots,{recursive:true});
  const shot=await page.c.send('Page.captureScreenshot',{format:'png'});
  fs.writeFileSync(path.join(shots,file+'.png'),Buffer.from(shot.data,'base64'));
 }
 return result;
}

test('the reader compacts both default line heights and keeps ruby clear of the preceding row',{skip:!executable,timeout:60000},async()=>{
 const browser=await launch({executable,viewport:{width:720,height:295}});
 try{
  const {page}=browser;
  page.route(url=>url===origin?{headers:{'Content-Type':'text/html; charset=utf-8'},body:
   '<!doctype html><meta charset="utf-8"><style>body{margin:16px;background:#161821}.sentence-window{padding:22px 20px 12px;background:#0e1017}</style><div class="sentence-window"><div class="sentence-text"></div></div>'}:'abort');
  await page.goto(origin);
  await page.evaluate(({layout,reading,rows})=>{
   window.__megulitReaderLayout=layout;
   window.__megulitChinese={setTranslationVisible(){},localTokenize:async()=>[],gameRuby:reading,options:()=>({readingEngine:'sudachi'})};
   window.__megulitTranslateRequest=()=>{};
   localStorage.setItem('megulit-gal-settings',JSON.stringify({interfaceMode:'translation',autoScale:false,japaneseSize:34,
    japaneseFont:'yuGothic',japaneseOutline:false,rubyOutline:false,typewriter:false}));
   const sentence=document.querySelector('.sentence-text');
   for(const [row,text] of rows.entries()){
    if(row){const br=document.createElement('span');br.className='char-token';br.textContent='\n';sentence.append(br);}
    for(const [column,ch] of [...text].entries()){
     const glyph=document.createElement('span');glyph.className='char-token';glyph.dataset.row=String(row);
     if(!column)glyph.dataset.firstGlyph='';
     glyph.textContent=ch;sentence.append(glyph);
    }
   }
  },{layout:Profiles.DEFAULTS.layout,reading,rows});
  for(const file of ['game-style','furigana','ruby-layout','gal'])await page.addScriptTag({path:path.join(modules,file+'.js')});
  const plain=await snapshot(page,{furigana:false},'plain');
  const ruby=await snapshot(page,{furigana:true},'ruby');
  if(shots)fs.writeFileSync(path.join(shots,'measurements.json'),JSON.stringify({plain,ruby},null,2));
  const oldPlain=await snapshot(page,{lineHeight:0,lineHeightMode:'offset',furigana:false});
  const oldRuby=await snapshot(page,{lineHeight:0,lineHeightMode:'offset',furigana:true});
  const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<.01,`${actual}em, expected ${expected}em`);
  near(plain.height,1.4);
  near(ruby.height,1.5);
  assert.ok(plain.pitch<=oldPlain.pitch*.75,`unannotated row pitch ${plain.pitch}/${oldPlain.pitch}`);
  assert.ok(ruby.pitch<=oldRuby.pitch*.75,`annotated row pitch ${ruby.pitch}/${oldRuby.pitch}`);
  assert.ok(ruby.readings.some(r=>r.row>0&&r.height>0),'the later rows contain visible ruby');
  assert.deepEqual(ruby.readings.filter(r=>r.overlap),[],'ruby must not intersect text on the row above');
  near(oldPlain.height,1.95);
  near(oldRuby.height,2.55);
  const saved=await snapshot(page,{lineHeight:.25,lineHeightMode:'offset',furigana:true});
  near(saved.height,2.8);
  const overridden=await page.evaluate(()=>{
   window.MeguLitProfile={data:{layout:{defaultLineOffset:-.2,defaultRubyLineOffset:-.1}}};
   window.__megulitChinese.applyGalPreferences({lineHeight:null},{preview:true});
   dispatchEvent(new Event('megulit-profile'));
   return document.documentElement.style.getPropertyValue('--megulit-gal-ruby-line-height');
  });
  near(Number(overridden),1.85);
  const layers=Profiles.profileFor({official:{layout:{defaultLineOffset:-.2,defaultRubyLineOffset:-.1}}});
  assert.equal(layers.layout.defaultLineOffset,-.2);
  assert.equal(layers.layout.defaultRubyLineOffset,-.1);

  // The same readings must also clear the preceding row when the game supplies a tighter pitch.
  await page.addScriptTag({path:path.join(modules,'game-fit.js')});
  await page.evaluate(()=>{
   const b=window.__megulitChinese;
   document.querySelector('.sentence-window').classList.add('megulit-hook-reader');
   b.galLayout({clientX:0,clientY:0,clientWidth:720,clientHeight:295,readerX:0,readerY:0,readerWidth:720,readerHeight:295});
   b.galStatus({bound:true,hookDialogueMetrics:{width:1280,size:34,step:38}});
   b.gameFit.check();
  });
  const enginePlain=await snapshot(page,{lineHeight:null,furigana:false});
  near(enginePlain.pitch,38/34);
  const engineRuby=await snapshot(page,{furigana:true});
  assert.ok(engineRuby.readings.some(r=>r.row>0&&r.height>0));
  assert.deepEqual(engineRuby.readings.filter(r=>r.overlap),[],'engine pitch must leave room for visible ruby');
  assert.ok(engineRuby.pitch>enginePlain.pitch);
 }finally{await browser.close();}
});

async function spacingMenuShot(page,file){
 if(!shots)return;
 const clip=await page.evaluate(async()=>{
  const spacing=document.querySelector('[data-text-spacing]');
  spacing.scrollIntoView({block:'center',behavior:'instant'});
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  const {left,top,right,bottom}=spacing.getBoundingClientRect();
  const x=Math.max(0,Math.floor(left)-10),y=Math.max(0,Math.floor(top)-8);
  return {x,y,width:Math.min(innerWidth,Math.ceil(right)+10)-x,height:Math.min(innerHeight,Math.ceil(bottom)+8)-y,scale:1};
 });
 assert.ok(clip.height>=100,'the spacing panel must be visible before capturing it');
 fs.mkdirSync(shots,{recursive:true});
 const {data}=await page.c.send('Page.captureScreenshot',{format:'png',clip});
 fs.writeFileSync(path.join(shots,file+'.png'),Buffer.from(data,'base64'));
}

test('Alt+T Japanese line spacing uses a slider and resets to the current default',{skip:!executable,timeout:90000},async()=>{
 const web=await startWeb(),url='http://127.0.0.1:'+web.address().port;
 let browser;
 try{
  browser=await launch({executable,viewport:{width:1100,height:850}});
  const {page}=browser;
  page.route(request=>request.startsWith(url+'/')?null:'abort');
  await page.addInitScript(()=>{
   window.__TAURI_INTERNALS__={transformCallback:()=>1,invoke:async(cmd,args)=>{
    if(cmd!=='service')return null;
    const req=args?.request||{};
    if(req.action==='home')return {preferences:{language:'zh',themeMode:'dark'},games:[]};
    if(req.action==='reader_bootstrap')return {engines:[],native:{},readerLayout:window.__spacingLayout};
    if(req.action==='reader_message')return {replies:[]};
    return {};
   }};
  });
  await page.addInitScript('window.__spacingLayout='+JSON.stringify(Profiles.DEFAULTS.layout));
  await openAppPage(page, 'reader', url+'/reader/index.html');
  await page.waitForFunction(()=>window.__megulitChinese?.toggleGalMenu,undefined,{timeout:45000});
  const legacy=.8800000000000001;
  await page.evaluate(value=>{
   const b=window.__megulitChinese;
   window.__megulitMode.set('translation');
   b.galStatus({bound:true,interfaceMode:'translation'});
   b.galLayout({clientX:0,clientY:0,clientWidth:1100,clientHeight:850,readerX:110,readerY:590,readerWidth:880,readerHeight:160,surfaceWidth:1100,surfaceHeight:850});
   b.restoreGalSettings({lineHeight:value,lineHeightMode:'offset',furigana:true});
   b.toggleGalMenu();
   dispatchEvent(new CustomEvent('megulit-region-applied',{detail:{surfaceWidth:innerWidth*devicePixelRatio,surfaceHeight:innerHeight*devicePixelRatio}}));
  },legacy);
  await page.waitForFunction(()=>document.querySelector('.megulit-cn-dialog.megulit-ac [data-menu-key=text]'));
  await page.evaluate(()=>{
   const dialog=document.querySelector('.megulit-cn-dialog[open]');
   dialog.querySelector('[data-menu-key=text]').click();
   [...dialog.querySelectorAll('[data-menu-category=text] .mg-subtabs button')].find(b=>b.textContent==='间距').click();
   dialog.querySelector('[name=galLineHeight]').scrollIntoView({block:'center'});
  });
  await page.waitForFunction(()=>{
   const dialog=document.querySelector('.megulit-cn-dialog[open]');
   return dialog && !dialog.dataset.surfacePending && !dialog.classList.contains('megulit-menu-enter') &&
    dialog.querySelector('[name=galLineHeight]').getBoundingClientRect().height>0;
  });
  await spacingMenuShot(page,'menu-manual');
  const manual=await page.evaluate(()=>{
   const dialog=document.querySelector('.megulit-cn-dialog[open]'),line=dialog.querySelector('[name=galLineHeight]');
   const value=line.closest('label').querySelector('.megulit-slider-value');
   const reset=line.closest('label').querySelector('[data-gal-line-spacing-reset]');
   return {type:line.type,step:line.step,value:value?.textContent,reset:reset?.title,neighbour:dialog.querySelector('[name=galTranslationLineHeight]').type};
  });
  assert.equal(manual.type,'range','Japanese line spacing is a slider');
  assert.deepEqual(manual,{type:'range',step:'0.05',value:'1.48',reset:'恢复默认',neighbour:'range'});
  const automatic=await page.evaluate(()=>{
   const b=window.__megulitChinese,form=document.querySelector('.megulit-cn-dialog[open] form');
   const line=form.elements.namedItem('galLineHeight'),label=line.closest('label'),messages=[];
   const reset=label.querySelector('[data-gal-line-spacing-reset]');
   const value=label.querySelector('.megulit-slider-value'),marker=label.querySelector('[data-gal-line-spacing-default]');
   const dispatch=field=>field.dispatchEvent(new Event('input',{bubbles:true}));
   const stored=()=>JSON.parse(localStorage.getItem('megulit-gal-settings')||'{}').lineHeight;
   // Keep the real game-settings save handler, without invoking the unrelated provider-save handshake.
   form.onsubmit=null;
   window.__megulitTranslateRequest=message=>messages.push(JSON.parse(message));
   const save=()=>{
    form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
    return messages.findLast(m=>m.type==='galConfigure').settings.lineHeight;
   };
   const state=()=>({thumb:line.value,text:value.textContent,marker:marker.hidden?'':marker.textContent,reset:!reset.hidden,stored:stored()});
   const furigana=form.elements.namedItem('galFurigana');
   furigana.checked=false;
   dispatch(furigana);
   const keptLegacy=save();
   reset.click();
   const restored=state();
   const savedDefault=save();
   furigana.checked=true;
   dispatch(furigana);
   const ruby=state();
   const configsBeforeDrag=messages.filter(m=>m.type==='galConfigure').length;
   return {keptLegacy,restored,savedDefault,ruby,configsBeforeDrag};
  });
  assert.equal(automatic.keptLegacy,legacy,'saving another setting preserves an off-step offset');
  assert.deepEqual(automatic.restored,{thumb:'-0.55',text:'-0.55',marker:'默认',reset:false,stored:legacy});
  assert.equal(automatic.savedDefault,null);
  assert.deepEqual(automatic.ruby,{thumb:'-0.45',text:'-0.45',marker:'默认',reset:false,stored:null});
  assert.equal(automatic.configsBeforeDrag,2,'preview and reset do not save by themselves');
  await spacingMenuShot(page,'menu-default');

  const drag=await page.evaluate(()=>{
   const line=document.querySelector('.megulit-cn-dialog[open] [name=galLineHeight]');
   line.scrollIntoView({block:'center',behavior:'instant'});const r=line.getBoundingClientRect();
   return {from:r.left+r.width*.25,to:r.left+r.width*.53,y:r.top+r.height/2};
  });
  await page.c.send('Input.dispatchMouseEvent',{type:'mousePressed',x:drag.from,y:drag.y,button:'left',buttons:1,clickCount:1});
  await page.c.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:drag.to,y:drag.y,button:'left',buttons:1});
  await page.c.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:drag.to,y:drag.y,button:'left',clickCount:1});
  const saved=await page.evaluate(()=>{
   const form=document.querySelector('.megulit-cn-dialog[open] form'),line=form.elements.namedItem('galLineHeight'),label=line.closest('label');
   const preview=window.__megulitChinese.galPreferences().lineHeight;
   const before=JSON.parse(localStorage.getItem('megulit-gal-settings')).lineHeight;
   form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
   return {thumb:line.valueAsNumber,preview,before,after:JSON.parse(localStorage.getItem('megulit-gal-settings')).lineHeight,
    value:label.querySelector('.megulit-slider-value').textContent,marker:!label.querySelector('[data-gal-line-spacing-default]').hidden,
    reset:!label.querySelector('[data-gal-line-spacing-reset]').hidden};
  });
  assert.ok(saved.thumb>0,'a real drag moves the thumb off the negative default');
  assert.deepEqual(saved,{thumb:saved.thumb,preview:saved.thumb,before:null,after:saved.thumb,value:saved.thumb.toFixed(2),marker:false,reset:true});
  const reset=await page.evaluate(()=>{
   const b=window.__megulitChinese,form=document.querySelector('.megulit-cn-dialog[open] form');
   const line=form.elements.namedItem('galLineHeight');
   line.closest('label').querySelector('[data-gal-line-spacing-reset]').click();
   form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
   b.galStatus({windows:[{hwnd:'123',title:'Fixture',processName:'Fixture.exe'}]});
   form.elements.namedItem('galGame').value='123';
   form.querySelector('[data-gal-bind]').click();
   return {preference:b.galPreferences().lineHeight,stored:JSON.parse(localStorage.getItem('megulit-gal-settings')).lineHeight,
    thumb:line.value,mark:!line.closest('label').querySelector('[data-gal-line-spacing-default]').hidden};
  });
  assert.deepEqual(reset,{preference:null,stored:null,thumb:'-0.45',mark:true});
 }finally{try{await browser?.close();}finally{await new Promise(resolve=>web.close(resolve));}}
});

test('missing and explicitly saved offsets survive text settings and profile round trips',t=>{
 const {Settings}=require('../services/settings.cjs');
 const tools=require('../core/game-profile.js');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-line-spacing-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const settings=new Settings(root);
 const key='a'.repeat(64);
 fs.writeFileSync(settings.file('game-style-profiles.json'),JSON.stringify({entries:{[key]:{prefs:{furigana:true}}}}));
 fs.writeFileSync(settings.file('gal-preferences.json'),JSON.stringify({lineHeight:.3,lineHeightMode:'offset'}));
 assert.equal(settings.read('text',key).lineHeight,.3);
 fs.unlinkSync(settings.file('gal-preferences.json'));
 assert.equal(settings.read('text').lineHeight,null);
 settings.save({scope:'text',values:{lineHeight:null,furigana:false}});
 assert.equal(settings.read('text').lineHeight,null);
 assert.equal(tools.normalize({prefs:tools.pick({lineHeight:null,lineHeightMode:'offset'})}).prefs.lineHeight,null);
 for(const lineHeight of [0,.35]){
  settings.save({scope:'text',values:{lineHeight}});
  assert.equal(settings.read('text').lineHeight,lineHeight);
 }
});

test('Settings and per-game saves keep the displayed Japanese pitch with ruby, including after reopening',async t=>{
 const {Settings}=require('../services/settings.cjs');
 const G=require('../core/game-style.js');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-pitch-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const settings=new Settings(root),profile='a'.repeat(64);
 fs.writeFileSync(settings.file('game-style-profiles.json'),JSON.stringify({entries:{[profile]:{prefs:{lineHeight:.25,lineHeightMode:'offset'}}}}));
 const pitch=(id='')=>G.lineHeightFor(new Settings(root).read('text',id),true,Profiles.DEFAULTS.layout);
 const initial=pitch();
 settings.save({scope:'text',values:{lineHeight:-.45,furigana:true}});
 assert.equal(pitch(),initial);
 assert.equal(pitch(profile),2.8,'the old game keeps its saved offset');
 settings.save({scope:'text',profile,values:{lineHeight:.25,shadow:'none'}});
 assert.equal(pitch(profile),2.8,'saving another field keeps the old pitch');
 settings.save({scope:'text',profile,values:{lineHeight:.25,lineHeightMode:'pitch'}});
 assert.equal(pitch(profile),2.2,'an explicit pitch can have the same number as the previous offset');
 settings.save({scope:'text',profile,values:{lineHeight:4.55,lineHeightMode:'pitch'}});
 assert.equal(pitch(profile),6.5,'decreasing the uppermost legacy offset by one tick keeps the full range');
 assert.throws(()=>settings.save({scope:'text',profile,values:{lineHeightMode:'pitch'}}),/SETTINGS_FIELD_INVALID/);
 settings.save({scope:'text',profile,values:{lineHeight:-.4}});
 assert.ok(Math.abs(pitch(profile)-initial-.05)<.001);
 settings.save({scope:'text',profile,values:{...settings.get(profile).values.text,shadow:'soft'}});
 assert.ok(Math.abs(pitch(profile)-initial-.05)<.001);
 await settings.profileAction({action:'revert',profile,keys:['lineHeight']});
 assert.equal(pitch(profile),initial);
 await settings.profileAction({action:'copyGlobal',profile});
 settings.save({scope:'text',values:{lineHeight:null}});
 assert.equal(pitch(profile),initial);
});
