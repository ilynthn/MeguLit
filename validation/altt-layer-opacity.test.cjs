// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const {launch, findBrowser} = require('../services/cardinal/cdp.cjs');
const {startWeb} = require('./library-views-perf.cjs');
const {openAppPage} = require('./helpers/edge-page-ready.cjs');
const shots = process.env.MEGULIT_LAYER_SHOTS;
const values = {translationOpacity:.42,japaneseOpacity:.31,rubyOpacity:.72,nameOpacity:.53,
  choiceJpOpacity:.61,choiceCnOpacity:.49,choiceRubyOpacity:.67,menuJpOpacity:.82,menuCnOpacity:.37,
  menuRubyOpacity:.28,translationBlurRadius:3.25};

async function capture(page, file) {
  if (!shots) return;
  await page.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>setTimeout(r,1500));});
  const {data}=await page.c.send('Page.captureScreenshot',{format:'png'});
  fs.writeFileSync(path.join(shots,file+'.png'),Buffer.from(data,'base64'));
}

async function reader(t) {
  const web=await startWeb({call(){}});
  const browser=await launch({viewport:{width:1280,height:800}});
  t.after(async()=>{await browser.close();web.close();});
  const {page}=browser;
  await page.c.send('Emulation.setFocusEmulationEnabled',{enabled:true});
  await page.addInitScript(()=>{
    window.sent=[];
    window.__TAURI_INTERNALS__={transformCallback:()=>1,invoke:async(cmd,args)=>{
      const r=args?.request||{};
      if(r.action==='home')return {preferences:{language:'zh',themeMode:'dark'},games:[]};
      if(r.action==='reader_bootstrap')return {engines:[],native:{new_game_tip:false}};
      if(r.action==='reader_message')window.sent.push(r.message);
      return {replies:[]};
    }};
  });
  await openAppPage(page,'reader','http://127.0.0.1:'+web.address().port+'/reader/index.html');
  await page.evaluate(()=>{
    const b=window.__megulitChinese;
    window.__megulitMode.set('translation');
    b.galLayout({readerX:100,readerY:570,readerWidth:1060,readerHeight:200,clientX:0,clientY:0,clientWidth:1280,clientHeight:800});
    b.galStatus({bound:true,hookActive:true,dialogVisible:true,interfaceMode:'translation'});
    b.gameStyleStatus({gameStyleState:'profile',gameStyleKey:'a'.repeat(64),gameStyleGameName:'Demo',gameStyleEffectivePrefs:{typewriter:false,furigana:true},gameStyleSavedAt:1});
    b.localTokenize=async()=>[];b.gameRuby={星:'ほし'};
    b.galStatus({hookActive:true,dialogVisible:true,hookSequence:5,hookSourceOrigin:'live',hookSource:'星が見える。'});
  });
  await page.waitForFunction(()=>window.__megulitChinese.current==='星が見える。');
  await page.evaluate(()=>window.__megulitChinese.deliverBackfill('星が見える。','能看见星星。','better',{source:'machine',target:'zh'}));
  await page.waitForFunction(()=>document.querySelector('.megulit-hook-reader .megulit-cn-output')?.textContent==='能看见星星。');
  return page;
}

