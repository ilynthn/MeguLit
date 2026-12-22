// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {HookControl}=require('../core/hook-control.cjs');
const upper={client:[1280,720],x:160,y:36,w:640,h:144};
const lower={client:[1280,720],x:320,y:504,w:640,h:144};
const text='「窓から見える景色」';
function fixture(){
 const messages=[],events=[];
 const host={state:{bound:true,gameProcessId:42,gameStarted:1,layout:{clientWidth:1280,clientHeight:720}},
  preferences:{gameProcess:'Synthetic.exe',autoGameStyle:false},hooks:{enabled:true,state:{hookActive:true,hookSource:text},profile:{placement:{scriptLayout:true}}},
  notify:m=>events.push(m),send:m=>messages.push(m)};
 const c=new HookControl(host,()=>20000);c.running=true;c.plan='embed';
 function request(seq,layout,patch={}){
  Object.assign(host.hooks.state,{hookSequence:seq,hookSourceLayout:layout},patch);
  c.source(text,seq);
  const m=messages.at(-1);assert.equal(m.type,'hookVerify');assert.equal(m.sequence,seq);
  return [m.scanX,m.scanY,m.scanWidth,m.scanHeight];
 }
 return {host,c,request,events};
}
test('verification follows the same words between two script windows and drops the old box on a missing line',()=>{
 const {request,host,c,events}=fixture();
 host.hooks.preflight=true;
 const a=request(1,upper);assert.ok(a[1]<=5 && a[1]+a[3]>=25 && a[1]+a[3]<60);
 host.hooks.preflight=false;
 const b=request(2,lower);assert.ok(b[1]>=65 && b[1]+b[3]>=90);
 assert.deepEqual(request(3,null),[2,60,96,39]);
 c.visual({sequence:2,stage:'hidden',valid:true,matched:true,sourceCharacters:8});
 assert.equal(events.at(-1).hookCheckState,'checking');
});
test('verification uses the image inside a letterboxed client and excludes the speaker plate',()=>{
 const {request,host}=fixture();
 host.state.layout={clientWidth:1280,clientHeight:960};
 host.hooks.profile.placement={messageWindow:true,dialogueArea:upper,speakerArea:lower};
 const [x,y,w,h]=request(1,null);
 assert.ok(x<=12.5&&x+w>=62.5&&y>=12&&y<=16.25&&y+h>=31.25&&y+h<36);
});
test('bad or unrelated boxes do not move the verification region',()=>{
 const {request,host}=fixture(), fallback=[2,60,96,39];
 assert.deepEqual(request(1,{...upper,x:-100}),fallback);
 assert.deepEqual(request(2,{...upper,client:[1280,0]}),fallback);
 assert.deepEqual(request(3,{...upper,h:0}),fallback);
 assert.deepEqual(request(4,upper,{hookSequence:2}),fallback);
 assert.deepEqual(request(5,upper,{hookSource:'前の場面'}),fallback);
 host.hooks.profile.placement.scriptLayout=false;
 assert.deepEqual(request(6,upper,{hookSource:text}),fallback);
});
test('manual region, fullscreen page, and engine-specific scan rules keep priority',()=>{
 const {request,host}=fixture();
 host.preferences={scanAuto:false,scanX:6,scanY:7,scanWidth:30,scanHeight:20};
 assert.deepEqual(request(1,upper),[6,7,30,20]);
 host.preferences.scanAuto=true;host.hooks.flowPage=true;
 assert.deepEqual(request(2,upper),[0,0,100,100]);
 host.hooks.sadisticPage={scanArea:()=>({scanX:1,scanY:2,scanWidth:3,scanHeight:4})};
 assert.deepEqual(request(3,upper),[1,2,3,4]);
});
function live(){
 const r=fixture(),{host,c,request,events}=r;
 const {Session}=require('../services/sentence-marks.cjs'),{Reader}=require('../services/reader.cjs');
 const session=new Session(),reader={gal:host,gameId:'a',sentenceMarks:session,active:()=>true,v4:Reader.prototype.v4,runtime:{config:()=>({})}};
 host.controller=c;c.baseline=true;
 Object.assign(host.hooks,{serial:4,selectedId:'body'});
 host.hooks.state.replacementState='callback-acknowledged';
 host.hooks.state.hookDrawAt=19000;
 const start=seq=>{
  const ep=session.observe('a','live:'+seq,{hookSequence:seq});
  host.sentenceDiagnosticEpisode=ep;
  request(seq,upper);
  return ep;
 };
 const paint=(episode,width=220)=>Reader.prototype.message.call(reader,{type:'sentenceDisplayObservation',episode,rect:{x:10,y:15,width,height:30}});
 const scan=(over={})=>c.visual({type:'hookVisual',stage:'hidden',sequence:c.seq,final:true,valid:true,matched:false,sourceCharacters:8,japaneseCharacters:0,checkedAt:20850,...over});
 const verdict=()=>events.at(-1).hookCheckState;
 return {...r,start,paint,scan,verdict};
}
test('previous draw and persistent callback never certify another occurrence, even with identical words',async()=>{
 const {start,paint,scan,verdict,host}=live();
 const a=start(1);await paint(a);scan();assert.equal(verdict(),'unverified');
 const b=start(2);host.hooks.state.hookDrawAt=20100;scan();
 assert.equal(verdict(),'unverified');
 await paint(a);await paint(b,0);assert.equal(verdict(),'unverified');
 await paint(b);assert.equal(verdict(),'verified');
});
test('a new selected-stream writeback and a visible reader body may arrive before the scan',async()=>{
 const {start,paint,scan,verdict,host}=live();
 host.hooks.writeback={replaced:true,serial:4,stream:'body',text,sequence:0,at:19990};
 await paint(start(1));scan();assert.equal(verdict(),'verified');
 await paint(start(2));scan();assert.equal(verdict(),'unverified');
});
test('visible text, changed process, or disabling hiding while the reader is drawing invalidates pending success',async()=>{
 for(const change of ['visible','process','off','menu','stream']){
  const {start,paint,scan,verdict,host}=live();
  const a=start(1);host.hooks.state.hookDrawAt=20100;scan();
  if(change==='visible')scan({matched:true,japaneseCharacters:8});
  if(change==='process')host.state.gameStarted++;
  if(change==='off')host.hooks.enabled=false;
  if(change==='menu')host.hooks.engineLog={open:true};
  if(change==='stream')host.hooks.selectedId='other';
  await paint(a);assert.equal(verdict(),change==='visible'?'visible':'unverified',change);
 }
});
test('an empty GPU page is not a successful hide observation',()=>{
 const {host,c,events}=fixture();host.placement={paged:true};c.source(text,1);
 assert.equal(events.at(-1).hookVisualVerified,false);
});
test('Japanese of an unknown origin is inconclusive and a later visible hit wins for the same sequence',()=>{
 const {leaks}=require('../core/cardinal/checks.cjs');
 const visual=(sequence,japaneseCharacters,matched=false)=>new Date(1700000000000+sequence).toISOString()+' visual '+
  JSON.stringify({type:'hookVisual',stage:'hidden',sequence,valid:true,matched,japaneseCharacters,sourceCharacters:8,final:true});
 const check=hookEvents=>leaks({steps:[],o:{samples:[],hookEvents,hbSent:[],hidden:{lines:0,visible:0}}});
 assert.equal(check([1,2,3,4].map(n=>visual(n,7))).state,'unconfirmed');
 const result=check([1,2,3,4].map(n=>visual(n,0)).concat(visual(1,7,true),visual(1,7,true)));
 assert.equal(result.state,'visible');assert.equal(result.checked,4);assert.equal(result.visible,1);
});
