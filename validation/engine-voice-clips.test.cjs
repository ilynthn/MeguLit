// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// The clip a script names is read out of the game's own archive, and a line that has one is not recorded.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),zlib=require('node:zlib'),crypto=require('node:crypto');
const F=require('./helpers/engine-fixtures.cjs'),L=require('./helpers/engine-fixtures-f4a.cjs'),G=require('./helpers/engine-fixtures-g2.cjs');
const gv=require('../services/game-voice.cjs');
const {u16,u32}=L;
const ogg=n=>Buffer.concat([Buffer.from('OggS','latin1'),Buffer.alloc(40,n)]);
function temp(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-clips-'));
 t.after(()=>{gv._reset();fs.rmSync(dir,{recursive:true,force:true});});
 return dir;
}
function put(dir,name,data){const file=path.join(dir,name);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,data);}
function pfs(files){
 const names=Object.keys(files),entries=[];
 let at=7+4+names.reduce((n,x)=>n+4+Buffer.byteLength(x)+12,0)+4+8*names.length+8;
 for(const n of names){entries.push(u32(Buffer.byteLength(n)),Buffer.from(n),u32(0),u32(at),u32(files[n].length));at+=files[n].length;}
 const index=Buffer.concat([u32(names.length),...entries,u32(0),Buffer.alloc(8*names.length+8)]),key=crypto.createHash('sha1').update(index).digest();
 return Buffer.concat([Buffer.from('pf8'),u32(index.length),index,...names.map(n=>Buffer.from(files[n].map((x,i)=>x^key[i%20])))]);
}
function nitroPak(files){
 const parts=[],data=[];let at=0;
 for(const [n,b] of Object.entries(files)){const name=F.sjis(n);parts.push(u32(name.length),name,u32(at),u32(b.length),u32(0),u32(0),u32(0));data.push(b);at+=b.length;}
 const index=zlib.deflateSync(Buffer.concat(parts)),head=Buffer.alloc(0x118);
 head.writeInt32LE(3,0);head.writeInt32LE(data.length,4);head.writeUInt32LE(index.length,12);
 return Buffer.concat([head,index,...data]);
}
function hfa(files){
 const head=Buffer.concat([Buffer.from('HUNEXGGEFA10','latin1'),u32(Object.keys(files).length)]),index=[],data=[];let at=0;
 for(const [n,b] of Object.entries(files)){const e=Buffer.alloc(0x80),hw=Buffer.concat([Buffer.alloc(64,7),b]);e.write(n);e.writeUInt32LE(at,0x60);e.writeUInt32LE(hw.length,0x64);index.push(e);data.push(hw);at+=hw.length;}
 return Buffer.concat([head,...index,...data]);
}
function malieLib(files){
 const names=Object.keys(files),head=Buffer.alloc(16),index=Buffer.alloc(0x30*names.length);
 head.write('LIB\0','latin1');head.writeUInt16LE(names.length,8);
 let at=16+index.length;
 names.forEach((n,i)=>{index.write(n,i*0x30,'latin1');index.writeUInt32LE(files[n].length,i*0x30+0x24);index.writeUInt32LE(at,i*0x30+0x28);at+=files[n].length;});
 return Buffer.concat([head,index,...Object.values(files)]);
}
function fvpBin(files){
 const names=Object.keys(files),head=Buffer.alloc(8+names.length*12);
 let text=Buffer.alloc(0),at=head.length+Buffer.byteLength(names.join('\0'))+1;
 head.writeUInt32LE(names.length,0);
 names.forEach((n,i)=>{head.writeUInt32LE(text.length,8+i*12);head.writeUInt32LE(at,12+i*12);head.writeUInt32LE(files[n].length,16+i*12);text=Buffer.concat([text,Buffer.from(n+'\0','latin1')]);at+=files[n].length;});
 head.writeUInt32LE(text.length,4);
 return Buffer.concat([head,text,...Object.values(files)]);
}
/* ---- a stripped Unity 2019 player: ResourceManager (147) and AudioClips (83) ---- */
const pad=b=>Buffer.concat([b,Buffer.alloc(-b.length&3)]),str=s=>pad(Buffer.concat([u32(Buffer.byteLength(s)),Buffer.from(s)]));
const i64=n=>{const b=Buffer.alloc(8);b.writeBigInt64LE(BigInt(n));return b;};
function assets(type,objects,externals=[]){
 const meta=[Buffer.from('2019.4.0f1\0'),u32(19),Buffer.from([0]),u32(1),u32(type),Buffer.from([0]),Buffer.from([255,255]),Buffer.alloc(16),u32(objects.length)];
 let size=20+meta.reduce((n,b)=>n+b.length,0),at=0;
 for(const [id,b] of objects){
  const gap=Buffer.alloc(-size&3);
  meta.push(gap,i64(id),u32(at),u32(b.length),u32(0));size+=gap.length+20;at+=pad(b).length;
 }
 meta.push(u32(0),u32(externals.length),...externals.map(n=>Buffer.concat([Buffer.alloc(21),Buffer.from(n+'\0')])),Buffer.from([0]));
 const body=Buffer.concat(meta),start=Math.max(64,(20+body.length+15)&~15),head=Buffer.alloc(20);
 head.writeUInt32BE(body.length,0);head.writeUInt32BE(start+at,4);head.writeUInt32BE(17,8);head.writeUInt32BE(start,12);
 return Buffer.concat([head,body,Buffer.alloc(start-20-body.length),...objects.map(o=>pad(o[1]))]);
}
function unity(dir,clips){
 const manager=[u32(clips.length)],objects=[],sound=[];let at=0;
 clips.forEach(([name,b],i)=>{
  manager.push(str(name),u32(1),i64(i+1));
  objects.push([i+1,Buffer.concat([str(path.posix.basename(name)),Buffer.alloc(32),str('sound.resource'),i64(at),i64(b.length),u32(1)])]);
  sound.push(b);at+=b.length;
 });
 manager.push(u32(0));
 put(dir,'game_Data/globalgamemanagers',assets(147,[[1,Buffer.concat(manager)]],['resources.assets']));
 put(dir,'game_Data/resources.assets',assets(83,objects));
 put(dir,'game_Data/sound.resource',Buffer.concat(sound));
}

