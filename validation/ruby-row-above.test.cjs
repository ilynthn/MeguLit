// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-26 ファタモルガーナの館（海市蜃楼之馆）：一页两句，22 像素的字、29 像素的行距，第二句的注音「あたま」印在第一句上。
   早就适配好的游戏没有 draw.placedRubyFit，注音照玩家的大小和位置画，上面那一行是别的句子，没人去看。真实阅读器（无头 Edge），量画出来的像素。 */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),Module=require('node:module');
const Profiles=require('../core/profiles/index.cjs'),{OverlayPlacement}=require('../core/overlay-placement.cjs');
const file=path.join(__dirname,'ruby-even.test.cjs'),source=fs.readFileSync(file,'utf8'),rig=new Module(file,module);
rig.filename=file;rig.paths=Module._nodeModulePaths(path.dirname(file));rig._compile(source.slice(0,source.replace(/\r/g,' ').indexOf("\ntest('"))+'\nmodule.exports={readerPage,both};',file);
const {readerPage,both}=rig.exports,FIRST='ふふ……、どうしたのですか、そんなにぼんやりされて。',SECOND='まだ頭がはっきりされてないのかしら。';
test('同一页上一句就在正上方：注音不印到上一句的字上；上面没有字的句子，注音照玩家的大小',{timeout:120000},async t=>{
 let chromium=null;try{({chromium}=require('./helpers/playwright.cjs'));}catch{return t.skip('playwright-core unavailable');}
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});t.after(()=>browser.close());
 const profile=Profiles.profileFor({engine:'kirikiri',exe:'D:/g/fata_jp.exe',title:'ファタモルガーナの館'}),sw=800,sh=600,x=70,w=22,h=22;
 assert.equal(profile.gameKey,'fata-morgana');const page=await readerPage(browser,[sw,sh]);let out=[];
 const placement=new OverlayPlacement({send:m=>{if(/^textPlace/.test(m.type))out.push(m);}});placement.profile=profile;placement.configure({},{bound:true,clientWidth:sw,clientHeight:sh});placement.on=placement.hiding=true;
 const said=(line,text,y)=>{out=[];placement.hook({type:'hookCharRects',engine:'krkr',line,hidden:true,sw,sh,viewport:[0,0,0,0],rects:[...text].map((_,i)=>[x+i*w,y,w,h]),text,color:'#ffffff'});return out;};
 await page.evaluate(({profile,sw,sh})=>{const b=window.__megulitChinese,send=window.readerEvent;
  b.localTokenize=async text=>text.match(/頭|./gsu).map(c=>({surface:c,reading:c==='頭'?'あたま':'',pos:'名詞',source:'SudachiDict Full'}));
  window.__megulitMode.set('translation');send({bound:true});send({gameProfile:profile});b.galLayout({clientX:0,clientY:0,clientWidth:sw,clientHeight:sh,readerX:20,readerY:sh*.7,readerWidth:sw-40,readerHeight:sh*.25});
  b.galStatus?.({bound:true,interfaceMode:'translation',dialogVisible:true,hookActive:true});b.applyGalPreferences({furigana:true,typewriter:false,autoScale:true},{persist:false});b.textPlaceMode({on:true,game:'1'});
  const st=document.createElement('style');st.textContent='html,body{background:#101018!important}.only-text .megulit-ruby-base::before{opacity:0!important}.only-ruby .char-token,.only-ruby .megulit-old-line{opacity:0!important}.sentence-text *,.sentence-text *::before{text-shadow:none!important;-webkit-text-stroke:0!important;color:#fff!important;-webkit-text-fill-color:#fff!important;animation:none!important;transition:none!important}';document.head.append(st);
 },{profile,sw,sh});
 let seq=0;const show=async(text,sent)=>{await page.evaluate(({text,sent,seq})=>{const send=window.readerEvent;send({hookActive:true,hookSource:text,hookSequence:seq,hookSourceOrigin:'live',hookSourceEngine:'krkr',hookSourceLine:seq});for(const m of sent)send(m);},{text,sent,seq:++seq});await page.waitForTimeout(900);};
 const read=()=>page.evaluate(()=>{const n=[...document.querySelectorAll('.megulit-hook-reader .sentence-text:not(.megulit-old-line) .megulit-ruby-base[data-megulit-reading]')].at(-1);if(!n)return null;const s=getComputedStyle(n,'::before'),m=new DOMMatrix(s.transform);return {font:parseFloat(s.fontSize),flat:m.d};});
 const shot=async only=>{await page.evaluate(only=>document.body.classList.add(only),only);await page.waitForTimeout(120);const png=(await page.screenshot()).toString('base64');await page.evaluate(only=>document.body.classList.remove(only),only);return png;};
 await show(SECOND,said(1,SECOND,494));const alone=await read();assert.ok(alone);assert.equal(alone.flat,1);out=[];placement.hook({type:'hookCharRects',engine:'krkr',line:1,hidden:false,sw,sh,viewport:[0,0,0,0],rects:[],text:''});const gone=out;
 await show(FIRST,[...gone,...said(2,FIRST,485)]);await show(SECOND,said(3,SECOND,514));const under=await read();assert.ok(under,'第二句有注音');
 if(process.env.MEGULIT_SHOT)await page.screenshot({path:process.env.MEGULIT_SHOT});
 const n=await both(page,await shot('only-text'),await shot('only-ruby'),[x,470,x+w*8,514]);
 assert.equal(n,0,'注音和上一句的字叠在一起的像素 '+n+' '+JSON.stringify(under));assert.ok(under.font>=8,JSON.stringify(under));
});
