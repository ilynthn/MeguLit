// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),zlib=require('node:zlib');
const scenes=require('../services/original-engines/scenes.cjs');
function pack(entries){
 const chunks=[Buffer.alloc(4)],index=[Buffer.from([10,11,1])];
 let offset=4;
 for(const [name,body] of entries){
  const payload=zlib.deflateRawSync(body),v=Buffer.alloc(18);
  v[0]=v[9]=5;v.writeDoubleBE(offset,1);v.writeDoubleBE(payload.length,10);
  index.push(Buffer.from([name.length*2+1]),Buffer.from(name),Buffer.from([9,5,1]),v);
  offset+=payload.length;chunks.push(payload);
 }
 chunks[0].writeUInt32BE(offset);index.push(Buffer.of(1));
 return Buffer.concat([...chunks,zlib.deflateRawSync(Buffer.concat(index))]);
}
function game(t,entries){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'air-story-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 fs.mkdirSync(path.join(dir,'META-INF','AIR'),{recursive:true});
 fs.writeFileSync(path.join(dir,'package.dat'),pack(entries));
 return dir;
}
const story='__start\n// 台詞メモ\n@@image{"file":"空.png"}\n\t朝の光が\n\t見えてきた。\n\n@@message{"target":"textMain","label":"空","voiceFile":"sky_1.mp3"}\n\t「おはよう」\n@@message{"target":"config"}\n\t音量設定';
test('AIR routes only story WAS blocks, with speaker and voice, ignoring menus and assets',t=>{
 const dir=game(t,[['start.was',story],['audio.mp3',story],['config.json',story],['SYS.was','__Options\n\t音声設定'],['empty.was','__empty\n@@image{"file":"背景.png"}']]);
 assert.equal(scenes.detect(dir),'air-was');
 assert.equal(scenes.ENGINES['air-was'].scenes(dir).find(s=>s.name==='start.was').read().toString(),story);
 const result=scenes.read('air-was',dir).filter(s=>s.lines.length);
 assert.equal(result.length,1);const [s]=result;
 assert.equal(s.name,'start.was');assert.deepEqual(s.lines,['朝の光が\n見えてきた。','「おはよう」']);
 assert.deepEqual(s.who,['','空']);assert.deepEqual(s.voices,[null,'sky_1']);
 const first=scenes.fingerprint('air-was',dir);
 fs.writeFileSync(path.join(dir,'package.dat'),pack([['sound.mp3',story]]));
 assert.notEqual(scenes.fingerprint('air-was',dir),first);assert.equal(scenes.readable('air-was',dir),false);
});
test('AIR rejects a truncated directory and a WAS file without a scene label',t=>{
 const dir=game(t,[['start.was','\t設定を変更する']]),f=path.join(dir,'package.dat');
 assert.equal(scenes.readable('air-was',dir),false);
 fs.writeFileSync(f,pack([['start.was',story]]).subarray(0,-3));
 assert.equal(scenes.readable('air-was',dir),false);
});

test('WAS hides unresolved name references only in display text, preserving voice alignment and raw commands',t=>{
 const raw='__start\n@@message{"target":"textMain","label":"${HeroineName}","voiceFile":"v1.mp3"}\n\t「${HeroineName}さん、おはよう！」\n@@message{"target":"textMain","voiceFile":"v2.mp3"}\n\t${HeroineName}\n__next\n\t今日は晴れだ。';
 const dir=game(t,[['intro.was',raw]]);
 const [scene]=scenes.read('air-was',dir);
 assert.deepEqual(scene.lines,['「さん、おはよう！」','今日は晴れだ。']);
 assert.deepEqual(scene.voices,['v1',null]);
 assert.equal(scenes.ENGINES['air-was'].scenes(dir)[0].read().toString(),raw);
});