const archives={
 'Artemis (.pfs, also a numbered part)':dir=>{put(dir,'root.pfs',pfs({'system\\x.txt':Buffer.from('x')}));put(dir,'root.pfs.000',pfs({'sound\\voice_ogg\\150012.ogg':ogg(1),'sound\\bgm\\a.ogg':ogg(2)}));return '150012';},
 'Majiro (voice.arc)':dir=>{put(dir,'voice.arc',F.majiroArc({'mik_0001.ogg':ogg(1),'mik_0002.ogg':ogg(2)}));return 'MIK_0001';},
 'Nitro+ (.pak, two chapters share a number)':dir=>{put(dir,'voice.pak',nitroPak({'voice\\1\\002102.ogg':ogg(2),'voice\\2\\002102.ogg':ogg(1)}));return '2/002102';},
 'Malie (.lib)':dir=>{put(dir,'voice.lib',malieLib({'v_daa0001.ogg':ogg(1),'v_daa0002.ogg':ogg(2)}));return 'v_daa0001';},
 'FVP (a voice.bin that stores eight digits)':dir=>{put(dir,'voice.bin',fvpBin({'02000030':ogg(1),'02000031':ogg(2)}));return '002000030';},
 'Luca System (member number + first id)':dir=>{const b=L.lucaPak({'0':ogg(2),'1':ogg(1)});b.writeUInt32LE(7,8);put(dir,'files/voice/VOICE0.PAK',b);return 'luca/8';},
 'HuneX (.hw members of a .hfa)':dir=>{put(dir,'data04000.hfa',hfa({'F60_1_0_0000.hw':ogg(1),'F60_1_0_0001.hw':ogg(2)}));return 'F60_1_0_0000';},
 'TyranoScript (app.asar)':dir=>{put(dir,'resources/app.asar',F.asar({'tyrano/libs.js':'x','data/scenario/first.ks':'「あ」[p]','data/sound/a/40.ogg':ogg(2),'data/sound/yadori/40.ogg':ogg(1)}));return 'yadori/40.ogg';},
 'Unity Resources (the path, not the clip name)':dir=>{unity(dir,[['sound/voice/a/0001',ogg(2)],['sound/voice/b/0001',ogg(1)]]);return 'b/0001';},
};
for(const [name,build] of Object.entries(archives))test(name+': the line has its own clip from the game files',t=>{
 const dir=temp(t),ref=build(dir),read=gv.catalog(dir,true).get(ref);
 assert.ok(read,ref);
 assert.deepEqual(read(),ogg(1));
});
test('a clip of the same name in another folder is never used',t=>{
 const dir=temp(t);
 put(dir,'voice.pak',nitroPak({'voice\\1\\002102.ogg':ogg(2)}));
 const clips=gv.catalog(dir,true);
 assert.ok(clips.get('1/002102'));
 assert.equal(clips.get('2/002102'),null);
});

