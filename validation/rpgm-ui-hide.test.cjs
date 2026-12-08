// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-08 (owner: 「我不希望看到任何游戏原文在对话框，只希望看到我们 MeguLit 的」) RPG Maker MV/MZ with draw.webUiHide: while the
   original is hidden, the name box and the choice list draw no glyphs of their own and the reader draws their text in place.
   The page script runs against the stand-in of engine-draw-rpgm.test.cjs (plus an MV-style drawTextEx text loop); its reports
   go through the real WebTextPath -> HookNative.charRects -> OverlayPlacement chain. "ink" is what each bitmap shows. */
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const {RPGM_SCRIPT}=require('../core/text-paths-rpgm.cjs'),W=require('../core/text-paths-web.cjs');
const {HookNative}=require('../core/hook-native.cjs'),{OverlayPlacement}=require('../core/overlay-placement.cjs');
const standin=fs.readFileSync(path.join(__dirname,'engine-draw-rpgm.test.cjs'),'utf8').match(/const STANDIN=String.raw`([\s\S]*?)`;/)[1];

function rig({tkm=false}={}){
 const c=vm.createContext({});vm.runInContext(standin,c);c.window=c;c.__megulitReport=s=>c.reports.push(JSON.parse(s));
 vm.runInContext(String.raw`
 var ink=[];
 function context(b){return {fillText:function(t){ink.push(['fill',String(t),b.label]);},strokeText:function(t){ink.push(['stroke',String(t),b.label]);}};}
 Object.defineProperty(Bitmap.prototype,'_context',{get:function(){return this.__cx||(this.__cx=context(this));}});
 Bitmap.prototype.drawText=function(t,x,y,mw,lh,al){var cx=this._context;cx.strokeText(t,x,y);cx.fillText(t,x,y);};
 Bitmap.prototype.clear=function(){for(var i=ink.length-1;i>=0;i--)if(ink[i][2]===this.label)ink.splice(i,1);};
 Bitmap.prototype.clearRect=function(){};
 function shows(label){return ink.filter(function(e){return e[0]==='fill'&&e[2]===label;}).map(function(e){return e[1];}).join('');}
 Window_Base.prototype.textWidth=function(t){return this.contents.measureTextWidth(t);};
 Window_Base.prototype.drawText=function(t,x,y,mw,al){this.contents.drawText(t,x,y,mw,36,al);};
 /* rpg_windows.js 1.6: drawTextEx -> processNormalCharacter -> contents.drawText one character at a time */
 Window_Base.prototype.drawTextEx=function(t,x,y){var s=this.convertEscapeCharacters(t).replace(/\x1bC\[\d+\]/gi,'');this.resetFontSettings();for(var i=0;i<s.length;i++){var w=this.textWidth(s[i]);this.contents.drawText(s[i],x,y,w*2,36);x+=w;}};
 Window_Base.prototype.addChildToBack=function(ch){(this.children||(this.children=[])).push(ch);ch.parent=this;};
 Window_ChoiceList.prototype.drawItem=function(i){var r=this.itemRectForText(i);this.drawTextEx(this.commandName(i),r.x,r.y);};
 Window_ChoiceList.prototype.refresh=function(){this.contents.clear();this.contents=new Bitmap(this.contents.width,this.contents.height);this.contents.label='choice';for(var i=0;i<this.maxItems();i++)this.drawItem(i);};
 Window_NameBox.prototype.refresh=function(){this.contents.clear();this.drawTextEx(this._name,0,0);};
 msg.contents.label='msg';
 /* TKM_ChoiceList (ツキミ式選択肢): each option is drawn in an item window of its own, a child of the choice list */
 function Window_Item(){Window_Base.call(this,0,0,240,48);this.contents.label='item';}
 Window_Item.prototype=Object.create(Window_Base.prototype);
 function Window_TkmChoices(list){Window_ChoiceList.call(this,list);this._items=[];}
 Window_TkmChoices.prototype=Object.create(Window_ChoiceList.prototype);
 Window_TkmChoices.prototype.topIndex=function(){return 0;};
 Window_TkmChoices.prototype.refresh=function(){this.contents.clear();for(var i=0;i<this.maxItems();i++){var r=this.itemRect(i);if(!this._items[i]){this._items[i]=new Window_Item();this.addChildToBack(this._items[i]);}
  var it=this._items[i];it.x=r.x+18;it.y=r.y+18;it._windowContentsSprite.worldTransform={tx:this.x+r.x+18+18,ty:this.y+r.y+18+18};it.contents.clear();it.contents.label='item'+i;it.drawTextEx(this.commandName(i),12,6);}};
 `,c);
 vm.runInContext(RPGM_SCRIPT,c);c.SceneManager._scene={children:[c.layer]};
 /* the kernel and the reader's placement, as gal-native wires them */
 const sent=[],ui=[],placement=new OverlayPlacement({send:m=>sent.push(m)});placement.on=true;placement.client=[816,624];
 const hook=Object.assign(Object.create(HookNative.prototype),{state:{},textPathActive:true,drawLog(){},engineDrawLine(){},nativeLineRuby(){},now:()=>1,
  emit:m=>{if(m.type==='hookGlyphExtra')placement.extras(hook.state.hookGlyphExtras);else if(m.type==='hookDrawUi')ui.push(m);else placement.hook(m);}});
 const web=new W.WebTextPath({port:1,onChars:wire=>HookNative.prototype.charRects.call(hook,wire)});
 const tick=()=>{for(const f of c.timers.slice())f();for(const o of c.reports.splice(0))web.report(JSON.stringify(o));};
 const name=new c.Window_NameBox('\\c[3]ハルカ');name.contents.label='name';
 const choice=tkm?new c.Window_TkmChoices(['はい','いいえ']):new c.Window_ChoiceList(['はい','いいえ']);choice.contents.label='choice';
 const extras=()=>(sent.filter(m=>m.type==='textPlaceExtra').at(-1)||{items:[]}).items.map(i=>({kind:i.kind,text:i.text,rects:i.rects.map(r=>r.map(Math.round))}));
 return {c,api:c.__megulitRpgm,name,choice,sent,ui,tick,extras,shows:l=>c.shows(l),
  open:()=>{name.refresh();choice.refresh();c.layer.children.push(name,choice);tick();},
  say:t=>{c.$gameMessage._t=t;c.msg.startMessage();c.msg.updateMessage();tick();}};
}
const nameRects=[[18,402,28,28],[46,402,28,28],[74,402,28,28]],row=(n,i)=>Array.from({length:n},(_,k)=>[524+28*k,322+36*i,28,28]);

