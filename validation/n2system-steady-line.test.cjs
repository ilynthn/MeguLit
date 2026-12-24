// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-24 CHAOS;HEAD（混沌之脑）(N2System, 2008), the maintainer at the desk: "it twitches with every line". Frame by frame it was two things.
   At the end of each sentence the whole block left the screen for two frames and was typed again: the observer took the engine's picture for
   the save slot for the screen (native/megulithook/selftest/n2text-run.cpp keeps that one). And in a sentence of two rows the readings over the
   first row shrank from 11 px to 6 px when the second row began to show: while a line is typed the later characters have no box, and the one
   reading size of the sentence was measured without them.
   The engine's records of three lines of its prologue go through the real reader of them, the real placement with the engine's real profile and
   into the real reader page (headless Edge, off screen). Every frame notes each character and reading on the screen: once it is there, it
   neither moves nor changes its size, and no frame loses it. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const root=path.join(__dirname,'..');
const D=require('../core/n2system-draw.cjs'),TP=require('../core/text-paths.cjs'),Profiles=require('../core/profiles/index.cjs'),{OverlayPlacement}=require('../core/overlay-placement.cjs');
let chromium=null;try{({chromium}=require('./helpers/playwright.cjs'));}catch{}
const codes=new Map(),decoder=new TextDecoder('shift_jis');
for(let hi=0x81;hi<=0xea;hi++)if(hi<0xa0||hi>0xdf)for(let lo=0x40;lo<=0xfc;lo++){if(lo===0x7f)continue;const c=decoder.decode(Uint8Array.of(hi,lo));if(c.length===1&&!codes.has(c))codes.set(c,(hi<<8|lo).toString(16).padStart(6,'0'));}
const ROWS=['雨の冷たさより、背中を預けている瓦礫の冷たさのせいで、','さっきから身体の震えが止まらない。'],LAST='それから逃げるように、僕は首を持ち上げる。';
const par=(line,rows,y)=>{const cells=[],raw=[];rows.forEach((row,r)=>[...row].forEach((c,i)=>{cells.push([i*20,y+r*29,20,20].join(','));raw.push(codes.get(c));}));
 const out=[];for(let at=0;at<raw.length;at+=12)out.push(`par id=1 line=${line} at=${at} n=${raw.length} hid=1 cells=${cells.slice(at,at+12).join(';')} raw=${raw.slice(at,at+12).join('')}`);return [...out,`end id=1 line=${line}`];};
/* what each sentence sends to the reader page; vertical: the block is turned a quarter, as in 装甲悪鬼村正（装甲恶鬼村正） */
function sentences(profile,vertical){
 let sent=[];const p=new OverlayPlacement({send:m=>sent.push(m)});p.wanted=()=>true;p.profile=profile;p.configure({hookProfile:'embed',hookHide:true},{bound:true,clientWidth:800,clientHeight:600});
 const h={profile,gamePid:()=>7,charRects:l=>p.hook(TP.parseChars(l)),emitSource:(text,origin,engine,line)=>sent.push({hookActive:true,hookSource:text,hookSequence:line+1,hookSourceOrigin:origin,hookSourceEngine:engine,hookSourceLine:line}),drawSync(){},reapplyConfig(){},trace(){},emit(){}};
 const feed=lines=>{sent=[];for(const l of lines)D.receive(h,'ToMe_DRAWRUN engine=n2system '+l);return sent.filter(m=>m.hookSource||/^textPlace/.test(m.type));};
 return [feed([vertical?'xf id=1 v=1 a=1 log=1 talk=1 run=1 img=564x127 pos=575,20 scr=800x600 q=575,20,575,584,448,584,448,20':'xf id=1 v=0 a=1 log=1 talk=1 run=1 img=564x127 pos=90,260 scr=800x600 q=90,260,654,260,654,386,90,386',...par(1,ROWS,10)]),feed(par(2,[LAST],68))];
}

