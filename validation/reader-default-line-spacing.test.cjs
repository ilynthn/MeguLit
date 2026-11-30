// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const test=require('node:test');
const Profiles=require('../core/profiles/index.cjs');
const {findBrowser,launch}=require('../services/cardinal/cdp.cjs');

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
   window.__megulitChinese.openSettings=()=>{
    document.body.insertAdjacentHTML('beforeend','<dialog open class="megulit-cn-dialog"><form>'+
     '<label><input name="enabled" type="checkbox"></label><label><input name="apiKey"></label></form></dialog>');
   };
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
  const menu=await page.evaluate(()=>{
   const bridge=window.__megulitChinese,messages=[];
   window.__megulitTranslateRequest=message=>messages.push(JSON.parse(message));
   bridge.openSettings();
   const form=document.querySelector('.megulit-cn-dialog form'),line=form.elements.namedItem('galLineHeight');
   const preview=field=>field.dispatchEvent(new Event('input',{bubbles:true}));
   const save=()=>{form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));return messages.findLast(m=>m.type==='galConfigure').settings.lineHeight;};
   const initial=line.value;
   const checkbox=form.elements.namedItem('galFurigana');
   checkbox.checked=!checkbox.checked;
   preview(checkbox);
   const untouched={preview:bridge.galPreferences().lineHeight,saved:save()};
   bridge.galStatus({windows:[{hwnd:'123',title:'Fixture',processName:'Fixture.exe'}]});
   form.elements.namedItem('galGame').value='123';
   form.querySelector('[data-gal-bind]').click();
   const bound=messages.findLast(m=>m.type==='galBind').settings.lineHeight;
   const edits=[];
   for(const value of ['0','.125','']){
    line.value=value;
    preview(line);
    edits.push({valid:line.checkValidity(),preview:bridge.galPreferences().lineHeight,saved:save()});
   }
   return {initial,untouched,bound,edits};
  });
  assert.deepEqual(menu.untouched,{preview:null,saved:null},'saving another Alt+T setting keeps automatic spacing');
  assert.equal(menu.initial,'');
  assert.equal(menu.bound,null,'binding from Alt+T keeps automatic spacing');
  assert.deepEqual(menu.edits,[0,.125,null].map(value=>({valid:true,preview:value,saved:value})));
  const layers=Profiles.profileFor({official:{layout:{defaultLineOffset:-.2,defaultRubyLineOffset:-.1}}});
  assert.equal(layers.layout.defaultLineOffset,-.2);
  assert.equal(layers.layout.defaultRubyLineOffset,-.1);
 }finally{await browser.close();}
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
