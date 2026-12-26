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
const ROWS=['雨の冷たさより、背中を預けている瓦礫の冷たさのせいで、','さっきから身体の震えが止まらない。'],LAST='それから逃げるように、僕は首を持ち上げる。',TURNED='誰もいない。';
const par=(line,rows,y)=>{const cells=[],raw=[];rows.forEach((row,r)=>[...row].forEach((c,i)=>{cells.push([i*20,y+r*29,20,20].join(','));raw.push(codes.get(c));}));
 const out=[];for(let at=0;at<raw.length;at+=12)out.push(`par id=1 line=${line} at=${at} n=${raw.length} hid=1 cells=${cells.slice(at,at+12).join(';')} raw=${raw.slice(at,at+12).join('')}`);return [...out,`end id=1 line=${line}`];};
/* the engine's records through the real reader of them and the real placement: what they send to the reader page */
function feeder(profile){
 let sent=[];const p=new OverlayPlacement({send:m=>sent.push(m)});p.wanted=()=>true;p.profile=profile;p.configure({hookProfile:'embed',hookHide:true},{bound:true,clientWidth:800,clientHeight:600});
 const h={profile,gamePid:()=>7,charRects:l=>p.hook(TP.parseChars(l)),emitSource:(text,origin,engine,line)=>sent.push({hookActive:true,hookSource:text,hookSequence:line+1,hookSourceOrigin:origin,hookSourceEngine:engine,hookSourceLine:line}),drawSync(){},reapplyConfig(){},trace(){},emit(){}};
 return lines=>{sent=[];for(const l of lines)D.receive(h,'ToMe_DRAWRUN engine=n2system '+l);return sent.filter(m=>m.hookSource||/^textPlace/.test(m.type));};
}
/* what each sentence sends to the reader page; vertical: the block is turned a quarter, as in 装甲悪鬼村正（装甲恶鬼村正） */
function sentences(profile,vertical){
 const feed=feeder(profile);
 const xf=(id,a)=>vertical?`xf id=${id} v=1 a=${a} log=1 talk=1 run=1 img=564x127 pos=575,20 scr=800x600 q=575,20,575,584,448,584,448,20`:`xf id=${id} v=0 a=${a} log=1 talk=1 run=1 img=564x127 pos=90,260 scr=800x600 q=90,260,654,260,654,386,90,386`;
 const turned=par(3,[TURNED],10).map(l=>l.replace('id=1','id=2'));
 return [feed([xf(1,1),...par(1,ROWS,10)]),feed(par(2,[LAST],68)),feed([xf(1,0),'gone id=1',xf(2,1),...turned])];
}

/* page: the reader page in headless Edge, with `run` evaluated in it */
async function readerPage(profile,run,arg){
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});
 try{
  const page=await browser.newPage({viewport:{width:800,height:600}});
  await page.route('http://reader.test/**',route=>{const asset=path.join(root,'web',new URL(route.request().url()).pathname);return fs.existsSync(asset)?route.fulfill({path:asset}):route.fulfill({status:404});});
  await page.addInitScript(()=>{let handler;window.__TAURI_INTERNALS__={transformCallback(fn){handler=fn;return 1;},async invoke(cmd,args){if(args?.event==='reader-event'){const l=handler;window.readerEvent=m=>l({payload:m});}
   switch(args?.request?.action){case 'home':return {preferences:{language:'zh',themeMode:'dark'},games:[]};case 'reader_bootstrap':return {engines:[],native:{}};case 'reader_message':if(args.request.message?.type==='galHitRegions')window.__regions=args.request.message.regions;return {replies:[]};default:return {};}}};});
  await require('./helpers/edge-page-ready.cjs').openAppPage(page,'reader','http://reader.test/reader/index.html');
  return await page.evaluate(run,{profile,...arg});
 }finally{await browser.close();}
}
function profileIn(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'n2system-steady-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));for(const n of ['nss.npa','Game.exe'])fs.writeFileSync(path.join(dir,n),'');
 return Profiles.profileFor({engine:'Nitroplus (NPA)',exe:path.join(dir,'Game.exe'),folder:dir});
}

