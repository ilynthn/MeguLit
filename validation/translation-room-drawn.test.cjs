// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25, fifteen games nobody calibrated: the translation left a free row under the line and went up onto the speaker's name or over the
   box, or its second row lay on the menu's words. How far down it may go was a guess in glyphs. The kernel now reads a picture of the
   game's own window. The rows, the client and what stands round the line are those of the fifteen games; the picture is painted here. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..');
const Profiles=require('../core/profiles/index.cjs'),{OverlayPlacement}=require('../core/overlay-placement.cjs');
let chromium=null;try{({chromium}=require('./helpers/playwright.cjs'));}catch{}
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const TWO='前面的一句话已经说完了，所以现在只好慢慢地继续往下说下去。\n后面还有很长的一句话要说，请你再耐心地多听我说一会儿吧。',LONG=TWO+'\n最后这一句也不短，说完它这一页才算真的结束了。';
/* row: [x, y, characters, step]; writes: what the game writes (seen: the picture shows it as writing; a name over a busy scene is not told
   apart from it); line: the height of a frame's line under the text;
   box: that line is the foot of the box; spill: how far the characters reach past their boxes; rows: whole rows of the translation that must show */
const SCENES={
 'S06, two rows, the name over them':{engine:'renpy',client:[1280,720],cell:[22,35],text:[[271,613,30,22],[271,648,29,22]],zh:TWO,rows:1,writes:[{box:[275,562,215,26],seen:true},{box:[700,560,565,30],seen:true}]},
 'S07, two rows, the name at their head':{engine:'rpgm',client:[864,480],cell:[18,18],text:[[98,410,28,18],[98,436,13,18]],zh:TWO,rows:1,writes:[{box:[50,367,55,18],seen:true}]},
 'S02, three rows, the name over them in a busy scene':{engine:'krkr',client:[1920,1080],cell:[36,36],text:[[445,878,7,36],[481,929,15,36],[481,980,10,36]],zh:LONG,rows:1,writes:[{box:[428,812,92,36]}]},
 'S19, two rows and room for one more':{engine:'reallive',client:[1920,1080],cell:[43,43],text:[[809,869,18,43],[852,930,13,43]],zh:TWO,rows:1,line:1058,writes:[]},
 'S01, three rows, the frame under them':{engine:'krkr',client:[804,604],cell:[23,23],text:[[185,478,27,21],[185,508,27,21],[185,537,5,21]],zh:LONG,rows:1,line:591,writes:[{box:[185,445,82,25]}]},
 'S05, three rows, the menu\'s words under them':{engine:'renpy',client:[1739,978],cell:[27,44],text:[[411,663,7,27],[411,708,11,27],[411,752,23,27]],zh:LONG,rows:1,line:841,writes:[{box:[517,902,748,22],seen:true}]},
 'S29, a short second row, the icons a row under it':{engine:'advhd',client:[1280,720],cell:[20,21],text:[[240,595,33,20],[240,632,5,20]],zh:'“致在这个美好的日子参加入学典礼的所有新生。恭喜你们被录取。”',rows:1,writes:[{box:[768,693,268,18],seen:true}]},
 'S28, two rows in a box for three':{engine:'advhd',client:[1280,720],cell:[26,21],text:[[230,615,30,26],[230,645,18,26]],zh:TWO,rows:1,writes:[]},
 'S38, two rows with the space for a third':{engine:'livemaker',client:[1280,720],cell:[28,27],text:[[177,601,19,28],[177,632,28,28]],zh:TWO,rows:1,writes:[]},
 'S40, two rows, the name on the box over them, a menu under them':{engine:'lightvn',client:[1280,720],cell:[32,32],text:[[292,587,14,32],[293,628,18,32]],zh:TWO,rows:1,writes:[{box:[240,520,120,28],seen:true},{box:[860,696,372,22],seen:true}]},
 'S34, two rows in a box in the middle of the window':{engine:'unity',client:[1280,720],cell:[25,25],text:[[273,149,28,25],[273,185,23,25]],zh:TWO,rows:1,line:260,box:260,writes:[]},
 'S48, three rows down to the foot of the box':{engine:'system4',client:[800,600],cell:[32,32],text:[[80,236,8,32],[112,284,15,32],[112,332,11,32]],zh:TWO,rows:1,line:394,box:394,writes:[]},
 'S49, two rows and room for one more over the buttons':{engine:'system4',client:[800,600],cell:[24,24],text:[[215,492,19,22],[215,520,20,22]],zh:TWO,rows:1,line:578,box:578,writes:[{box:[624,582,168,18],seen:true}]},
 'S42, characters larger than their boxes':{engine:'majiro',client:[1920,1080],cell:[36,30],text:[[312,908,34,36],[312,955,3,36]],zh:TWO,rows:1,line:1040,box:1040,spill:3,writes:[]},
 'S32, two rows in a box for three':{engine:'malie',client:[1280,720],cell:[27,27],text:[[262,589,30,27],[262,629,19,27]],zh:TWO,rows:1,writes:[{box:[1036,554,231,33],seen:true},{box:[1106,658,161,27],seen:true}]},
};
const JP='あのひとはきのうまでここにいたのにいまはもうどこにもいないのだとだれかがちいさなこえでいったのでわたしはだまったままそらをみていたそしてながいよるがあけるのをまつのだった';
const boxesOf=s=>s.rects||s.text.flatMap(([x,y,n,step])=>Array.from({length:n},(_,i)=>s.vertical?[x,y+i*step,...s.cell]:[x+i*step,y,...s.cell]));
/* columns in a box that holds four */
const COLUMNS={engine:'n2system',layer:'nitroplus',vertical:true,client:[1024,576],cell:[20,20],text:[[545,154,20,20],[516,154,11,20],[487,154,17,20]],zh:TWO,left:447,writes:[]};
/* writing: upright strokes 2 px wide, six to a character's height, in cells with a gap between them */
function paint(s){
 const [width,height]=s.client,data=Buffer.alloc(width*height*4,40),dot=(x,y)=>{if(x>=0&&y>=0&&x<width&&y<height)data.fill(230,(y*width+x)*4,(y*width+x)*4+3);};
 for(const {box:[x,y,w,h],seen} of s.writes)if(seen)for(let i=0;i<w;i++)if(i%Math.round(h)<h*.8&&i%6<2)for(let j=0;j<h;j++)dot(x+i,y+j);
 if(s.line)for(let x=Math.round(width*.12);x<width*.95;x++){dot(x,s.line);dot(x,s.line+1);}
 /* icons: filled marks with a hole, wide apart: [x, y, how many, pitch, size] */
 if(s.icons){const [x,y,n,pitch,size]=s.icons;for(let i=0;i<n;i++)for(let j=0;j<size;j++)for(let k=2;k<size-2;k++)if(j<9||j>17||k<9||k>15)dot(x+i*pitch+k,y+j);}
 if(s.behind){const [x,y,w]=s.behind;for(let i=0;i<w;i++)dot(x+i,y);}
 if(s.left)for(let y=40;y<height;y++)for(let x=s.left;x<577;x++)data.fill(120,(y*width+x)*4,(y*width+x)*4+3);
 return {width,height,data};
}
/* what the kernel tells the reader about the line */
async function kernel(s){
 const boxes=boxesOf(s),text=s.jp||[...JP.repeat(2)].slice(0,boxes.length).join(''),sent=[],profile=structuredClone(Profiles.profileFor({engine:s.layer||s.engine}));
 const p=new OverlayPlacement({send:m=>sent.push(structuredClone(m)),picture:async()=>s.image||paint(s)});if(s.vertical)profile.page.engineRows=true;/* its blocks make the page (core/profiles/engines/nitroplus.cjs) */p.profile=profile;
 p.configure({hookProfile:'embed',hookHide:true},{bound:true,gameProcessId:7,layout:{clientWidth:s.client[0],clientHeight:s.client[1]}});
 if(s.area){profile.placement.dialogueArea=structuredClone(s.area);p.lineCame(text);}
 else p.hook({type:'hookCharRects',engine:s.engine,line:1,hidden:true,sw:s.client[0],sh:s.client[1],text,rects:boxes,...(s.vertical&&{vertical:true})});
 await wait(400);p.on=false;clearTimeout(p.doneTimer);
 return {text,sent,profile};
}

