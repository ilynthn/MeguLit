// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-08 names and options an engine blanks at its own layout entry are drawn by the reader in place. The font layer
   reports them as glyph cells (hookGlyphExtra 'line' + 'dots'); an engine that knows where the text stands on its own canvas
   (Artemis text layers first, then every engine that can say a canvas place) had no way in: it would have had to invent glyph
   records. hookGlyphExtra 'placed' carries one box per character in canvas pixels with the canvas size, 'gone' takes the
   text back; the table, the placement and the reader messages are the ones the font layer already uses. */
const test=require('node:test'),assert=require('node:assert/strict');
const {HookNative}=require('../core/hook-native.cjs'),{OverlayPlacement}=require('../core/overlay-placement.cjs');

function rig(client=[1280,720]){
 const sent=[],events=[];let placement;
 const h=new HookNative({native:__dirname,hook:__dirname,logs:'Z:/no-fixture-log'},e=>{events.push(e);if(e.type==='hookGlyphExtra')placement.extras(h.state.hookGlyphExtras);},()=>{},()=>1000);
 clearInterval(h.timer);h.trace=()=>{};h.send=()=>{};
 placement=new OverlayPlacement({send:m=>sent.push(m)});
 placement.configure({},{bound:true,clientWidth:client[0],clientHeight:client[1]});
 const drawn=()=>sent.filter(m=>m.type==='textPlaceExtra').at(-1)?.items||[];
 const choices=()=>sent.filter(m=>m.type==='placeChoiceBoxes').at(-1)?.items||[];
 return {h,drawn,choices,sent,events};
}
const cells=(x,y,size,text)=>[...text].map((c,i)=>[x+i*size,y,size,size]);
const round=r=>r.map(v=>Math.round(v));
const placed=(id,kind,text,x,y,size,canvas=[1280,720])=>({type:'hookGlyphExtra',state:'placed',id,kind,text,rects:cells(x,y,size,text),canvas});

test('a name placed on the engine\'s canvas is drawn at that place, scaled to the game client',()=>{
 const r=rig([1920,1080]);
 r.h.glyphExtra(placed(900000001,'n','ロベルト',152,516,26));
 const items=r.drawn();
 assert.equal(items.length,1);assert.deepEqual([items[0].kind,items[0].text],['n','ロベルト']);
 assert.deepEqual(items[0].rects.map(round),[[228,774,39,39],[267,774,39,39],[306,774,39,39],[345,774,39,39]]);
 assert.deepEqual(r.choices(),[]);
});

test('a client of another shape: the canvas keeps its shape and is centred between the bars',()=>{
 const tall=rig([1920,1200]);tall.h.glyphExtra(placed(1,'n','あ',152,516,26));
 assert.deepEqual(round(tall.drawn()[0].rects[0]),[228,834,39,39],'60 px of bar above and below');
 const wide=rig([2560,1080]);wide.h.glyphExtra(placed(1,'n','あ',0,100,40));
 assert.deepEqual(round(wide.drawn()[0].rects[0]),[320,150,60,60],'320 px of bar left and right');
 assert.deepEqual(OverlayPlacement.fromCanvas([[0,0,10,10]],[0,720],[1280,720]),[],'no canvas size: no boxes');
 assert.deepEqual(OverlayPlacement.fromCanvas([[0,0,10,10],null,[1,2,3]],[1280,720],[1280,720]),[[0,0,10,10],null,null],'a box that is no box stays unknown');
});

test('options placed on the canvas are drawn on their buttons and given to the choice overlay with their boxes',()=>{
 const r=rig();
 r.h.glyphExtra(placed(11,'o','はい、行きます',400,220,24));
 r.h.glyphExtra(placed(12,'o','行かない',400,300,24));
 assert.deepEqual(r.drawn().map(i=>[i.kind,i.text]),[['o','はい、行きます'],['o','行かない']]);
 assert.deepEqual(r.choices().map(c=>[c.text,c.x0,c.y0,c.x1,c.y1]),[['はい、行きます',400,220,568,244],['行かない',400,300,496,324]]);
 r.h.glyphExtra({type:'hookGlyphExtra',state:'gone',id:11});
 assert.deepEqual(r.drawn().map(i=>i.text),['行かない'],'one button is gone, the other stays');
 r.h.glyphExtra({type:'hookGlyphExtra',state:'gone',id:12});
 assert.deepEqual(r.drawn(),[]);assert.deepEqual(r.choices(),[]);
 r.h.glyphExtra({type:'hookGlyphExtra',state:'gone',id:12});
 assert.equal(r.sent.filter(m=>m.type==='textPlaceExtra').length,4,'taking back a text that is not there says nothing');
});