/* ---- scan ---- */
const text16=s=>Buffer.concat([u16(s.length),Buffer.from(s+'\0','utf16le')]);
const text8=s=>{const b=Buffer.from(s),n=Buffer.alloc(2);n.writeInt16LE(-b.length);return Buffer.concat([n,b,Buffer.alloc(1)]);};
function lucaMessage(i,voice,text,en){
 const params=Buffer.concat([u16(i),u16(i-1),u16(voice),text16(text),text8(en),Buffer.from([11]),u32(i)]),head=Buffer.alloc(4);
 head.writeUInt16LE(4+params.length,0);head[2]=0x24;head[3]=3;
 return Buffer.concat([head,params,Buffer.alloc(params.length&1)]);
}
test('Luca System: a scan pairs every message with the clip number it carries',t=>{
 const root=temp(t),dir=path.join(root,'game');
 put(dir,'files/SCRIPT.PAK',L.lucaPak({SEEN:Buffer.concat([
  lucaMessage(1,1,'@少年@「$[昼田$/ひるだ$]、おはよう」','Morning.'),lucaMessage(2,0,'誰も答えない。','Nobody.'),lucaMessage(3,2,'「$A0さようなら」','Bye!')])}));
 const voices=L.lucaPak({'0':ogg(1),'1':ogg(2)});voices.writeUInt32LE(1,8);put(dir,'files/voice/VOICE0.PAK',voices);
 const r=gv.scan(root,dir,{engine:'luca'});
assert.equal(r.found,2);
 assert.deepEqual(gv.find(root,'「昼田、おはよう」')?.data,ogg(1));
 assert.deepEqual(gv.find(root,'「さようなら」')?.data,ogg(2));
 assert.equal(gv.find(root,'誰も答えない。'),null);
});
test('a scan takes the voices of the instruction model, and leaves out a line that has two',t=>{
 const root=temp(t),dir=path.join(root,'game'),model=require('../services/script-model.cjs'),read=model.read;
 t.after(()=>{model.read=read;});
 put(dir,'voice.arc',F.majiroArc({'mik_0001.ogg':ogg(1),'mik_0002.ogg':ogg(2)}));
 const row=(text,voice)=>({kind:'dialogue',text,voice});
 model.read=()=>[{records:[row('「おはよう」','MIK_0001'),row('「うん」','MIK_0001'),row('「うん」','MIK_0002'),{...row('話者不明','MIK_0002'),kind:'unknown',role:'body'},row('地の文です。',null)]}];
 const r=gv.scan(root,dir,{engine:'majiro'});
 assert.equal(r.found,2);
 assert.deepEqual(gv.find(root,'話者不明')?.data,ogg(2));
 assert.deepEqual(gv.find(root,'「おはよう」')?.data,ogg(1));
 assert.equal(gv.find(root,'「うん」'),null);
 assert.equal(gv.gameDirect(root,path.join(dir,'game.exe')),true);
 const shown={textExe:path.join(dir,'game.exe'),gal:{hooks:{}}};
 assert.equal(gv.settled(root,shown,'地の文です。'),true,'narration is known to be silent after the scan');
 assert.equal(gv.settled(root,shown,'「うん」'),false,'two voices: not known');
});

