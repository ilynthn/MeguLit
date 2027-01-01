// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const gv=require('../services/game-voice.cjs');
const fsb=require('../services/original-engines/fsb5.cjs');
const saved=require('../services/saved-line-voice.cjs');

function arc(entries){
 const index=Buffer.alloc(16+128*entries.length);
 index.write('BURIKO ARC20');index.writeUInt32LE(entries.length,12);
 let offset=0;
 for(const [i,[name,bytes]] of entries.entries()){
  const at=16+i*128;
  index.write(name,at);index.writeUInt32LE(offset,at+96);index.writeUInt32LE(bytes.length,at+100);
  offset+=bytes.length;
 }
 return Buffer.concat([index,...entries.map(([,bytes])=>bytes)]);
}
function fixture(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'bgi-voice-')),dir=path.join(root,'game');
 t.after(()=>{gv._reset();fs.rmSync(root,{recursive:true,force:true});});
 fs.mkdirSync(dir);
 const table=require('node:zlib').inflateRawSync(fs.readFileSync(path.join(__dirname,'../services/original-engines/fsb-vorbis-setups.bin')));
 const crc=table.readUInt32LE(0);
 function clip(marker,rate=44100){
  const packet=Buffer.from([2,0,0,marker]);
  const data=fsb.toOgg({channels:2,rate,crc,data:Buffer.concat([packet,packet,packet])});
  const h=Buffer.alloc(64);
  h.writeUInt32LE(64);h.write('bw  ',4);h.writeUInt32LE(data.length,8);
  return Buffer.concat([h,data]);
 }
 const first=clip(1),broken=clip(2),cut=clip(3);
 // Keep the wrapper and identification packet intact in both bad clips.
 broken[broken.indexOf(Buffer.from('\x05vorbis'))+8]^=1;
 cut[cut.lastIndexOf('OggS')+5]&=~4;
 fs.writeFileSync(path.join(dir,'data01000.arc'),arc([['scene',Buffer.from('script')]]));
 fs.writeFileSync(path.join(dir,'data04000.arc'),arc([['a',first],['b',clip(4)],['other',clip(5,48000)],['bad',broken],['cut',cut]]));
 const scan=(text,ref)=>gv.scan(root,dir,{engine:'bgi',scenes:[{lines:[text],voices:[ref]}]});
 return {root,dir,scan,recording:require('./helpers/recordings.cjs').ogg()};
}

test('BGI exposes a compatible composite as one playable saved sentence',t=>{
 const {root,scan}=fixture(t),text='「風が吹く」';
 assert.equal(scan(text,'bgi:a|b').found,1);
 gv._reset();
 assert.deepEqual(saved.has(root,[{text}]),[true]);
 const audio=gv.find(root,text);
 assert.equal(audio.mime,'audio/ogg');
 assert.equal(audio.data[audio.data.lastIndexOf('OggS')+5]&4,4);
 assert.equal(gv.verdict(root,text),'script');
});

test('BGI never advertises unusable combinations or discards a runtime recording for them',t=>{
 const {root,dir,scan,recording}=fixture(t),text='「海の向こう」';
 for(const ref of ['bgi:a|other','bgi:a|missing','bgi:bad|a','bgi:a|cut']){
  assert.equal(scan(text,ref).found,0,ref);
  assert.equal(gv.clipState(root,gv.gameKey(dir),ref),'GAME_VOICE_GONE',ref);
  assert.equal(gv.voiceState(root,text),null,ref);
  assert.deepEqual(saved.has(root,[{text}]),[false],ref);
  assert.equal(gv.find(root,text),null,ref);
  assert.equal(gv.verdict(root,text),'unknown',ref);
 }
 assert.equal(gv.remember(root,text,recording),true);
 assert.equal(scan(text,'bgi:a|other').found,0);
 gv._reset();
 assert.equal(gv.find(root,text)?.source,'runtime');
 assert.deepEqual(gv.find(root,text).data,recording);
});