test('a new name takes the old one\'s place; the same text moved is drawn where it now stands',()=>{
 const r=rig();
 r.h.glyphExtra(placed(1,'n','マルコ',408,454,34));
 r.h.glyphExtra(placed(2,'n','ロベルト',168,454,34));
 assert.deepEqual(r.drawn().map(i=>i.text),['ロベルト'],'never two names');
 r.h.glyphExtra(placed(2,'n','ロベルト',408,454,34));
 assert.deepEqual(round(r.drawn()[0].rects[0]),[408,454,34,34]);
});

test('placed texts and the font layer\'s own extras share one table, and what is not a placed text is refused',()=>{
 const r=rig();
 r.h.glyphExtra({type:'hookGlyphExtra',state:'line',id:5,kind:'n',text:'名前'});
 assert.deepEqual(r.drawn(),[],'a font-layer line without its cells is not drawn (as before)');
 r.h.glyphExtra(placed(6,'o','選ぶ',100,100,20));
 assert.deepEqual(r.drawn().map(i=>i.text),['選ぶ'],'the placed option is drawn beside it');
 for(const bad of [{...placed(7,'x','あ',1,1,10)},{...placed(8,'o','あ',1,1,10),rects:null},{...placed(9,'o','あ',1,1,10),canvas:null},{...placed(10,'o','あ',1,1,10),text:5},{...placed('11','o','あ',1,1,10)}])r.h.glyphExtra(bad);
 assert.deepEqual(r.drawn().map(i=>i.text),['選ぶ']);
 r.h.glyphExtra({...placed(12,'o','画面外',5000,5000,20)});
 assert.deepEqual(r.drawn().map(i=>i.text),['選ぶ'],'a text outside the client is not drawn');
});

test('options placed on the canvas keep the reader shown while they are on screen, also with the game\'s text window closed',()=>{
 /* 2026-12-08 ピオフィオーレの晩鐘 -Ricordo-（晚钟物语）, live: the game closes its text window for a choice; "no text window" hid the
    whole reader, and the placed options with it. The reader service keeps the reader shown while choices are up
    (services/reader.cjs -> Immersion.choices); placed options now count as choices up. */
 const r=rig(),flags=()=>r.events.filter(e=>e.type==='hook'&&'hookPlacedChoices' in e).map(e=>e.hookPlacedChoices);
 r.h.glyphExtra(placed(1,'n','ロベルト',152,516,26));
 assert.deepEqual(flags(),[],'a name is no choice');
 r.h.glyphExtra(placed(11,'o','はい',400,220,24));r.h.glyphExtra(placed(12,'o','いいえ',400,300,24));
 assert.deepEqual(flags(),[true],'said once when the first option is placed');
 r.h.glyphExtra({type:'hookGlyphExtra',state:'gone',id:11});
 assert.deepEqual(flags(),[true],'one option left: still up');
 r.h.glyphExtra({type:'hookGlyphExtra',state:'gone',id:12});
 assert.deepEqual(flags(),[true,false],'the last option is gone');
 r.h.glyphExtra({type:'hookGlyphExtra',state:'line',id:5,kind:'o',text:'選ぶ'});
 assert.deepEqual(flags(),[true,false],'a font-layer option line is not an engine-placed one (its own flow says when choices are up)');

 const {Immersion}=require('../core/immersion.cjs');let visible=null;
 const im=new Immersion(m=>{if('dialogVisible' in m)visible=m.dialogVisible;},()=>1000);im.configure({immersion:true,dialogDetection:'hook'});
 im.engine(false,'artemis',true);assert.equal(im.visible,false,'the text window closed for the choice');
 im.choices(true);assert.equal(im.visible,true,'choices up: the reader is shown');
 im.choices(false);
});