/* ---- recording ---- */
function player(settled){
 const {GalNative}=require('../core/gal-native.cjs'),sent=[],asked=[];
 const g=Object.assign(Object.create(GalNative.prototype),{send:m=>sent.push(m),onLineVoice(){},voiceSettled:text=>settled(text),voicesDirect:()=>true});
 g.gameMedia=async text=>{asked.push(text);return null;};
 return {g,asked,audio:()=>sent.filter(m=>m.type==='gameAudio').map(m=>m.enabled)};
}
test('a game whose clips are read from its files is not recorded; an unknown line starts the recording again',t=>{
 t.mock.timers.enable({apis:['setTimeout','Date'],now:1e6});
 const {g,asked,audio}=player(text=>text.startsWith('有'));
 g.setGameAudio(true);
 assert.deepEqual(audio(),[false],'known before the first line');
 for(let i=0;i<4;i++){g.rememberLine('有'+i);t.mock.timers.tick(1000);}
 assert.deepEqual(audio(),[false]);
 g.rememberLine('無1');t.mock.timers.tick(1000);
 assert.deepEqual(audio(),[false,true]);
 g.rememberLine('無2');t.mock.timers.tick(1000);
 g.rememberLine('有9');t.mock.timers.tick(1000);
 assert.ok(!asked.some(x=>x.startsWith('有')),'no recording is cut for a line with its own clip');
 assert.ok(asked.includes('無2'));
});
test('without a reader for the clips the recording goes on as before',t=>{
 t.mock.timers.enable({apis:['setTimeout','Date'],now:1e6});
 const {g,asked,audio}=player(()=>false);
 g.voicesDirect=()=>false;
 g.setGameAudio(true);
 for(let i=0;i<9;i++){g.rememberLine('台詞'+i);t.mock.timers.tick(1000);}
 assert.deepEqual(audio(),[true]);
 assert.equal(asked.length,8);
});
test('narration alone does not stop the recording when the clips of the game cannot be read',t=>{
 t.mock.timers.enable({apis:['setTimeout','Date'],now:1e6});
 const {g,audio}=player(()=>true);
 g.voicesDirect=()=>false;
 g.setGameAudio(true);
 for(let i=0;i<9;i++){g.rememberLine('地の文'+i);t.mock.timers.tick(1000);}
 assert.deepEqual(audio(),[true]);
});
/* A first session has no index: the row on the screen is all there is to go by. */
function onScreen(rows,text){
 const {ScriptLineSync,scriptFields}=require('../core/script-line-sync.cjs');
 const sync=new ScriptLineSync([{records:rows.map((r,index)=>({id:'r'+index,index,kind:'dialogue',...r}))}]);
 const row=sync.rows.find(r=>r.text===text);sync.currentRow=row;
 return {textExe:'C:\\game\\game.exe',gal:{hooks:{semanticBinding:{exe:'C:\\game\\game.exe',id:'majiro'},scriptSync:sync,
  state:{hookActive:true,hookSource:text,hookScriptId:row.id,hookScriptReading:true,hookScriptFields:scriptFields(row,null,sync)}}}};
}
test('narration needs no recording from the first session on, when the script names voices for the other lines',t=>{
 const root=temp(t),plain=['一行目。','二行目。','三行目。'].map(text=>({text,kind:'narration'}));
 const voiced={text:'「おはよう」',voice:'mik_0001'};
 assert.equal(gv.settled(root,onScreen([voiced,...plain],'二行目。'),'二行目。'),true);
 assert.equal(gv.settled(root,onScreen([{...plain[0],voice:null}],'一行目。'),'一行目。'),true,'the script says that nothing is played');
 assert.equal(gv.settled(root,onScreen(plain,'二行目。'),'二行目。'),false,'a script that names no voice at all does not tell');
 const other=onScreen([voiced,...plain],'二行目。');other.gal.hooks.state.hookScriptId='';
 assert.equal(gv.settled(root,other,'二行目。'),false,'the row on the screen is not known');
 assert.equal(gv.settled(root,onScreen([voiced,{text:'「二人で」',voiceTracks:[{voice:'a'},{voice:'b'}]}],'「二人で」'),'「二人で」'),false);
});