test('Alt+T previews independent glyph, ruby and translation layers and cancels without saving',{skip:!findBrowser(),timeout:60000},async t=>{
  const page=await reader(t);
  const styles=()=>page.evaluate(()=>{
    const get=(selector,pseudo)=>getComputedStyle(document.querySelector('.megulit-hook-reader '+selector),pseudo);
    return [get('.char-token').opacity,get('.megulit-cn-output').opacity,get('.megulit-cn-output').filter];
  });
  await page.waitForFunction(()=>getComputedStyle(document.querySelector('.megulit-hook-reader .megulit-cn-output')).opacity==='1');
  await capture(page,'default');
  const base=await styles();
  assert.deepEqual(base.slice(0,2),['1','1']);
  assert.doesNotMatch(base[2],/blur/);
  await page.evaluate(()=>window.__megulitChinese.gameStyleStatus({gameStyleState:'profile',gameStyleKey:'b'.repeat(64),gameStyleGameName:'Demo',gameStyleEffectivePrefs:{translationBlur:true,legacyTranslationBlur:true},gameStyleSavedAt:1}));
  await page.waitForFunction(()=>getComputedStyle(document.querySelector('.megulit-hook-reader .megulit-cn-output')).filter==='blur(7px)');
  await capture(page,'legacy');
  await page.evaluate(()=>{localStorage.setItem('megulit-menu-tab','translate');window.__megulitChinese.openSettings();});
  await page.waitForFunction(()=>document.querySelector('.megulit-cn-dialog[open] [name=galTranslationBlur]'));
  await capture(page,'translate');
  await page.evaluate(()=>document.querySelector('[data-menu-key=text]').click());
  await page.evaluate(()=>document.querySelector('[name=galJapaneseSize]').scrollIntoView({block:'center'}));
  await capture(page,'text');
  const missing=await page.evaluate(keys=>keys.filter(k=>!document.querySelector('[type=range][name=gal'+k[0].toUpperCase()+k.slice(1)+']')),Object.keys(values));
  assert.deepEqual(missing,[]);
  assert.deepEqual(await page.evaluate(()=>{
    const misses=[];
    for(const [i,lang] of ['zh','en','ja'].entries()){
      window.__megulitI18n.set(lang);
      for(const row of document.querySelectorAll('[data-layer-key]')){
        const key=row.dataset.layerKey;
        if(!row.textContent.includes(window.MeguLitGameProfile.textLayerLabels[key][i]))misses.push([lang,key,row.textContent]);
      }
    }
    window.__megulitI18n.set('zh');
    return misses;
  }),[]);
  const drag=()=>page.evaluate(prefs=>{
    for(const [k,v] of Object.entries(prefs)){
      const input=document.querySelector('[name=gal'+k[0].toUpperCase()+k.slice(1)+']');
      input.value=v;input.dispatchEvent(new Event('input',{bubbles:true}));
    }
  },values);
  assert.deepEqual(await page.evaluate(()=>{
    const slider=document.querySelector('[name=galTranslationBlurRadius]'),toggle=document.querySelector('[name=galTranslationBlur]');
    slider.value='0';slider.dispatchEvent(new Event('input',{bubbles:true}));
    const off=!toggle.checked&&!document.documentElement.classList.contains('megulit-translation-blur');
    toggle.click();
    return [off,slider.valueAsNumber,toggle.checked];
  }),[true,7,true]);
  await drag();
  await page.waitForFunction(()=>getComputedStyle(document.querySelector('.megulit-hook-reader .megulit-cn-output')).filter==='blur(3.25px)',null,{timeout:3000});
  assert.deepEqual(await styles(),['0.31','0.42','blur(3.25px)']);
  assert.deepEqual(await page.evaluate(()=>{
    const base=document.querySelector('.megulit-hook-reader .megulit-ruby-base');
    return [getComputedStyle(base).opacity,getComputedStyle(base,'::before').opacity];
  }),['1','0.72']);
  await page.evaluate(()=>document.querySelector('.megulit-cn-dialog[open] [data-cancel]').click());
  await page.waitForFunction(()=>getComputedStyle(document.querySelector('.megulit-hook-reader .megulit-cn-output')).filter==='blur(7px)',null,{timeout:3000});
  assert.deepEqual(await styles(),['1','1','blur(7px)']);
  await drag();
  await page.evaluate(()=>document.querySelector('.megulit-cn-dialog[open] form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})));
  await page.waitForFunction(()=>window.sent.some(m=>m.type==='gameStyleConfirm'),null,{timeout:4000});
  const saved=await page.evaluate(()=>window.sent.findLast(m=>m.type==='gameStyleConfirm'));
  assert.equal(saved.key,'b'.repeat(64));
  for(const [key,v] of Object.entries(values))assert.equal(saved.prefs[key],v,key);
  await page.evaluate(saved=>{
    const b=window.__megulitChinese;
    b.gameStyleStatus({gameStyleState:'saved',gameStyleKey:saved.key,gameStyleProfile:saved.prefs,gameStyleSaveId:saved.saveId,gameStyleSavedAt:2});
    b.deliverBackfill('星が見える。','看得到星星。','better',{source:'machine',target:'zh'});
    b.openBacklog();
  },saved);
  await page.waitForFunction(()=>document.querySelector('.megulit-backlog .megulit-log-rb'),null,{timeout:5000});
  assert.deepEqual(await page.evaluate(()=>{
    const style=(selector,pseudo)=>getComputedStyle(document.querySelector('.megulit-backlog '+selector),pseudo);
    return [style('.megulit-log-name').opacity,style('.char-token').opacity,style('.megulit-log-rb','::before').opacity,
      style('.megulit-log-tr').opacity,style('.megulit-log-tr').filter];
  }),['0.53','0.31','0.72','0.42','blur(3.25px)']);
  await page.evaluate(()=>{
    window.__megulitChinese.closeBacklog();
    const n=document.querySelector('.megulit-hook-reader .megulit-cn-output'),r=n.getBoundingClientRect();
    document.dispatchEvent(new MouseEvent('mousemove',{clientX:r.left+2,clientY:r.top+2}));
  });
  await page.waitForFunction(()=>!getComputedStyle(document.querySelector('.megulit-hook-reader .megulit-cn-output')).filter.includes('blur'),null,{timeout:3000});
  assert.deepEqual((await styles()).slice(0,2),['0.31','0.42']);
  assert.equal(await page.evaluate(()=>document.querySelector('.megulit-hook-reader .megulit-cn-output').textContent),'看得到星星。');
});

test('work styles survive reload, preserve legacy blur and never enter shared diffs',t=>{
  const root=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'layer-style-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const config=path.join(root,'data','config');
  fs.mkdirSync(config,{recursive:true});
  const {localTextLayers}=require('../core/profiles/defaults.cjs');
  const {GameStyleSync}=require('../core/game-style-sync.cjs');
  const {GalNative}=require('../core/gal-native.cjs');
  const {clean}=require('../core/profiles/domains.cjs');
  const key='c'.repeat(64);
  assert.deepEqual(Object.keys(localTextLayers).sort(),Object.keys(values).sort());
  assert.deepEqual(clean(values).value,{});
  for(const style of [require('../core/game-style.js'),require('../web/reader/modules/game-style.js')]){
    for(const k of Object.keys(values)){
      const radius=k==='translationBlurRadius';
      assert.equal(style.clean({})[k],radius?7:1);
      assert.equal(style.clean({[k]:-2})[k],0);
      assert.equal(style.clean({[k]:99})[k],radius?20:1);
      assert.equal(style.clean({[k]:'bad'})[k],localTextLayers[k]);
    }
  }
  fs.writeFileSync(path.join(config,'gal-preferences.json'),JSON.stringify({translationBlur:true}));
  const legacy=GalNative.prototype.read.call({folder:config});
  assert.equal(legacy.legacyTranslationBlur,true);
  const sync=new GameStyleSync({config},()=>{});
  sync.profileKey=key;
  assert.equal(sync.base().translationBlur,true);
  assert.equal(sync.saveProfile({...values,translationBlur:true,legacyTranslationBlur:false},'text'),true);
  fs.writeFileSync(path.join(config,'gal-preferences.json'),JSON.stringify(values));
  const settings=new (require('../services/settings.cjs').Settings)(root);
  assert.equal(settings.read('text').japaneseOpacity,1);
  assert.equal(settings.read('text',key).japaneseOpacity,.31);
  settings.save({scope:'text',values:{translationBlurRadius:4}});
  assert.equal(settings.read('text').legacyTranslationBlur,false);
  const reopened=new GameStyleSync({config},()=>{});
  const saved=reopened.effective(reopened.profiles[key]),other=reopened.effective(null);
  assert.equal(saved.legacyTranslationBlur,false);
  assert.equal(other.legacyTranslationBlur,false);
  for(const [k,v] of Object.entries(values)){
    assert.equal(saved[k],v,k);
    assert.equal(other[k],k==='translationBlurRadius'?4:localTextLayers[k],k);
  }
});

test('placed text, choices, menu captions and readings follow their own controls',{skip:!findBrowser(),timeout:60000},async t=>{
  const page=await reader(t);
  await page.evaluate(p=>{
    const b=window.__megulitChinese,text='星が見える。';
    b.applyGalPreferences({...p,translationBlur:true},{preview:true});
    b.textPlaceMode({on:true,game:'test'});
    b.textPlacePage({engineRows:true,awake:true,armed:true,client:[1280,800],
      lines:[{id:1,text,rects:[...text].map((_,i)=>[110+i*30,560,30,30])}]});
  },values);
  await page.waitForFunction(()=>document.querySelector('.megulit-place-window .char-token')&&
    getComputedStyle(document.querySelector('.megulit-place-window .megulit-cn-output')).filter==='blur(3.25px)',null,{timeout:5000});
  const opacity=selectors=>page.evaluate(selectors=>selectors.map(s=>Number(getComputedStyle(document.querySelector(s)).opacity)),selectors);
  assert.deepEqual(await opacity(['.megulit-place-window .char-token','.megulit-place-window .megulit-cn-output']),[.31,.42]);
  await page.evaluate(()=>{
    const b=window.__megulitChinese;
    b.galStatus({hookChoices:{sw:1280,sh:800,items:[{text:'星を見る',displayText:'看星星',x0:100,y0:200,x1:300,y1:236}]}});
  });
  await page.waitForFunction(()=>document.querySelector('.megulit-choice-jp rt')&&window.sent.some(m=>m.type==='choiceTranslations'),null,{timeout:5000});
  await page.evaluate(()=>{
    const b=window.__megulitChinese;
    b.deliverChoiceTranslations(window.sent.findLast(m=>m.type==='choiceTranslations').request,{target:b.translationTarget(),rows:[{text:'去看星星'}]});
  });
  assert.deepEqual(await opacity(['.megulit-choice-source','.megulit-choice-jp rt','.megulit-choice-cn']),[.61,.67,.49]);
  await page.evaluate(()=>{
    const b=window.__megulitChinese;
    b.galStatus({hookChoices:null});
    b.artText({id:'demo',sw:1280,sh:800,visible:true,text:'星',shown:'星形',translation:'星星',
      rows:[{text:'星',x:140,y:150,w:55,h:30,ruby:{星:'ほし'}}]});
  });
  assert.deepEqual(await opacity(['.megulit-art-ja .char-token','.megulit-art-cn','.megulit-picture-reading']),[.82,.37,.28]);
});
