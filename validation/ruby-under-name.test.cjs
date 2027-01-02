// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25 素晴らしき日々（素晴日）: the name is drawn right over the first row, and the readings of that row were printed on it. A reading takes
   the room under the name; the Japanese keeps its place and its size. The name is one MeguLit draws, or one read off the game's picture. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const Profiles=require('../core/profiles/index.cjs');
const {OverlayPlacement}=require('../core/overlay-placement.cjs');
const LINE='行こうかどちらへ、誰もまだ知らない。',WORDS={行:'い',誰:'だれ',知:'し'};
async function readerPage(browser){
 const root=path.join(__dirname,'..'),page=await browser.newPage({viewport:{width:1280,height:720}});
 await page.route('http://reader.test/**',route=>{const asset=path.join(root,'web',new URL(route.request().url()).pathname);return fs.existsSync(asset)?route.fulfill({path:asset}):route.fulfill({status:404});});
 await page.addInitScript(()=>{let handler;window.__TAURI_INTERNALS__={transformCallback(fn){handler=fn;return 1;},async invoke(cmd,args){if(args?.event==='reader-event'){const l=handler;window.readerEvent=m=>l({payload:m});}
  switch(args?.request?.action){case 'home':return {preferences:{language:'zh',themeMode:'dark'},games:[]};case 'reader_bootstrap':return {engines:[],native:{}};case 'reader_message':return {replies:[]};default:return {};}}};});
 await require('./helpers/edge-page-ready.cjs').openAppPage(page,'reader','http://reader.test/reader/index.html');
 return page;
}
const TOP=560,NAME=[60,522,90,28],CELL=28;
/* 2027-01-01 3days: the ornament at the left end of the box touches the window's edge and ends before the line begins; it is no name */
const FRAME='a piece of the frame at the edge of the window';
/* 2027-01-02 うたわれるもの 散りゆく者への子守唄（传颂之物）: a dark tag with a light rim lies over the upper edge of a light box. The name's characters end
   well over the line, the tag right over it. The picture is the game's: box, tag, rim, upright strokes for the name */
