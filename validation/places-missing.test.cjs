// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-24, an FVP game of the cloud run (its record: `ToMe_DRAWRUN engine=fvp ready`, then lines of 3, 6, 12, 3, 10, 6 ... characters,
   each "glyph line has no device position for its glyphs"): the engine side said it had found the text layout, the original was hidden,
   no layer ever said where a character is, and the reader drew every line in its default box. Now the game shows its text again after
   three such lines and is calibrated from its picture. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const Profiles=require('../core/profiles/index.cjs'),{formatChars}=require('../core/text-paths.cjs');
const {live}=require('./helpers/engine-body-live.cjs');
const WAIT=1200,TEXT='雨の音が遠くで聞こえている。彼女は窓の外を見たまま何も言わなかった';
const LINES=[3,6,12,3,10,6,6,18].map((n,i)=>TEXT.slice(i,i+n));

function game(t,input){
 t.mock.timers.reset();t.mock.timers.enable({apis:['setTimeout']});
 const g=live(t,Profiles.profileFor(input)),h=g.hook,log=[],switches=[];
 h.trace=s=>log.push(s);h.process={kill(){},exitCode:null};h.pid=424243;h.started='1';h.identity='424243|1';h.enabled=true;h.route='embed';
 h.send=m=>{if(m.type==='enable'||m.type==='disable')switches.push(m);};h.setProfile(Profiles.profileFor(input),input,h.identity);
 h.configure({hookProfile:'embed',hookHide:true,hookAutoStart:true,bindEnabled:true,maskMode:'hook'},{bound:true,gameProcessId:424243,gameStarted:'1',gameHwnd:'456',coverEnabled:true,layout:{clientWidth:1280,clientHeight:720}});
 h.preflight=false;h.enabled=true;
 const dots=(seq,text,at)=>{h.glyphDots?.({state:'line',seq,text});h.glyphDots?.({state:'dots',seq,path:'ggo',dots:[...text].map((ch,i)=>({i,ch,k:'d',h:28,x:28*i,y:0,...(at?{at:{space:'m1280x720',x:100+28*i,y:560}}:{})}))});};
 let seq=0;const line=(text,place)=>{seq++;h.layoutLine(text);place?.(seq,text);t.mock.timers.tick(WAIT+300);};
 return {...g,h,log,switches,line,dots,shown:()=>h.enabled!==true,said:()=>log.filter(s=>/no layer said where/.test(s))};
}
const none=g=>(seq,text)=>g.dots(seq,text);
/* another copy of a game a skeleton names: found by its VNDB number, its exe is in no seed */
const skeleton=()=>{const root=path.join(__dirname,'..','The Seed','fvp');for(const d of fs.readdirSync(root)){const j=JSON.parse(fs.readFileSync(path.join(root,d,'game.json'),'utf8'));const id=JSON.stringify(j).match(/"vndb":"(v\d+)"/);if(j.status==='skeleton'&&id)return id[1];}throw Error('no FVP skeleton');};

for(const [name,input] of [['a game nobody calibrated whose engine side said ready',{engine:'fvp',exe:'Game.exe',layoutReady:'fvp'}],
  ['an engine whose file says it reports the places',{engine:'unity',exe:'Game.exe'}],['a game only its skeleton seed names',{engine:'fvp',exe:'Game.exe',vndb:skeleton()}]])
 test(name+': three lines hidden without one place, and the game shows its text again and is calibrated',t=>{
  const g=game(t,input);if(input.vndb)assert.match(g.h.profile.layers,/seed-skeleton/);
  assert.equal(g.h.profile.placement.calibrateThenHide,false);
  g.line(LINES[0],none(g));g.line(LINES[1],none(g));assert.equal(g.shown(),false,'two lines say nothing yet');
  g.line(LINES[2],none(g));
  assert.equal(g.shown(),true,'the original is on screen');assert.equal(g.switches.at(-1)?.type,'disable');
  assert.equal(g.h.profile.placement.calibrateThenHide,true);assert.equal(g.said().length,1,'one line in the log');
  for(const l of LINES.slice(3))g.line(l,none(g));
  assert.equal(g.said().length,1);assert.equal(g.h.layoutLearn?.state,'learning','and its lines are read off the picture');
 });

/* 2026-12-24, an old KiriKiri 2 game of the blind test: while it was being calibrated the stream left and the next one could not be written
   back, so the mode became `read`; the game drew its line, and the reader drew the readings and the translation of it somewhere else */
test('the calibrating game has only its own text on screen, also when its next stream can only be read',t=>{
 const g=game(t,{engine:'fvp',exe:'Game.exe',layoutReady:'fvp'}),h=g.h,draws=()=>h.state.hookGameDraws===true;
 for(const l of LINES.slice(0,4))g.line(l,none(g));
 assert.equal(g.shown(),true);assert.equal(draws(),true,'the reader stays off the line the game draws');
 const window=h.windowState;h.configure({...h.preferences,hookProfile:'read'},window);
 g.line(LINES[4],none(g));assert.equal(draws(),true,'and off the next one');
 h.configure({...h.preferences,hookHide:false},window);
 g.line(LINES[5],none(g));assert.equal(draws(),false,'a player who turned the hide off reads along as before');
});

test('one place is enough for the whole run: a layer that reports is never taken back',t=>{
 const g=game(t,{engine:'fvp',exe:'Game.exe',layoutReady:'fvp'});
 g.line(LINES[0],none(g));
 g.line(LINES[1],(seq,text)=>g.h.charRects(formatChars({engine:'fvp',line:seq,hidden:true,sw:1280,sh:720,rects:[...text].map((_,i)=>[100+28*i,560,28,28]),text})));
 for(const l of LINES.slice(2))g.line(l,none(g));
 assert.equal(g.shown(),false);assert.deepEqual(g.said(),[]);
 const glyphs=game(t,{engine:'fvp',exe:'Game.exe',layoutReady:'fvp'});
 for(const l of LINES)glyphs.line(l,(seq,text)=>glyphs.dots(seq,text,true));
 assert.equal(glyphs.shown(),false,'glyphs with a place on the frame count too');
 const page=game(t,{engine:'fvp',exe:'Game.exe',layoutReady:'fvp'});
 for(const l of LINES)page.line(l,(seq,text)=>page.h.emit({type:'hookGpuPage',awake:true,armed:true,sw:1280,sh:720,lines:[{id:'g'+seq,text,rects:[...text].map((_,i)=>[100+28*i,560,28,28])}]}));
 assert.equal(page.shown(),false,'a page of the GPU layer counts too');
 const box=game(t,{engine:'fvp',exe:'Game.exe',layoutReady:'fvp'});
 for(const l of LINES)box.line(l,seq=>box.h.emit({type:'hookTextPos',engine:'fvp_adv_v1',line:seq,token:seq,phase:'begin',x0:100,y0:560,x1:900,y1:588,size:28,sw:1280,sh:720}));
 assert.equal(box.shown(),false,'and so does the box an engine names for its line');
});

test('no verdict from lines the game showed itself, from one line said again, or for a game with a diff of its own',t=>{
 const g=game(t,{engine:'fvp',exe:'Game.exe',layoutReady:'fvp'});
 g.h.enabled=false;for(const l of LINES)g.line(l,none(g));g.h.enabled=true;
 for(let i=0;i<6;i++)g.line(LINES[3],none(g));
 assert.deepEqual(g.said(),[]);
 const own=game(t,{engine:'fvp',exe:'Game.exe',official:{placement:{insideClient:true}},officialRev:1});
 for(const l of LINES)own.line(l,none(own));assert.deepEqual(own.said(),[]);
});