for(const vertical of [false,true])test('N2System：打字途中已经出现的字和注音不挪位、不变大小、不丢帧，第二行和下一句出来也一样'+(vertical?'（竖排）':''),{skip:!chromium&&'playwright-core unavailable',timeout:90000},async t=>{
 const profile=profileIn(t),steps=sentences(profile,vertical).slice(0,2);
 assert.ok(steps.every(s=>s.some(m=>m.type==='textPlacePage'&&m.lines?.length)&&s.some(m=>m.hookSource)),JSON.stringify(steps).slice(0,400));
 const out=await readerPage(profile,async({profile,steps,total})=>{const b=window.__megulitChinese,send=window.readerEvent,wait=ms=>new Promise(r=>setTimeout(r,ms));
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
  },{steps,total:[ROWS.join('').length,ROWS.join('').length+LAST.length]});
 const seen=JSON.stringify(out).slice(0,3000);
 assert.ok(out.frames>20,seen);assert.equal(out.chars,ROWS.join('').length+LAST.length,'every character of the page is drawn, each at one place '+seen);
 assert.ok(out.readings.length>=6,'the readings are there '+seen);
 assert.deepEqual(out.faults,[],seen);
});

/* 2026-12-25, the same game, 60 frames a second: at a click the translation just read jumped one row down for three frames before it went
   (the next sentence stood under its own before its source was here), and at a page turn it stood lower for four frames. The messages reach
   the page one by one here, with frames between them: a translation is only ever seen at the one place it was first shown at. */
for(const [vertical,gap] of [[false,4],[true,4],[false,12]])test('N2System：下一句或换页到来时，上一句的译文不跳到别处再消失'+(vertical?'（竖排）':'')+(gap>4?'（消息来得慢）':''),{skip:!chromium&&'playwright-core unavailable',timeout:90000},async t=>{
 const profile=profileIn(t),steps=sentences(profile,vertical);
 assert.ok(steps[2].some(m=>m.gone===true||m.type==='textPlacePage'&&!m.lines?.length),JSON.stringify(steps[2]).slice(0,600));
 const out=await readerPage(profile,async({profile,steps,gap})=>{const b=window.__megulitChinese,send=window.readerEvent,wait=ms=>new Promise(r=>setTimeout(r,ms)),frame=()=>new Promise(r=>requestAnimationFrame(()=>setTimeout(r)));
  b.localTokenize=async text=>[...text].map(c=>({surface:c,reading:'',pos:'助詞',source:'SudachiDict Full'}));
  window.__megulitMode.set('translation');send({bound:true});send({gameProfile:profile});
  b.galLayout({clientX:0,clientY:0,clientWidth:800,clientHeight:600,readerX:60,readerY:240,readerWidth:680,readerHeight:200});
  b.galStatus?.({bound:true,interfaceMode:'translation',dialogVisible:true,hookActive:true});b.applyGalPreferences({typewriterSpeed:0},{persist:false});b.textPlaceMode({on:true,game:'1'});
  const places=[],step={n:0};
  const look=()=>{for(const o of document.querySelectorAll('.megulit-cn-output')){const words=o.textContent.trim(),r=o.getBoundingClientRect();if(!/^译文/.test(words)||!r.width||!o.checkVisibility({opacityProperty:true,visibilityProperty:true}))continue;
   const at=words+'@'+Math.round(r.left)+','+Math.round(r.top);if(!places.includes(at))places.push(at);}};
  for(const [i,s] of steps.entries()){
   for(const m of s){send(m);for(let n=0;n<gap;n++){await frame();look();}}
   await wait(450);look();b.deliverBackfill(b.sourceText,'译文'+(i+1));for(let n=0;n<30;n++){await frame();look();}
  }
  return places;
 },{steps,gap});
 assert.deepEqual(out.map(p=>p.split('@')[0]),['译文1','译文2','译文3'],JSON.stringify(out));
});

/* 2026-12-25, both games: 隐藏游戏原文 off and on (Alt+H) while a sentence stands. The engine hands its text back and takes it again a little
   later than the reader leaves and returns. The sentence was read already: it comes back whole, not typed again, and its translation is
   nowhere before it is at its own place. */