const TAG='the tag the name stands on, read off the picture',RIM=549;
function tagPicture({tag=true,name=true}={}){
 const width=1280,height=720,data=Buffer.alloc(width*height*4,90),fill=(x0,y0,x1,y1,v)=>{for(let y=y0;y<y1;y++)data.fill(v,(y*width+x0)*4,(y*width+x1)*4);};
 fill(0,525,900,715,212);
 if(tag){fill(37,495,183,RIM,160);fill(40,498,180,RIM-3,36);if(name)for(let x=NAME[0];x<NAME[0]+NAME[2];x+=7)fill(x,505,x+3,528,255);}
 return {width,height,data};
}
const firstRow=[...Array(9)].map((_,i)=>[60+i*CELL,TOP,CELL,CELL]);
test('the tag of a name is told by its colour and the writing on it',()=>{
 const {around}=require('../core/drawn-text.cjs'),tags=o=>around(tagPicture(o),firstRow).tags;
 const found=tags();assert.ok(found.length,'a tag');
 for(const [x,y,w,h] of found){assert.ok(x>=36&&x+w<=184,JSON.stringify(found));assert.ok(Math.abs(y+h-RIM)<=1,JSON.stringify(found));}
 assert.deepEqual(tags({tag:false}),[],'the upper edge of the box alone');
 assert.deepEqual(tags({name:false}),[],'a dark piece of the scene with nothing written on it');
});
/* the rows of a told line and of a spoken one are the same, and the picture of the place is a minute old at most: each line has its own tag or none */
test('the tag is looked for under every line, not only in the first picture of its rows',async()=>{
 let named=false;const sent=[],placement=new OverlayPlacement({send:m=>{if(m.type==='textPlaceDrawn')sent.push(m);},picture:async()=>tagPicture({tag:named})});
 placement.profile=Profiles.profileFor({engine:'bgi',exe:'D:/g/Unknown.exe'});placement.configure({},{bound:true,clientWidth:1280,clientHeight:720});placement.on=placement.hiding=true;
 const line=async(n,text,tag)=>{named=tag;placement.hook({type:'hookCharRects',engine:'bgi',line:n,hidden:true,sw:1280,sh:720,viewport:[0,0,0,0],text,rects:[...text].map((c,i)=>[60+i*CELL,TOP,CELL,CELL])});await new Promise(r=>setTimeout(r,400));return sent.at(-1).tags?.length||0;};
 assert.equal(await line(1,'風が止んだ。',false),0);
 assert.ok(await line(2,'覚えてるか？',true)>0,'the spoken line in the same rows');
 assert.equal(await line(3,'雨が降った。',false),0,'and the told one after it');
 placement.forgetDrawn();
});
function looker(browser,t,way='no name',profile=Profiles.profileFor({engine:'bgi',exe:'D:/g/Unknown.exe'})){
 const look=async(named,TEXT=LINE,{cell=CELL,tag=NAME,scale,early=false}={})=>{
  const sent=[],placement=new OverlayPlacement({send:m=>{if(/^textPlace/.test(m.type))sent.push(m);}});
  placement.profile=profile;placement.configure({},{bound:true,clientWidth:1280,clientHeight:720});placement.on=placement.hiding=true;
  placement.hook({type:'hookCharRects',engine:'bgi',line:1,hidden:true,sw:1280,sh:720,viewport:[0,0,0,0],text:TEXT,rects:[...TEXT].map((c,i)=>i<9?[60+i*cell,TOP,cell,cell]:[60+(i-9)*cell,TOP+48,cell,cell])});
  const after=!named?null:way==='drawn by MeguLit'?{type:'textPlaceExtra',items:[{kind:'n',text:'水上由',rects:[0,1,2].map(i=>[tag[0]+i*30,tag[1],30,tag[3]])}],client:[1280,720]}:way===TAG?(({boxes,tags})=>({type:'textPlaceDrawn',rects:boxes,tags,plain:720,frame:0,client:[1280,720]}))(require('../core/drawn-text.cjs').around(tagPicture(),firstRow)):way==='known before its own picture'?{type:'textPlaceDrawn',rects:null,over:[tag],client:[1280,720]}:{type:'textPlaceDrawn',rects:[way===FRAME?[0,tag[1],36,26]:way!=='read off the picture under a shorter name'?tag:[4,tag[1],46,tag[3]]],plain:720,frame:0,client:[1280,720]};
  const page=await readerPage(browser);
  const seen=await page.evaluate(async({profile,sent,after,gone,TEXT,WORDS,scale,early})=>{const b=window.__megulitChinese,send=window.readerEvent,wait=ms=>new Promise(r=>setTimeout(r,ms));
   const cut=new RegExp(Object.keys(WORDS).join('|')+'|.','gsu');
   b.localTokenize=async text=>text.match(cut).map(c=>({surface:c,reading:WORDS[c]||'',pos:'名詞',source:'SudachiDict Full'}));
   window.__megulitMode.set('translation');send({bound:true});send({gameProfile:profile});
   b.galLayout({clientX:0,clientY:0,clientWidth:1280,clientHeight:720,readerX:20,readerY:500,readerWidth:1240,readerHeight:200});
   b.galStatus?.({bound:true,interfaceMode:'translation',dialogVisible:true,hookActive:true});
   b.applyGalPreferences({furigana:true,japaneseSize:28,typewriterSpeed:0,...(scale&&{rubyScale:scale})},{persist:false});
   b.textPlaceMode({on:true,game:'1'});
   send({hookActive:true,hookSource:TEXT,hookSequence:1,hookSourceOrigin:'live',hookSourceEngine:'bgi',hookSourceLine:1});
   for(const m of sent)send(m);if(early)send(after);await wait(1500);
   const sizes=()=>Object.fromEntries([...document.querySelectorAll('.megulit-hook-reader .sentence-text:not(.megulit-old-line) .megulit-ruby-base[data-megulit-reading]')].map(n=>[n.textContent,parseFloat(getComputedStyle(n,'::before').fontSize)]));
   window.__sizesAtFirst=sizes();
   /* the name is told once the line is up */
   if(after){send(after);await wait(600);if(gone){send({...after,rects:[]});await wait(600);}}
   return Object.fromEntries([...document.querySelectorAll('.megulit-hook-reader .sentence-text:not(.megulit-old-line) .megulit-ruby-base[data-megulit-reading]')].map(n=>{
    /* what is painted: the reading's ink, set flatter about the middle of its box where its row has little room */
    const s=getComputedStyle(n,'::before'),em=parseFloat(s.fontSize),flat=new DOMMatrix(s.transform).d,middle=n.getBoundingClientRect().top+parseFloat(s.top)-em/2;
    const c=document.createElement('canvas').getContext('2d');c.font=em+'px '+s.fontFamily;const m=c.measureText(WORDS[n.textContent]),base=(m.fontBoundingBoxAscent-m.fontBoundingBoxDescent)/2;
    return [n.textContent,{em,size:em*flat,top:middle-(m.actualBoundingBoxAscent-base)*flat,bottom:middle+(m.actualBoundingBoxDescent+base)*flat,glyph:n.firstElementChild.getBoundingClientRect().top,cell:parseFloat(getComputedStyle(n.firstElementChild).fontSize)}];}));
  },{profile,sent,after,gone:/gone/.test(way),TEXT,WORDS,scale,early});
  look.at=await page.evaluate(()=>window.__sizesAtFirst);
  await page.close();return seen;
 };
 return look;
}
/* the last four: the picture was read under a line whose speaker has a shorter name; the line has no picture of its own yet; the next sentence's
   picture came while this one stood */