test('hidden original: the name box and the choices draw no glyphs; the reader draws them in place, the choice overlay gets their boxes',()=>{
 const r=rig();r.api.config({roles:true,uiHide:true,names:true});r.api.hide(true);r.say('こんにちは');r.open();
 assert.equal(r.shows('msg'),'','the line itself stays hidden as before');
 assert.equal(r.shows('name'),'','no glyph of the name on the game canvas');
 assert.equal(r.shows('choice'),'','no glyph of an option on the game canvas');
 assert.deepEqual(r.extras(),[{kind:'n',text:'ハルカ',rects:nameRects},{kind:'o',text:'はい',rects:row(2,0)},{kind:'o',text:'いいえ',rects:row(3,1)}]);
 const boxes=r.sent.filter(m=>m.type==='placeChoiceBoxes').at(-1);
 assert.deepEqual(boxes.items.map(i=>[i.text,i.x0,i.y0,i.x1,i.y1]),[['はい',524,322,580,350],['いいえ',524,358,608,386]]);
 assert.equal(r.ui.filter(m=>m.role==='name'||m.role==='choice').length,0,'not annotated beside a blank');
});

test('showing the original again: the withheld glyphs come back as the game drew them, the reader takes its copies back',()=>{
 const base=rig();base.api.config({roles:true});base.open();const expected={name:base.shows('name'),choice:base.shows('choice')};
 assert.deepEqual(expected,{name:'ハルカ',choice:'はいいいえ'});
 const r=rig();r.api.config({roles:true,uiHide:true,names:true});r.api.hide(true);r.open();assert.equal(r.extras().length,3);
 r.api.hide(false);r.tick();
 assert.deepEqual({name:r.shows('name'),choice:r.shows('choice')},expected);
 assert.deepEqual(r.extras(),[],'nothing drawn over the game\'s own text');
 assert.deepEqual(r.ui.filter(m=>m.role==='choice'&&m.text).map(m=>m.text).slice(-2),['はい','いいえ'],'annotated beside the visible options again');
});

