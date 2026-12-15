// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// E416 (player diagnostics #91 and #95, 穢翼のユースティア on 1.3.9). User 2026-11-11: fix for every engine, but never change
// a path that already works: fallbacks only where the hook cannot write back, and regression cases for adapted engines.
const test=require('node:test'),assert=require('node:assert'),fs=require('node:fs'),path=require('node:path');
const read=f=>require('./flat-source.cjs')(path.join(__dirname,'..',f));
const {ChoiceCapture}=require('../core/choice-capture.cjs');
test('choices: a bracketed name and a quoted fragment of the current line are not choices',()=>{
 const c=new ChoiceCapture(),d='「こいつです、間違いありません」';
 assert.deepEqual(c.add('【オズ】',d),[]);assert.deepEqual(c.add('「こ、」',d),[]);assert.equal(c.options(),null);});
test('choices: quoted echoes of earlier lines and quoted prefixes of the line are not choices',()=>{
 let t=0;const c=new ChoiceCapture(()=>t);c.noteDialogue('「そうか、それで」');t=5;c.noteDialogue('「次の台詞だ」');
 assert.deepEqual(c.add('「そうか、それで」\n「次の」','「次の台詞だ」'),[]);});
test('choices: short pieces that arrive while the line is still typing are not a choice screen',()=>{
 let t=0;const c=new ChoiceCapture(()=>t);c.noteDialogue('あ');t=10;c.add('いろ\nにほ','あ');t=20;c.noteDialogue('あいう');assert.equal(c.options(),null);});
test('every dialogue line reaches the choice detector from the shared hook layer',()=>{
 assert.match(read('core/hook-native.cjs'),/\.noteDialogue\(text,speaker\);/);});
// Regression: choice input as the adapted engines deliver it keeps working.
test('regression: engine choice screens still become choices',()=>{
 const cases=[
  ['KiriKiri','そっちへ行く\nここに残る','「どうしよう」',''],
  ['Siglus','渚を追いかける\n家に帰る','どうする？','朋也'],
  ['YU-RIS','1. 付き合う\n2. 断る','……',''],
  ['Artemis','右の道\n左の道','分かれ道だ',''],
  ['new BGI (EmbedBGI)','はい\nいいえ','はい、そうです',''],
  ['choice words inside the line','はい\nいいえ','そういえば、いいえ、はい',''],
  ['route names','めのう\n輝夜','どちらを選ぶ？','めのう'],
 ];
 for(const [engine,text,dialogue,speaker] of cases){let t=0;const c=new ChoiceCapture(()=>t);c.noteDialogue(dialogue,speaker);t=100;c.add(text,dialogue);assert.ok(c.options()&&c.options().length>=2,engine+' lost its choices: '+JSON.stringify(c.options()));}
});
test('regression: a line typed out while real choices are listed keeps them (only 3-character pieces are dropped)',()=>{
 let t=0;const c=new ChoiceCapture(()=>t);c.noteDialogue('どちらに');t=10;c.add('東の森へ向かう\n西の街へ戻る','どちらに');t=20;c.noteDialogue('どちらにする？');
 assert.deepEqual(c.options(),['東の森へ向かう','西の街へ戻る']);});
test('the hook panel selects per-line alignment when the hook cannot hide the original',()=>{
 assert.match(read('web/reader/modules/hook-panel.js'),/document\.body\.classList\.toggle\('megulit-readonly-hook',state\.hookEmbedUnsupported===true&&state\.hookProfile!=='off'\)/);
});

