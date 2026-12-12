// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const sc=require('../services/original-engines/scenes.cjs');
const word=n=>{const b=Buffer.alloc(4);b.writeUInt32LE(n);return b;};
const wide=n=>Buffer.concat([word(n),word(0)]);
function pack(version,entries,{embedded=false,flags=2}={}){
 const table=[],payload=[];
 let offset=0;
 for(const [path,body,flag=0] of entries){
  const b=Buffer.from(body),name=Buffer.from(path);
  table.push(word(name.length),name,wide(offset),wide(b.length),Buffer.alloc(16),word(flag));
  payload.push(b);offset+=b.length;
 }
 const index=Buffer.concat([word(entries.length),...table]),base=version===3?104:96+index.length;
 const header=Buffer.concat([Buffer.from('GDPC'),word(version),word(4),word(3),word(0),word(flags),wide(base),
  ...(version===3?[wide(base+offset)]:[]),Buffer.alloc(64)]);
 const contents=Buffer.concat(version===3?[header,...payload,index]:[header,index,...payload]);
 return embedded?Buffer.concat([Buffer.from('MZ'),contents,wide(contents.length),Buffer.from('GDPC')]):contents;
}
function folder(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'godot-script-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return dir;
}
const story='[background arg="res://title.png"]\n# タイトル\njoin ユキ left\nユキ (happy): おはよう！\n- 開く\n\tjump next\n雪が降って\\\nきました。\n[wait time="2"]\n';
for(const version of [2,3])test('Godot v'+version+' reads Dialogic text in external and embedded PCK, not UI translations',t=>{
 for(const embedded of [false,true]){
  const dir=folder(t),file=path.join(dir,embedded?'story.exe':'story.pck');
  fs.writeFileSync(file,pack(version,[['res://menu.translation',story],['dialog/intro.dtl',story],['intro.mp3',story]],{embedded}));
  assert.equal(sc.detect(dir),'godot-dialogic');
  assert.equal(sc.ENGINES['godot-dialogic'].scenes(dir)[0].read().toString(),story);
  const [first]=sc.read('godot-dialogic',dir);
  assert.equal(first.name,'dialog/intro.dtl');
  assert.deepEqual(first.lines,['おはよう！','雪が降って\nきました。']);assert.deepEqual(first.who,['ユキ','']);
 }
});
test('Godot ignores encrypted, truncated and media-only packs',t=>{
 const dir=folder(t),file=path.join(dir,'game.pck');
 for(const bytes of [pack(2,[['story.dtl',story]],{flags:1}),pack(3,[['intro.dtl',story,1]]),pack(2,[['audio.ogg',story]]),pack(2,[['story.dtl',story]]).subarray(0,-9)]){
  fs.writeFileSync(file,bytes);assert.equal(sc.readable('godot-dialogic',dir),false);
 }
});