test('what the game writes round its line is read off its picture',()=>{
 const {around}=require('../core/drawn-text.cjs');
 for(const [name,s] of Object.entries(SCENES)){
  const got=around(paint(s),boxesOf(s)),at=name+' '+JSON.stringify(got);
  for(const {box:[x,y,w,h]} of s.writes.filter(o=>o.seen))assert.ok(got.boxes.some(b=>b[0]<=x+w*.1&&b[0]+b[2]>=x+w*.85&&b[1]<=y+2&&b[1]+b[3]>=y+h-6),at);
  assert.equal(got.boxes.length,s.writes.filter(o=>o.seen).length,'a frame is no writing: '+at);
  assert.ok(s.line?Math.abs(got.frame-s.line)<=2:got.frame===0,at);
  assert.ok(Math.abs(got.plain-(s.line||s.writes.filter(o=>o.seen&&o.box[1]>s.text.at(-1)[1]&&o.box[0]<s.text[0][0]+s.text[0][2]*s.text[0][3]).map(o=>o.box[1])[0]||s.client[1]))<=1,at);
 }
 const noise={width:640,height:480,data:Buffer.from(Array.from({length:640*480*4},(_,i)=>i*7919%251))};
 assert.equal(around(noise,[[100,300,24,24]]),null,'a scene that is all edges tells nothing');
});

test('what stands right of the line in the same box is read off its picture: a clock yes, a page mark no',()=>{
 const {asideOf}=require('../core/drawn-text.cjs');
 const image=(x,wide)=>{const data=Buffer.alloc(800*600*4,30);for(let r=500;r<560;r++)for(let c=x;c<x+wide;c++)data.fill((c>>1)&1?230:30,(r*800+c)*4,(r*800+c)*4+4);return {width:800,height:600,data};};
 const from=300,at=asideOf(image(645,140),520,24,from,24);
 assert.ok(at>=625&&at<=651,'the clock begins at 645: '+at);
 assert.equal(asideOf(image(420,20),520,24,from,24),0,'a page mark is one character wide');
 assert.equal(asideOf(image(0,800),520,24,from,24),0,'a scene of edges all over says nothing');
});
test('the left edge of the box a line in columns stands in',()=>{
 const {boxLeft}=require('../core/drawn-text.cjs');
 assert.ok(Math.abs(boxLeft(paint(COLUMNS),boxesOf(COLUMNS))-COLUMNS.left)<=2);
 assert.equal(boxLeft(paint({...COLUMNS,left:0}),boxesOf(COLUMNS)),0);
});

test('one picture for each place the lines stand at and one a line for the name tag over it, none for a calibrated game',async()=>{
 const s=SCENES['S32, two rows in a box for three'];let asked=0;
 for(const calibrated of [false,true]){
  asked=0;const p=new OverlayPlacement({send(){},picture:async()=>{asked++;return paint(s);}});p.profile=structuredClone(Profiles.profileFor({engine:s.engine}));if(calibrated)p.profile.placement.translationAboveFirst=false;
  p.configure({hookProfile:'embed',hookHide:true},{bound:true,gameProcessId:7,layout:{clientWidth:1280,clientHeight:720}});
  for(let line=1;line<=3;line++){p.hook({type:'hookCharRects',engine:s.engine,line,hidden:true,sw:1280,sh:720,text:[...JP].slice(line,line+30).join(''),rects:boxesOf(s).slice(0,30)});await wait(250);}
  /* the first line's picture tells the place and its tag; told and spoken lines stand on the same rows, so the tag is looked for under each (drawn-text.cjs nameTags) */
  assert.equal(asked,calibrated?0:3);p.stop();
 }
});

