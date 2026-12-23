// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-08 Unity choices (docs/engine-unity-embed.md). A framework that keeps each option's label in a field of its own
   component (Utage AdvUguiSelection) has the label told with its place on the wire Naninovel's choices already use
   (native/megulithook/UnityChoiceText.h: add / box / remove / clear), so the reader places its reading and translation by the
   label. With draw.unityChoiceHide the label draws nothing in the game and the option is handed to the channel the font
   layer's names and options use (HookNative.glyphExtra 'placed' -> OverlayPlacement.extras), so the reader draws it in place.
   The hook side is run by native/megulithook/selftest/uihide.cpp (cases 16 on); here: the keys reach the control file, a game
   without them keeps its bytes, the kernel places exactly the measured options and takes them back, and the framework row
   resolves on the layouts recorded from the two local Utage samples. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const ED=require('../core/engine-draw.cjs'),Profiles=require('../core/profiles/index.cjs');
const {choice}=require('../core/naninovel-ui-source.cjs'),T=require('../tools/engine-sigs/unity-roles.cjs');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
test('Utage backlog rows follow their wrapped glyphs and disappear when the game restores the row',()=>{
 const {UnityTextPath}=require('../core/text-paths-unity.cjs'),{HookNative}=require('../core/hook-native.cjs'),{OverlayPlacement}=require('../core/overlay-placement.cjs');
 const sent=[],control=[],p=new OverlayPlacement({send:m=>sent.push(m)});p.on=true;p.client=[800,600];
 const h=Object.assign(Object.create(HookNative.prototype),{state:{},drawLog(){},emit(m){if(m.type==='hookGlyphExtra')p.extras(this.state.hookGlyphExtras);}});
 const u=new UnityTextPath({onChars:l=>h.charRects(l)});u.sock={write:s=>control.push(s)};
 u.drawConfig({unityBacklog:true});
 const prefix='ToMe_CHARS engine=unity line=1 hidden=1 sw=800 sh=600 vx=0 vy=0 vw=800 vh=600 ';
 u.line(prefix+'n=2 rects=12,50,21,22;12,76,20,22 role=log id=Ulog:1 text=回想');
 const row=sent.filter(m=>m.type==='textPlaceExtra').at(-1)?.items[0];
 assert.deepEqual([row?.kind,row?.text,row?.rects],['b','回想',[[12,50,21,22],[12,76,20,22]]]);
 assert.ok(control.some(s=>s.includes('unityBacklog=1')));
 u.clearBacklog();
 assert.deepEqual(sent.filter(m=>m.type==='textPlaceExtra').at(-1).items,[]);
});
const unity=settings=>Profiles.apply(require('./helpers/kirikiri-seeded.cjs').seededFor('unity',{exe:'Neutral.exe'}),settings,'test');
test('Naninovel backlog uses the measured viewport while hiding is enabled and releases its rows on close',()=>{
 const {HookNative}=require('../core/hook-native.cjs'),{OverlayPlacement}=require('../core/overlay-placement.cjs');
 const sent=[],control=[],placement=new OverlayPlacement({send:m=>sent.push(m)});
 placement.on=true;placement.client=[800,600];
 const h=Object.assign(Object.create(HookNative.prototype),{state:{},drawLog(){},emit(m){if(m.type==='hookGlyphExtra')placement.extras(this.state.hookGlyphExtras);}});
 const draw=new ED.EngineDraw({profile:unity({draw:{unityBacklog:true}}),transport:{write(c){control.push(ED.krkrControlText(c));},stop(){}}});
 draw.setHiding(true);
 assert.match(control.at(-1)||'',/ unityBacklog=1/);
 const prefix='ToMe_CHARS engine=unity line=3 hidden=';
 h.charRects(prefix+'1 sw=800 sh=600 vx=0 vy=0 vw=800 vh=600 n=1 rects=40,60,20,24 role=log id=Nlog:19_0 text=声');
 assert.deepEqual(sent.filter(m=>m.type==='textPlaceExtra').at(-1)?.items.map(i=>[i.kind,i.text,i.rects]),[['b','声',[[40,60,20,24]]]]);
 h.charRects(prefix+'0 sw=800 sh=600 vx=0 vy=0 vw=800 vh=600 n=0 rects= role=log id=Nlog: box=0,0,0,0 text=');
 assert.deepEqual(sent.filter(m=>m.type==='textPlaceExtra').at(-1)?.items,[]);
 draw.setHiding(false);assert.equal(draw.cfg.unityBacklog,undefined);
});
function hooksFor(profile){
 const events=[],asked=[];
 return {events,asked,windowState:{bound:true},wanted:true,state:{},profile,
  glyphExtra:m=>events.push(m),requestChoices:(...a)=>asked.push(a),clearChoices:()=>asked.push('clear')};
}
const add={type:'hookNaninovelChoice',panel:'55',event:'add',id:'A',text:'はい'};
const box={type:'hookNaninovelChoice',panel:'55',event:'box',id:'A',sw:800,sh:600,size:20,offset:0,count:2,button:[300,280,500,320],glyphs:[[380,290,400,310],[400,290,420,310]]};

