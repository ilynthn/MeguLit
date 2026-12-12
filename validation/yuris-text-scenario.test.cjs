// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* YU-RIS 0.5xx with the scenario kept as plain text (Monochrome Empire 体験版): the story is scenario\*.txt in pac\scenario.ypf,
   an archive of version 0x1F4. Before, the reader only found the one WORD line of the compiled system scripts (a game with "1 line").
   The archives here are written by the test in that layout: names XOR 0xC9, the length byte NOT-ed and swapped through the 0x1F4
   pairs (19 <-> 13 as before, and 20 <-> 46, 24 <-> 17, 10 <-> 3 that only 0x1F4 has), entries zlib-packed with a 64-bit offset. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),zlib=require('node:zlib');
const yuris=require('../services/original-engines/yuris.cjs');
const SWAP_500=[0x03,0x0A,0x06,0x35,0x0C,0x10,0x11,0x18,0x1C,0x1E,0x09,0x0B,0x0D,0x13,0x15,0x1B,0x20,0x23,0x26,0x29,0x2C,0x2F,0x2E,0x14];
const swap=new Map();for(let i=0;i<SWAP_500.length;i+=2){swap.set(SWAP_500[i],SWAP_500[i+1]);swap.set(SWAP_500[i+1],SWAP_500[i]);}
/* Shift-JIS bytes of the fixture's Japanese, so the test does not depend on an encoder */
const J={
 line1:Buffer.from('926190b693fa82c982e081418376838c835b8393836782cd82a282e782c882a982c182bd8142','hex'),/* 誕生日にも、プレゼントはいらなかった。 */
 line2:Buffer.from('8de796eb817582c582e082a282a282e68176','hex'),/* 咲耶「でもいいよ」 */
 half1:Buffer.from('8e8482cd96858141','hex'),half2:Buffer.from('8de796eb82cc8fce8ae782aa82a082ea82ce8f5c95aa82be82c182bd8142','hex'),/* 私は妹、 | 咲耶の笑顔があれば十分だった。 */
 name:Buffer.from('968396eb8175','hex'),tail:Buffer.from('82c582b78176','hex'),/* 麻耶「 | です」 */
 optA:Buffer.from('8160905f82cc8e76986682cd82c782b182c9','hex'),optB:Buffer.from('8160905f82aa8ad488e182c182c482a282bd','hex'),/* ～神の思惑はどこに | ～神が間違っていた */
};
const ascii=s=>Buffer.from(s,'latin1'),NL=ascii('\r\n');
function ypf(version,mask,entries){
 const index=[],bodies=[];let total=0;
 for(const e of entries)total+=5+ascii(e.name).length+22;
 let at=32+total;
 for(const e of entries){const name=ascii(e.name),packed=e.stored?e.data:zlib.deflateSync(e.data),head=Buffer.alloc(5),tail=Buffer.alloc(22);
  head.writeUInt32LE(0x1234,0);head[4]=(swap.get(name.length)??name.length)^0xff;
  tail[0]=0;tail[1]=e.stored?0:1;tail.writeUInt32LE(e.data.length,2);tail.writeUInt32LE(packed.length,6);tail.writeBigUInt64LE(BigInt(at),10);
  index.push(head,Buffer.from(name.map(c=>c^mask)),tail);bodies.push(packed);at+=packed.length;}
 const header=Buffer.alloc(32);header.write('YPF\0','latin1');header.writeUInt32LE(version,4);header.writeUInt32LE(entries.length,8);header.writeUInt32LE(total,12);
 return Buffer.concat([header,...index,...bodies]);
}
/* a compiled scene without instructions: the system scripts of such a release carry no story */
const emptyYstb=()=>{const b=Buffer.alloc(32);b.write('YSTB','latin1');b.writeUInt32LE(555,4);return b;};
function game(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'yuris-text-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true,maxRetries:10,retryDelay:150}));
 fs.mkdirSync(path.join(dir,'pac'));
 fs.writeFileSync(path.join(dir,'pac','ysbin.ypf'),ypf(0x1f4,0xc9,[{name:'ysbin\\yst00000.ybn',data:emptyYstb()}]));
 const track=Buffer.concat([ascii('//comment'),NL,ascii('#track1'),NL,ascii('\\BG(BLACK, , 800)'),NL,ascii('\\BGM(bgm12)'),NL,NL,
  J.line1,NL,NL,J.half1,ascii('\\R'),J.half2,NL,ascii('\\VO(sakuya_track1_001)'),NL,J.line2,NL,
  J.name,ascii('\\TXSG(102)'),J.tail,NL,ascii('\\SEL.GO(track1_a, track1_b)'),NL,ascii('\\SEL('),J.optA,ascii(', '),J.optB,ascii(')'),NL]);
 fs.writeFileSync(path.join(dir,'pac','scenario.ypf'),ypf(0x1f4,0xc9,[
  {name:'scenario\\track1.txt',data:track},                                   /* 19 characters: stored as 13 */
  {name:'scenario\\rp_mode.txt',data:Buffer.concat([ascii('#RP_track1'),NL,ascii('\\GO(track1)'),NL])}, /* 20: stored as 46, a pair only 0x1F4 has */
  {name:'scenario\\scenario_start.txt',data:Buffer.concat([ascii('\\GO.TITLE'),NL]),stored:true},       /* 27: stored as 21 */
  {name:'scenario\\bg\\title_logo_x.png',data:ascii('PNG')},                  /* 24 with a folder: stored as 17, a pair only 0x1F4 has; not a scene */
 ]));
 return dir;
}
const text=b=>require('../services/original-engines/kit.cjs').SJIS.decode(b);