for(const vertical of [false,true])test('N2System：Alt+H 关了再开，这一句整句回来，不重打，译文直接回到原位'+(vertical?'（竖排）':''),{skip:!chromium&&'playwright-core unavailable',timeout:90000},async t=>{
 const profile=profileIn(t),steps=sentences(profile,vertical).slice(0,2);
 const out=await readerPage(profile,async({profile,steps})=>{const b=window.__megulitChinese,send=window.readerEvent,wait=ms=>new Promise(r=>setTimeout(r,ms)),frame=()=>new Promise(r=>requestAnimationFrame(()=>setTimeout(r)));
  b.localTokenize=async text=>[...text].map(c=>({surface:c,reading:/[雨冷背中預瓦礫身体震止]/.test(c)?'カナ':'',pos:'名詞',source:'SudachiDict Full'}));
  window.__megulitMode.set('translation');send({bound:true});send({gameProfile:profile});
  b.galLayout({clientX:0,clientY:0,clientWidth:800,clientHeight:600,readerX:60,readerY:240,readerWidth:680,readerHeight:200});
  b.galStatus?.({bound:true,interfaceMode:'translation',dialogVisible:true,hookActive:true});b.applyGalPreferences({furigana:true,typewriterSpeed:0},{persist:false});b.textPlaceMode({on:true,game:'1'});
  const seen=n=>n.checkVisibility({opacityProperty:true,visibilityProperty:true})&&n.getBoundingClientRect().width>0,hidden=()=>document.body.classList.contains('megulit-cover-hidden');
  const chars=()=>hidden()?0:[...document.querySelectorAll('.sentence-window .char-token')].filter(n=>n.textContent.trim()&&!n.classList.contains('megulit-typewriter-pending')&&seen(n)).length;
  const words=()=>{const o=document.querySelector('.megulit-cn-output');if(hidden()||!o?.textContent||!seen(o))return '';const r=o.getBoundingClientRect();return Math.round(r.left)+','+Math.round(r.top)+' '+getComputedStyle(o).fontSize;};
  /* where each reading stands and its size */
  const readings=()=>hidden()?'':[...document.querySelectorAll('.sentence-window .megulit-ruby-base[data-megulit-reading]')].filter(n=>n.getBoundingClientRect().width&&seen(n)).map(n=>{const c=getComputedStyle(n,'::before');return [c.fontSize,c.top,c.left].join(' ');}).join();
  for(const s of steps){for(const m of s)send(m);await wait(700);}b.deliverBackfill(b.sourceText,'这一句的译文');await wait(500);
  const page=steps[1].findLast(m=>m.type==='textPlacePage'&&m.lines?.length),whole=chars(),place=words(),read=readings(),reads=new Set();
  send({coverEnabled:false});await wait(60);send({...page,lines:[]});send({...page,armed:false});await wait(400);
  send({coverEnabled:true});send({...page,armed:false}); /* 装甲悪鬼村正（装甲恶鬼村正）: the page is told once more before the engine has its text back, then empty, then its paragraphs one by one */const counts=new Set(),places=new Set();const look=()=>{counts.add(chars());places.add(words());if(chars()===whole)reads.add(readings());};
  for(let n=0;n<6;n++){await frame();look();}
  const lines=page.lines.map(l=>({...l,id:l.id+'b'}));for(const part of [[],lines.slice(0,-1)]){send({...page,lines:part});for(let n=0;n<3;n++){await frame();look();}}
  send({...page,lines});for(let n=0;n<30;n++){await frame();look();}
  return {read,reads:[...reads],whole,place,counts:[...counts],places:[...places]};
 },{steps});
 assert.equal(out.whole,ROWS.join('').length+LAST.length,JSON.stringify(out));assert.match(out.place,/px$/);
 assert.deepEqual(out.counts.filter(n=>n!==0&&n!==ROWS.join('').length&&n!==out.whole),[],'each paragraph whole or not at all '+JSON.stringify(out));
 assert.equal(out.counts.at(-1),out.whole);assert.match(out.read,/px/);assert.deepEqual(out.reads,[out.read],'the readings are there, as they were '+JSON.stringify(out));
 assert.deepEqual(out.places.filter(Boolean),[out.place],JSON.stringify(out));
});

/* 2026-12-25 装甲悪鬼村正（装甲恶鬼村正）, its horizontal box: 24 px translations beside 20 px Japanese. The second paragraph of a page filled the box to
   its last row, 「ろう」」. The rest of that row was free, but the translation was 4 px too tall for it and went over the paragraph above; and
   where it does have to go there, the paragraph it covers was drawn on top of its plate. */
