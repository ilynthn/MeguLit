// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {EventEmitter}=require('node:events'),{PassThrough}=require('node:stream');
const {HookNative}=require('../core/hook-native.cjs');
const {OverlayPlacement}=require('../core/overlay-placement.cjs');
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
 return {h,out,messages,resize,control,atSpawn,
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
  assert.doesNotMatch(control(),/ tag=/);
  h.configure({...prefs,textRenderer:'overlay'},target);
  assert.doesNotMatch(control(),/ tag=/);
  h.configure(prefs,target);
  assert.ok(control().includes(' tag='+tag));
  h.process=null;
  h.retry('bridge disconnected');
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

test('PC dialogue pages use the game rows for ruby, lookup targets and the translation with default reader settings',async t=>{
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
 draw('line=1 tag='+tag+' n=3 at=0 cells=36,422,29,31;65,422,29,31;36,473,29,31');
 const boxes=await page.evaluate(async messages=>{
  const b=window.__megulitChinese;
  b.textPlaceMode({on:true});
  for(const m of messages)if(m.type==='textPlace'||m.type==='textPlacePage')b[m.type](m);
  const tokens=[...document.querySelectorAll('.sentence-text .char-token')];
  for(let i=0;i<40&&!tokens.at(-1).style.left;i++)await new Promise(resolve=>requestAnimationFrame(resolve));
  const xy=e=>{const r=e.getBoundingClientRect();return [r.x,r.y].map(Math.round);};
  return {glyphs:tokens.map(xy),ruby:xy(document.querySelector('.megulit-ruby-base')),
    size:getComputedStyle(tokens[0]).fontSize,hit:document.elementFromPoint(100,870)?.closest('.char-token')?.textContent,
    translation:xy(document.querySelector('.megulit-cn-row'))};
 },out);
 assert.deepEqual(boxes.glyphs,[[72,838],[130,838],[72,939]]);
 assert.deepEqual(boxes.ruby,[72,838]);
 assert.equal(boxes.size,'58px');
 assert.equal(boxes.hit,'朝');
 assert.equal(boxes.translation[0],72);
 assert.ok(boxes.translation[1]>=1001&&boxes.translation[1]<1080);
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
