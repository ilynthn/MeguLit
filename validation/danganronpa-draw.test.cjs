// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {EventEmitter}=require('node:events'),{PassThrough}=require('node:stream');
const {HookNative}=require('../core/hook-native.cjs');
const {OverlayPlacement}=require('../core/overlay-placement.cjs'),{HookControl}=require('../core/hook-control.cjs');
const profiles=require('../core/profiles/index.cjs'),ED=require('../core/engine-draw.cjs');
const builds=[
 ['9debd9f6aed2339e540aa9526ea3f16f38ad91c19ad9a842a5b0b2fab21303e3','3bce45412138d7f441c8b1aae7b9da5245a72ff678fe492ddcf53f1daab498eb'],
 ['8840bd4fd7aa2aaccb376f141e8ea12fce265107c2d94b87d243f77356893c4b','e9c2e050346617d29fb06b31578b9fb3a3fc541a4bd523bef0cd514ba9f18fe7']
];
const profile=(game,exeSha256)=>profiles.profileFor({engine:'spikechunsoft',exe:'DR'+game+'_us.exe',exeSha256});
function rig(t,game,sha,late=false){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'spike-body-'));
 t.mock.method(os,'tmpdir',()=>root);
 const child=new EventEmitter();child.stdout=new PassThrough();child.stdin=new PassThrough();
 for(const f of ['HookBridge.exe','LunaHost64.dll','LunaHook32.dll','LunaHook64.dll'])fs.writeFileSync(path.join(root,f),'test');
 t.mock.method(HookNative,'syncShippedHook',()=>{});t.mock.method(HookNative,'fetchRuntimeDump',()=>{});
 const messages=[],out=[],p=new OverlayPlacement({send:m=>out.push(m)});
 let now=100000,atSpawn;
 const h=new HookNative({native:root,hook:root,logs:root},m=>{messages.push(m);p.hook(m);},()=>{
  atSpawn=control();
  return child;
 },()=>now);
 const prefs={hookProfile:'embed',hookHide:true,textRenderer:'compositor'};
 const target={pid:9347,hwnd:'123',name:'DR'+game+'_us.exe',started:'1797256526000'};
 const file=ED.krkrControlPath(target.pid,root);
 const control=()=>fs.existsSync(file)?fs.readFileSync(file,'utf16le'):'';
 h.trace=()=>{};h.profile=p.profile=late?profiles.profileFor({}):profile(game,sha);h.preferences=prefs;h.wanted=true;
 h.target=target;h.enabled=true;h.hidingWanted=true;h.windowState={bound:true};h.ownTextFn=()=>p.wanted(h.preferences);
 if(late)Object.assign(h.windowState,{gameProcessId:target.pid,gameStarted:target.started,gameStyleKey:sha});
 h.start(target);
 const resize=(clientWidth,clientHeight)=>p.configure(prefs,{bound:true,clientWidth,clientHeight,hwnd:'123'});
 resize(1920,1088);
 const send=m=>child.stdout.write(JSON.stringify(m)+'\n');
 t.after(async()=>{child.stdout.end();h.process=null;await h.stop();p.stop();fs.rmSync(root,{recursive:true,force:true});});
 return {h,out,messages,resize,control,atSpawn,wait:ms=>{now+=ms;},
  // Every WideCharToMultiByte call site is a stream; none of them can write back.
  streams:(sample,others=[])=>send({type:'hookThreads',hookThreads:[sample,...others].map((s,i)=>({id:'760db2c0:'+i+':0',name:'WideCharToMultiByte',sample:s,selected:!i,embeddable:false}))}),
  draw:s=>send({type:'hookEngineDraw',engine:'spikechunsoft',line:'ToMe_DRAWRUN engine=spikechunsoft '+s}),
  source:text=>{now+=5000;send({type:'hookSource',sourceName:'WideCharToMultiByte',origin:'live',text});}};
}
for(const game of [1,2]){
 test('DR'+game+' a late library profile still hides the first matching page on a cold launch',async t=>{
  const sha=builds[game-1][1],{h,control,source,draw,out,atSpawn}=rig(t,game,sha,true);
  assert.ok(atSpawn.includes('#table spikechunsoft dialogue='+game),'the draw table must exist before the library lookup completes');
  assert.doesNotMatch(atSpawn,/ tag=/);
  h.setProfile(profile(game,sha));
  source('朝だ。');
  await new Promise(r=>setImmediate(r));
  const tag=control().match(/ tag=([a-f0-9]{8})/)?.[1];
  assert.ok(tag);
  draw('line=1 tag='+tag+' n=3 at=0 cells=36,422,29,31;65,422,29,31;94,422,29,31');
  assert.equal(out.findLast(m=>m.type==='textPlace')?.text,'朝だ。');
 });
 test('DR'+game+' a cold launch with an unknown executable never arms the dialogue adapter',t=>{
  assert.doesNotMatch(rig(t,game,'1'.repeat(64),true).control(),/#table| tag=/);
 });
 test('DR'+game+' only the known PC versions request body-only hiding and retain the public source',()=>{
  for(const sha of builds[game-1]){
   const c=ED.krkrControlText(ED.settings(profile(game,sha)));
   assert.equal(profile(game,sha).placement.translationButtonRows,0);
   assert.match(c,/roles=1 embed=0 zh=1 srcHide=1\r\n/);
   assert.ok(c.includes('#table spikechunsoft dialogue='+game+'\r\n'));
   assert.doesNotMatch(c,/spikechunsoftInput|#hidename/);
  }
  for(const sha of ['','1'.repeat(64),'503073a67a2cc0056b7d11d400fb9736c65eec46ec6877478e6ff1ccb6526438']){
   assert.equal(profile(game,sha).placement.translationButtonRows,1.5);
   assert.doesNotMatch(ED.krkrControlText(ED.settings(profile(game,sha))),/srcHide|#table/);
  }
 });
 test('DR'+game+' the matching printed page follows the live pen, retires and restores on read mode',async t=>{
  const {h,out,control,source,draw,resize}=rig(t,game,builds[game-1][0]);
  assert.ok(control().includes('#table spikechunsoft dialogue='+game),'the drawing adapter is armed before the first sentence');
  assert.doesNotMatch(control(),/ tag=/);
  source('朝だ。\n起きよう。');
  await new Promise(r=>setImmediate(r));
  assert.equal(h.state.hookSource.replace(/\s/g,''),'朝だ。起きよう。');
  const tag=control().match(/ tag=([a-f0-9]{8})/)?.[1];
  assert.ok(tag,'the game may only hide the current reader sentence');
  const page='line=1 tag='+tag+' n=8 at=0 cells=36,388,32,32;68,388,32,32;100,388,32,32;36,428,32,32;68,428,32,32;100,428,32,32;132,428,32,32;164,428,32,32';
  draw(page.replace(tag,'00000000'));draw(page.replace('36,388','-50,388'));draw(page.replace('at=0','at=1'));
  assert.equal(out.filter(m=>m.rects).length,0);
  draw(page.replace('n=8','n=1').split(';')[0]);
  assert.equal(out.at(-1).engineRows,true);
  assert.equal(out.at(-1).lines[0].text,'朝だ。起きよう。');
  assert.deepEqual(out.at(-1).lines[0].rects,[[72,774,64,64]]);
  draw(page);
  const placed=out.findLast(m=>m.type==='textPlace');
  assert.equal(out.at(-1).engineRows,true);
  assert.deepEqual(out.at(-1).lines[0].rects,placed.rects);
  assert.equal(placed.text,'朝だ。起きよう。');
  assert.deepEqual(placed.rects[0],[72,774,64,64]);
  assert.deepEqual(placed.rects[3],[72,854,64,64]);
  assert.equal(placed.rects.length,8);
  draw('clear=1');
  assert.equal(out.findLast(m=>m.type==='textPlace').gone,true);
  assert.deepEqual(out.at(-1).lines,[]);
  resize(960,720);
  draw(page);
  assert.deepEqual(out.findLast(m=>m.type==='textPlacePage').lines,[]);
  draw(page.replace('line=1','line=2').replace('n=8','n=1').split(';')[0]);
  assert.deepEqual(out.at(-1).lines[0].rects,[[36,475,32,32]]);
  draw('clear=2');
  assert.deepEqual(out.at(-1).lines,[]);
  draw(page.replace('line=1','line=3'));
  assert.deepEqual(out.at(-1).lines[0].rects[0],[36,475,32,32]);
  const before=out.length;
  draw('clear=1');
  assert.equal(out.length,before);
  const target={gameProcessId:h.target.pid,gameHwnd:h.target.hwnd,gameStarted:h.target.started,bound:true};
  const prefs={...h.preferences,hookAutoStart:true,bindEnabled:true};
  h.configure({...prefs,hookHide:false},target);
  assert.doesNotMatch(control(),/ tag=/);
  draw(page);
  assert.equal(out.length,before);
  h.configure(prefs,target);
  assert.ok(control().includes(' tag='+tag));
  h.configure({...prefs,hookProfile:'read'},target);
  assert.ok(control().includes(' tag='+tag),'the read plan with the hide switch on is no read mode');
  h.configure({...prefs,textRenderer:'overlay'},target);
  assert.doesNotMatch(control(),/ tag=/);
  h.configure(prefs,target);
  assert.ok(control().includes(' tag='+tag));
  h.process=null;
  h.retry('bridge disconnected');
  assert.doesNotMatch(control(),/ tag=/);
 });
 // 2026-12-17 (QQ group, DR1 Steam: 隐藏游戏原文 on, the original stayed in the dialogue box and the reader's copy sat in the
 // top-left corner). The app never reaches the 'embed' plan here: no stream of the game can write back.
 test('DR'+game+' the plan the app really runs hides the page: no stream writes back, so the controller stays on read',async t=>{
  const {h,out,control,source,draw,streams}=rig(t,game,builds[game-1][1]);
  const state={gameProcessId:h.target.pid,gameHwnd:h.target.hwnd,gameStarted:h.target.started,bound:true,coverEnabled:true};
  let prefs={hookAutoStart:true,bindEnabled:true,hookProfile:'read',hookHide:true,textRenderer:'compositor'};
  const host={state,get preferences(){return prefs;},hooks:h,styleSync:null,send(){},notify(){},onEvent(){},
   save(v){prefs=v;h.configure(prefs,state);}};
  const app=new HookControl(host),tick=()=>new Promise(r=>setImmediate(r));
  h.configure(prefs,state);
  streams('朝だ。',['dr1_data.wad']);await tick();app.apply();
  source('朝だ。');await tick();app.apply();
  assert.equal(prefs.hookProfile,'read','the controller has no stream to embed');
  const tag=control().match(/ tag=([a-f0-9]{8})/)?.[1];
  assert.ok(tag,'the game is told to leave the current sentence undrawn');
  draw('line=1 tag='+tag+' n=3 at=0 cells=36,422,29,31;65,422,29,31;94,422,29,31');
  const placed=out.findLast(m=>m.type==='textPlace');
  assert.equal(placed?.text,'朝だ。','the reader draws the sentence on the game\'s own glyph boxes');
  assert.equal(placed.rects.length,3);
  prefs={...prefs,hookHide:false};h.configure(prefs,state);app.apply(true);
  assert.doesNotMatch(control(),/ tag=/,'隐藏游戏原文 off is the read mode: the game draws its own text again');
 });
 test('DR'+game+' a hidden sentence the player is still reading is not taken for a menu by the other text streams',async t=>{
  const {h,out,control,source,draw,streams,wait}=rig(t,game,builds[game-1][1]),tick=()=>new Promise(r=>setImmediate(r));
  const line='その巨大な学園は、\n都会のど真ん中の一等地にそびえ立っていた。',cells='line=1 tag=TAG n=1 at=0 cells=36,422,19,31';
  source(line);await tick();
  const tag=control().match(/ tag=([a-f0-9]{8})/)?.[1];
  assert.ok(tag);
  draw(cells.replace('TAG',tag));
  streams(line,['<CLT 4>その巨大な学園は、','<CLT>','dr1_data.wad']);await tick();
  wait(13000);
  streams(line,['XV','XVA','XVAVA']);await tick();
  assert.equal(h.state.hookSource.replace(/\s/g,''),line.replace(/\s/g,''),'the reader keeps the sentence');
  assert.ok(control().includes(' tag='+tag),'the original stays hidden');
  assert.notEqual(out.findLast(m=>m.type==='textPlace')?.gone,true);
  // The game clears the page (menu, free movement): the inference works as before.
  draw('clear=1');
  streams(line,['NEW GAME','LOAD GAME','OPTION']);await tick();
  assert.equal(h.state.hookSource,'');
  assert.doesNotMatch(control(),/ tag=/);
 });
}

test('The 960×544 pen fills a 16:9 client without moving the first glyph seven pixels inward',async t=>{
 const {out,source,draw,resize,control}=rig(t,1,builds[0][1]);
 source('朝だ。');
 await new Promise(r=>setImmediate(r));
 const tag=control().match(/ tag=([a-f0-9]{8})/)?.[1];
 assert.ok(tag);
 // First two dialogue rows and pen advances in the PC prologue.
 const report=' tag='+tag+' n=3 at=0 cells=36,422,29,31;65,422,29,31;36,473,29,31';
 resize(1920,1080);
 draw('line=1'+report);
 assert.deepEqual(out.at(-1).lines[0].rects,[[72,838,58,62],[130,838,58,62],[72,939,58,62]]);
 draw('clear=1');
 resize(1280,720);
 draw('line=2'+report);
 assert.deepEqual(out.at(-1).lines[0].rects,[[48,559,39,41],[87,559,39,41],[48,626,39,41]]);
});

async function dialogueReader(t){
 const browser=await require('../services/cardinal/cdp.cjs').launch({viewport:{width:1920,height:1080}});
 const {page}=browser;t.after(()=>browser.close());
 await page.evaluate(p=>{
  window.MeguLitProfile={get:(key,def)=>key.split('.').reduce((a,k)=>a?.[k],p)??def};
  window.__megulitChinese={};
  document.body.innerHTML='<div class="sentence-window megulit-hook-reader"><div class="sentence-text"><span class="megulit-ruby-base" data-megulit-reading="あさ"><span class="char-token">朝</span></span><span class="char-token">だ</span><span class="char-token">ね</span></div><div class="megulit-cn-row"><span class="megulit-cn-output">早上好</span></div></div>';
 },profile(1,builds[0][1]));
 await page.evaluate(fs.readFileSync(path.resolve(__dirname,'../web/reader/modules/text-place.js'),'utf8'));
 const {out,resize,draw,source,control}=rig(t,1,builds[0][1]);
 resize(1920,1080);
 source('朝だ\nね');
 await new Promise(r=>setImmediate(r));
 const tag=control().match(/ tag=([a-f0-9]{8})/)?.[1];
 assert.ok(tag);
 await page.evaluate(()=>window.__megulitChinese.textPlaceMode({on:true}));
 const paint=(width=1920,height=1080)=>page.evaluate(async({messages,width,height})=>{
  const b=window.__megulitChinese;
  b.galLayoutInfo=()=>({clientWidth:width,clientHeight:height});
  b.textPlaceClientArea({left:0,top:0,width,height});
  for(const m of messages)if(m.type==='textPlace'||m.type==='textPlacePage')b[m.type](m);
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  const tokens=[...document.querySelectorAll('.sentence-text .char-token')];
  const printed=messages.findLast(m=>m.type==='textPlacePage')?.lines?.[0]?.rects.length;
  for(let i=0;printed&&i<40&&!tokens[printed-1].style.left;i++)await new Promise(resolve=>requestAnimationFrame(resolve));
  const xy=e=>{const r=e.getBoundingClientRect();return [r.x,r.y].map(Math.round);};
  const cn=document.querySelector('.megulit-cn-row');
  return {glyphs:tokens.map(xy),ruby:xy(document.querySelector('.megulit-ruby-base')),
    size:getComputedStyle(tokens[0]).fontSize,hit:document.elementFromPoint(...(width===960?[50,523]:[100,870]))?.closest('.char-token')?.textContent,
    translation:xy(cn),translationHidden:getComputedStyle(cn).display==='none'};
 },{messages:out.splice(0),width,height});
 const show=(line,n=3)=>draw('line='+line+' tag='+tag+' n='+n+' at=0 cells='+['36,422,29,31','65,422,29,31','36,473,29,31'].slice(0,n).join(';'));
 return {paint,show,draw,resize,out,page};
}

test('PC dialogue pages use the game rows for ruby, lookup targets and the translation with default reader settings',async t=>{
 const {show,paint}=await dialogueReader(t);
 show(1);
 const boxes=await paint();
 assert.deepEqual(boxes.glyphs,[[72,838],[130,838],[72,939]]);
 assert.deepEqual(boxes.ruby,[72,838]);
 assert.equal(boxes.size,'58px');
 assert.equal(boxes.hit,'朝');
 assert.equal(boxes.translation[0],72);
 assert.ok(boxes.translation[1]>=1001&&boxes.translation[1]<1080);
});

for(const n of [1,3])test('closing a dialogue with '+n+' of 3 glyphs printed retires its translation until the page returns',async t=>{
 const {paint,show,draw,out,page}=await dialogueReader(t);
 show(1,n);
 assert.deepEqual((await paint()).glyphs[0],[72,838]);
 draw('clear=1');
 const notifications=out.filter(m=>m.type==='textPlace'&&m.gone);
 assert.equal((await paint()).translationHidden,true);
 assert.deepEqual(notifications.map(m=>m.text),['朝だね']);
 await page.evaluate(()=>{document.querySelector('.megulit-cn-output').textContent='迟到的译文';});
 assert.equal((await paint()).translationHidden,true);
 show(2);
 const restored=await paint();
 assert.equal(restored.translationHidden,false);
 assert.equal(restored.hit,'朝');
});

test('a paused dialogue follows the letterboxed client without another native draw',async t=>{
 const {paint,show,resize,draw,out}=await dialogueReader(t);
 show(1);
 assert.deepEqual((await paint()).glyphs[0],[72,838]);
 resize(960,720);
 const small=await paint(960,720);
 assert.deepEqual(small.glyphs,[[36,509],[65,509],[36,560]]);
 assert.deepEqual(small.ruby,[36,509]);
 assert.equal(small.hit,'朝');
 assert.equal(small.size,'29px');
 resize(1920,1080);
 assert.deepEqual((await paint()).glyphs,[[72,838],[130,838],[72,939]]);
 draw('clear=1');
 await paint();
 resize(960,720);
 assert.equal(out.length,0,'resizing a retired page cannot revive it');
 show(2,1);
 assert.deepEqual((await paint(960,720)).glyphs[0],[36,509]);
 resize(1920,1080);
 assert.deepEqual((await paint()).glyphs[0],[72,838]);
});

test('a selected dialogue from a non-Japanese pack cannot blank the game',t=>{
 const {h,control}=rig(t,2,builds[1][1]);
 for(const text of ['朝だ。','欸……','聽得到我說話嗎……？','カフェ','Can you hear me?','ﾊｲ','……','学級裁判','ｰ']){
  h.notify({hookActive:true,hookSource:text,hookSourceOrigin:'live'});
  assert.equal(control().includes(' tag='),['朝だ。','カフェ','ﾊｲ'].includes(text),text);
 }
});

test('every sentence the reader owns is answered at once, so the game can hold a new page back for the answer',t=>{
 const {h,control}=rig(t,1,builds[0][1]);
 const fnv=text=>{let v=2166136261;for(const c of text)v=Math.imul(v^c.charCodeAt(0),16777619);return (v>>>0).toString(16).padStart(8,'0');};
 const row=()=>control().split('\r\n')[1];
 const say=(text,origin='live')=>h.notify({hookActive:true,hookSource:text,hookSourceOrigin:origin});
 say('朝だ。');
 assert.equal(row(),'#table spikechunsoft dialogue=1 tag='+fnv('朝だ。'),'a sentence the reader draws is left undrawn');
 say('……');
 assert.equal(row(),'#table spikechunsoft dialogue=1 keep='+fnv('……'),'a sentence without kana is released to the game, not left to a timeout');
 say('聽得到我\n說話嗎……？');
 assert.equal(row(),'#table spikechunsoft dialogue=1 keep='+fnv('聽得到我說話嗎……？'));
 say('夜だ。');
 assert.equal(row(),'#table spikechunsoft dialogue=1 tag='+fnv('夜だ。'));
 say('……','history');
 assert.equal(row(),'#table spikechunsoft dialogue=1','a history line is not the page on screen');
 say('……');
 h.configure({...h.preferences,hookAutoStart:true,bindEnabled:true,hookHide:false},{gameProcessId:h.target.pid,gameHwnd:h.target.hwnd,gameStarted:h.target.started,bound:true});
 assert.equal(row(),'#table spikechunsoft dialogue=1','the read mode answers nothing: the game is not held');
});

test('a repeated full report recovers a lost middle batch without claiming the same line twice',async t=>{
 const {h,out,messages,source,control,draw}=rig(t,2,builds[1][1]);
 const sentence='朝早く学校へ向かうと校門の前に黒い猫がいたので足を止めて様子を見ていた。';
 source(sentence);
 await new Promise(r=>setImmediate(r));
 const tag=control().match(/ tag=([a-f0-9]{8})/)?.[1];
 assert.ok(tag);
 assert.equal(h.state.hookSource,sentence);
 const cells=[...sentence].map((_,i)=>[36+i%16*30,380+Math.floor(i/16)*45,29,31].join(','));
 const chunk=at=>draw('line=1 tag='+tag+' n='+cells.length+' at='+at+' cells='+cells.slice(at,at+16).join(';'));
 chunk(0);chunk(32);
 assert.equal(out.some(m=>m.type==='textPlacePage'),false);
 for(let i=0;i<2;i++){chunk(0);chunk(16);chunk(32);}
 const pages=out.filter(m=>m.type==='textPlacePage');
 assert.equal(pages.length,1);
 assert.equal(pages[0].lines[0].rects.length,cells.length);
 assert.equal(messages.filter(m=>m.type==='hookCharRects').length,1);
 draw('clear=1');
 chunk(0);chunk(16);chunk(32);
 assert.deepEqual(out.at(-1).lines,[]);
});

test('A delayed tail cannot place the last page over a new one during a skip',async t=>{
 const {h,out,draw,source,control,resize}=rig(t,2,builds[1][1]);
 resize(1920,1080);
 let tail='';
 for(let line=1;line<=20;line++){
  const sentence='一二三四五六七八九十百千万上下左右東西南'[line-1]+'の教室の窓から見えたのは何だったのか。';
  source(sentence);
  await new Promise(r=>setImmediate(r));
  assert.equal(h.state.hookSource,sentence);
  const tag=control().match(/ tag=([a-f0-9]{8})/)?.[1];
  assert.ok(tag);
  const cells=[...sentence].map((_,i)=>[36+i*32,386,32,32].join(','));
  const prefix='line='+line+' tag='+tag+' n='+cells.length;
  const before=out.length;
  draw(prefix+' at=0 cells='+cells.slice(0,16).join(';'));
  if(tail)draw(tail);
  if(line>1)draw(prefix.replace('line='+line,'line='+(line-1))+' at=16 cells='+cells.slice(16).join(';'));
  assert.equal(out.length,before);
  tail=prefix+' at=16 cells='+cells.slice(16).join(';');
  draw(tail);
  const page=out.at(-1);
  assert.equal(page.lines.length,1);
  assert.equal(page.lines[0].text,sentence);
  assert.equal(page.lines[0].rects.length,cells.length);
  draw('clear='+line);
  assert.deepEqual(out.at(-1).lines,[]);
 }
});