/* 2026-12-25 (S24 live, Artemis): the readings of a spoken line lay on the name the game draws over it; the picture had been taken under the narration */
test('S24: the name over a spoken line is told, whatever stood over the narration before it',async()=>{
 const NAME=[77,383,56,30],s={engine:'artemis',client:[800,600],writes:[]},sent=[];let named=false;
 const p=new OverlayPlacement({send:m=>sent.push(m),picture:async()=>paint({...s,writes:named?[{box:NAME,seen:true}]:[]})});p.profile=structuredClone(Profiles.profileFor({engine:'artemis'}));
 p.configure({hookProfile:'embed',hookHide:true},{bound:true,gameProcessId:7,layout:{clientWidth:800,clientHeight:600}});
 const say=async(line,text)=>{p.hook({type:'hookCharRects',engine:'artemis',line,hidden:true,sw:800,sh:600,text,rects:[...text].map((_,i)=>[36+i*27,424,27,27])});await wait(300);return sent.filter(m=>m.type==='textPlaceDrawn').at(-1)?.rects;};
 assert.deepEqual(await say(1,'そこには扉が吹き飛んでいた。'),[]);
 named=true;const over=await say(2,'「電子レンジが爆発した！」');assert.ok(over.length===1&&Math.abs(over[0][1]-NAME[1])<=6,JSON.stringify(over));
 named=false;assert.deepEqual(await say(3,'部屋は静かになった。'),[]);p.stop();
});

/* 2026-12-25, an AliceSoft game: the box is glass over a scene, its border glows over ten rows and what is under the box is as light as the border */
const GLASS=([width,height],edge,rule=0)=>{
 const data=Buffer.alloc(width*height*4);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  let v=y>=edge?250:y>edge-10?150+(y-edge+10)*10:150;
  if(y<edge-12&&(x>>4)+(y>>4)&1&&(x%16<3||y%16<3))v=100;/* a pavement seen through it */
  if(rule&&(y===rule||y===rule+1))v=230;
  data.fill(v,(y*width+x)*4,(y*width+x)*4+4);}
 return {width,height,data};
};
test('S49: the glowing border of a glass box is where the box ends; a line ruled on the box is not',()=>{
 const rows=[[215,492,500,24],[215,520,400,24]];
 const {around}=require('../core/drawn-text.cjs');
 const glow=around(GLASS([800,600],578),rows).frame;assert.ok(glow>=568&&glow<=578,'the border '+glow);
 const ruled=around(GLASS([800,640],612,560),rows).frame;assert.ok(ruled>=600&&ruled<=612,'the border under the ruled line '+ruled);
});
test('S49: a line that fills the box has the edge a shorter one told',async()=>{
 const sent=[],p=new OverlayPlacement({send:m=>sent.push(m),picture:async()=>GLASS([800,600],578)});p.profile=structuredClone(Profiles.profileFor({engine:'system4'}));
 p.configure({hookProfile:'embed',hookHide:true},{bound:true,gameProcessId:7,layout:{clientWidth:800,clientHeight:600}});
 const say=(line,n)=>p.hook({type:'hookCharRects',engine:'system4',line,hidden:true,sw:800,sh:600,text:JP.repeat(4).slice(0,n*20),rects:Array.from({length:n*20},(_,i)=>[215+i%20*24,492+Math.floor(i/20)*28,24,24])});
 say(1,2);await wait(400);say(2,3);await wait(400);p.on=false;clearTimeout(p.doneTimer);
 const told=sent.filter(m=>m.type==='textPlaceDrawn'&&m.rects).map(m=>m.frame);
 assert.equal(told.length,2,JSON.stringify(told));assert.ok(told[0]>=568&&told[0]<=578);assert.ok(told[1]>572&&told[1]<=578,'the same edge, under the last row '+told[1]);
});

/* 2026-12-25 (cloud run, an AliceSoft game): the translation stood right under the line or 8 px below it, from line to line, as the lower edge of the box
   was taken for icons; and it jumped by as much while its line stood, when the backlog was closed and the picture was taken again */
test('S49: the scene behind the box is no icon: the translation does not move up from it',{skip:!chromium&&'playwright-core unavailable',timeout:60000},async t=>{
 const s={engine:'system4',client:[800,600],cell:[24,24],text:[[215,492,6,22],[237,520,15,22]],zh:'“不不不！再说了，你的家乡是哪里？”',writes:[]};
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});
 try{const tops=[];for(const plain of [600,560]){const {m}=await shown(browser,{...s,image:GLASS([800,600],578),plain});tops.push(Math.min(...m.seen.map(q=>q[1])));}
  assert.ok(Math.max(...tops)-Math.min(...tops)<=1,'one place whether the scene shows through the box or not '+tops);
 }finally{await browser.close();}
});
test('S49: the picture is taken again while the line stands: the reader is told with the next line',async()=>{
 const again=OverlayPlacement.LookAgain,sent=[];let edge=578;const p=new OverlayPlacement({send:m=>sent.push(m),picture:async()=>GLASS([800,600],edge)});p.profile=structuredClone(Profiles.profileFor({engine:'system4'}));
 p.configure({hookProfile:'embed',hookHide:true},{bound:true,gameProcessId:7,layout:{clientWidth:800,clientHeight:600}});
 const say=(line,text)=>p.hook({type:'hookCharRects',engine:'system4',line,hidden:true,sw:800,sh:600,text,rects:Array.from(text,(_,i)=>[215+i*24,492,24,24])}),told=()=>sent.filter(m=>m.type==='textPlaceDrawn'&&m.rects);
 try{say(1,'一つ目の台詞です');await wait(300);const first=told().at(-1),n=told().length;assert.ok(first);
  OverlayPlacement.LookAgain=0;edge=560;say(2,'一つ目の台詞です');await wait(300);say(3,'一つ目の台詞です');await wait(20);assert.equal(told().length,n,'nothing moves under the line that stands');
  say(4,'次の台詞が来ました');await wait(20);assert.ok(told().at(-1).frame<first.frame-10,JSON.stringify(told()));
 }finally{OverlayPlacement.LookAgain=again;p.stop();}
});

test('S31: the scene seen through the box takes no room under the line',{skip:!chromium&&'playwright-core unavailable',timeout:60000},async t=>{
 const s={engine:'fvp',client:[1024,640],cell:[26,30],text:[[200,510,25,26],[200,547,25,26]],zh:TWO,line:616,writes:[{box:[0,578,238,48],seen:true}]};
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});
 try{const {m}=await shown(browser,s),at=JSON.stringify({...m,columns:undefined});t.diagnostic(at);
  assert.ok(m.rows>=1&&m.seen.every(q=>q[1]>=577-2&&q[3]<=616+1),'a whole row under the line, in the box '+at);
 }finally{await browser.close();}
});