for(const way of ['drawn by MeguLit','read off the picture','read off the picture under a shorter name','known before its own picture','read off the picture, and gone from the next one while the sentence stands',TAG,FRAME])test((way===FRAME?'the readings of the first row are as they were beside ':'the readings of the first row stay under the name over it, ')+way,{timeout:90000},async t=>{
 let chromium=null;try{({chromium}=require('./helpers/playwright.cjs'));}catch{return t.skip('playwright-core unavailable');}
 const profile=Profiles.profileFor({engine:'bgi',exe:'D:/g/Unknown.exe'});
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});
 t.after(()=>browser.close());
 const look=looker(browser,t,way,profile);
 const plain=await look(false),seen=await look(true),told=JSON.stringify({plain,seen});t.diagnostic(told);const over=way===TAG?RIM:NAME[1]+NAME[3];
 assert.deepEqual(Object.keys(seen),['行','誰','知'],told);
 /* 2027-01-02 (S17): the name was read off the picture 0.3 s after the line, and the reading shrank from 12.7 to 8.6 px under the player's eyes */
 for(const w of ['行','誰','知'])assert.equal(seen[w].em,look.at[w],'a reading keeps its size while its sentence stands '+told);
 if(way===FRAME)return assert.deepEqual(seen,plain,told);
 assert.ok(plain.行.top<over-1,'without the fit it would lie on the name '+told);
 assert.ok(seen.行.top>=over-1,'under the name '+told);assert.ok(seen.行.size>=8&&seen.行.bottom<=seen.行.glyph+3,'over its own character '+told);
 for(const w of ['行','誰','知']){assert.equal(seen[w].glyph,plain[w].glyph,'the Japanese stays '+told);assert.equal(seen[w].cell,plain[w].cell,told);}
 for(const w of ['誰','知'])assert.equal(seen[w].top,plain[w].top,'the second row is as it was '+told);
});
/* 2027-01-02: the size of the cloud's games, 23 px characters. S17: the name was read off the picture 0.3 s after the line, close over it, and the reading shrank
   from 12.7 to 8.6 px under the player's eyes. S01, S34: half a character is left for the name over a spoken line while nobody has told where it is, and that
   guess made the readings of the line 3 % smaller than those of every other one */
const SMALL={cell:23,tag:[60,TOP-33,90,28]};
/* 2027-01-02 (S09: 「塩風が気持ちいいね。」 was said again a moment later, its readings 9.9 px the first time and 8 px the second): the first time the name was
   read off the picture after the line, the second time it was known from the start. A reading is as large either way */
test('the readings of a spoken line in small characters are as large when its name was known before it',{timeout:90000},async t=>{
 let chromium=null;try{({chromium}=require('./helpers/playwright.cjs'));}catch{return t.skip('playwright-core unavailable');}
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});
 t.after(()=>browser.close());
 const later=await looker(browser,t,'read off the picture')(true,LINE,SMALL),before=await looker(browser,t,'known before its own picture')(true,LINE,{...SMALL,early:true}),told=JSON.stringify({later,before});t.diagnostic(told);
 assert.equal(before.行.em,later.行.em,told);assert.equal(before.行.em,before.誰.em,told);assert.ok(before.行.size<before.誰.size,'set flatter, or it would stand on the name '+told);
});
for(const [name,named,text,size] of [['keep their size when its name is read off the picture later',true,LINE,SMALL],['are as large as any other while its name is not known',false,'「'+LINE,{...SMALL,scale:.65}]])test('the readings of a spoken line in small characters '+name,{timeout:90000},async t=>{
 let chromium=null;try{({chromium}=require('./helpers/playwright.cjs'));}catch{return t.skip('playwright-core unavailable');}
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});
 t.after(()=>browser.close());
 const look=looker(browser,t,'read off the picture'),seen=await look(named,text,size),told=JSON.stringify({at:look.at,seen});t.diagnostic(told);
 assert.equal(seen.行.em,look.at.行,told);assert.equal(seen.行.em,seen.誰.em,told);assert.ok(seen.行.size<seen.誰.size,'set flatter, or it would stand on the name '+told);
 assert.ok(seen.行.size>=seen.行.em*.45-.01,'and no flatter than can be read '+told);
});
