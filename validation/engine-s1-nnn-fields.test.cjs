// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {sjis}=require('./helpers/engine-fixtures.cjs');
const {nnnSpt}=require('./helpers/engine-fixtures-a.cjs');
const reader=require('../services/original-engines/systemnnn.cjs');
const fields=row=>require('../core/script-line-sync.cjs').scriptFields(row);
const voice=(i,channel)=>[0x66660007,0x33330008,2,i,channel];
const say=(i,serial=0,mode=1,cutin=0)=>[0x66660006,0x22220000+mode,i,serial,cutin];
const preset=n=>[0x66660007,0x3333005f,1,n];
// Use the same two string tables as E570, replacing the generated
// commands with the scenario under test and relocating the pointers.
function script(ops,messages,strings=[]){
 const old=nnnSpt([...messages.map(say=>({say})),{choices:strings}],{plain:true});
 const words=ops.flatMap(op=>[op.length+1,...op]);
 const begin=old.readUInt32LE(20),delta=24+words.length-begin;
 const bytes=Buffer.concat([old.subarray(0,96),Buffer.alloc(4*words.length),old.subarray(begin*4)]);
 words.forEach((n,i)=>bytes.writeUInt32LE(n>>>0,96+4*i));
 for(const i of [5,7,...Array.from({length:messages.length+strings.length},(_,j)=>begin+delta+j)]){
  bytes.writeUInt32LE(bytes.readUInt32LE(i*4)+delta,i*4);
 }
 return bytes.map(b=>b^255);
}
function fixture(t,data,files){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'nnn-settings-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 function write(file,bytes){
  const f=path.join(dir,file);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,bytes);
 }
 write('spt/scene.spt',data);
 const before=reader.engine.sources(dir),physical=reader.parse(data);
 for(const [file,value] of Object.entries(files)){
  const bytes=sjis(value);
  write(file,file.endsWith('.fxf')?bytes.map(b=>b^255):bytes);
 }
 const rows=reader.semanticScenes?.(dir)?.[0]?.records??physical.lines.map(text=>({text}));
 assert.deepEqual(reader.engine.sources(dir),before);
 assert.deepEqual(reader.parse(fs.readFileSync(path.join(dir,'spt/scene.spt'))),physical);
 return {rows,dir};
}

test('System-NNN resolves voice owners only from unique named charaname pairs after the reserved pair',t=>{
 const clips=['AA01.ogg','AK05.ogg','ha001','RE012','no005','vo/ha002','nn003'];
 const data=script([...clips.flatMap((_,i)=>[voice(i,3),say(0)]),
  voice(1,1),voice(2,1),voice(3,2),say(1),say(1)],
  ['？？？\r\n「だれ？」','夜になった。'],clips);
 const {rows,dir}=fixture(t,data,{
  'spt/namecol.xtx':'？？？,1,2,3',
  'spt/charaname.xtx':'aa,予約\r\nak,秋\r\nAK2,明\r\nHA,春\r\nre,玲\r\nno,？？？\r\nnn,0',
 });
 const body=rows.filter(r=>r.kind!=='speaker-name');
 assert.equal(body[2]?.voiceOwner,'春');
 assert.deepEqual(body.slice(0,clips.length).map(r=>fields(r).voiceOwner),
  ['unknown','unknown','春','玲','unknown','unknown','unknown']);
 assert.equal(body[2].speaker,'？？？');
 assert.equal(fields(body[2]).hiddenName,true);
 assert.deepEqual(body[2].voiceTracks,[{voice:'ha001',channel:3,voiceOwner:'春'}]);
 assert.deepEqual(body[7].voiceTracks,[{voice:'ha001',channel:1,voiceOwner:'春'},{voice:'RE012',channel:2,voiceOwner:'玲'}]);
 assert.equal(fields(body[7]).voice,'unknown');
 assert.equal(fields(body[7]).voiceOwner,'unknown');
 assert.equal(fields(body[7]).speaker,'unknown');
 assert.equal(fields(body[8]).voiceOwner,'unknown');
 assert.ok(reader.semanticSources(dir).includes(path.join(dir,'spt/charaname.xtx')));
});

