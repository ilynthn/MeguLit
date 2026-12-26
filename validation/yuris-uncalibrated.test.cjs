// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-23 a YU-RIS game no seed knows (euphoria and 女装山脈 run without their seeds): the first line stayed drawn by the game
   (nothing had chosen the message stream when the engine asked for it), and once the lines were hidden the reader's text sat at a
   guessed place, about 150 px right of where the game writes. Such a game now takes the engine file's uncalibrated layer: the
   message is hidden at the instruction that ends it, from the first line, and every character goes where the engine's glyph loop
   put it (draw.yurisBody: the layer's origin on the canvas + the pen in the layer). A game with a seed keeps what its seed says.
   The records below are generated (typed) with the numbers measured in euphoria: 800x600, message layer at 34,469, a shadow at +1,+1
   before each glyph, 21 px a character, 30 px a row. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),zlib=require('node:zlib');
const ED=require('../core/engine-draw.cjs'),Profiles=require('../core/profiles/index.cjs'),YD=require('../core/yuris-draw.cjs');
const D=require('../core/profiles/domains.cjs'),yuris=require('../services/original-engines/yuris.cjs'),{parseChars}=require('../core/text-paths.cjs');
const {HookNative}=require('../core/hook-native.cjs'),{seededFor}=require('./helpers/kirikiri-seeded.cjs');
const TABLE={cg:1,cgX:3,cgY:4,canvas:[800,600]};

/* what native/megulithook/YurisBody.h Page::Line writes: at most 16 draws a record */
function records(serial,draws,{layer='2f3a9c0',size=[20,21],canvas=[800,600]}={}){
 const out=[];
 for(let at=0;at<draws.length;at+=16){
  const part=draws.slice(at,at+16);
  out.push('ToMe_DRAWRUN engine=yuris body='+serial+' at='+at+' layer='+(part[0].layer||layer)+' size='+(part[0].size||size).join(',')+' canvas='+canvas.join(',')
   +(part.every(d=>d.ink)?' ink='+[...new Set(part.map(d=>d.ink))].join(',')+':'+part.map(d=>[...new Set(part.map(d=>d.ink))].indexOf(d.ink)).join(''):'')
   +' pen='+part.map(d=>d.x+','+d.y).join(';')+' text='+part.map(d=>d.ch).join(''));
 }
 return out;
}
/* the script's own way to write a line: shadow first, then the glyph, left to right, wrapping at `cols` */
function typed(text,{x=62,y=484,step=21,row=30,cols=30,shadow=true}={}){
 const out=[];
 [...text].forEach((ch,i)=>{
  const px=x+(i%cols)*step,py=y+Math.floor(i/cols)*row;
  if(shadow)out.push({ch,x:px+1,y:py+1});
  out.push({ch,x:px,y:py});
 });
 return out;
}
function rig(profile=Profiles.profileFor({engine:'yuris'})){
 const sent=[],lines=[];
 const h={profile,hidingWanted:true,lastSource:'',lastSourceAt:0,emit:m=>sent.push(m),charRects:raw=>lines.push(parseChars(raw)),trace(){}};
 return {h,sent,lines,say(text,at){h.lastSource=text;h.lastSourceAt=at;YD.source(h);},feed(list){for(const r of list)YD.receive(h,r);}};
}

