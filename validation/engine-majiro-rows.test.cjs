// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const ED=require('../core/engine-draw.cjs'),Profiles=require('../core/profiles/index.cjs');
const opts=require('../services/engine-options.cjs'),auto=require('../core/auto-profile.cjs');
const rows=require('../core/engine-text-rows.cjs');
const key='5b8e80f3aa1fb7d3ae122921c25101e65a93ef3ccf51595a50213c43c8f58742';
const table={"engine":"majiro","centered":1,"canvas":[1024,768],"nameRect":[3,612,188,35,24],"choiceRect":[0,167,1024,50,22,2],"choiceInks":[16777215,3120124],"logRect":[147,34,832,720,24,35]};

test('Majiro choices, name and log are opt-in per measured build and independent of message hiding',async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'majiro-options-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const game={engine:'majiro',executable:path.join(root,'sample.exe')};
 fs.writeFileSync(game.executable,'other version');
 const read=async()=>Object.fromEntries((await opts.read(root,game)).options.map(x=>[x.id,x.on]));
 assert.deepEqual(await read(),{text:false});
 t.mock.method(auto,'exeKey',async()=>key);
 assert.deepEqual(await read(),{text:false,name:false,choice:false,log:false});
 const profile=()=>Profiles.profileFor({engine:'majiro',exe:game.executable,exeSha256:key,user:opts.layer(root,key)});
 assert.deepEqual(profile().draw.engineTable,table);
 assert.equal(ED.settings(profile()).majiroRows,undefined);
 await opts.save(root,game,{log:true,name:true});
 assert.deepEqual(await read(),{text:false,name:true,choice:false,log:true});
 const writes=[],d=new ED.EngineDraw({profile:profile(),hiding:false,transport:{write:c=>writes.push(ED.krkrControlText(c)),stop(){}}});
 assert.match(writes.at(-1),/ majiroRows=10\r\n#table majiro /);
 assert.doesNotMatch(writes.at(-1),/majiroHide|majiroMessage/);
 d.setHiding(true);
 assert.match(writes.at(-1),/ majiroRows=10 majiroHide=1/);
 await opts.save(root,game,{log:false,choice:true,text:true});
 d.setProfile(profile());
 assert.deepEqual(await read(),{text:true,name:true,choice:true,log:false});
 assert.match(writes.at(-1),/ majiroMessage=1 majiroRows=7 majiroHide=1/);
 d.setHiding(false);
 assert.doesNotMatch(writes.at(-1),/majiroHide|majiroMessage/);
 await opts.save(root,game,{choice:false,name:false});
 d.setProfile(profile());
 assert.match(writes.at(-1),/ majiroRows=1/);
 assert.doesNotMatch(writes.at(-1),/majiroMessage|majiroHide/);
 d.setHiding(true);
 assert.match(writes.at(-1),/ majiroMessage=1 majiroRows=1 majiroHide=1/);
 d.stop();
});

test('Majiro rejects unmeasured rows and invalid rectangles without affecting the other role grants',()=>{
 const mask=patch=>ED.settings({engine:'majiro',draw:{majiroName:true,majiroChoice:true,majiroBacklog:true,engineTable:{...table,...patch}}}).majiroRows;
 assert.equal(mask({}),14);
 for(const patch of [{engine:'other'},{centered:'1'},{centered:0},{canvas:[1024]},{canvas:[1024,'768']},{canvas:[1024,8193]}])assert.equal(mask(patch),undefined);
 for(const nameRect of [[0,612,0,35,24],[3,746,188,35,24],[3,612,188,23,24],[3,612,188,35,23.5]])assert.equal(mask({nameRect}),12);
 for(const choiceRect of [[0,167,1024,50,22,0],[0,167,1024,50,22,13],[1,167,1024,50,22,2]])assert.equal(mask({choiceRect}),10);
 assert.equal(mask({choiceInks:[7,7]}),10);
 for(const logRect of [[147,34,832,720,24,23],[147,34,832,736,24,35],[147,34,832,720,24],[147,34,832,720,24,0]])assert.equal(mask({logRect}),6);
});

