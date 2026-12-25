// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-08 SiglusEngine live (#2085): with the engine's backlog open (ToMe_ENGINE_LOG ev=open) the whole reading layer window went away
   (services/reader.cjs syncDialogSurface -> GalWindowBridge dialogVisibility false -> the overlay hidden), so the backlog rows MeguLit draws in
   place on the page (kind b) went with it and the page was empty. Only the sentence window may go (body class megulit-dialog-text-hidden).
   Real HookNative (bridge messages), real OverlayPlacement, real Immersion and the real Reader.syncDialogSurface. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {PassThrough}=require('node:stream'),{EventEmitter}=require('node:events');
const {HookNative}=require('../core/hook-native.cjs'),{OverlayPlacement}=require('../core/overlay-placement.cjs'),{Immersion}=require('../core/immersion.cjs');
const {Reader}=require('../services/reader.cjs');
const tmp=p=>fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),p));
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const T='ToMe_ENGINE_TEXT engine=siglus ',row=(id,y,text)=>T+'ev=text role=log id='+id+' x=120 y='+y+' size=24 canvas=1280x720 hidden=1 text='+text;

async function rig(t){
 const out=new PassThrough(),child=Object.assign(new EventEmitter(),{stdout:out,stdin:{write:()=>true,on(){}},kill(){}});
 const dirs=[tmp('n-'),tmp('h-'),tmp('l-')];t.after(()=>{for(const d of dirs)fs.rmSync(d,{recursive:true,force:true});});
 fs.writeFileSync(path.join(dirs[0],'HookBridge.exe'),'');for(const n of ['LunaHost64.dll','LunaHook32.dll','LunaHook64.dll'])fs.writeFileSync(path.join(dirs[1],n),'');
 const sent=[],surface=[],sentence=[];let placement;
 /* the reader: Immersion's dialogVisible hides the sentence window (sentence) and asks the native layer for the window (surface) */
 const reader={gal:{send:m=>{if(m.type==='dialogVisibility')surface.push(m.visible||m.waiting===true);}}};
 reader.immersion=new Immersion(m=>{if(typeof m.dialogVisible==='boolean'){sentence.push(m.dialogVisible);Reader.prototype.syncDialogSurface.call(reader);}});
 const h=new HookNative({native:dirs[0],hook:dirs[1],logs:dirs[2]},e=>{if(e.type==='hookGlyphExtra')placement.extras(h.state.hookGlyphExtras);if(e.type==='hookDialog')reader.immersion.engine(e.visible,e.engine,e.settled===true);},()=>child,()=>Date.now());
 clearInterval(h.timer);t.after(()=>{clearInterval(h.timer);clearTimeout(h.engineLog?.timer);});
 h.start({pid:process.pid,hwnd:'1',name:'SiglusEngine.exe',started:'1234567890123'});h.process=child;h.send=()=>{};h.trace=()=>{};
 reader.gal.hooks=h;
 placement=new OverlayPlacement({send:m=>sent.push(m)});placement.configure({},{bound:true,clientWidth:1280,clientHeight:720});
 const say=async(type,...lines)=>{for(const line of lines)out.write(JSON.stringify({type,line})+'\n');for(let i=0;i<3;i++)await new Promise(r=>setImmediate(r));};
 const drawn=()=>sent.filter(m=>m.type==='textPlaceExtra').at(-1)?.items||[];
 return {h,say,drawn,surface,sentence};
}

test('backlog open: the sentence window goes, the reading layer and the backlog rows it draws in place stay',async t=>{
 const r=await rig(t);
 await r.say('hookEngineLog','ToMe_ENGINE_LOG engine=siglus ev=open');
 await r.say('hookEngineText',row(1,120,'「おはよう、朋也くん」'),row(2,160,'ああ…'));
 assert.deepEqual(r.sentence,[false],'the current line\'s sentence window is put away');
 assert.deepEqual(r.surface,[true],'the reading layer window stays on screen');
 assert.deepEqual(r.drawn().map(i=>[i.kind,i.text]),[['b','「おはよう、朋也くん」'],['b','ああ…']],'the backlog rows are drawn');
 await r.say('hookEngineLog','ToMe_ENGINE_LOG engine=siglus ev=close');await wait(400);
 assert.deepEqual(r.sentence,[false,true]);assert.equal(r.surface.at(-1),true);
});

test('no backlog signal: the engine hiding its text window hides the reading layer window as before',async t=>{
 const r=await rig(t);
 r.h.emit({type:'hookDialog',engine:'krkr',visible:false,settled:true});
 /* 2026-12-25: for as long as a next line may follow the window stays up, empty (line-wait-keeps-window.test.cjs) */
 assert.deepEqual(r.sentence,[false]);await wait(4100);assert.equal(r.surface.at(-1),false,'the layer window goes with the game\'s text window');
 r.h.emit({type:'hookDialog',engine:'krkr',visible:true,settled:true});
 assert.equal(r.surface.at(-1),true);
});