/* 2026-12-25, a Unity game: its picture is given once in two seconds, and the first line of two rows had none for as long as it was read */
test('S34: a line that begins where another did has the edge of its box before its own picture',async()=>{
 const sent=[];let given=0;const p=new OverlayPlacement({send:m=>sent.push(m),picture:async()=>given++?null:GLASS([800,600],578)});p.profile=structuredClone(Profiles.profileFor({engine:'unity'}));
 p.configure({hookProfile:'embed',hookHide:true},{bound:true,gameProcessId:7,layout:{clientWidth:800,clientHeight:600}});
 const say=(line,n,up=0)=>p.hook({type:'hookCharRects',engine:'unity',line,hidden:true,sw:800,sh:600,text:JP.repeat(4).slice(0,n*20),rects:Array.from({length:n*20},(_,i)=>[215+i%20*24,492-up+Math.floor(i/20)*28,24,24])});
 const last=()=>sent.filter(m=>m.type==='textPlaceDrawn').at(-1);
 say(1,1);await wait(300);const own=last();assert.ok(own?.frame>=568&&own.frame<=578,JSON.stringify(own));
 say(2,2);await wait(60);assert.notEqual(last(),own,'told for this line, before its picture');assert.equal(last().frame,own.frame);assert.equal(last().plain,own.frame);
 const n=sent.length;say(3,1,200);await wait(60);assert.equal(sent.slice(n).filter(m=>m.type==='textPlaceDrawn').length,0,'a line elsewhere has no part in it');p.stop();
});

/* letters of the game's on a picture: strokes, 14 px apart */
const INK=(image,[x0,y0,w,h])=>{for(let y=y0;y<y0+h;y++)for(let x=x0;x<x0+w;x++)if((x-x0)%14<3||(y-y0)%9<2&&(x-x0)%14<10)image.data.fill(20,(y*image.width+x)*4,(y*image.width+x)*4+4);return image;};
const under=m=>m?.rects.filter(r=>r[1]>=516);
const BOX=()=>{const data=Buffer.alloc(800*600*4,90);for(let y=470;y<578;y++)data.fill(200,(y*800+40)*4,(y*800+760)*4);return {width:800,height:600,data};};
test('S64: a picture that comes after its line has gone is not the picture round that line',async()=>{
 const sent=[];let give,asked=0;const p=new OverlayPlacement({send:m=>sent.push(m),picture:()=>asked++?Promise.resolve(BOX()):new Promise(r=>{give=r;})});p.profile=structuredClone(Profiles.profileFor({engine:'lightvn'}));
 p.configure({hookProfile:'embed',hookHide:true},{bound:true,gameProcessId:7,layout:{clientWidth:800,clientHeight:600}});
 const say=(line,n)=>p.hook({type:'hookCharRects',engine:'lightvn',line,hidden:true,sw:800,sh:600,text:JP.slice(0,n),rects:Array.from({length:n},(_,i)=>[215+i*24,492,24,24])});
 say(1,20);await wait(200);assert.ok(give,'asked for');
 p.hook({type:'hookCharRects',engine:'lightvn',line:1,hidden:false,sw:800,sh:600,text:'',rects:[]});give(INK(BOX(),[230,534,120,22]));await wait(50);
 say(2,15);await wait(400);p.on=false;clearTimeout(p.doneTimer);
 const told=sent.filter(m=>m.type==='textPlaceDrawn'&&m.rects);assert.deepEqual(told.map(under),told.map(()=>[]),'nothing stands under the line');assert.ok(told.length&&told.at(-1).frame>=568,JSON.stringify(told));
});
test('S63: a piece of the scene behind the box is not taken for writing under the line; the menu of the game is',async()=>{
 for(const menu of [false,true]){
  const sent=[],views=[[],[[230,534,120,22]],[]];const p=new OverlayPlacement({send:m=>sent.push(m),picture:async()=>{const image=BOX();for(const box of views.shift()||[])INK(image,box);return menu?INK(image,[470,535,120,22]):image;}});p.profile=structuredClone(Profiles.profileFor({engine:'qlie'}));
  p.configure({hookProfile:'embed',hookHide:true},{bound:true,gameProcessId:7,layout:{clientWidth:800,clientHeight:600}});
  const say=(line,text)=>p.hook({type:'hookCharRects',engine:'qlie',line,hidden:true,sw:800,sh:600,text,rects:Array.from(text,(_,i)=>[215+i*24,492,24,24])});
  const last=()=>under(sent.filter(m=>m.type==='textPlaceDrawn'&&m.rects).at(-1)).map(r=>r[0]>=460);
  say(1,'「'+JP.slice(0,15)+'」');await wait(300);assert.deepEqual(last(),menu?[true]:[]);
  say(2,JP.slice(0,18));await wait(300);p.on=false;clearTimeout(p.doneTimer);
  assert.deepEqual(last(),menu?[true]:[],'the narration, its picture has the piece of scene in it');}
});

/* 2026-12-26 (S63 live, a game loaded): the place was looked at again just after the player had saved; what was going away under the line sent every
   translation of the next minute up over the name */
test('S63: what one picture of a known place has under the line, and the next line has not, does not move the translation; a menu that stays counts',async()=>{
 const again=OverlayPlacement.LookAgain;
 for(const boxed of [true,false])for(const stays of [false,true]){
  const sent=[],piece=boxed?[230,534,120,22]:[230,550,340,22],views=[[],[piece],stays?[piece]:[]];const p=new OverlayPlacement({send:m=>sent.push(structuredClone(m)),picture:async()=>{const boxes=views.length>1?views.shift():views[0];if(!boxed)return paint({client:[800,600],writes:boxes.map(box=>({box,seen:true}))});const image=BOX();for(const box of boxes)INK(image,box);return image;}});p.profile=structuredClone(Profiles.profileFor({engine:'qlie'}));
  p.configure({hookProfile:'embed',hookHide:true},{bound:true,gameProcessId:7,layout:{clientWidth:800,clientHeight:600}});
  const say=(line,text)=>p.hook({type:'hookCharRects',engine:'qlie',line,hidden:true,sw:800,sh:600,text,rects:Array.from(text,(_,i)=>[215+i*24,492,24,24])});
  const last=()=>under(sent.filter(m=>m.type==='textPlaceDrawn'&&m.rects).at(-1)).length;
  try{
   say(1,'一つ目の台詞です');await wait(300);assert.equal(last(),0);
   OverlayPlacement.LookAgain=0;say(2,'二つ目の台詞です');await wait(300);OverlayPlacement.LookAgain=again;
   say(3,'三つ目の台詞です');await wait(300);assert.equal(last(),0,'seen once');
   say(4,'四つ目の台詞です');await wait(300);assert.equal(last(),stays?1:0,'the next line '+(stays?'had it too':'did not have it'));
  }finally{OverlayPlacement.LookAgain=again;p.on=false;clearTimeout(p.doneTimer);p.stop();}
 }
});

