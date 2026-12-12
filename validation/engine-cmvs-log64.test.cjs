// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const Profiles=require('../core/profiles/index.cjs'),auto=require('../core/auto-profile.cjs');
const options=require('../services/engine-options.cjs'),ED=require('../core/engine-draw.cjs');
const {OverlayPlacement}=require('../core/overlay-placement.cjs');
const rows=require('../core/engine-text-rows.cjs');
const key='637d2928efab89e7b5fc68b2d0801cfdefbfa65558b69378580c145c52b8c05b';
const profile=(draw={},exeSha256=key)=>Profiles.profileFor({engine:'cmvs',exe:'cmvs64.exe',exeSha256,user:{draw}});

test('CMVS x64 exposes history only to the measured executable and preserves the existing name and choice grants',async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'cmvs64-log-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const game={engine:'cmvs',title:'ハピメア',executable:path.join(root,'cmvs64.exe')};
 fs.writeFileSync(game.executable,'a different version');
 const read=async()=>Object.fromEntries((await options.read(root,game)).options.map(x=>[x.id,x.on]));
 assert.equal((await read()).log,undefined);
 assert.equal(ED.settings(profile({cmvsBacklog:true},'3'.repeat(64))).cmvsBacklog,undefined);
 t.mock.method(auto,'exeKey',async()=>key);
 assert.deepEqual(await read(),{name:true,choice:true,log:false});
 const get=()=>Profiles.profileFor({engine:'cmvs',title:game.title,exe:game.executable,exeSha256:key,user:options.layer(root,key)});
 assert.equal(ED.settings(get()).cmvsMessage,true);
 assert.equal(ED.settings(get()).cmvsChoiceText,1);
 assert.equal(ED.settings(get()).cmvsBacklog,undefined);
 await options.save(root,game,{log:true});
 assert.deepEqual(await read(),{name:true,choice:true,log:true});
 const writes=[];
 const d=new ED.EngineDraw({profile:get(),hiding:false,transport:{write:c=>writes.push(ED.krkrControlText(c)),stop(){}}});
 const last=()=>writes.at(-1);
 assert.match(last(),/ cmvsBacklog=1/);
 assert.doesNotMatch(last(),/cmvsLogHide/);
 assert.match(last(),/ cmvsMessage=1 cmvsChoiceText=1/);
 d.setHiding(true);
 assert.match(last(),/ cmvsBacklog=1 cmvsLogHide=1/);
 assert.match(last(),/#table cmvs logObject=0 logRect=1280,720,592,620 logGrid=25,30,35,104,6,2/);
 assert.match(last(),/ cmvsMessage=1 cmvsChoiceText=1/);
 d.setHiding(false);
 assert.doesNotMatch(last(),/cmvsLogHide/);
 await options.save(root,game,{log:false});
 assert.deepEqual(await read(),{name:true,choice:true,log:false});
 assert.equal(ED.settings(get()).cmvsBacklog,undefined);
 await options.save(root,game,{name:false,choice:false,log:true});
 d.setProfile(get());
 assert.deepEqual(await read(),{name:false,choice:false,log:true});
 assert.match(last(),/ cmvsBacklog=1/);
 assert.doesNotMatch(last(),/cmvsMessage|cmvsChoiceText/);
 d.stop();
});

test('CMVS x64 history uses the window and fullscreen pen locations and leaves no boxes after closing',()=>{
 const {draw}=profile({cmvsBacklog:true});
 assert.ok(draw.engineTable,'the executable has a measured layout');
 const {logRect:[w,h,x],logGrid:[size,pitch,top,stride,count,inset]}=draw.engineTable;
 const y=top+(count-1)*stride;
 for(const [width,height] of [[1280,720],[1920,1080]]){
  const sent=[],all={},pl=new OverlayPlacement({send:m=>sent.push(m)});
  pl.configure({},{bound:true,clientWidth:width,clientHeight:height});
  const hnd={glyphExtra:m=>{if(m.state==='placed')all[m.id]=m;else delete all[m.id];pl.extras(all)}};
  const items=()=>sent.findLast(m=>m.type==='textPlaceExtra')?.items||[];
  const say=(id,pen,txt)=>rows.receive(hnd,'ToMe_ENGINE_TEXT engine=cmvs ev=text role=log id='+id+' x='+x+' y='+pen+' size='+size+' canvas='+w+'x'+h+' hidden=1 text='+txt);
  const gone=id=>rows.receive(hnd,'ToMe_ENGINE_TEXT engine=cmvs ev=gone id='+id);
  say(315,y+inset,'朝の光');
  const scale=width/1280;
  assert.deepEqual(items()[0].rects[0],[592,557,25,25].map(i=>i*scale));
  gone(315);
  say(315,y,'前の行');say(316,y+pitch,'次の行');
  assert.deepEqual(items().map(m=>[m.kind,m.text,m.rects[0][1]]),[['b','前の行',555*scale],['b','次の行',585*scale]]);
  gone(316);gone(315);
  assert.deepEqual(items(),[]);
  pl.stop();
 }
});
