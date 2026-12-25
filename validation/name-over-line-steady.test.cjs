// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25, two games nobody calibrated. A reading lay on the last character of the name over the line (Majiro: a ring printed on the box touched the
   name, and its box reached down to the line). A reading under the name changed its size while the sentence stood, as what is over a line was told only
   with the picture of that very line (Artemis: a box without an edge, the first spoken line of two rows). */
const test=require('node:test'),assert=require('node:assert/strict');
const Profiles=require('../core/profiles/index.cjs'),{OverlayPlacement}=require('../core/overlay-placement.cjs'),{around}=require('../core/drawn-text.cjs');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
function paint([width,height],[x,y,w,h],ring=0){
 const data=Buffer.alloc(width*height*4,40),dot=(i,j)=>data.fill(230,(j*width+i)*4,(j*width+i)*4+3);
 for(let i=0;i<w;i++)if(i%h<h*.8&&i%6<2)for(let j=0;j<h;j++)dot(x+i,y+j);
 for(let j=0;j<ring;j++)for(const at of [x+8,x+40])for(let i=0;i<3;i++)dot(at+i,y+h+j);
 return {width,height,data};
}
test('the box of a name ends with its characters, also where a line of the picture under it touches them',()=>{
 const NAME=[260,574,96,20],rows=[[208,605,640,20]];
 for(const ring of [0,12]){
  const box=around(paint([1280,720],NAME,ring),rows).boxes.find(b=>b[0]<NAME[0]+20&&b[0]+b[2]>NAME[0]+70);assert.ok(box,'the name is told');
  assert.ok(Math.abs(box[1]+box[3]-594)<=2,'ring '+ring+': the name ends at 594, told '+(box[1]+box[3]));
 }
});
test('a spoken line of another length is told the name over it at once, before its own picture',async()=>{
 const NAME=[36,383,90,28],sent=[];let shows=true;
 const p=new OverlayPlacement({send:m=>sent.push(structuredClone(m)),picture:async()=>shows?paint([800,600],NAME):null});p.profile=structuredClone(Profiles.profileFor({engine:'artemis'}));
 p.configure({hookProfile:'embed',hookHide:true},{bound:true,gameProcessId:7,layout:{clientWidth:800,clientHeight:600}});
 const say=(line,text)=>p.hook({type:'hookCharRects',engine:'artemis',line,hidden:true,sw:800,sh:600,text,rects:[...text].map((_,i)=>[36+i%20*27,424+Math.floor(i/20)*36,27,27])});
 try{
  say(1,'「待っていてくれ」');await wait(300);assert.ok(sent.some(m=>m.type==='textPlaceDrawn'&&m.rects?.length),'the first one has its picture');
  shows=false;const from=sent.length;say(2,'「待っていてくれと言ったのに、どうして先に行ってしまったんだろう」');
  const told=sent.slice(from).filter(m=>m.type==='textPlaceDrawn').at(-1);assert.ok(told?.over?.length===1&&Math.abs(told.over[0][1]-NAME[1])<=6,JSON.stringify(told));
  const next=sent.length;say(3,'部屋の中はまた静かになって、時計の音だけがいつまでも聞こえていたのだった。');
  assert.ok(!sent.slice(next).some(m=>m.type==='textPlaceDrawn'&&(m.over?.length||m.rects?.length)),'a told line has no name over it');
 }finally{p.stop();}
});