test('快进时底部的图标变暗、画面上认不出：前面认出过的那排仍然算数，译文不压上去；从没认出过就没有',async()=>{
 for(const lit of [true,false]){
  const s={client:[1280,720],writes:[],icons:[290,678,13,60,26]},sent=[],views=[lit];const p=new OverlayPlacement({send:m=>sent.push(structuredClone(m)),picture:async()=>paint({...s,icons:views.shift()&&s.icons})});p.profile=structuredClone(Profiles.profileFor({engine:'krkr'}));
  p.configure({hookProfile:'embed',hookHide:true},{bound:true,gameProcessId:7,layout:{clientWidth:1280,clientHeight:720}});
  const say=(line,rows)=>{const rects=Array.from({length:rows},(_,r)=>Array.from({length:18},(_,i)=>[208+i*34,530+r*51,34,34])).flat();p.hook({type:'hookCharRects',engine:'krkr',line,hidden:true,sw:1280,sh:720,text:[...JP].slice(0,rects.length).join(''),rects});};
  const icons=()=>sent.filter(m=>m.type==='textPlaceDrawn'&&m.rects).at(-1).rects.filter(r=>r[1]>=670&&r[2]>600).length;
  say(1,1);await wait(300);assert.equal(icons(),lit?1:0);
  say(2,2);await wait(300);p.on=false;clearTimeout(p.doneTimer);assert.equal(icons(),lit?1:0,'the picture of the second line has them dimmed');}
});

test('S02: what comes down from behind the line is the scene, not writing under it; a row of buttons is writing, under the line and beside it',()=>{
 const {around}=require('../core/drawn-text.cjs'),rows=Array.from({length:18},(_,i)=>[215+i*24,492,24,24]),boxes=(...ink)=>around(ink.reduce(INK,BOX()),rows).boxes.filter(r=>r[1]>=516).map(r=>r[0]>=600?'beside':'under');
 assert.deepEqual(boxes([380,500,60,34]),[]);
 assert.deepEqual(boxes([380,524,60,22]),['under']);
 assert.deepEqual(boxes([660,500,60,34]),['beside']);
});

/* たいせつなきみのために、ぼくにできるいちばんのこと（只要你不再悲伤）, its box at 1280×720: 676 is its foot, the menu a column right of the text */
test('a second row of writing in the box is no menu; a column of words down to the foot of the box is one',()=>{
 const {around}=require('../core/drawn-text.cjs'),rows=Array.from({length:13},(_,i)=>[245+i*21,499,21,21]),column=Array.from({length:8},(_,i)=>({box:[978,540+i*17,60,12],seen:true}));
 const seen=writes=>around(paint({client:[1280,720],line:676,writes}),rows);
 /* the picture is the game's own window, without the reader's layer; a recording of the screen has our translation in it, and that is no menu either */
 const ROWS={"the game's second row":[[250,528,470,34]],'our translation, one row':[[246,527,430,24]],'our translation, two rows':[[246,527,520,24],[246,561,300,24]]};
 for(const [name,rows] of Object.entries(ROWS)){const words=rows.map(box=>({box,seen:true}));
  const text=seen(words);assert.ok(Math.abs(text.frame-676)<=2,name);assert.deepEqual(text.boxes,[],name);
  const both=seen([...words,...column]).boxes;
  assert.ok(both.length&&both.every(b=>b[0]>900)&&Math.min(...both.map(b=>b[1]))<=542&&Math.max(...both.map(b=>b[1]+b[3]))>=668,name+JSON.stringify(both));}
 assert.equal(seen([{box:[250,640,470,20],seen:true}]).boxes.length,1,'at the foot of the box it is one');
});