for(const [name,last] of [['末行后面还有位置：译文接在末行后面，不压上一段','ろう」'],['末行写到一半：译文接在后面，到对话框右边为止','首を合わせる上も多くなる」'],['末行也占满：译文盖在上一段上时，底板在上一段的字上面','首を合わせる上も多くなるだろう。僕も首を合わせる上も多くなる」']])
 test('N2System：译文比日文大、日文写到对话框底，'+name,{skip:!chromium&&'playwright-core unavailable',timeout:90000},async t=>{
 const profile=profileIn(t),feed=feeder(profile);
 const steps=[feed(['xf id=1 v=0 a=1 log=1 talk=1 run=1 img=640x150 pos=90,473 scr=800x600 q=90,473,730,473,730,623,90,623',...par(1,['「背中の瓦礫だ。'],10)]),feed(par(2,['　瓦礫に関する身体は主に僕にしてもらう','ことになる。首を合わせる上も多くなるだ',last],39))];
 const out=await readerPage(profile,async({profile,steps})=>{const b=window.__megulitChinese,send=window.readerEvent,wait=ms=>new Promise(r=>setTimeout(r,ms));
  b.localTokenize=async text=>[...text].map(c=>({surface:c,reading:'',pos:'助詞',source:'SudachiDict Full'}));
  window.__megulitMode.set('translation');send({bound:true});send({gameProfile:profile});
  b.galLayout({clientX:0,clientY:0,clientWidth:800,clientHeight:600,readerX:60,readerY:440,readerWidth:680,readerHeight:160});
  b.galStatus?.({bound:true,interfaceMode:'translation',dialogVisible:true,hookActive:true});b.applyGalPreferences({typewriterSpeed:0,translationSize:38},{persist:false});b.textPlaceMode({on:true,game:'1'});
  for(const s of steps){for(const m of s)send(m);await wait(700);}
  b.deliverBackfill(b.sourceText,'与我职责相关的报告主要由我处理。见面的机会想必也会越来越多，往后还请多多关照。');await wait(600);
  const row=document.querySelector('.megulit-cn-row').getBoundingClientRect(),font=n=>parseFloat(getComputedStyle(n).fontSize);
  const chars=[...document.querySelectorAll('.sentence-window .char-token')].filter(n=>n.textContent.trim()).map(n=>({n,r:n.getBoundingClientRect(),old:!!n.closest('.megulit-old-line')})).filter(c=>c.r.width);
  /* the characters under the ink of its row, not under its blank leading */
  const mid=(row.top+row.bottom)/2,ink=font(document.querySelector('.megulit-cn-output'))/2,met=chars.filter(c=>c.r.left<row.right&&c.r.right>row.left&&c.r.top<mid+ink-1&&c.r.bottom>mid-ink+1);
  return {right:Math.round(row.right),larger:ink*2>font(chars[0].n),old:chars.filter(c=>c.old).length,met:met.map(c=>[c.n.textContent,c.old]),onTop:met.filter(c=>!document.elementFromPoint(c.r.left+c.r.width/2,mid)?.closest('.megulit-cn-row')).map(c=>c.n.textContent)};
 },{steps});
 const seen=JSON.stringify(out);assert.ok(out.larger&&out.old===8,seen);
 /* the box ends at 730 of 800 */assert.ok(out.right<=731,'the translation ends with the text box '+seen);
 if(last.length<15)assert.deepEqual(out.met,[],'nothing of the page is under the translation '+seen);
 else{assert.ok(out.met.length>0&&out.met.every(([,old])=>old),'only the paragraph already read is covered '+seen);assert.deepEqual(out.onTop,[],'and it does not show over the translation '+seen);}
});

/* 2026-12-25 装甲悪鬼村正（装甲恶鬼村正）: the menu closed again, the page stood there with its readings, and when its sentence came back to the reader the
   readings were gone for two frames. */