const {launch,findBrowser}=require('../services/cardinal/cdp.cjs');
async function readerPage(t){
 const browser=await launch({viewport:{width:800,height:650}});
 t.after(()=>browser.close());
 const {page}=browser,web=path.join(__dirname,'../web'),origin='https://reader-alignment.invalid/';
 page.route(url=>url===origin?{headers:{'Content-Type':'text/html; charset=utf-8'},body:`<!doctype html><style>
  #rows .sentence-window{position:static!important;width:145px!important}
  #rows .sentence-text,#rows .megulit-cn-output{white-space:pre-wrap;overflow-wrap:anywhere;font:22px/1.5 "Alignment Test",monospace!important}
  #rows .megulit-island-flow .sentence-text{font-size:27px!important}
 </style><main id="rows"></main>`}:url===origin+'font'?{headers:{'Content-Type':'font/woff2'},body:fs.readFileSync(path.join(web,'fonts/NotoSerifJP.woff2'))}:'abort');
 await page.goto(origin);
 await page.evaluate(()=>{
  window.__megulitChinese={setTranslationVisible(){}};
  window.__megulitTranslateRequest=()=>{};
  localStorage.setItem('megulit-gal-settings',JSON.stringify({furigana:false}));
 });
 for(const name of ['game-style','gal'])await page.addScriptTag({path:path.join(web,'reader/modules',name+'.js')});
 return page;
}
test('the same dialogue keeps every glyph in place without measuring its first ink again', {skip:!findBrowser(),timeout:60000}, async t=>{
 const page=await readerPage(t);
 await page.evaluate(()=>{
  document.body.classList.add('megulit-gal-bound');
  const cases=[
   {jp:'',cn:''},
   {jp:'　「星を見上げた」\n　次の行',cn:' 第一行译文',hide:[0,10],first:'「',hang:true},
   {jp:'　〔名前〕',cn:'另一个名字',hide:[0],first:'〔',readOnlyHang:true},
   {jp:'　jと𠮷の長い地の文',cn:' 字体与换行',flow:true,first:'j'}
  ];
  for(const c of cases){
   const row=document.createElement('section');
   row.className='sentence-window'+(c.flow?' megulit-island-flow':'');
   row.innerHTML='<div class="sentence-text"></div><div class="megulit-cn-output"></div>';
   document.querySelector('main').append(row);
   [c.line,c.output]=row.children;
   for(const [parent,value,cls] of [[c.line,c.jp,'char-token'],[c.output,c.cn,'megulit-translation-char']]){
    for(const ch of value){const span=document.createElement('span');span.className=cls;span.textContent=ch;parent.append(span);}
   }
  }
  const range=document.createRange();
  const positions=()=>[...document.querySelectorAll('.char-token,.megulit-translation-char')].map(node=>{
   range.selectNodeContents(node);
   return [node.textContent,...Array.from(range.getClientRects(),r=>[r.x,r.y,r.width,r.height])];
  });
  const canvas=document.createElement('canvas').getContext('2d');
  const inset=(node,ch)=>{const s=getComputedStyle(node);canvas.font=s.fontWeight+' '+s.fontSize+' '+s.fontFamily;
   return Math.max(-60,Math.min(5,canvas.measureText(ch).actualBoundingBoxLeft))+'px';};
  window.compareAlignment=perLine=>{
   document.body.classList.toggle('megulit-readonly-hook',perLine);
   const align=window.__megulitChinese.alignText;
   align();
   const actual=positions(),root=document.documentElement.style;
   // Lay out the very same text at the specified ink edge, using each row's actual font.
   // The writable hook inherits the first nonempty row; the read-only hook has independent edges.
   for(const [i,c] of cases.entries()){
    Array.from(c.line.children).forEach((n,j)=>n.toggleAttribute('data-megulit-leading-space',c.hide?.includes(j)===true));
    const bracket=c.hang||perLine&&c.readOnlyHang;
    const opening=[...c.line.children].find(n=>n.textContent===c.first);
    const hang=bracket?opening.getBoundingClientRect().width+'px':'0px';
    const values=[['--megulit-jp-indent',c.line,c.first&&inset(c.line,c.first)],
     ['--megulit-jp-hang',c.line,hang],['--megulit-cn-indent',c.output,c.cn&&inset(c.output,[...c.cn.trimStart()][0])]];
    for(const [prop,node,v] of values){
     if(i===1)root.setProperty(prop,v);
     if(perLine&&v)node.style.setProperty(prop,v);else node.style.removeProperty(prop);
    }
   }
   const expected=positions();
   const proto=CanvasRenderingContext2D.prototype,measure=proto.measureText;
   let repeats=0;
   proto.measureText=function(...args){repeats++;return measure.apply(this,args);};
   try{align();align();}finally{proto.measureText=measure;}
   return {actual,expected,repeats};
  };
 });
 const samples=[],repeats=[];
 for(const loadedFont of [false,true]){
  if(loadedFont)await page.evaluate(async()=>{
   const face=new FontFace('Alignment Test','url(font)');
   // Game fonts are loaded before being added to the document.
   document.fonts.add(await face.load());
  });
  for(const perLine of [true,false]){
   const result=await page.evaluate(mode=>window.compareAlignment(mode),perLine);
   assert.deepEqual(result.actual,result.expected,`every JP/CN glyph, perLine=${perLine}, bundled font=${loadedFont}`);
   samples.push(result.actual);repeats.push(result.repeats);
  }
 }
 assert.notDeepEqual(samples[0],samples[1],'page-wide and per-line alignment differ on these rows');
 assert.notDeepEqual(samples[1],samples[3],'the replacement font changed the layout');
 const hash=require('node:crypto').createHash('sha256').update(JSON.stringify(samples)).digest('hex');
 t.diagnostic(`${samples.length} layouts of ${samples[0].length} glyphs, coordinate SHA-256 ${hash}; repeated ink measurements ${repeats}`);
 assert.deepEqual(repeats,[0,0,0,0],'unchanged dialogue and font reuse their ink measurements');
 const containers=await page.evaluate(()=>{
  const b=window.__megulitChinese,rows=document.querySelector('main');
  b.galStatus({bound:true});
  const mark='data-gal-reader-container';
  const observer=new MutationObserver(()=>{});
  observer.observe(document.documentElement,{subtree:true,attributes:true,attributeFilter:[mark]});
  b.restoreGalSettings({});
  const repeated=observer.takeRecords().length;
  observer.disconnect();
  const host=document.createElement('aside');document.body.prepend(host);host.append(rows.firstElementChild);
  b.restoreGalSettings({});
  const moved=host.hasAttribute(mark)&&!rows.hasAttribute(mark);
  b.galStatus({bound:false});
  return {repeated,moved,unbound:!document.querySelector('[data-gal-reader-container]')};
 });
 assert.deepEqual(containers,{repeated:0,moved:true,unbound:true});
});
test('blur: pointer tracking is gated by the opt-in class',()=>{
 const g=read('web/reader/modules/gal.js');
 assert.match(g,/document\.addEventListener\('mousemove',e=>\{.*?if\(!document\.documentElement\.classList\.contains\('megulit-translation-blur'\)\)return;/);
});
test('blur: only with the opt-in setting; every MeguLit translation layer, revealed by pointer position',{skip:!findBrowser(),timeout:60000},async t=>{
 const page=await readerPage(t);
 const states=await page.evaluate(()=>{
  const b=window.__megulitChinese;
  b.galStatus({bound:true});
  const rows=document.querySelector('main');
  rows.innerHTML='<div class="megulit-cn-output">对白</div><div class="megulit-choice-cn">选项</div>'+
   '<div class="megulit-page-tr">前一句</div><div class="megulit-backlog"><div class="megulit-log-tr">记录</div>'+
   '<div class="megulit-log-tr" data-missing>缺译</div></div><div class="sentence-text">原文</div>';
  const layers=[...rows.querySelectorAll(':scope > div:not(.megulit-backlog),.megulit-log-tr')];
  const [dialogue,choice,previous,,,source]=layers;
  // These overlays let clicks through. Only a document mousemove can reveal them.
  for(const [i,n] of layers.entries())n.style.cssText='position:fixed;left:80px;top:'+(50+i*70)+'px;width:130px;height:30px;pointer-events:none';
  const filters=()=>{
   for(const a of document.getAnimations())if(a.transitionProperty==='filter')a.finish();
   return Object.fromEntries(layers.flatMap(n=>{
    const blur=getComputedStyle(n).filter.match(/blur\([^)]+\)/);
    return blur?[[n.textContent,blur[0]]]:[];
   }));
  };
  const apply=p=>{b.applyGalPreferences(p,{preview:true});return filters();};
  const move=n=>{
   const r=n.getBoundingClientRect();
   document.dispatchEvent(new MouseEvent('mousemove',{clientX:r.left+10,clientY:r.top+10}));
   return filters();
  };
  return {
   initial:filters(),pointerWhileOff:move(choice),
   legacy:apply({translationBlur:true,legacyTranslationBlur:true}),
   custom:apply({translationBlurRadius:3.25,legacyTranslationBlur:false}),
   overDialogue:move(dialogue),overChoice:move(choice),overPrevious:move(previous),
   overSource:move(source),disabled:apply({translationBlur:false}),
   zero:apply({translationBlur:true,translationBlurRadius:0})
  };
 });
 const old='blur(7px)',on='blur(3.25px)',all={对白:on,选项:on,前一句:on,记录:on};
 assert.deepStrictEqual(states,{
  initial:{},pointerWhileOff:{},legacy:{对白:old,选项:old},custom:all,
  overDialogue:{选项:on,前一句:on,记录:on},overChoice:{对白:on,前一句:on,记录:on},
  overPrevious:{对白:on,选项:on,记录:on},overSource:all,disabled:{},zero:{}
 });
});
test('colour sampling is unchanged (window/screen order as before E416)',()=>{
 assert.doesNotMatch(read('native/GameStyleProbe.cs'),/E416/);});
