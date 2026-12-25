// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25 (TyranoScript, no calibration, the web route: a narration of two rows at the bottom of the screen): the game types the line
   hidden, one record every 0.13 s for 1.6 s, and its source comes 0.27 s after the last character. The records older than 450 ms waited
   in the batch of placement lines; the batch went out 0.2 s after its last record, after the source had come, and the reader was left
   with the line cut short (「…並んでい」): no longer the only line on the page, so its translation went right of the last row with the
   wheel instead of above it. Only some runs: when the game paused over 0.2 s while typing, the batch went out early and the rest of the
   line counted as said. A batch holds no line a source has carried by the time it goes out. */
const test = require('node:test'), assert = require('node:assert/strict');
const { HookNative } = require('../core/hook-native.cjs');
const fake = () => { const o = { serial: 1, traced: [], delivered: [], sent: [] }; o.trace = t => o.traced.push(t); o.deliverSource = (t, origin) => o.delivered.push([t, origin, o.recentSources ? 'after' : 'before']); o.send = m => o.sent.push(m);
  o.placedHidden = HookNative.prototype.placedHidden; return o; };
const LINE = '駅前の本屋には新しい小説がたくさん並んでいました。', wait = ms => new Promise(r => setTimeout(r, ms));
/* the records of the Wine run row6-c1ff (S4): 2, 3, 5 … 25 characters, 133 ms apart */
const STEPS = [2, 3, 5, 7, 9, 11, 13, 15, 17, 19, 21, 23, 25];
async function typed(h, sourceAfterLast) {
  for (const n of STEPS) { h.placedHidden([...LINE].slice(0, n).join('')); await wait(133); }
  await wait(sourceAfterLast - 133); h.recentSources = [HookNative.flat(LINE)];
  await wait(900);
}
test('a source that comes while the batch waits: nothing of its line is delivered after it', async () => {
  const h = fake(); await typed(h, 266);
  /* a pause over 0.2 s in the typing (a slow machine) may send the first pieces before the source: those are replaced by it */
  const late = h.delivered.filter(d => d[2] === 'after').map(d => d[0]);
  assert.deepEqual(late, [], 'delivered after the source: ' + JSON.stringify(late));
});
/* 2026-12-25 (徒花異譚（徒花异谭）, its "skip to the next choice" into the opening movie): the engine put 34 lines on the page and cleared each a moment later. Only the
   last one counted as cleared when the batch went out, so the ones before it were read out one after the other after the message window had
   gone, and the last of them stood over the movie for as long as it ran */
test('lines the game placed and cleared while it skipped are not delivered after it',async()=>{
  const {OverlayPlacement}=require('../core/overlay-placement.cjs'),h=fake(),p=new OverlayPlacement({send(){},hidden:l=>h.placedHidden(l.text,l)});
  p.configure({hookProfile:'embed',hookHide:true},{bound:true,gameProcessId:7,layout:{clientWidth:1280,clientHeight:720}});
  const say=(line,text)=>p.hook({type:'hookCharRects',engine:'silky',line,hidden:true,sw:1280,sh:720,text,rects:[...text].map((_,i)=>[208+i*32,530,32,32])}),clear=line=>p.hook({type:'hookCharRects',engine:'silky',line,hidden:false,sw:1280,sh:720,text:'',rects:[]});
  const said=['『よろしければ、お聞かせください』','彼は一度だけ瞑目し、頭の中で頁をめくった。','『わかりました。それでは──』'];
  for(let i=0;i<said.length;i++){say(i+1,said[i]);await wait(12);clear(i+1);await wait(30);}
  await wait(900);assert.deepEqual(h.delivered.map(d=>d[0]),[]);
  /* the one it stops at stands, and one that comes back after its page was cleared is on the page again */
  say(1,said[0]);await wait(900);assert.deepEqual(h.delivered.map(d=>d[0]),[said[0]]);p.on=false;clearTimeout(p.doneTimer);p.stop?.();
});
/* the same skip once more: the text hook gives the last line 0.1 s after the engine cleared it with its window. The rule for a line without a
   place drew it where the last one stood, over the movie */
test('a line that comes once the game has cleared it is not one without a place',async()=>{
  const {OverlayPlacement}=require('../core/overlay-placement.cjs'),Profiles=require('../core/profiles/index.cjs'),sent=[];
  const p=new OverlayPlacement({send:m=>sent.push(m),replaced:()=>true});p.profile=structuredClone(Profiles.profileFor({engine:'silky'}));p.profile.placement.unplacedKeepsSize=true;p.profile.page.engineRows=true;
  p.configure({hookProfile:'embed',hookHide:true},{bound:true,gameProcessId:7,layout:{clientWidth:1280,clientHeight:720}});
  const back=()=>sent.filter(m=>m.type==='textPlacePage'&&m.lines===null).length,text='『わかりました。それでは──』';
  const rec=(line,text,hidden)=>p.hook({type:'hookCharRects',engine:'silky',line,hidden,sw:1280,sh:720,text,rects:[...text].map((_,i)=>[208+i*32,530,32,32])});
  rec(1,text,true);await wait(30);rec(1,'',false);await wait(80);p.lineCame(text);await wait(900);
  assert.equal(back(),0,'its window is gone, nothing is drawn');
  p.lineCame('エンジンが位置を言わなかった文。');await wait(900);assert.equal(back(),1,'a line the engine gave no place to is still drawn');
  p.on=false;clearTimeout(p.doneTimer);p.stop?.();
});
test('no source at all: the line is still delivered from the placement', async () => {
  const h = fake(); for (const n of STEPS) { h.placedHidden([...LINE].slice(0, n).join('')); await wait(133); }
  await wait(900);
  assert.ok(h.delivered.length > 0 && h.delivered.at(-1)[0] === LINE && h.delivered.every(d => d[1] === 'placement'), JSON.stringify(h.delivered));
});