for(const vertical of [false,true])test('N2System：打字途中已经出现的字和注音不挪位、不变大小、不丢帧，第二行和下一句出来也一样'+(vertical?'（竖排）':''),{skip:!chromium&&'playwright-core unavailable',timeout:90000},async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'n2system-steady-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));for(const n of ['nss.npa','Game.exe'])fs.writeFileSync(path.join(dir,n),'');
 const profile=Profiles.profileFor({engine:'Nitroplus (NPA)',exe:path.join(dir,'Game.exe'),folder:dir}),steps=sentences(profile,vertical);
 assert.ok(steps.every(s=>s.some(m=>m.type==='textPlacePage'&&m.lines?.length)&&s.some(m=>m.hookSource)),JSON.stringify(steps).slice(0,400));
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});
 try{
  const page=await browser.newPage({viewport:{width:800,height:600}});
  await page.route('http://reader.test/**',route=>{const asset=path.join(root,'web',new URL(route.request().url()).pathname);return fs.existsSync(asset)?route.fulfill({path:asset}):route.fulfill({status:404});});
  await page.addInitScript(()=>{let handler;window.__TAURI_INTERNALS__={transformCallback(fn){handler=fn;return 1;},async invoke(cmd,args){if(args?.event==='reader-event'){const l=handler;window.readerEvent=m=>l({payload:m});}
   switch(args?.request?.action){case 'home':return {preferences:{language:'zh',themeMode:'dark'},games:[]};case 'reader_bootstrap':return {engines:[],native:{}};case 'reader_message':return {replies:[]};default:return {};}}};});
  await require('./helpers/edge-page-ready.cjs').openAppPage(page,'reader','http://reader.test/reader/index.html');
  const out=await page.evaluate(async({profile,steps,total})=>{const b=window.__megulitChinese,send=window.readerEvent,wait=ms=>new Promise(r=>setTimeout(r,ms));
   const words=[['雨','あめ'],['冷','つめ'],['背中','せなか'],['預','あず'],['瓦礫','がれき'],['身体','からだ'],['震','ふる'],['止','と'],['逃','に'],['僕','ぼく'],['首','くび'],['持','も'],['上','あ']],kata=s=>s.replace(/[ぁ-ゖ]/g,c=>String.fromCharCode(c.charCodeAt(0)+0x60));
   b.localTokenize=async text=>{const o=[];for(let i=0;i<text.length;){const hit=words.find(([w])=>text.startsWith(w,i));if(hit){o.push({surface:hit[0],reading:kata(hit[1]),pos:'名詞',source:'SudachiDict Full'});i+=hit[0].length;continue;}const c=text[i++];o.push({surface:c,reading:/[ぁ-ヿ]/.test(c)?kata(c):'',pos:'助詞',source:'SudachiDict Full'});}return o;};
   window.__megulitMode.set('translation');send({bound:true});send({gameProfile:profile});
   b.galLayout({clientX:0,clientY:0,clientWidth:800,clientHeight:600,readerX:60,readerY:240,readerWidth:680,readerHeight:200});
   b.galStatus?.({bound:true,interfaceMode:'translation',dialogVisible:true,hookActive:true});
   b.applyGalPreferences({furigana:true,rubyScale:.55,typewriterSpeed:0},{persist:false});b.textPlaceMode({on:true,game:'1'});
   const first=new Map(),faults=[],px=v=>Math.round(v*10)/10;let frames=0,most=0,run=true;
   const look=()=>{frames++;const now=new Map();
    for(const t of document.querySelectorAll('.sentence-window .char-token')){const r=t.getBoundingClientRect();if(!r.width||!t.textContent.trim()||t.classList.contains('megulit-typewriter-pending')||!t.checkVisibility({opacityProperty:true,visibilityProperty:true}))continue;
     now.set(t.textContent+'@'+px(r.left)+','+px(r.top),[parseFloat(getComputedStyle(t).fontSize)]);}
    for(const n of document.querySelectorAll('.sentence-window .megulit-ruby-base[data-megulit-reading]')){const c=getComputedStyle(n,'::before'),r=n.getBoundingClientRect();if(!r.width||c.visibility!=='visible'||!n.checkVisibility({visibilityProperty:true}))continue;
     now.set('ruby '+n.dataset.megulitReading+'@'+px(r.left)+','+px(r.top),[c.fontSize,c.left,c.top]);}
    for(const [k,v] of first)if(!now.has(k))faults.push('gone '+k);else if(JSON.stringify(now.get(k))!==JSON.stringify(v))faults.push(k+' '+JSON.stringify(v)+' -> '+JSON.stringify(now.get(k)));
    for(const [k,v] of now)first.set(k,v);most=Math.max(most,now.size);if(run)requestAnimationFrame(look);};
   const chars=()=>[...first.keys()].filter(k=>!k.startsWith('ruby ')).length;
   requestAnimationFrame(look);
   for(const [i,s] of steps.entries()){for(const m of s)send(m);for(let n=0;n<400&&chars()<total[i];n++)await wait(20);await wait(400);}
   run=false;return {frames,most,chars:chars(),readings:[...first].filter(([k])=>k.startsWith('ruby ')).map(([k,v])=>[k,...v]),faults};
  },{profile,steps,total:[ROWS.join('').length,ROWS.join('').length+LAST.length]});
  const seen=JSON.stringify(out).slice(0,3000);
  assert.ok(out.frames>20,seen);assert.equal(out.chars,ROWS.join('').length+LAST.length,'every character of the page is drawn, each at one place '+seen);
  assert.ok(out.readings.length>=6,'the readings are there '+seen);
  assert.deepEqual(out.faults,[],seen);
 }finally{await browser.close();}
});
