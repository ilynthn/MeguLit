// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-24 (ハロルドの冒険第1話: a short sentence was typed out, went, and was typed again): each region report is a service call of its own,
   and calls overtake each other. A report that arrives after a later one of the same page must not reach the window. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {Reader}=require('../services/reader.cjs');
const area=width=>[{x:0,y:0,width,height:30}];

test('a region report overtaken by a later one is dropped; another page and an unnumbered report are not',async()=>{
 const sent=[],reader=Object.create(Reader.prototype);
 Object.assign(reader,{active:()=>true,emit(){},gal:{send:m=>{if(m.type==='hitRegions')sent.push(m.regions[0].width);},hooks:{}}});
 const say=(width,page,order)=>reader.message({type:'galHitRegions',regions:area(width),menuOpen:false,...(page?{page,order}:{})});
 await say(20,'a',1);await say(200,'a',4);await say(60,'a',2);await say(90,'a',3);
 assert.deepEqual(sent,[20,200],'the whole line stays');
 await say(230,'a',5);await say(10,'b',1);await say(40);
 assert.deepEqual(sent,[20,200,230,10,40]);
});

test('the page numbers every region report it sends',()=>{
 const source=fs.readFileSync(path.join(__dirname,'..','web','reader','bootstrap.js'),'utf8');
 const line=source.split(/\r?\n/).filter(l=>/^const (?:regionPage|numbered)=/.test(l)).join('\n');
 const numbered=new Function('performance',line+'\nreturn numbered;')({timeOrigin:1});
 const a=numbered({type:'galHitRegions',regions:[]}),b=numbered({type:'galHitRegions',regions:[]});
 assert.ok(a.page&&a.page===b.page&&b.order>a.order);
 assert.deepEqual(numbered({type:'galLookup'}),{type:'galLookup'});
});