test('N2System：从菜单回来，这一句的注音不闪',{skip:!chromium&&'playwright-core unavailable',timeout:90000},async t=>{
 const profile=profileIn(t),[first]=sentences(profile,false);
 const out=await readerPage(profile,async({profile,first})=>{const b=window.__megulitChinese,send=window.readerEvent,wait=ms=>new Promise(r=>setTimeout(r,ms));
  b.localTokenize=async text=>[...text].map(c=>({surface:c,reading:/[雨冷背中預瓦礫身体震止]/.test(c)?'カナ':'',pos:'名詞',source:'SudachiDict Full'}));
  window.__megulitMode.set('translation');send({bound:true});send({gameProfile:profile});
  b.galLayout({clientX:0,clientY:0,clientWidth:800,clientHeight:600,readerX:60,readerY:240,readerWidth:680,readerHeight:200});
  b.galStatus?.({bound:true,interfaceMode:'translation',dialogVisible:true,hookActive:true});b.applyGalPreferences({furigana:true,typewriterSpeed:0},{persist:false});b.textPlaceMode({on:true,game:'1'});
  const readings=()=>[...document.querySelectorAll('.sentence-window .megulit-ruby-base[data-megulit-reading]')].filter(n=>n.getBoundingClientRect().width&&getComputedStyle(n,'::before').visibility==='visible'&&n.checkVisibility({visibilityProperty:true})).length;
  const chars=()=>[...document.querySelectorAll('.sentence-window .char-token')].filter(n=>n.textContent.trim()&&n.getBoundingClientRect().width&&n.checkVisibility({visibilityProperty:true})).length;
  for(const m of first)send(m);await wait(900);
  const page=first.findLast(m=>m.type==='textPlacePage'&&m.lines?.length),said=first.findLast(m=>m.hookSource),whole=[chars(),readings()];
  const seen=new Set(),painted=new MessageChannel(),stands=[],away=[];let on=false,sequence=said.hookSequence;
  /* the window paints only inside the regions the page reports: a reading (above its word) outside them is cut off */
  const cut=()=>[...document.querySelectorAll('.sentence-window .megulit-ruby-base[data-megulit-reading]')].filter(n=>{const q=n.getBoundingClientRect(),x=q.left+q.width/2,y=q.top-3;return q.width&&!(window.__regions||[]).some(g=>x>=g.x&&x<=g.x+g.width&&y>=g.y&&y<=g.y+g.height);}).length;
  /* a paragraph drawn again gets its readings a moment later: each stands over its word from its first frame */
  const loose=new Set(),astray=()=>[...document.querySelectorAll('.sentence-window .megulit-ruby-base[data-megulit-reading]')].filter(n=>{const c=n.querySelector('.char-token').getBoundingClientRect(),q=n.getBoundingClientRect();return c.width&&getComputedStyle(n,'::before').visibility==='visible'&&n.checkVisibility({visibilityProperty:true})&&(Math.abs(c.left-q.left)>2||Math.abs(c.top-q.top)>2);}).length;
  painted.port1.onmessage=()=>{loose.add(astray());if(on)seen.add(chars()+' '+(readings()-cut()));}; /* what each single frame showed */
  const look=()=>{painted.port2.postMessage(0);requestAnimationFrame(look);};look();
  for(let n=0;n<8;n++){ /* the sentence comes at any moment of a frame */
   send({...page,lines:[]});send({hookSource:'',hookSpeaker:'',hookSourceOrigin:'page-retired',hookSourceRuby:[],receivedText:false,hookSequence:++sequence}) /* core/profiles/engines/nitroplus.cjs */;await wait(260)/* the page stays 150 ms for the next one (advance-no-blink.test.cjs) */;away.push(chars());
   send(page);await wait(300);stands.push([chars(),readings(),document.querySelectorAll('.megulit-old-line').length].join(' '));
   on=true;await new Promise(r=>requestAnimationFrame(r));const at=performance.now()+n*2;while(performance.now()<at);send({...said,hookSequence:++sequence});await wait(300);on=false;}
  return {whole,away,stands,loose:[...loose],seen:[...seen]};
 },{first});
 const seen=JSON.stringify(out);assert.ok(out.whole[1]>=8,seen);assert.ok(out.away.every(n=>n===0),seen);assert.ok(out.stands.every(n=>n===[...out.whole,1].join(' ')),'the page stands there as a line already read '+seen);
 assert.deepEqual(out.loose,[0],'no reading stands away from its word '+seen);
 assert.deepEqual(out.seen,[out.whole.join(' ')],'every frame has the sentence with all its readings '+seen);
});

/* 2026-12-25 CHAOS;HEAD（混沌之脑）, a chat log on the picture: rows of 16 px, 23 px apart, a message of two rows among them. The observer's records
   go through the real reader of them, the tracker of screen text and the reader page. */
