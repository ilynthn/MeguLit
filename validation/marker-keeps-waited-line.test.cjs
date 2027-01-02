// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2027-01-02, うみねこのなく頃に EP1（海猫鸣泣之时）: 「心持ち薄めでな。」 went 2.4 s after it had come, with the game's own text hidden, and the page stood
   empty for 18 s. The game draws its wait marker behind the last character, in another place on every line; the last line's marker leaving was
   taken for this line's, and the click that had brought the line for one that left it. Times are from that run's logs (reader-host, hook-events).
   Real Immersion, wired by the real reader service; what is asserted is whether the sentence is on show. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {Immersion}=require('../core/immersion.cjs');
/* the wiring in services/reader.cjs, taken from its source so that the test follows it */
const WIRES=[...fs.readFileSync(path.join(__dirname,'../services/reader.cjs'),'utf8').matchAll(/this\.immersion\.(?:enginePlaced|gameTextHidden)=[^;]+;/g)].map(m=>m[0]).join('');
function play(steps,end,{hidden=true,placement={engineSeen:false,placedText:()=>false}}={}){
 let t=0;const shown=[];const im=new Immersion(m=>{if(typeof m.dialogVisible==='boolean'&&!m.choiceOnly)shown.push([t,m.dialogVisible]);},()=>t);
 new Function(WIRES).call({immersion:im,gal:{placement,hooks:{enabled:hidden}}});
 im.configure({immersion:true,dialogDetection:'marker'});im.bind('umi|1|1');
 for(;t<=end;t+=10){for(const [at,what,value] of steps)if(at===t)im[what](value,...(what==='source'?['hook']:[]));im.tick();}
 return shown;
}
const LINE='もう一杯頼む。',NEXT='心持ち薄めでな。';
/* 24:58.88 click, 24:59.17 line; 25:06.72 click, 25:07.03 line, the old marker out of the picture a moment later */
const RUN=[[880,'input'],[1170,'source',LINE],[1700,'marker',true],[8720,'input'],[9030,'source',NEXT],[10860,'marker',false]];

test('the click that brought a line does not take it away with the last line\'s marker, however long it is read',()=>{
 assert.deepEqual(play(RUN,90000),[]);
});
test('the next click leaves it: with no new line the sentence goes within 1.5 s, as it does since the reader\'s text follows the game\'s',()=>{
 const shown=play([...RUN,[30000,'marker',true],[40000,'input'],[40200,'marker',false]],60000);
 assert.deepEqual(shown.map(([,v])=>v),[false]);assert.ok(shown[0][0]>40000&&shown[0][0]<=41500,'at '+shown[0][0]);
});
test('a line that came without a click is not taken away for a marker that is not seen while the game\'s own text is hidden',()=>{
 const auto=[[1170,'source',LINE],[1700,'marker',true],[6000,'marker',false]];
 assert.deepEqual(play(auto,60000),[]);
 assert.deepEqual(play(auto,60000,{hidden:false}),[[14000,false]],'the game shows its own text: the reader steps aside as before');
});
test('a pause after the click, then the next line: on show the moment it comes, not 0.7 s later',()=>{
 /* 22:43.18 click, 22:44.19 away, 22:45.17 line; it was shown at 22:45.94 */
 const shown=play([[500,'source',LINE],[1000,'marker',true],[5000,'input'],[5400,'marker',false],[6990,'source',NEXT]],12000);
 assert.deepEqual(shown.map(([,v])=>v),[false,true]);assert.equal(shown[1][0],6990);
});
test('a changed scene still waits until the line is drawn',()=>{
 const shown=play([[500,'source',LINE],[5000,'scene',false],[6990,'source',NEXT]],12000);
 assert.deepEqual(shown.map(([,v])=>v),[false,true]);assert.ok(shown[1][0]>=7600,'at '+shown[1][0]);
});
test('an engine that says what stands in its text window: a text that is not in it goes with the marker',()=>{
 const shown=play(RUN,20000,{placement:{engineSeen:true,placedText:()=>false}});
 assert.deepEqual(shown.map(([,v])=>v),[false]);
});