test('a YU-RIS game without a seed hides the message at its instruction and places it by the engine\'s pens',()=>{
 const p=Profiles.profileFor({engine:'yuris'});
 assert.match(p.layers,/engine-uncalibrated/);
 assert.equal(Profiles.get(p,'draw.yurisMessage',null),true);
 assert.equal(Profiles.get(p,'draw.yurisBody',null),true);
 assert.equal(Profiles.get(p,'hide.preflight',null),false,'nothing is shown first to be checked: the engine draws the line blank');
 assert.equal(Profiles.get(p,'hide.drawsHidden',null),true);
 assert.equal(Profiles.get(p,'hide.glyphTrial',null),false);
 assert.equal(Profiles.get(p,'page.engineRows',null),true,'the reader keeps the engine\'s rows and pitch, not its own font\'s');
 assert.equal(D.layerOf('draw.yurisBody'),'version','a diff matched by title cannot turn the positions on');
 // the table comes from the game's own data (core/yuris-draw.cjs profile): without it the control file asks for nothing new
 assert.ok(!('yurisBody' in ED.settings(p)));
 const withTable=Profiles.apply(p,{draw:{engineTable:{engine:'yuris',...TABLE}}},'test'),cfg=ED.settings(withTable);
 assert.equal(cfg.yurisMessage,true);assert.equal(cfg.yurisBody,true);
 const text=ED.krkrControlText(cfg,new Map());
 assert.match(text,/ yurisMessage=1 yurisBody=1/);
 assert.match(text,/#table yuris [^\n]*cg=1[^\n]*cgX=3[^\n]*cgY=4/);
 assert.match(text,/#table yuris [^\n]*canvas=800,600/);
});

test('a later diff that turns the positions off still wins over the engine recommendation',()=>{
 const p=Profiles.apply(Profiles.profileFor({engine:'yuris'}),{draw:{yurisBody:false,engineTable:{engine:'yuris',...TABLE}}},'test');
 assert.ok(!('yurisBody' in ED.settings(p)));
 assert.doesNotMatch(ED.krkrControlText(ED.settings(p),new Map()),/yurisBody/);
});

test('a YU-RIS game with a seed, and every other engine, keeps exactly what it had',()=>{
 for(const sha of ['00f499857bd9190de75345880ea4b3ac4c56dbdd6cd924d5b20a1311440fade0','d30b992fc56a9e7ae8c3235664e929cd47eeaaa12ad74f8ddf8b7e15dec3184d']){
  const p=Profiles.profileFor({exeSha256:sha});
  assert.equal(p.engine,'yuris',sha);
  assert.doesNotMatch(p.layers,/engine-uncalibrated/);
  assert.equal(Profiles.get(p,'draw.yurisBody',null),false,p.gameKey);
  // with the table in the profile too: the key is what decides
  assert.doesNotMatch(ED.krkrControlText(ED.settings(Profiles.apply(p,{draw:{engineTable:{engine:'yuris',...TABLE}}},'test')),new Map()),/yurisBody/,p.gameKey);
 }
 const seeded=seededFor('yuris');
 for(const k of ['draw.yurisBody','draw.yurisMessage','hide.awayWithoutLine'])assert.equal(Profiles.get(seeded,k,null),false,k);
 for(const k of ['hide.preflight','hide.drawsHidden','hide.glyphTrial'])assert.equal(Profiles.get(seeded,k,null),null,k);
 for(const e of ['kirikiri','nscripter','catsystem2','bgi','siglus','reallive','renpy','unity'])assert.equal(Profiles.get(Profiles.profileFor({engine:e}),'draw.yurisBody',null),false,e);
});

test('the bridge takes the message stream as the dialogue from the first line only for such a game',t=>{
 const hook=new HookNative({native:__dirname,hook:__dirname,logs:'Z:/no-fixture-log'},()=>{},()=>{},()=>0);hook.trace=()=>{};t.after(()=>hook.stop());
 hook.profile=seededFor('yuris');hook.yurisTable={exe:'',table:TABLE};
 assert.ok(!('yurisBody' in hook.bridgeProfile()),'a seeded game: as before');
 hook.profile=Profiles.profileFor({engine:'yuris'});hook.yurisTable={exe:'',table:null};
 assert.ok(!('yurisBody' in hook.bridgeProfile()),'game data that names no CG instruction: as before');
 hook.yurisTable={exe:'',table:TABLE};
 const sent=hook.bridgeProfile();
 assert.equal(sent.yurisBody,true);
 assert.ok(sent.keepStream.some(s=>/EmbedYURIS/.test(s)),'the message stream is kept');
 assert.ok(!('autoSelectSkip' in sent),'the font streams stay selectable until the message stream speaks (yuris-stream-choice.test.cjs)');
 // the profile the control file is written from carries the game's table
 const drawn=hook.hookDrawProfile();
 assert.deepEqual(drawn.draw.engineTable,{engine:'yuris',...TABLE});
 assert.equal(ED.settings(drawn).yurisBody,true);
});

test('the first line is placed where the engine wrote it: one cell a character, the shadow pass is not a second character',()=>{
 const {sent,lines,say,feed}=rig();
 const line='――…………。';
 say(line,1000);
 const recs=records(1,typed(line));
 assert.equal(recs.length,1);feed(recs);
 // the whole line fits one record here (7 characters, 14 draws)
 assert.equal(lines.length,1);
 const rec=lines[0];
 assert.equal(rec.engine,'yuris');assert.equal(rec.hidden,true);
 assert.equal(rec.text,line);
 assert.deepEqual([rec.sw,rec.sh],[800,600]);
 assert.deepEqual(rec.rects[0],[62,484,20,21],'layer 34,469 + pen 28,15');
 assert.deepEqual(rec.rects.map(r=>r[0]),[62,83,104,125,146,167,188]);
 assert.ok(rec.rects.every(r=>r[1]===484&&r[2]===20&&r[3]===21));
 assert.equal(sent.length,0,'nothing was sent as a part: the line came whole');
});

test('a line still being typed is painted as far as it is drawn, and becomes the line when its last character comes',()=>{
 const {sent,lines,say,feed}=rig();
 const line='それは、とても静かな朝だった。空には雲ひとつなく、風もない。ただ、遠くで鳥の声がするだけだ。';
 say(line,1000);
 const recs=records(2,typed(line));
 assert.ok(recs.length>3);
 feed(recs.slice(0,2));
 assert.equal(lines.length,0);
 const part=sent.at(-1);
 assert.equal(part.type,'hookCharRects');assert.equal(part.typing,true);assert.equal(part.hidden,true);
 assert.equal(part.text,[...line].slice(0,16).join(''));
 assert.equal(part.rects.length,16);
 feed(recs.slice(2));
 assert.equal(lines.length,1);
 const rec=lines[0],n=[...line].length;
 assert.equal(rec.text,line);assert.equal(rec.rects.length,n);
 assert.deepEqual(rec.rects[29],[62+29*21,484,20,21],'the last character of the first row');
 assert.deepEqual(rec.rects[30],[62,514,20,21],'the engine wrapped: the second row starts at the left edge, 30 px lower');
 assert.deepEqual(rec.rects[n-1],[62+((n-1)%30)*21,484+Math.floor((n-1)/30)*30,20,21]);
});

/* 2026-12-25 云端实测：换场景后的第一句，字的位置早到了，阅读层等整句打完（0.15 秒）才回来，页面也等整句才换 */
test('换场景后的一句：第一批字一到，阅读层就回来，页面上就有这些字；已适配的游戏照旧等整句',()=>{
 const {HookNative}=require('../core/hook-native.cjs'),{OverlayPlacement}=require('../core/overlay-placement.cjs'),{Immersion}=require('../core/immersion.cjs');
 const line='それは、とても静かな朝だった。空には雲ひとつなく、風もない。ただ、遠くで鳥の声がするだけだ。';
 for(const adapted of [false,true]){
  const base=Profiles.profileFor({engine:'yuris'}),profile=adapted?{...base,page:{...base.page,rowsAsTyped:false}}:base,out=[];let now=10000;
  const place=new OverlayPlacement({send:m=>out.push(m)});place.wanted=()=>true;place.profile=profile;place.configure({hookProfile:'embed',hookHide:true},{bound:true,clientWidth:800,clientHeight:600});
  const im=new Immersion(()=>{},()=>now);im.enabled=true;im.visible=false;im.reason='window';
  const {h,say,feed}=rig(profile);h.state={};h.lineOnPage=HookNative.prototype.lineOnPage;h.emit=m=>{if(m.type==='hookPageLine')im.lineDrawn();else place.hook(m);};
  say(line,1000);im.showAt=now+700;feed(records(2,typed(line)).slice(0,1));
  const rows=out.filter(m=>m.type==='textPlacePage').at(-1)?.lines||[],seen=JSON.stringify({visible:im.visible,rows:rows.map(r=>r.text)});
  assert.equal(im.visible,!adapted,seen);assert.deepEqual(rows.map(r=>r.text),adapted?[]:[line.slice(0,rows[0]?.text.length||1)],seen);
 }
});

test('the name and the ruby readings the same call draws are not the body: another layer, another size',()=>{
 const {lines,say,feed}=rig();
 say('叡「明日は試験だ」',1000);
 const name=typed('叡',{x:70,y:440}).map(d=>({...d,layer:'2f3b100',size:[24,25]}));
 const ruby=typed('あした',{x:84,y:473,step:10,shadow:false}).map(d=>({...d,size:[10,11]}));
 const body=typed('「明日は試験だ」');
 // the engine's order: the name plate, then the body with the reading drawn when its word is
 const draws=[...name,...body.slice(0,6),...ruby,...body.slice(6)];
 const recs=[];let at=0;
 // one record per run of draws that share a layer and a size, as the glyph loop reports them
 for(let i=0;i<draws.length;){
  let j=i;const key=d=>(d.layer||'')+'|'+(d.size||[]).join(',');
  while(j<draws.length&&j-i<16&&key(draws[j])===key(draws[i]))j++;
  const part=draws.slice(i,j);
  recs.push('ToMe_DRAWRUN engine=yuris body=3 at='+at+' layer='+(part[0].layer||'2f3a9c0')+' size='+(part[0].size||[20,21]).join(',')+' canvas=800,600 pen='+part.map(d=>d.x+','+d.y).join(';')+' text='+part.map(d=>d.ch).join(''));
  at+=part.length;i=j;
 }
 feed(recs);
 assert.equal(lines.length,1);
 assert.equal(lines[0].text,'「明日は試験だ」');
 assert.deepEqual(lines[0].rects.map(r=>r[0]),[62,83,104,125,146,167,188,209]);
 assert.ok(lines[0].rects.every(r=>r[1]===484&&r[3]===21));
});

test('a cell off the canvas is not used, nor the rest of that message',()=>{
 const {h,sent,lines,say,feed}=rig();
 say('一行目。',1000);feed(records(1,typed('一行目。',{y:1084})));
 assert.equal(lines.length,0);assert.equal(sent.length,0);assert.equal(h.yurisBody.broken,true);
 // over the edge by less than half a cell is still on it, and the next message is placed again
 say('二行目。',1200);feed(records(2,typed('二行目。',{x:-4})));
 assert.equal(lines.length,1);assert.equal(lines[0].rects[0][0],-4);
});

test('a line that was shown and is hidden again while it stands there is told again from its first character, and placed again',()=>{
 const {h,lines,say,feed}=rig();
 say('一行目。',1000);const told=records(1,typed('一行目。'));feed(told);
 assert.equal(lines.length,1);
 feed(told);
 assert.equal(h.yurisBody.broken,false);assert.equal(lines.length,2);assert.deepEqual(lines[1].rects,lines[0].rects);
});

test('the first message is hidden before any stream is chosen, and shown again when the reader is told to show the game\'s text',t=>{
 const writes=[],old=ED.KrkrTransport.prototype.write;ED.KrkrTransport.prototype.write=c=>{writes.push(c);};
 const hook=new HookNative({native:__dirname,hook:__dirname,logs:'Z:/no-fixture-log'},()=>{},()=>{},()=>0);hook.trace=()=>{};
 t.after(()=>{hook.stop();ED.KrkrTransport.prototype.write=old;});
 hook.start=()=>{};hook.process=null;hook.compositedFn=()=>true;
 hook.profileInput={engine:'yuris'};hook.profile=Profiles.profileFor({engine:'yuris'});hook.yurisTable={exe:'',table:TABLE};
 const configure=(state,more={})=>{hook.state={...hook.state,...state};hook.configure({hookProfile:'read',hookHide:true,hookAutoStart:true,bindEnabled:true,...more},{bound:true,gameProcessId:4322,gameHwnd:'77',processName:'game.exe',gameStarted:'1'});};
 configure({processAttached:true,streamSelected:false,receivedText:false});
 assert.equal(hook.hidingWanted,true,'attached, no stream yet: the engine may draw its first line blank');
 configure({},{hookHide:false});assert.equal(hook.hidingWanted,false);
 hook.profile=seededFor('yuris');configure({});assert.equal(hook.hidingWanted,false,'a seeded game: as before');
});

test('another stream picked by hand: the hook waits for an answer again, so the game\'s text stays',()=>{
 const h={profile:Profiles.profileFor({engine:'yuris'}),profileInput:null,yurisTable:{exe:'',table:TABLE},trace(){},state:{hookThreads:[{id:'a',name:'EmbedYURISMessage'},{id:'b',name:'YU-RIS6'}]}};
 const asked=()=>YD.drawn(h,h.profile).draw.yurisBody;
 assert.equal(asked(),true);
 h.manualThread='b';assert.equal(asked(),false);
 h.manualThread='a';assert.equal(asked(),true,'the message stream picked by hand is the same as chosen');
});

/* The records this PC made of its own first play before the layer existed (core/auto-profile.cjs calibrate) get the layer too: the
   maintainers' rule in core/profiles/index.cjs. The line must then be hidden once and placed once. */
test('a game this PC had calibrated by itself: after the update the line is hidden once and drawn once',()=>{
 const auto={calibrate:{positionSource:'glyph',hideMethod:'hide'},page:{effectFrames:true},hide:{textEffectsRead:false},placement:{firstLineAnchor:'glyph'}};
 const p=Profiles.profileFor({engine:'yuris',auto});
 assert.match(p.layers,/engine-uncalibrated\+auto/);
 assert.equal(p.placement.firstLineAnchor,'glyph','its own measurement stays');assert.equal(p.page.effectFrames,true);
 // one hide: the engine's. No baseline is shown first, no line is passed back for the glyph trial
 const hook=new HookNative({native:__dirname,hook:__dirname,logs:'Z:/no-fixture-log'},()=>{},()=>{},()=>0);
 hook.profile=p;hook.yurisTable={exe:'',table:TABLE};
 assert.equal(hook.bridgeProfile().glyphTrial,false);assert.equal(p.hide.preflight,false);
 const text=ED.krkrControlText(ED.settings(hook.hookDrawProfile()),new Map());
 assert.equal((text.match(/yurisMessage=1/g)||[]).length,1);assert.equal((text.match(/yurisBody=1/g)||[]).length,1);assert.doesNotMatch(text,/yurisKeep/);
 // and the hidden line is not left blank: every character of it reaches the reader, once
 const {lines,say,feed}=rig(p),line='それは、とても静かな朝だった。';
 say(line,1000);feed(records(1,typed(line)));say(line,1000);
 assert.equal(lines.length,1);assert.equal(lines[0].text,line);assert.equal(lines[0].rects.length,[...line].length);
});

test('a half-width character takes half a cell',()=>{
 const {lines,say,feed}=rig();
 say('OK。',1000);
 feed(records(4,[{ch:'O',x:62,y:484},{ch:'K',x:72,y:484},{ch:'。',x:82,y:484}]));
 assert.deepEqual(lines[0].rects,[[62,484,10,21],[72,484,10,21],[82,484,20,21]]);
});

test('台词比画字先到：上一句没画完的字不算进这一句，这一句从第一个字起放到位',()=>{
 const {h,sent,lines,say,feed}=rig();
 const cut='「それは、とても静かな朝だった。空には雲ひとつなく、風もない。」',next='「そうだね、行こうか」';
 say(cut,1000);feed(records(5,typed(cut)).slice(0,1));const before=sent.length;assert.equal(sent.at(-1).typing,true);
 say(next,2000);
 assert.equal(sent.length,before,'nothing is said of the new line on the draws of the one before');assert.equal(lines.length,0);
 const recs=records(6,typed(next));feed(recs.slice(0,1));
 assert.equal(sent.at(-1).line,6);assert.equal(sent.at(-1).typing,true);assert.ok(next.startsWith(sent.at(-1).text));
 feed(recs.slice(1));assert.equal(lines.at(-1).text,next);assert.equal(lines.at(-1).line,6);
 clearTimeout(h.yurisBody.wait);
});

test('draws that come before their line wait for it; draws with a part missing place nothing',()=>{
 const {h,sent,lines,say,feed}=rig();
 say('一行目。',1000);feed(records(5,typed('一行目。')));
 assert.equal(lines.length,1);
 // the next message is drawn at once, before the hook delivers its line: the last line is still the one before
 feed(records(6,typed('一行目の続き。')));
 assert.equal(lines.length,1,'not placed against the earlier line');
 assert.equal(sent.length,0);
 say('一行目の続き。',1200);
 assert.equal(lines.length,2);
 assert.equal(lines[1].text,'一行目の続き。');assert.deepEqual(lines[1].rects[0],[62,484,20,21]);
 // a record lost on the way: the rest of that message is not trusted
 say('それは、とても静かな朝だった。空には雲ひとつなく。',1400);
 const recs=records(7,typed('それは、とても静かな朝だった。空には雲ひとつなく。'));
 feed([recs[0],...recs.slice(2)]);
 assert.equal(lines.length,2);assert.equal(h.yurisBody.broken,true);
});

test('nothing is taken while the reader is not hiding, or for a game without the key',()=>{
 const off=rig();off.h.hidingWanted=false;off.say('――…………。',1000);off.feed(records(1,typed('――…………。')));
 assert.equal(off.lines.length,0);assert.equal(off.sent.length,0);
 const seeded=rig(seededFor('yuris'));seeded.say('――…………。',1000);seeded.feed(records(1,typed('――…………。')));
 assert.equal(seeded.lines.length,0);assert.equal(seeded.sent.length,0);
 const junk=rig();junk.say('――…………。',1000);
 junk.feed(['ToMe_DRAWRUN engine=yuris run=1 role=line','ToMe_DRAWRUN engine=yuris body=1 at=0 layer=zz size=20,21 canvas=800,600 pen=1,1 text=あ','ToMe_DRAWRUN engine=yuris body=1 at=0 layer=1 size=20,21 canvas=800,600 pen=1,1;2,2 text=あ']);
 assert.equal(junk.lines.length,0);
});

/* the game's own tables (services/original-engines/yuris.cjs drawTable): the CG instruction's number and its X / Y arguments differ
   from build to build, the YSCM table of the build names them */
function yscm(list){
 const parts=[Buffer.from('YSCM','latin1'),Buffer.alloc(12)];parts[1].writeUInt32LE(0x1c2,0);parts[1].writeUInt32LE(list.length,4);
 for(const [name,args] of list){parts.push(Buffer.from(name+'\0','latin1'),Buffer.from([args.length]));for(const a of args)parts.push(Buffer.from(a+'\0','latin1'),Buffer.from([0,0]));}
 return Buffer.concat(parts);
}
function ypf(files){const entries=[],datas=[];let index=0;
 for(const [name] of files)index+=4+1+name.length+18;let off=32+index;
 for(const [name,data] of files){const packed=zlib.deflateSync(data),n=Buffer.from(name,'latin1'),e=Buffer.alloc(4+1+n.length+18);
  e[4]=n.length^0xff;n.forEach((c,i)=>{e[5+i]=c^0xff;});const p=5+n.length;e[p+1]=1;e.writeUInt32LE(data.length,p+2);e.writeUInt32LE(packed.length,p+6);e.writeUInt32LE(off,p+10);off+=packed.length;entries.push(e);datas.push(packed);}
 const head=Buffer.alloc(32);head.write('YPF\0',0,'latin1');head.writeUInt32LE(450,4);head.writeUInt32LE(files.length,8);head.writeUInt32LE(index,12);
 return Buffer.concat([head,...entries,...datas]);}
const yscf=(w,h)=>{const b=Buffer.alloc(64);b.write('YSCF',0,'latin1');b.writeUInt32LE(0x1c2,4);b.writeUInt32LE(w,16);b.writeUInt32LE(h,20);return b;};

test('the instruction table of the build says which instruction is CG and which arguments are its X and Y',()=>{
 const A=yuris._internal.yscmArguments;
 const table=yscm([['IF',[]],['CG',['ID','FILE','TYPE','X','Y','Z']],['WORD',[]]]);
 assert.deepEqual(A(table,'CG',['X','Y']),{op:1,args:[3,4]});
 assert.deepEqual(A(yscm([['RETURN',[]],['LET',['A']],['CG',['ID','Y','X']]]),'CG',['X','Y']),{op:2,args:[2,1]},'another build, another order');
 assert.equal(A(table,'CG',['X','W']),null,'an argument the instruction does not have');
 assert.equal(A(table,'CGACT',['X','Y']),null);
 assert.equal(A(table.subarray(0,table.length-9),'WORD',[]),null,'a table cut short');
 assert.equal(A(Buffer.from('YSTB'+'\0'.repeat(40),'latin1'),'CG',['X','Y']),null);
 assert.equal(A(null,'CG',['X','Y']),null);
});

test('the table and the canvas are read from the game, and a game whose data does not say them asks for nothing',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'yuris-body-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const game=name=>{const d=path.join(dir,name);fs.mkdirSync(d);return d;};
 const full=game('full');
 fs.writeFileSync(path.join(full,'ysbin.ypf'),ypf([['ysbin\\ysc.ybn',yscm([['IF',[]],['CG',['ID','FILE','TYPE','X','Y']]])],['ysbin\\yscfg.ybn',yscf(1024,768)],['ysbin\\yst00100.ybn',Buffer.alloc(64)]]));
 assert.deepEqual(yuris.drawTable(full),{cg:1,cgX:3,cgY:4,canvas:[1024,768]});
 /* the backlog page: the newest row is the current line, which the hook would draw blank there too. The game's own label table says
    whether it has the script library's page */
 const ysl=list=>{const head=Buffer.alloc(1036);head.write('YSLB',0,'latin1');head.writeUInt32LE(450,4);head.writeUInt32LE(list.length,8);
  return Buffer.concat([head,...list.map(n=>Buffer.concat([Buffer.from([n.length]),Buffer.from(n,'latin1'),Buffer.alloc(12)]))]);};
 const withLabels=(name,list)=>{const d=game(name);fs.writeFileSync(path.join(d,'ysbin.ypf'),ypf([['ysbin\\ysc.ybn',yscm([['CG',['ID','X','Y']]])],['ysbin\\yscfg.ybn',yscf(800,600)],['ysbin\\ysl.ybn',ysl(list)],['ysbin\\yst00100.ybn',Buffer.alloc(64)]]));return yuris.drawTable(d);};
 assert.deepEqual(withLabels('eris',['ES.LOG.INIT','es.LOG.WRITE','ES.LOG.END']),{cg:0,cgX:1,cgY:2,canvas:[800,600],logOpen:'ES.LOG.INIT',logClose:'ES.LOG.END'});
 assert.deepEqual(withLabels('own',['ES.LOG.INIT','MAIN']),{cg:0,cgX:1,cgY:2,canvas:[800,600]});
 const line=ED.tableLine({engine:'yuris',...withLabels('line',['ES.LOG.INIT','ES.LOG.END'])});
 assert.match(line,/logOpen=ES\.LOG\.INIT logClose=ES\.LOG\.END/);
 /* the library's other pages over the dialogue (2026-12-25, YU-RIS 0.495 sample: the line stayed over the settings page): a mode with
    its .LOOP and .END is named, one without its .END is not; the settings mode has no .INIT */
 const pages=withLabels('pages',['ES.LOG.INIT','ES.LOG.END','ES.CONFIG.LOOP','ES.CONFIG.INITIALIZE','ES.CONFIG.END','ES.SAVE.INIT','ES.SAVE.LOOP','ES.SAVE.END','ES.LOAD.LOOP']);
 assert.deepEqual(pages.pages,['ES.CONFIG','ES.SAVE']);
 assert.match(ED.tableLine({engine:'yuris',...pages}),/ pages=ES\.CONFIG,ES\.SAVE( |$)/);
 assert.equal(withLabels('nopages',['ES.LOG.INIT','ES.LOG.END']).pages,undefined);
 const noCg=game('no-cg');
 fs.writeFileSync(path.join(noCg,'ysbin.ypf'),ypf([['ysbin\\ysc.ybn',yscm([['IF',[]],['WORD',[]]])],['ysbin\\yscfg.ybn',yscf(800,600)],['ysbin\\yst00100.ybn',Buffer.alloc(64)]]));
 assert.equal(yuris.drawTable(noCg),null);
 assert.equal(yuris.drawTable(game('empty')),null);
 // the hook's profile: the table of the game it runs, or the key off for this run
 const h={profileInput:{exe:path.join(full,'game.exe')},trace(){}};
 const p=YD.profile(h,Profiles.profileFor({engine:'yuris'}));
 assert.deepEqual(p.draw.engineTable,{engine:'yuris',cg:1,cgX:3,cgY:4,canvas:[1024,768]});
 assert.equal(p.draw.yurisBody,true);
 const none={profileInput:{exe:path.join(noCg,'game.exe')},trace(){}};
 assert.equal(YD.profile(none,Profiles.profileFor({engine:'yuris'})).draw.yurisBody,false);
 const seeded=seededFor('yuris');
 assert.equal(YD.profile(h,seeded),seeded,'a profile that does not ask: untouched, the game data is not read');
});

/* 2026-12-23 (YU-RIS 0.479 and 0.495, two options 「公園へ行く」「家にいる」): the drawing call is given the text from the current glyph on, so
   its stream delivered 「園へ行くへ行く行くく」 and that was taken for a third option. */
test('the text a drawing call is given glyph by glyph is no third option',t=>{
 const {typedOut}=require('../core/language-tracks.cjs'),{ChoiceCapture}=require('../core/choice-capture.cjs');
 const chain=s=>[...s].map((_,i,c)=>c.slice(i).join('')).join('');
 const dumps=['園へ行くへ行く行くく',chain('公園へ行く'),chain('公園へ行く').repeat(5),'いるいるる'+chain('家にいる').repeat(4),'園へ行くへ行く行くく'+chain('家にいる')];
 const c=new ChoiceCapture(()=>0);
 c.add('公園へ行く','朝になった。');for(const s of dumps)c.add(s,'朝になった。');c.add('家にいる','朝になった。');
 assert.deepEqual(c.options(),['公園へ行く','家にいる']);
 for(const s of dumps)assert.equal(typedOut(s),true,s);
 for(const s of ['うああああああ','行くく','はいはいはい','ドキドキドキドキ','すげええええええ','わ、わた、わたし'])assert.equal(typedOut(s),false,s);
});

/* 2026-12-23 (S13 in the cloud run) */
test('a message that waits for a click in the middle: the whole line stands in the game\'s place, and takes the engine\'s own positions at the end',async()=>{
 const {sent,lines,say,feed}=rig(),wait=()=>new Promise(r=>setTimeout(r,550));
 const line='だけど、とても静かな朝だった。このまま目を閉じて、ずっとここで眠っていたいと思っていた。';
 say(line,1000);
 const recs=records(1,typed(line));
 feed(recs.slice(0,2));assert.equal(lines.length,0,'still being typed');
 await wait();
 assert.equal(lines.length,1);const held=lines[0];
 assert.equal(held.text,line);assert.equal(held.rects.length,[...line].length);
 assert.deepEqual(held.rects[15],[62+15*21,484,20,21],'the drawn part keeps the engine\'s positions');
 assert.deepEqual(held.rects[20],[62+20*21,484,20,21],'the rest goes on at the same pitch');
 assert.ok(held.rects.every(r=>r[0]+r[2]<=800-62),'inside the margin the engine keeps on the left');
 const parts=sent.length;feed(recs.slice(2,4));assert.equal(sent.length,parts,'the line is not taken off again while the game goes on typing');
 feed(recs.slice(4));
 assert.equal(lines.length,2);assert.deepEqual(lines[1].rects[30],[62,514,20,21],'the engine\'s own second row');
 assert.equal(lines[1].line,lines[0].line);
 // the next message wraps where the last one was seen to
 say('それから、もう一度だけ振り返った。そこには、誰もいない道がまっすぐに続いているだけだった。',2000);
 feed(records(2,typed('それから、もう一度だけ振り返った。')));await wait();
 assert.equal(lines.length,3);assert.deepEqual(lines[2].rects[30],[62,514,20,21]);
});

test('the name in front of a script\'s own text goes to the speaker: the line is what the engine draws',t=>{
 const shown=[],h=new HookNative({native:__dirname,hook:__dirname,logs:'Z:/no-fixture-log'},m=>{if(m.hookSource)shown.push([m.hookSpeaker,m.hookSource]);},()=>{},Date.now);
 h.trace=()=>{};h.identity='1|1';h.profile=Profiles.profileFor({engine:'yuris'});t.after(()=>h.stop());
 h.setScriptModel([{records:['？？？「おはようございます」','私は「はい」と答えた。'].map((text,index)=>({id:'a/'+index,index,kind:'dialogue',text})),choices:[]}]);
 for(const text of ['？？？「おはようございます」','私は「はい」と答えた。'])h.emitSource(text,'live','',0,{type:'hookSource',sourceName:'EmbedYURISMessage'});
 assert.deepEqual(shown.map(s=>s.join('|')),['？？？|「おはようございます」','|私は「はい」と答えた。']);
});

/* 2026-12-24, a game with black text on a light box: MeguLit's line was white with a grey rim on every line */
test('the line has the colour the glyph loop draws it in, black included, with an outline only where the game has one',()=>{
 const p=Profiles.profileFor({engine:'yuris'}),text='丘の上に白い塔がある。',paint=draws=>{const r=rig(p);r.say(text,1);r.feed(records(1,draws));return r.sent.filter(m=>m.type==='lineStyleSample');};
 const black=paint(typed(text,{shadow:false}).map(d=>({...d,ink:'000000'})));
 assert.equal(black.length,1,'told once a line');
 assert.equal(black[0].text,text);
 assert.deepEqual(black[0].style,{fill:'#000000',alpha:1,own:true});
 assert.equal(Profiles.get(p,'draw.inkIsText',null),true,'near black is the text, not a rim');
 const shadowed=paint(typed(text).map((d,i)=>({...d,ink:i%2?'ffffff':'202020'})));
 assert.deepEqual(shadowed.at(-1).style,{fill:'#ffffff',alpha:1,own:true,shadow:'#202020',shadowAlpha:1,shadowX:1,shadowY:1});
 const ring=paint(typed(text,{shadow:false}).flatMap(d=>[{...d,ink:'334455'},{...d,ink:'ffeedd'}]));
 assert.equal(ring.at(-1).style.edge,'#334455');assert.equal(ring.at(-1).style.fill,'#ffeedd');
 assert.equal(paint(typed(text)).length,0,'a hook that tells no colour: as before');
});

test('a quotation inside a narration line is not a speaker: the whole line is read',()=>{
 const split=t=>Profiles.loadEngine('yuris').splitSpeaker(t,'EmbedYURISMessage');
 assert.equal(split('森の奥にある『昼の国』と『夜の国』'),undefined);
 assert.equal(split('母は「はい」と答えた。'),undefined);
 assert.deepEqual(split('母「おかえり」'),{name:'母',text:'「おかえり」'});
 assert.deepEqual(split('母「『昼』と『夜』よ」'),{name:'母',text:'「『昼』と『夜』よ」'});
 assert.deepEqual(split('母「おかえり」（小さな声で）'),{name:'母',text:'「おかえり」（小さな声で）'});
});

/* Seen on the same game: a line that ended in a comma, the next line from the script, then a third one: the reader drew the first and the
   third as one sentence over four rows, out of the box. */
test('the next message is never joined to an earlier one that ended in a comma',t=>{
 const read=(profile,script)=>{
  let now=10000;const shown=[],h=new HookNative({native:__dirname,hook:__dirname,logs:'Z:/no-fixture-log'},m=>{if(m.hookSource)shown.push(m.hookSource);},()=>{},()=>now);
  h.trace=()=>{};h.identity='1|1';h.profile=profile;t.after(()=>h.stop());
  if(script)h.setScriptModel([{records:[{id:'a/0',index:0,kind:'dialogue',text:script}],choices:[]}]);
  for(const text of ['丘の上には白い塔が建っていたが、','塔には鐘がなかった。','そして、誰もそれを知らなかった。']){now+=3000;h.emitSource(text,'live','',0,{type:'hookSource',sourceName:'EmbedYURISMessage'});}
  return shown;
 };
 const lines=['丘の上には白い塔が建っていたが、','塔には鐘がなかった。','そして、誰もそれを知らなかった。'];
 assert.deepEqual(read(Profiles.profileFor({engine:'yuris'})),lines,'a message is all its box holds');
 assert.deepEqual(read(seededFor('yuris'),lines[1]).at(-1),lines[2],'a line of the script came between: the first one is over in every game');
});