test('N2System：画面上的聊天记录，译文不盖住别的行，放不下就露整行加滚动，菜单打开时收走',{skip:!chromium&&'playwright-core unavailable',timeout:90000},async t=>{
 const {UiTracker}=require('../core/engine-draw.cjs'),profile=profileIn(t),tracker=new UiTracker(),out=[];
 const h={profile,gamePid:()=>7,charRects:l=>{const rec=TP.parseChars(l);if(rec.role==='choice')out.push(...tracker.feed(rec,gone=>out.push(...gone)));},emitSource(){},drawSync(){},reapplyConfig(){},trace(){},emit(){},notify(){}};
 const chat=[['誰もいない。それから逃げるように、','僕は首を持ち上げる。'],['身体の震えが止まらない。'],['雨の冷たさより、背中を預けている瓦礫の'],['誰もいない。']],xf=(i,run)=>`xf id=${i+1} v=0 a=1 log=0 talk=0 run=${run} img=376x${chat[i].length*23} pos=335,${at[i]} scr=800x600 q=335,${at[i]},711,${at[i]},711,${at[i]+chat[i].length*23},335,${at[i]+chat[i].length*23}`,at=[152,198,221,244];
 const send=l=>D.receive(h,'ToMe_DRAWRUN engine=n2system '+l);
 chat.forEach((rows,i)=>{send(xf(i,1));const cells=[],raw=[];rows.forEach((row,y)=>[...row].forEach((c,x)=>{cells.push([x*16,2+y*23,16,16].join(','));raw.push(codes.get(c));}));
  for(let k=0;k<raw.length;k+=12)send(`par id=${i+1} line=1 at=${k} n=${raw.length} hid=0 cells=${cells.slice(k,k+12).join(';')} raw=${raw.slice(k,k+12).join('')}`);send(`end id=${i+1} line=1`);});
 assert.deepEqual(out.map(m=>m.rows.length),chat.map(r=>r.length),'a message of two rows is two rows');
 const long='这里谁也没有。我像是要从那里逃开一样抬起头来，雨水顺着瓦砾往下淌，身体怎么也止不住地发抖，背后靠着的石头冷得像冰一样，可是我还是没有办法站起来，只能一直坐在这里等天亮。';
 const messages=out.map((m,i)=>({...m,translation:['这里谁也没有。我像是要逃开一样抬起头。','身体抖个不停。',long,'没有人。'][i]}));
 const seen=await readerPage(profile,async({profile,messages})=>{const b=window.__megulitChinese,send=window.readerEvent,wait=ms=>new Promise(r=>setTimeout(r,ms));
  b.localTokenize=async text=>[...text].map(c=>({surface:c,reading:'',pos:'助詞',source:'SudachiDict Full'}));
  window.__megulitMode.set('translation');send({bound:true});send({gameProfile:profile});b.galLayout({clientX:0,clientY:0,clientWidth:800,clientHeight:600,readerX:60,readerY:440,readerWidth:680,readerHeight:160});
  for(const m of messages)send(m);await wait(700);
  const cns=[...document.querySelectorAll('.megulit-art-cn')];
  return cns.map(n=>{const q=document.createRange();q.selectNodeContents(n);let r=q.getBoundingClientRect();const scroll=n.hasAttribute('data-scroll'),box=n.getBoundingClientRect(),line=parseFloat(getComputedStyle(n).lineHeight);if(scroll)r=box;return {text:n.textContent.slice(0,6),left:r.left,right:r.right,top:box.top,bottom:box.bottom,size:parseFloat(getComputedStyle(n).fontSize),scroll,rows:box.height/line};});
 },{messages});
 const say=JSON.stringify(seen),rows=messages.flatMap(m=>m.rows).map(r=>({left:r.x,right:r.x+r.w,top:r.y,bottom:r.y+r.h})),hits=(a,b)=>a.left<b.right-.5&&a.right>b.left+.5&&a.top<b.bottom-.5&&a.bottom>b.top+.5;
 assert.equal(seen.length,4,say);
 for(const [i,c] of seen.entries()){assert.deepEqual(rows.filter(r=>hits(c,r)),[],'no text of the game is covered '+JSON.stringify(c)+say);
  assert.ok(c.size<=16,'not larger than the words '+say);assert.ok(c.left>=0&&c.right<=800,say);for(const d of seen.slice(i+1))assert.ok(!hits(c,d),'nor another translation '+say);}
 assert.deepEqual(seen.map(c=>c.scroll),[false,false,true,false],say);assert.ok(Math.abs(seen[2].rows-Math.round(seen[2].rows))<.05,'whole rows '+say);
 out.length=0;for(let i=0;i<4;i++)send(xf(i,0));
 assert.deepEqual(out.filter(m=>m.visible===false).length,4,'the menu came in front of them '+JSON.stringify(out));assert.ok(!out.some(m=>m.visible));
 out.length=0;for(let i=0;i<4;i++)send(xf(i,1));assert.equal(out.filter(m=>m.visible).length,4,'and they are back after it');
});

/* 2026-12-25 CHAOS;HEAD（混沌之脑）, the maintainer's picture: a web page had come over the chat log and the log's translations stood on it, one
   of them on the readings of the next sentence. The observer says a=0 with the frame that covers the log; its translations are gone in the
   reader's next frame, not after a wait and a fade, and back when the page is taken away. */