const setup={
 'spt/namecol.xtx':'春,0,16,255\r\n春,20,50,0',
 'init/messageWindow.xtx':'printX 0 printY 430 sizeX 800 sizeY 170 nameWindowFlag 1 namePrintX 12 namePrintY 400 nameSizeX 180 nameSizeY 30',
 'init/PrintMessage.xtx':'fontSize 9 nameFlag 0',
 'init2/PrintMessage.fxf':'fontSize 24 fontSize 16 fontSizeTypeNumber 2 fontSizeByFontSizeType1 30 fontSizeByFontSizeType2 100 '
  +'nameFontSize 18 nameCenterFlag 1 colorCustomFlag 1 colorR 42 colorG 20 colorB 0',
};
test('System-NNN loads encrypted setup first and keeps PRINT name color, size and window distinct from the body',t=>{
 const data=script([[0x66660007,0x33330054,1,3],preset(1),say(0,0x10007),say(1,0xffff,2),say(0,2,1,3)],
  ['春\r\n「#赤空」','雪が降る。']);
 const {rows,dir}=fixture(t,data,setup);
 const [plate,body,full,cutin]=rows;
 assert.equal(plate?.color,'#0010ff');
 assert.equal(plate.backlog,true);
 assert.equal(plate.size,18);
 assert.equal(plate.align,'center');
 assert.deepEqual(plate.window,{type:'adv',x:12,y:400,w:180,h:30});
 assert.equal(body.color,'#2a1400');
 assert.equal(body.size,30);
 assert.deepEqual(body.colors,[{start:1,end:3,color:'#ff0000'}]);
 assert.deepEqual(body.window,{id:3,type:'adv',x:0,y:430,w:800,h:170});
 assert.equal(body.messageSerial,7);
 assert.equal(fields(body).messageSerial,7);
 assert.equal(fields(full).messageSerial,'unknown');
 assert.equal(body.lineId,96+40);
 assert.equal(body.backlog,true);
 assert.deepEqual(full.window,{id:3,type:'nvl'});
 assert.equal(full.messageSerial,undefined);
 assert.equal(fields(full).read,'unknown');
 assert.equal(cutin.text,'春\n「空」');
 for(const key of ['size','speaker','color','window','backlog'])assert.equal(fields(cutin)[key],'unknown');
 for(const file of Object.keys(setup))assert.ok(reader.semanticSources(dir).includes(path.join(dir,file)));
});

test('System-NNN distinguishes size presets from pixels across jumps and unusable name settings',t=>{
 const data=script([say(0),preset(0),say(0),preset(9),say(0),[0x66660007,0x333300ff,1,1],say(0),
  preset(1),[0x66660006,0x22220006,1,0,0],say(0)],['春\r\n「朝だ」'],['進む']);
 const {rows}=fixture(t,data,setup);
 const letters=rows.filter(r=>r.kind==='dialogue');
 assert.deepEqual(letters.map(r=>fields(r).size),['unknown',24,72,'unknown','unknown']);
 assert.equal(letters[0].messageSerial,0);
 const missing=fixture(t,data,{'spt/namecol.xtx':setup['spt/namecol.xtx'],'init/PrintMessage.xtx':'nameFlag 0'}).rows;
 assert.equal(missing[2].text,'春\n「朝だ」');
 assert.equal(fields(missing[2]).size,'unknown');
 assert.deepEqual(missing[2].controls,[{type:'fontSizeType',at:0,value:'9'}]);
 assert.equal(fields(missing[2]).speaker,'unknown');
});

test('System-NNN codeByte 1 switches markup alphabet explicitly and preserves zero-width references',t=>{
 const data=script([say(0),say(1,1,3)],['#L/#F#N#Rred#[3red]#... ]#h#S02.#12!','#-go#Ggreen']);
 const {rows:[first,next]}=fixture(t,data,{'init/game.xtx':'codeByte 2','init2/game.fxf':'CodeByte 1'});
 assert.equal(first?.text,'/\nred.!');
 assert.deepEqual(first.refs.map(r=>[r.start,r.end,r.ref]),[[0,0,'#L'],[1,1,'#F'],[5,5,'#S02'],[6,6,'#12']]);
 assert.deepEqual(first.colors,[{start:2,end:7,color:'#ff0000'}]);
 assert.deepEqual(first.readings,[{start:2,end:5,reading:'red'}]);
 assert.deepEqual(first.effects,[{start:2,end:5,type:'emphasis',value:'.. '}]);
 assert.deepEqual(fields(first).controls.map(c=>[c.type,c.at]),[['break',1],['gaiji',5]]);
 assert.deepEqual(next.controls,[{type:'append',at:0,value:'#-'}]);
 assert.equal(next.text,'gogreen');
 assert.equal(next.window,undefined);
 assert.equal(next.backlog,true);
 assert.equal(fixture(t,data,{}).rows[0].text,'#L/#F#N#Rred#[3red]#... ]#h#S02.#12!');
});

test('System-NNN wide slots and gaiji delimit ruby bases and a variable-only message never becomes narration',t=>{
 const data=script([say(0),say(1,0,3),say(2)],['桜#心#［１さくら］#シ１２の#０１２３。','#続#桜桃色\r\n#続続く。','#００']);
 const {rows:[first,next,template]}=fixture(t,data,{});
 assert.equal(first?.text,'桜の。');
 assert.equal(first.ruby,undefined);
 assert.deepEqual(first.refs,[{start:1,end:1,ref:'#シ１２'},{start:2,end:2,ref:'#０１２３'}]);
 assert.deepEqual(first.controls,[{type:'gaiji',at:1,value:'#心',beforeRef:true}]);
 assert.equal(next.text,'桃色\n続く。');
 assert.deepEqual(next.controls,[{type:'append',at:0,value:'#続'},{type:'append',at:3,value:'#続'}]);
 assert.deepEqual(next.colors,[{start:0,end:2,color:'#fcd2c4'}]);
 assert.equal(template.kind,'template');
 assert.deepEqual(template.refs,[{start:0,end:0,ref:'#００'}]);
});