test('hiding while the choices are already on screen redraws them hidden',()=>{
 const r=rig();r.api.config({roles:true,uiHide:true,names:true});r.open();
 assert.equal(r.shows('choice'),'はいいいえ');assert.deepEqual(r.extras(),[]);
 r.api.hide(true);r.tick();
 assert.equal(r.shows('choice'),'');assert.equal(r.shows('name'),'');
 assert.deepEqual(r.extras().map(i=>i.text),['ハルカ','はい','いいえ']);
});

test('choice list with item windows of its own (TKM_ChoiceList): each option is hidden and placed in screen order',()=>{
 const r=rig({tkm:true});r.api.config({roles:true,uiHide:true,names:true});r.api.hide(true);r.open();
 assert.equal(r.shows('item0')+r.shows('item1'),'');
 assert.deepEqual(r.extras().filter(i=>i.kind==='o').map(i=>[i.text,i.rects[0]]),[['はい',[548,346,28,28]],['いいえ',[548,382,28,28]]]);
});

test('the choices closing take the reader\'s copies away',()=>{
 const r=rig();r.api.config({roles:true,uiHide:true,names:true});r.api.hide(true);r.open();
 r.choice.openness=0;r.tick();
 assert.deepEqual(r.extras().map(i=>i.text),['ハルカ']);
});

test('default (no draw.webUiHide): names and choices stay the game\'s and are annotated beside, as before',()=>{
 const r=rig();r.api.config({roles:true});r.api.hide(true);r.say('こんにちは');r.open();
 assert.equal(r.shows('msg'),'');assert.equal(r.shows('name'),'ハルカ');assert.equal(r.shows('choice'),'はいいいえ');
 assert.deepEqual(r.extras(),[]);
 assert.ok(r.ui.some(m=>m.role==='name'&&m.text==='ハルカ'));
 const P=require('../core/profiles/index.cjs');assert.equal(P.profileFor({engine:'rpgmaker'}).draw.webUiHide,false);
});

test('名字牌也换成 MeguLit 的字 off (no cfg.names): the name box keeps the game\'s own name, the choices are still hidden and placed',()=>{
 const r=rig();r.api.config({roles:true,uiHide:true});r.api.hide(true);r.say('こんにちは');r.open();
 assert.equal(r.shows('name'),'ハルカ','the game draws its name as before');
 assert.equal(r.shows('choice'),'','the options stay hidden');
 assert.deepEqual(r.extras().map(i=>[i.kind,i.text]),[['o','はい'],['o','いいえ']],'the reader draws no name over the game\'s');
 assert.ok(r.ui.some(m=>m.role==='name'&&m.text==='ハルカ'),'the visible name is annotated beside as before');
 /* the switch turned on later: the name is drawn again, hidden; off again: it comes back */
 r.api.config({roles:true,uiHide:true,names:true});r.tick();assert.equal(r.shows('name'),'');assert.deepEqual(r.extras().map(i=>i.text).sort(),['いいえ','はい','ハルカ']);
 r.api.config({roles:true,uiHide:true});r.tick();assert.equal(r.shows('name'),'ハルカ');assert.deepEqual(r.extras().map(i=>i.text),['はい','いいえ']);
});