test('N2System：网页图盖住聊天记录，译文下一帧就没了，盖着的图拿掉再回来',{skip:!chromium&&'playwright-core unavailable',timeout:90000},async t=>{
 const {UiTracker}=require('../core/engine-draw.cjs'),profile=profileIn(t),tracker=new UiTracker(),out=[];
 const h={profile,gamePid:()=>7,charRects:l=>{const rec=TP.parseChars(l);if(rec.role==='choice')out.push(...tracker.feed(rec,gone=>out.push(...gone)));},emitSource(){},drawSync(){},reapplyConfig(){},trace(){},emit(){},notify(){}};
 const chat=['身体の震えが止まらない。','誰もいない。'],send=l=>D.receive(h,'ToMe_DRAWRUN engine=n2system '+l),take=()=>out.splice(0).map(m=>({...m,...(m.visible?{translation:'身体抖个不停。'}:{})}));
 const xf=(i,a)=>`xf id=${i+1} v=0 a=${a} log=0 talk=0 run=1 img=376x23 pos=335,${152+23*i} scr=800x600 q=335,${152+23*i},711,${152+23*i},711,${175+23*i},335,${175+23*i}`;
 chat.forEach((row,i)=>{send(xf(i,1));send(`par id=${i+1} line=1 at=0 n=${row.length} hid=0 cells=${[...row].map((c,x)=>[x*16,2,16,16].join(',')).join(';')} raw=${[...row].map(c=>codes.get(c)).join('')}`);send(`end id=${i+1} line=1`);});
 const on=take();chat.forEach((_,i)=>send(xf(i,0)));const off=take();chat.forEach((_,i)=>send(xf(i,1)));const back=take();
 assert.deepEqual([on,off,back].map(l=>l.map(m=>m.visible)),[[true,true],[false,false],[true,true]],'said at once, with the record');
 const seen=await readerPage(profile,async({profile,on,off,back})=>{const b=window.__megulitChinese,send=window.readerEvent,wait=ms=>new Promise(r=>setTimeout(r,ms)),frame=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
  b.localTokenize=async text=>[...text].map(c=>({surface:c,reading:'',pos:'助詞',source:'SudachiDict Full'}));
  window.__megulitMode.set('translation');send({bound:true});send({gameProfile:profile});b.galLayout({clientX:0,clientY:0,clientWidth:800,clientHeight:600,readerX:60,readerY:440,readerWidth:680,readerHeight:160});
  const count=()=>[...document.querySelectorAll('.megulit-art-cn')].filter(n=>n.getBoundingClientRect().width&&n.checkVisibility({opacityProperty:true,visibilityProperty:true})).length,r=[];
  for(const m of on)send(m);await wait(700);r.push(count());
  for(const m of off)send(m);await frame();r.push(count());
  for(const m of back)send(m);await wait(700);r.push(count());return r;
 },{on,off,back});
 assert.deepEqual(seen,[2,0,2]);
});

/* 2026-12-25 CHAOS;HEAD（混沌之脑）, its text window cleared and the next sentence there 20 ms later: the sentence was on the screen for a frame, gone
   for one, there again. The reader is seen only inside the shape of its window, which follows a frame or two late: the clear had asked for a
   shape without the text, and that came after the sentence. While the page is empty the shape keeps the room of its text, as the game's own
   place (a press there reaches the game). */