/* the reader's page with the line and its translation on it, and where the translation's rows stand */
async function shown(browser,s,shrink=true){
  const {text,sent,profile}=await kernel(s),[SW,SH]=s.client;for(const q of sent)if(s.plain&&q.type==='textPlaceDrawn'&&q.rects)q.plain=s.plain;
  assert.equal(Profiles.get(profile,'placement.translationAboveFirst'),true);
  const page=await browser.newPage({viewport:{width:SW,height:SH}});
  try{
   await page.route('http://reader.test/**',route=>{const asset=path.join(root,'web',new URL(route.request().url()).pathname);return fs.existsSync(asset)?route.fulfill({path:asset}):route.fulfill({status:404});});
   await page.addInitScript(zh=>{let handler;window.__TAURI_INTERNALS__={transformCallback(fn){handler=fn;return 1;},async invoke(cmd,args){const m=args?.request?.message;if(args?.event==='reader-event'){const l=handler;window.readerEvent=m=>l({payload:m});}
    switch(args?.request?.action){case 'home':return {preferences:{language:'zh',themeMode:'dark'},games:[]};case 'reader_bootstrap':return {engines:[],native:{}};case 'reader_message':return {replies:m?.text&&!m.type?[{method:'deliver',args:[m.id,zh,null]}]:[]};default:return {};}}};},s.zh);
   await require('./helpers/edge-page-ready.cjs').openAppPage(page,'reader','http://reader.test/reader/index.html');
   const m=await page.evaluate(async({sent,text,profile,zh,shrink,SW,SH})=>{
    const b=window.__megulitChinese,send=window.readerEvent,wait=ms=>new Promise(r=>setTimeout(r,ms));
    window.__megulitMode.set('translation');send({bound:true});send({gameProfile:profile});
    b.localTokenize=async t=>[...t].map(c=>({surface:c,reading:c,pos:'名詞',source:'SudachiDict Full'}));
    b.galLayout({clientX:0,clientY:0,clientWidth:SW,clientHeight:SH,readerX:SW*.05,readerY:SH*.7,readerWidth:SW*.9,readerHeight:SH*.27});
    b.galStatus({bound:true,interfaceMode:'translation',dialogVisible:true,hookActive:true});
    b.applyGalPreferences({furigana:true,japaneseSize:34,translationSize:30,rubyScale:.55,typewriter:false,translationAutoShrink:shrink,translationAutoPlace:true},{persist:false});
    for(const m of sent)send(m);
    send({hookActive:true,hookSource:text,hookSequence:5,hookSourceOrigin:'live',hookSourceEngine:'unity',hookSourceLine:1});
    const out=()=>document.querySelector('.megulit-hook-reader .megulit-cn-output');
    for(let i=0;i<200&&out()?.textContent.replace(/\s/g,'')!==zh.replace(/\s/g,'');i++)await wait(20);
    await document.fonts.ready;await wait(700);
    const row=out().closest('.megulit-cn-row'),r=row.getBoundingClientRect(),range=document.createRange();range.selectNodeContents(out());
    const line=parseFloat(getComputedStyle(out()).lineHeight),size=parseFloat(getComputedStyle(out()).fontSize),lead=(line-size)/2;
    const lines=[...range.getClientRects()].filter(q=>q.width>1).map(q=>[q.left,(q.top+q.bottom)/2-size/2,q.right,(q.top+q.bottom)/2+size/2]);
    const seen=lines.filter(q=>q[1]>=r.top-1&&q[3]<=r.bottom+1),jp=[...document.querySelectorAll('.megulit-hook-reader .sentence-text .char-token')].map(n=>n.getBoundingClientRect()).filter(q=>q.width);
    return {shown:out().textContent,row:[r.left,r.top,r.right,r.bottom],size,line,lead,all:new Set(lines.map(q=>Math.round(q[1]))).size,seen,rows:new Set(seen.map(q=>Math.round(q[1]))).size,cn:(q=>[q.left,q.top,q.right,q.bottom])(out().getBoundingClientRect()),cnScrolls:out().hasAttribute('data-scroll'),scrolls:row.hasAttribute('data-scroll')||row.hasAttribute('data-vscroll'),columns:[...range.getClientRects()].filter(q=>q.height>1&&q.right>r.left+1&&q.left<r.right-1).map(q=>[(q.left+q.right-size)/2,(q.left+q.right+size)/2]),jpFoot:Math.max(...jp.map(q=>q.bottom)),cls:row.className};
   },{sent,text,profile,zh:s.zh,shrink,SW,SH});
   return {m,text};
  }finally{await page.close();}
}

test('the translation takes the free rows under the line, off the game\'s words',{skip:!chromium&&'playwright-core unavailable',timeout:180000},async t=>{
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});
 try{for(const [name,s] of Object.entries({...SCENES,'S45, three columns in a box for four':COLUMNS}))await t.test(name,async t=>{
  const {m}=await shown(browser,s),[SW,SH]=s.client;
  const at=JSON.stringify({...m,columns:undefined,shown:undefined,seen:[Math.min(...m.seen.map(q=>q[0])),Math.min(...m.seen.map(q=>q[1])),Math.max(...m.seen.map(q=>q[2])),Math.max(...m.seen.map(q=>q[3]))].map(Math.round)});t.diagnostic(at);
  if(s.vertical){
   assert.ok(m.scrolls&&m.columns.length>0,'a column of it, the wheel brings the rest '+at);
   assert.ok(m.row[0]>=s.left-1&&m.row[2]<=487,'between the edge of the box and the last column of the line '+at);
   assert.ok(m.columns.some(q=>q[0]>=m.row[0]-1&&q[1]<=m.row[2]+1),'a whole column '+at);
   return;
  }
  const foot=Math.max(...boxesOf(s).map(r=>r[1]+r[3]));
  assert.ok(m.rows>=s.rows,'whole rows under the line '+at);
  assert.ok(m.rows===m.all||m.scrolls,'the wheel brings the rest '+at);
  for(const q of m.seen){
   assert.ok(q[1]>=foot+(s.spill||-2),'under the line '+at);
   assert.ok(q[0]>=0&&q[2]<=SW&&q[3]<=(s.box||SH)+1,'inside the game and the box '+at);
   /* 2026-12-25 (S06): the last row stood on the lower edge of the picture */assert.ok(q[3]<=SH-8+1||q[1]<=m.jpFoot+3,'as far from the lower edge of the game as from its sides, or right under the line '+at);
   for(const {box:[x,y,w,h]} of s.writes)assert.ok(q[2]<=x||q[0]>=x+w||q[3]<=y+1||q[1]>=y+h-1,'off '+[x,y,w,h]+' '+at);
  }
 });}finally{await browser.close();}
});

/* 2026-12-25 (S01 live, 800x600 in a window of 804x604): three rows, the last one five characters long, and a whole free row under them. The
   translation began right of the last character and showed half of itself, with nothing to say that there was more. */
const THREE='185,476,12,23;197,476,23,23;220,476,22,23;242,476,23,23;265,476,23,23;288,476,23,23;311,476,22,23;333,476,20,23;353,476,16,23;369,476,23,23;392,476,22,23;414,476,20,23;434,476,22,23;456,476,23,23;479,476,23,23;502,476,23,23;525,476,23,23;548,476,23,23;571,476,23,23;594,476,23,23;617,476,23,23;640,476,19,23;659,476,21,23;680,476,22,23;702,476,22,23;724,476,20,23;744,476,15,23;185,505,21,23;206,505,21,23;227,505,15,23;242,505,23,23;265,505,23,23;288,505,23,23;311,505,23,23;334,505,18,23;352,505,22,23;374,505,21,23;395,505,22,23;417,505,23,23;440,505,23,23;463,505,21,23;484,505,22,23;506,505,20,23;526,505,23,23;549,505,22,23;571,505,23,23;594,505,21,23;615,505,19,23;634,505,23,23;657,505,21,23;678,505,22,23;700,505,23,23;723,505,19,23;742,505,23,23;185,534,23,23;208,534,21,23;229,534,23,23;252,534,20,23;272,534,12,23'.split(';').map(r=>r.split(',').map(Number));
const S01={engine:'krkr',client:[804,604],rects:THREE,jp:'「別に彼氏がいようがいまいが人の価値は変わらないけど、チエミの場合はこんだけ求めているのに与えられないから悲惨なのよ」',
 zh:'“一个人的价值不会因为他有没有男朋友而改变，但在Chiemi的例子中，这是悲剧，因为他想要太多却无法给他。”',line:591,box:591,writes:[{box:[0,562,180,42],seen:true}]};
