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

/* 2026-12-25, an old KiriKiri 2 game without KAG: after the lines nobody could place the hide went off, the hook that leaves its text out
   (MeguLitDrawSkip.h) went on doing so, and the reader had already stepped aside: the box was empty from the fifth line to the eighth */
test('the hide goes off after a line it hid: the reader keeps the lines until something saw the game draw one, then steps aside',t=>{
 for(const [name,seen] of [['the hide\'s own hook',g=>g.h.hideHookDrew()],['the picture',g=>g.h.layoutRows({type:'layoutRows',source:LINES[6],cw:1280,ch:720,rows:null,reason:'no text'})],
   ['the glyph layer',(g,seq)=>g.dots(seq,LINES[6])],['the engine side',(g,seq)=>g.h.charRects(formatChars({engine:'krkr',line:seq,hidden:false,sw:1280,sh:720,rects:[...LINES[6]].map((_,i)=>[100+28*i,560,28,28]),text:LINES[6]}))]]){
  const g=game(t,{engine:'kirikiri',exe:'Game.exe'}),h=g.h,draws=()=>h.state.hookGameDraws===true;
  h.state={...h.state,hookThreads:[{id:'52c3a7:0:1c',name:'KiriKiri2',selected:true,hideOnly:true,drawSkipped:40}]};
  for(const l of LINES.slice(0,3))g.line(l);
  assert.equal(g.shown(),true,name+': the hide is off');assert.equal(h.profile.placement.calibrateThenHide,true);
  let n=3;for(const l of LINES.slice(3,6)){g.line(l);n++;assert.equal(draws(),false,name+', line '+n+': nobody has seen the game draw, the reader has the line');
   assert.equal(h.drawSkipping(),true,'and it is no line the game draws itself');}
  h.layoutLine(LINES[6]);assert.equal(draws(),false);seen(g,n+1);
  if(name==='the picture'){assert.equal(draws(),false,'a picture without the line is no proof');h.gameDrewAgain('picture');}
  assert.equal(draws(),true,name+': the game draws again, one text on screen');
  if(name==='the engine side')continue;/* it says where the characters are too: the hide comes on again, the reader draws in their place */
  g.line(LINES[7]);assert.equal(draws(),true,name+': and on the lines after');assert.equal(h.drawSkipping(),false);
 }
});

test('Alt+H and back: the line the game drew meanwhile is not drawn over, the next one is the reader\'s',t=>{
 const g=game(t,{engine:'kirikiri',exe:'Game.exe',official:{placement:{insideClient:true}},officialRev:1}),h=g.h,draws=()=>h.state.hookGameDraws===true;
 const cover=on=>h.configure(h.preferences,{...h.windowState,coverEnabled:on});
 g.line(LINES[0]);cover(false);assert.equal(h.enabled,false);cover(true);assert.equal(h.enabled,true);
 assert.equal(draws(),false,'nothing was drawn by the game: the reader has the line again');
 cover(false);h.hideHookDrew();cover(true);assert.equal(draws(),true,'the game\'s line stands there');
 g.line(LINES[1]);assert.equal(draws(),false);
});
