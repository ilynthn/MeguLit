// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* a bound, hiding HookNative of this profile and the reader's placement host behind it: what goes in is what HookBridge
   forwards, what comes out is the page the reader draws (used by engine-body-*.test.cjs) */
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {OverlayPlacement}=require('../../core/overlay-placement.cjs');
const HOME={TEMP:process.env.TEMP,TMP:process.env.TMP};
function restore(){for(const k of ['TEMP','TMP'])if(HOME[k]===undefined)delete process.env[k];else process.env[k]=HOME[k];}
function live(t,profile,{hiding=true,client=[1280,720]}={}){
 restore();const dir=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-engine-body-'));
 process.env.TEMP=process.env.TMP=dir;
 const sent=[],events=[],place=new OverlayPlacement({send:m=>sent.push(m)});
 const {HookNative}=require('../../core/hook-native.cjs'),hook=new HookNative({native:dir,hook:dir,logs:dir},m=>{events.push(m);place.hook(m);},()=>{throw Error('native helper forbidden in replay');});
 t.after(()=>{try{hook.engineDraw?.stop();}catch{}restore();fs.rmSync(dir,{recursive:true,force:true});});
 hook.trace=()=>{};hook.target={pid:424243,started:'1'};hook.profile=profile;hook.profileInput={folder:null};hook.hidingWanted=hiding;
 place.profile=profile;place.on=true;place.hiding=true;place.client=client;
 return {hook,place,sent,events,page:()=>sent.filter(m=>m.type==='textPlacePage').at(-1)};
}
/* the same through the bridge's own output line, for the message dispatch: the text of every line the reader was told to draw */
async function throughBridge(t,profile,lines){
 const {EventEmitter}=require('node:events'),{PassThrough}=require('node:stream'),{HookNative}=require('../../core/hook-native.cjs');
 const g=live(t,profile),dir=g.hook.folder,child=new EventEmitter();child.stdout=new PassThrough();child.stdin=new PassThrough();
 for(const f of ['HookBridge.exe','LunaHost64.dll','LunaHook32.dll','LunaHook64.dll'])fs.writeFileSync(path.join(dir,f),'test');
 t.mock.method(HookNative,'syncShippedHook',()=>{});t.mock.method(HookNative,'fetchRuntimeDump',()=>{});
 g.hook.spawn=()=>child;g.hook.wanted=true;g.hook.windowState={bound:true};
 const game={pid:424243,hwnd:'123',name:'game.exe',started:'1797256526000'};g.hook.target=game;g.hook.setProfile(profile,{engine:profile.engine,exe:'game.exe'});
 g.hook.start(game);g.hook.hidingWanted=true;
 for(const line of lines)child.stdout.write(JSON.stringify({type:'hookEngineDraw',engine:profile.engine,line})+'\n');
 await new Promise(r=>setTimeout(r,50));
 const texts=g.page()?.lines.map(l=>l.text)||[];
 child.stdout.end();g.hook.process=null;await g.hook.stop();
 return texts;
}
module.exports={live,throughBridge};