test('Majiro moving the pointer highlights just one button without changing its hit area',()=>{
 const calls=[],h={glyphExtra:m=>calls.push(m)};
 const prefix='ToMe_ENGINE_TEXT engine=majiro ev=';
 rows.receive(h,prefix+'text role=choice id=10 x=424 y=181 size=22 canvas=1024x768 hidden=1 text=次へ');
 for(const bad of ['11 color=00ff00','10 color=#bad','10 color=12345678','10 color=red'])rows.receive(h,prefix+'focus id='+bad);
 assert.equal(calls.length,1);
 rows.receive(h,prefix+'focus id=10 color=fc9b2f');
 assert.equal(calls[1].accent,'#fc9b2f');
 assert.deepEqual(calls[1],{...calls[0],accent:'#fc9b2f'});
 rows.receive(h,prefix+'focus id=10 color=off');
 assert.deepEqual(calls[2],calls[0]);
 rows.receive(h,prefix+'gone id=10');
 rows.receive(h,prefix+'focus id=10 color=fc9b2f');
 assert.equal(calls.length,4);
});

test('fixed-size canvas is centered in the visible screen, including on a static fullscreen switch',()=>{
 const {OverlayPlacement}=require('../core/overlay-placement.cjs'),sent=[];
 const pl=new OverlayPlacement({send:m=>sent.push(m)});
 const size=(w,h)=>pl.configure({textRenderer:'compositor'},{gameProcessId:5,bound:true,clientWidth:w,clientHeight:h});
 const h={state:{},namePlaced:()=>false,notify(){},emit(){},glyphExtra(m){require('../core/hook-native.cjs').HookNative.prototype.glyphExtra.call(this,m);pl.extras(this.state.hookGlyphExtras);}};
 size(1024,768);
 const line='ToMe_ENGINE_TEXT engine=majiro ev=text role=choice id=10 x=424 y=181 size=22 canvas=1024x768 half=11 center=1920x1080 hidden=1 text=最初';
 rows.receive(h,line);
 const first=()=>sent.findLast(m=>m.type==='textPlaceExtra')?.items[0]?.rects[0];
 assert.deepEqual(first(),[424,181,22,22]);
 size(1920,1088);
 assert.deepEqual(first(),[872,337,22,22]);
 rows.receive(h,'ToMe_ENGINE_TEXT engine=majiro ev=focus id=10 color=fc9b2f');
 assert.equal(sent.findLast(m=>m.type==='textPlaceExtra').items[0].accent,'#fc9b2f');
 size(1024,768);
 assert.deepEqual(first(),[424,181,22,22]);
 rows.receive(h,'ToMe_ENGINE_TEXT engine=majiro ev=gone id=10');
 size(1920,1088);
 assert.equal(first(),undefined);
 assert.equal(rows.parse(line.replace('center=1920x1080','center=8193x1080')),null);
 assert.equal(rows.parse(line.replace('canvas=1024x768 ','')),null);
 // The other engines still ask for aspect-preserving enlargement.
 assert.deepEqual(OverlayPlacement.fromCanvas([[0,0,24,24]],[1024,768],[1920,1080]),[[240,0,33.75,33.75]]);
 pl.stop();
});

test('history cells keep the actual half-width advance and clip only the visible top row',()=>{
 const messages=[],h={glyphExtra:m=>messages.push(m)};
 const line='ToMe_ENGINE_TEXT engine=majiro ev=text role=log id=h1 x=147 y=15 size=24 canvas=1024x768 half=11 crop=19 hidden=1 text=空､青';
 rows.receive(h,line);
 assert.equal(messages.length,1);
 assert.equal(messages[0].kind,'b');
 assert.equal(messages[0].cropTop,19/24);
 assert.deepEqual(messages[0].rects,[[147,15,24,24],[171,15,11,24],[182,15,24,24]]);
 for(const bad of ['crop=24','crop=-1','half=11 half=10','half=0','half=25','crop=19 half=11'])assert.equal(rows.parse(line.replace('half=11 crop=19',bad)),null);
 assert.equal(rows.parse(line.replace('role=log','role=choice')),null);
 rows.receive(h,line.replace('y=15','y=50').replace(' crop=19',''));
 assert.equal(messages[1].cropTop,undefined);
 assert.equal(messages[1].id,messages[0].id);
 rows.receive(h,'ToMe_ENGINE_TEXT engine=majiro ev=gone id=h1');
 assert.deepEqual(messages[2],{type:'hookGlyphExtra',state:'gone',id:messages[0].id});
});