test('S01: a free row under three rows of Japanese takes the translation, the wheel brings the rest, with 译文自动缩小 on and off',{skip:!chromium&&'playwright-core unavailable',timeout:120000},async t=>{
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});
 try{for(const shrink of [true,false])await t.test(shrink?'on':'off',async t=>{
  const {m}=await shown(browser,S01,shrink),foot=Math.max(...THREE.map(r=>r[1]+r[3])),at=JSON.stringify(m);t.diagnostic(at);
  assert.ok(m.rows>=1&&m.seen.every(q=>q[1]>=foot-2&&q[3]<=S01.box+1),'whole rows under the line, in the box '+at);
  assert.ok(Math.min(...m.seen.map(q=>q[0]))<=THREE[0][0]+4,'from the left edge of the line '+at);
  assert.ok(m.rows===m.all||m.scrolls,'the wheel brings the rest '+at);
 });}finally{await browser.close();}
});

test('a picture refused while the capture is busy is asked for again while the line stands',async()=>{
 const s=SCENES['S32, two rows in a box for three'],sent=[];let asked=0;
 const p=new OverlayPlacement({send:m=>sent.push(m),picture:async()=>++asked<3?null:paint(s)});p.profile=structuredClone(Profiles.profileFor({engine:s.engine}));
 p.configure({hookProfile:'embed',hookHide:true},{bound:true,gameProcessId:7,layout:{clientWidth:1280,clientHeight:720}});
 p.hook({type:'hookCharRects',engine:s.engine,line:1,hidden:true,sw:1280,sh:720,text:[...JP].slice(0,30).join(''),rects:boxesOf(s).slice(0,30)});
 for(let i=0;i<40&&!sent.some(m=>m.type==='textPlaceDrawn');i++)await wait(100);
 p.stop();assert.equal(asked,3);assert.ok(sent.find(m=>m.type==='textPlaceDrawn')?.rects.length,'the reader is told what stands round this very line');
});

/* 2026-12-25 (S50 live): the name was read off the picture as its two characters, and the third row of the translation over the box lay on the
   right half of the plate under them */
const PLATE=[162,458,236,46];
test('S50: a translation over a full box keeps off the whole name plate, not only off the name\'s characters',{skip:!chromium&&'playwright-core unavailable',timeout:60000},async t=>{
 const s={engine:'nexas',client:[1280,720],cell:[22,30],text:[[335,551,23,23],[358,595,23,23],[358,639,18,23]],zh:'“你醒了吗？下雨了，天气很好不是吗？根据天气预报，全天下雨的几率是0%，居然永远不会下雨，真是太神奇了。”',line:688,box:688,writes:[{box:[160,475,128,28],seen:true}]};
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});
 try{const {m}=await shown(browser,s,false),at=JSON.stringify(m.seen);t.diagnostic(at);
  assert.ok(m.seen.length);for(const q of m.seen)assert.ok(q[2]<=PLATE[0]||q[0]>=PLATE[0]+PLATE[2]||q[3]<=PLATE[1]+18||q[1]>=PLATE[1]+PLATE[3],'off the plate '+at);
 }finally{await browser.close();}
});

/* 2026-12-25 (S15 live): the text plane of a CatSystem2 game ends at 700, its row of icons begins at 680 inside it. No engine reports places here. */
test('S15: a line placed by the window\'s own data keeps its translation off the icons drawn inside the text\'s end',{skip:!chromium&&'playwright-core unavailable',timeout:60000},async t=>{
 const s={engine:'catsystem2',client:[1280,720],jp:'○○したい。○○になりたい。○○へ行きたい……\n願いは人それぞれ、カラフルで綺麗な色をしている。',text:[[284,575,23,26],[284,621,23,26]],cell:[26,26],
  area:{client:[800,600],x:80,y:470,w:620,h:113,text:{x:103,y:479,w:576,size:22,step:38}},zh:'我想做○○。我想成为○○。我想去○○...\n每个人的愿望都是多彩而美丽的。',writes:[{box:[510,681,570,24],seen:true}]};
 const {sent}=await kernel(s);assert.ok(sent.find(m=>m.type==='textPlaceDrawn')?.rects.some(r=>Math.abs(r[1]-681)<6),'the kernel looks round it too '+JSON.stringify(sent.map(m=>m.type)));
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});
 try{const {m}=await shown(browser,s),at=JSON.stringify({...m,columns:undefined});t.diagnostic(at);
  assert.ok(m.rows>=1&&(m.rows===m.all||m.cnScrolls),'a whole row, the wheel brings the rest '+at);
  const box=m.cn;for(const q of m.seen.filter(q=>q[3]<=box[3]+6))assert.ok(q[3]<=682||q[2]<=510,'off the icons '+at);
  assert.ok(box[1]+m.lead>=647-3,'under the line '+at);
  for(const q of m.seen.filter(q=>q[3]<=box[3]+6&&q[2]>510))assert.ok(q[3]<=681-6,'and does not touch them '+at);
 }finally{await browser.close();}
});

/* 2026-12-25 (S35 live, Unity): BitBlt reads nothing from such a window. The look round the line shared its one picture a page with the glyph
   locator, and three blank ones stopped it for 30 s: no name and no menu were ever told, and the translation lay on Q.SAVE and LOG. */