for(const vertical of [false,true])test('N2System：换页清空的那一下，窗口给下一句留着位置，不缺一帧'+(vertical?'（竖排）':''),{skip:!chromium&&'playwright-core unavailable',timeout:90000},async t=>{
 const profile=profileIn(t),all=sentences(profile,vertical),steps=all.slice(0,2),next=all[2];
 const out=await readerPage(profile,async({profile,steps,next})=>{const b=window.__megulitChinese,send=window.readerEvent,wait=ms=>new Promise(r=>setTimeout(r,ms));
  b.localTokenize=async text=>[...text].map(c=>({surface:c,reading:'',pos:'助詞',source:'SudachiDict Full'}));
  window.__megulitMode.set('translation');send({bound:true});send({gameProfile:profile});
  b.galLayout({clientX:0,clientY:0,clientWidth:800,clientHeight:600,readerX:60,readerY:240,readerWidth:680,readerHeight:200});
  b.galStatus?.({bound:true,interfaceMode:'translation',dialogVisible:true,hookActive:true});b.applyGalPreferences({typewriterSpeed:0},{persist:false});b.textPlaceMode({on:true,game:'1'});
  for(const s of steps){for(const m of s)send(m);await wait(700);}
  const at=[...document.querySelectorAll('.sentence-window .char-token')].map(n=>n.getBoundingClientRect()).filter(r=>r.width).map(r=>[(r.left+r.right)/2,(r.top+r.bottom)/2]);
  const inside=()=>at.map(([x,y])=>window.__regions.filter(r=>x>=r.x&&x<r.x+r.width&&y>=r.y&&y<r.y+r.height));
  const page=steps[1].findLast(m=>m.type==='textPlacePage'&&m.lines?.length);
  send({...page,lines:[]});await wait(260);
  const empty=inside(),drawn=[...document.querySelectorAll('.sentence-window .char-token')].filter(n=>n.getBoundingClientRect().width&&n.checkVisibility({visibilityProperty:true})).length;
  /* the next page is typed character by character: the shape has the room of all of it from its first character on */
  const least=[],spots=next.findLast(m=>m.type==='textPlacePage'&&m.lines?.length).lines.flatMap(l=>l.rects).map(r=>[r[0]+r[2]/2,r[1]+r[3]/2]);
  const look=()=>{if([...document.querySelectorAll('.sentence-window .char-token')].some(n=>n.getBoundingClientRect().width&&!n.classList.contains('megulit-typewriter-pending')&&n.checkVisibility({visibilityProperty:true})))
   least.push(spots.filter(([x,y])=>window.__regions.some(r=>x>=r.x&&x<r.x+r.width&&y>=r.y&&y<r.y+r.height)).length-spots.length);};
  for(const m of next)send(m);for(let n=0;n<40;n++){await new Promise(r=>requestAnimationFrame(()=>setTimeout(r)));look();}
  send({...page,armed:false,lines:[]});await wait(120);
  return {chars:at.length,drawn,kept:empty.filter(r=>r.length).length,game:empty.every(r=>r.every(q=>q.pass&&q.toGame)),frames:least.length>5,typing:Math.min(...least),given:inside().filter(r=>r.length).length};
 },{steps,next});
 const n=ROWS.join('').length+LAST.length;
 assert.deepEqual(out,{chars:n,drawn:0,kept:n,game:true,frames:true,typing:0,given:0});
});

/* the same recording, a long sentence after a short one: for a frame the top of its row was cut off past the end of the short one, the
   shape being still that of the short sentence. The room of a page goes as far as the dialogue does, not as far as its last sentence. */
for(const vertical of [false,true])test('N2System：短句之后换上长句，长句第一帧就在窗口形状里'+(vertical?'（竖排）':''),{skip:!chromium&&'playwright-core unavailable',timeout:90000},async t=>{
 const profile=profileIn(t),row=[...ROWS[0]].map((_,i)=>vertical?[565-10-10,20+i*20+10]:[90+i*20+10,260+10+10]);
 const feed=feeder(profile),xf=vertical?'xf id=1 v=1 a=1 log=1 talk=1 run=1 img=564x127 pos=575,20 scr=800x600 q=575,20,575,584,448,584,448,20':'xf id=1 v=0 a=1 log=1 talk=1 run=1 img=564x127 pos=90,260 scr=800x600 q=90,260,654,260,654,386,90,386';
 const short=feed([xf,...par(1,[TURNED],10)]);
 const out=await readerPage(profile,async({profile,short,row})=>{const b=window.__megulitChinese,send=window.readerEvent,wait=ms=>new Promise(r=>setTimeout(r,ms));
  b.localTokenize=async text=>[...text].map(c=>({surface:c,reading:'',pos:'助詞',source:'SudachiDict Full'}));
  window.__megulitMode.set('translation');send({bound:true});send({gameProfile:profile});
  b.galLayout({clientX:0,clientY:0,clientWidth:800,clientHeight:600,readerX:60,readerY:240,readerWidth:680,readerHeight:200});
  b.galStatus?.({bound:true,interfaceMode:'translation',dialogVisible:true,hookActive:true});b.applyGalPreferences({typewriterSpeed:0},{persist:false});b.textPlaceMode({on:true,game:'1'});
  for(const m of short)send(m);await wait(700);
  const page=short.findLast(m=>m.type==='textPlacePage'&&m.lines?.length),inside=()=>row.filter(([x,y])=>window.__regions.some(r=>x>=r.x&&x<r.x+r.width&&y>=r.y&&y<r.y+r.height)).length;
  const standing=inside();send({...page,lines:[]});await wait(120);return {standing,cleared:inside()};
 },{short,row});
 assert.deepEqual(out,{standing:row.length,cleared:row.length});
});