test('控制文件：上报选项位置与隐藏选项文字各有一个记号，隐藏时只写隐藏', () => {
 const control=settings=>ED.krkrControlText(ED.settings(unity(settings)),new Map());
 assert.equal(control({draw:{unityChoiceHide:true}}),'#cfg roles=0 embed=0 zh=1 unityChoiceHide=1\r\n');
 const changes=[];
 const draw=new ED.EngineDraw({profile:unity({draw:{unityChoiceHide:true}}),transport:{write(c){changes.push(ED.krkrControlText(c));},stop(){}}});
 draw.setHiding(true);draw.setHiding(false);
 assert.deepEqual(changes.map(s=>s.trim().split(' ').pop()),['unityChoiceBoxes=1','unityChoiceHide=1','unityChoiceBoxes=1']);
 const hide=read('native/megulithook/Il2cppUiHide.h');
 assert.match(hide,/find\(" unityChoiceBoxes=1 "\)/);assert.match(hide,/find\(" unityChoiceHide=1 "\) != std::string::npos \? 12 : 0/,'the hide reports the boxes too');
});

test('内核默认：选项隐藏关闭，控制文件逐字节不变，也不放置任何选项', () => {
 const defaults=require('../core/profiles/defaults.cjs').draw;
 assert.equal(defaults.unityChoiceHide,false);
 const profile=require('./helpers/kirikiri-seeded.cjs').seededFor('unity',{exe:'Neutral.exe'});
 assert.deepEqual(ED.settings(profile),{clear:false,choiceFrames:[],roles:false});
 const hooks=hooksFor(profile),panels=new Map();
 choice(hooks,panels,add);choice(hooks,panels,box);
 assert.deepEqual(hooks.events,[],'the game draws its own options: nothing is placed');
 assert.equal(hooks.asked.length>0,true,'the options still reach the reader with their boxes, as Naninovel\'s do');
});

test('draw.unityChoiceHide：量到位置的选项逐字放到原位，没变不重发，离开屏幕就收回', () => {
 const hooks=hooksFor(unity({draw:{unityChoiceHide:true}})),panels=new Map();
 choice(hooks,panels,add);
 assert.deepEqual(hooks.events,[],'an option without a place yet is not placed');
 choice(hooks,panels,box);
 assert.deepEqual(hooks.events,[],'the game still owns the label until it reports hiding it');
 choice(hooks,panels,{...add,event:'covered'});
 assert.deepEqual(hooks.events,[{type:'hookGlyphExtra',state:'placed',id:930000000,kind:'o',text:'はい',rects:[[380,290,20,20],[400,290,20,20]],canvas:[800,600]}]);
 choice(hooks,panels,box);
 assert.equal(hooks.events.length,1,'the same place is not sent again');
 choice(hooks,panels,{...box,glyphs:[[380,300,400,320],[400,300,420,320]]});
 assert.deepEqual(hooks.events[1].rects,[[380,300,20,20],[400,300,20,20]],'a moved option is placed again under the same id');
 assert.equal(hooks.events[1].id,930000000);
 choice(hooks,panels,{type:'hookNaninovelChoice',panel:'55',event:'remove',id:'A'});
 assert.deepEqual(hooks.events[2],{type:'hookGlyphExtra',state:'gone',id:930000000});
 /* a box whose characters do not match the option's text one to one is never placed (a wrong option is worse than none) */
 choice(hooks,panels,{...add,text:'いいえ'});choice(hooks,panels,box);
 assert.equal(hooks.events.length,3);
});

test('读码表：Utage 的选项行在本机两部 Utage 样本上都能定位', () => {
 const fx=JSON.parse(read('validation/fixtures/engine-sigs/unity-roles.json'));
 const row=slug=>T.resolve(fx.games[slug].classes).rows.find(r=>r.owner==='Utage.AdvUguiSelection');
 assert.deepEqual(row('hoshizora-tetsudou-to-shiro-no-tabi'),{framework:'utage',owner:'Utage.AdvUguiSelection',roles:{choice:['text']},sites:['Init/2']});
 assert.deepEqual(row('seifuku-kanojo-3'),{framework:'utage',owner:'Utage.AdvUguiSelection',roles:{choice:['text','textMeshPro']},sites:['Init/2']});
 assert.equal(row('magical-girl-witch-trials'),undefined,'Naninovel\'s options have their own reader (NaninovelChoices.h)');
 for(const b of ['build-x86.cmd','build-x64.cmd'])assert.match(read('native/megulithook/'+b),/UnityRoles\.h UnityChoiceText\.h/);
});