/* 2026-12-25 (S29 live, AdvHD): one row of translation under two rows ended at the very top of the icons, with 10 px free over it */
test('S29: a row under the line keeps a little off the icons where there is room',{skip:!chromium&&'playwright-core unavailable',timeout:60000},async t=>{
 const s={engine:'advhd',client:[1280,720],cell:[20,20],text:[[240,585,31,20],[240,617,10,20]],zh:'从今天开始，学园的体育馆里就充满了紧张的气氛。',writes:[520,610,700,790].map(x=>({box:[x,678,18,18],seen:true}))};
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});
 try{const {m}=await shown(browser,s),at=JSON.stringify({...m,columns:undefined});t.diagnostic(at);
  assert.equal(m.rows,m.all);for(const q of m.seen)assert.ok(q[3]<=678-5&&q[1]>=637-2,'between the line and the icons '+at);
 }finally{await browser.close();}
});

/* 2026-12-25 (徒花異譚（徒花异谭） live, a loaded save): the scene seen through the box had an outline 4 px under the second row. It was taken for the top of the
   icons, and the translation was drawn up against the Japanese, its strokes in the characters' feet */
test('an outline of the scene right under the line does not pull the translation up onto it',{skip:!chromium&&'playwright-core unavailable',timeout:60000},async t=>{
 const s={engine:'krkr',client:[1280,720],cell:[34,34],text:[[208,530,26,34],[208,572,12,34]],zh:'并不是我睡不着，而是睡得不好，但这并不重要。',writes:[]},tops=[];
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});
 try{for(const behind of [null,[300,611,400]]){const {m}=await shown(browser,{...s,behind});t.diagnostic(JSON.stringify(m.seen));assert.equal(m.rows,m.all);tops.push(Math.min(...m.seen.map(q=>q[1])));}
  assert.ok(Math.abs(tops[0]-tops[1])<=1,'the same place whatever the scene is '+tops);
 }finally{await browser.close();}
});

/* 2026-12-25 (徒花異譚（徒花异谭） live, three rows of Japanese): thirteen icons of 26 px, 60 px apart, are too thin for a row of writing. Nothing was told, one row of the
   translation lay on them, and a press on "skip" went to the translation */
test('a row of icons far apart is seen, and the translation of a line right over it goes elsewhere',{skip:!chromium&&'playwright-core unavailable',timeout:60000},async t=>{
 const s={engine:'krkr',client:[1280,720],cell:[34,34],text:[[208,530,26,34],[208,581,26,34],[208,632,18,34]],zh:'梦见箭矢无尽飞向闪耀目标的中心，梦见受伤的野兽追逐猎物气味，梦见与族群走散的飞鱼独自划破浪尖。',writes:[],icons:[290,678,13,60,26]};
 const {around}=require('../core/drawn-text.cjs'),got=around(paint(s),boxesOf(s));t.diagnostic(JSON.stringify(got));
 assert.ok(got.boxes.some(b=>b[0]<=300&&b[0]+b[2]>=1020&&b[1]>=670&&b[1]+b[3]<=712),'the icons '+JSON.stringify(got));
 /* four windows of a scene are no row of icons */
 assert.deepEqual(around(paint({...s,icons:[290,678,4,60,26]}),boxesOf(s)).boxes,[]);
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});
 try{const {m}=await shown(browser,s),at=JSON.stringify(m.seen);t.diagnostic(at);assert.ok(m.seen.length);
  for(const q of m.seen)assert.ok(q[3]<=678||q[1]>=704,'off the icons '+at);
 }finally{await browser.close();}
});

test('the look round the line asks for a picture of its own',()=>{
 const {GalNative}=require('../core/gal-native.cjs'),sent=[],self={layout:{},send:m=>sent.push(m)};
 const raw=(GalNative||require('../core/gal-native.cjs')).prototype.rawFrame;
 raw.call(self,undefined,true);raw.call(self);
 assert.equal(sent[0].around,true);assert.ok(!('around' in sent[1]),'the locator keeps its own');
 const bridge=fs.readFileSync(path.join(root,'native/GalWindowBridge.cs'),'utf8');
 assert.match(bridge,/around\?CaptureSchedule\.Use\.Around:CaptureSchedule\.Use\.Glyph,\(\)=>around\?GameCapture\.ScheduledPicture/); /* and the picture printed for it is the client area: with the caption in it the edge of the note stood 31 px too low (a Unity game) */
 const capture=fs.readFileSync(path.join(root,'native/GameCapture.cs'),'utf8');
 assert.match(capture,/bool ScheduledPicture\(IntPtr hwnd,Bitmap image\)\{\s*(?:\/\*[\s\S]*?\*\/\s*)?(?:\/\*[\s\S]*?\*\/\s*)?(?:Asking=true;try\{)?if\(Into\(hwnd,image,3,false\)/);
});

/* 2026-12-25 (S28 live, AdvHD): 48 characters came in three pieces, the first of one row; the picture asked for that row was taken with the second one in it */
test('S28: a line that goes on into a second row leaves no picture of itself for the one-row lines',async()=>{
 const sent=[],s={engine:'advhd',client:[1280,720],writes:[]};let rows=[];
 const p=new OverlayPlacement({send:m=>sent.push(m),picture:async()=>paint({...s,writes:rows})});p.profile=structuredClone(Profiles.profileFor({engine:'advhd'}));
 p.configure({hookProfile:'embed',hookHide:true},{bound:true,gameProcessId:7,layout:{clientWidth:1280,clientHeight:720}});
 const boxes=n=>Array.from({length:n},(_,i)=>[230+i%30*26,615+(i>=30?30:0),26,21]),say=(line,n)=>p.hook({type:'hookCharRects',engine:'advhd',line,hidden:true,sw:1280,sh:720,text:[...JP].slice(0,n).join(''),rects:boxes(n)});
 const drawn=()=>sent.filter(m=>m.type==='textPlaceDrawn').at(-1);
 say(1,40);await wait(400);assert.deepEqual(drawn().rects,[]);
 rows=[{box:[230,645,470,21],seen:true}];say(2,16);say(2,32);say(2,48);await wait(600);
 rows=[];say(3,13);await wait(400);const last=drawn();p.stop();
 assert.deepEqual(last.rects,[],'nothing stands under a one-row line');assert.ok(last.plain>=700,'free down to the foot of the window: '+last.plain);
});