test('a release that keeps its scenario as plain text: the story lines are read, with the voice before a line',t=>{
 const dir=game(t),scenes=yuris.scenes(dir);
 assert.deepEqual(scenes.map(s=>s.name),['rp_mode.txt','scenario_start.txt','track1.txt'],'the text files of scenario\\, not the picture beside them');
 const track=yuris.parse(scenes.find(s=>s.name==='track1.txt').read());
 assert.deepEqual(track.lines,[text(J.line1),text(J.half1)+text(J.half2),text(J.line2)],'comments, labels and macros are no lines; \\R only breaks the line on screen; a line with the player\'s own string is left out');
 assert.deepEqual(track.voices,[null,null,'sakuya_track1_001'],'\\VO voices the line after it');
 assert.ok(track.anchors.includes('BLACK')&&track.anchors.includes('bgm12')&&track.anchors.includes('track1_a'));
 assert.deepEqual(yuris.parse(scenes.find(s=>s.name==='rp_mode.txt').read()).lines,[]);
 assert.deepEqual(yuris.sources(dir).map(f=>path.basename(f)),['ysbin.ypf','scenario.ypf'],'the scenario archive is one of the game\'s script sources');
});


test('ERIS scenario text preserves VO, R, TXSG and matching SEL.GO slots only offline',t=>{
 const dir=game(t);
 const scenes=yuris.semanticScenes(dir,dir);
 assert.deepEqual(scenes.map(x=>x.name),['track1.txt']);
 const [scene]=scenes;
 const [narration,broken,name,line,hidden,template]=scene.records;
 assert.deepEqual([narration.kind,narration.text],['narration',text(J.line1)]);
 assert.deepEqual([broken.text,broken.controls],[text(J.half1)+text(J.half2),[{type:'break',at:text(J.half1).length}]]);
 assert.deepEqual([name.kind,name.text,line.kind,line.speaker,line.text,line.voice],
  ['speaker-name','咲耶','dialogue','咲耶','「でもいいよ」','sakuya_track1_001']);
 assert.deepEqual([hidden.text,template.text,template.refs],['麻耶','「です」',[{start:1,end:1,ref:'TXSG(102)'}]]);
 const {ScriptLineSync}=require('../core/script-line-sync.cjs');
 const sync=new ScriptLineSync(scenes);
 assert.equal(sync.observe('「花子です」')?.id,template.id);
 assert.deepEqual(scene.choices.map(g=>[g.after,g.options]),[[template.index,[
  {text:text(J.optA),target:'track1_a',targetKind:'label'},{text:text(J.optB),target:'track1_b',targetKind:'label'}
 ]]]);
 assert.deepEqual(yuris.semanticScenes(dir,dir,{live:true}),[]);
});

test('ERIS does not carry a VO or SEL.GO across a label or mismatch',t=>{
 const dir=game(t),file=path.join(dir,'pac','scenario.ypf');
 const {sjis}=require('./helpers/engine-fixtures.cjs');
 const source=['\\VO(older)','#route','\\TXSG(104)「朝」','\\SEL.GO(a)','\\SEL(北,南)',
  '\\SEL.GO(a,b)','#stop','\\SEL(東,西)','\\SEL.GO(a,,c)','\\SEL(春,,秋)'].join('\r\n');
 fs.writeFileSync(file,ypf(0x1f4,0xc9,[{name:'scenario\\track1.txt',data:sjis(source)}]));
 const [scene]=yuris.semanticScenes(dir,dir);
 assert.deepEqual(scene?.records.map(r=>r.text),['「朝」','北','南','東','西','春','秋']);
 const row=scene.records[0];
 assert.deepEqual([row.kind,row.text,row.speakerRef,row.speaker,row.voice],['dialogue','「朝」','TXSG(104)',undefined,undefined]);
 assert.deepEqual(scene.choices.map(g=>g.options.map(o=>[o.text,o.target])),[
  [['北',undefined],['南',undefined]],[['東',undefined],['西',undefined]],[['春','a'],['秋','c']]
 ]);
});

test('archive version 0x1F4: its own length pairs, and the name mask its scene archive proved',t=>{
 const dir=game(t),{ypfList,ypfRead}=yuris._internal,file=path.join(dir,'pac','scenario.ypf'),list=ypfList(file);
 assert.deepEqual(list.map(e=>e.name),['scenario\\track1.txt','scenario\\rp_mode.txt','scenario\\scenario_start.txt','scenario\\bg\\title_logo_x.png']);
 assert.equal(ypfRead(file,list[2]).toString('latin1'),'\\GO.TITLE\r\n','a stored entry');
 /* the same directory under the older pairs does not parse: 46 would be read as 50 characters */
 const older=Buffer.from(fs.readFileSync(file));older.writeUInt32LE(0x1e0,4);fs.writeFileSync(path.join(dir,'older.ypf'),older);
 assert.equal(ypfList(path.join(dir,'older.ypf')),null);
 /* without the scene archive beside it nothing proves the mask: the archive is not read (a mask is never guessed from a name) */
 const alone=fs.mkdtempSync(path.join(os.tmpdir(),'yuris-alone-'));t.after(()=>fs.rmSync(alone,{recursive:true,force:true,maxRetries:10,retryDelay:150}));
 fs.copyFileSync(file,path.join(alone,'scenario.ypf'));
 assert.equal(ypfList(path.join(alone,'scenario.ypf')),null);
});

test('a compiled scene is still parsed as before',()=>{
 assert.deepEqual(yuris.parse(emptyYstb()),{lines:[],anchors:[]});
});
