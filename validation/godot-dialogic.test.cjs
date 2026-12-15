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

test('GDPC retains valid timelines without inventing speakers from unavailable character data',t=>{
 const dir=folder(t),file=path.join(dir,'story.pck');
 for(const resource of [['project.binary','broken'],['Hero.dch','hidden',1]]){
  fs.writeFileSync(file,pack(2,[['intro.dtl','Hero: [b]霧[/b]の中。'],resource]));
  const [s]=sc.read('godot-dialogic',dir);
  assert.deepEqual(s?.lines,['霧の中。']);assert.equal(s.who,undefined);
 }
});

test('Godot rebuilds indexes that cached unparsed GDPC text',t=>{
 const dir=folder(t),file=path.join(dir,'story.pck');
 fs.writeFileSync(file,pack(2,[['intro.dtl','[b]ただいま！[/b]']]));
 const stat=require('../services/original-engines/file-key.cjs').stat(file);
 const old=require('node:crypto').createHash('sha256').update('godot-dialogic\nstory.pck|'+stat).digest('hex');
 assert.notEqual(sc.fingerprint('godot-dialogic',dir),old);
});

test('Dialogic discovers loose timelines in an application and indexes only visible story text',t=>{
 const dir=folder(t),put=(n,s)=>fs.writeFileSync(path.join(dir,n),s);
 const app='config_version=5\n[application]\nrun/main_scene="res://main.tscn"\n';
 const plugin='[dialogic]\ndirectories/dch_directory={\n"Hero": "res://guest.dch"\n}\n';
 const text='[text_input text="名前を入力"]\nHero: [b]おはよう。[/b] #id:3\n- 東\n\tjump Sun\n{who}、ここよ。\n雪です。';
 for(const name of ['addons','saves','backup']){
  fs.mkdirSync(path.join(dir,name));put(name+'/demo.dtl',story);
 }
 put('chapter.dtl',text);
 put('guest.dch','{"@path":"res://addons/dialogic/Resources/character.gd","display_name":"夏"}');
 put('project.godot',app+plugin);
 const read=()=>{const id=sc.detect(dir);return id?sc.read(id,dir):[];};
 const first=read();
 assert.deepEqual(first.map(e=>[e.name,e.lines,e.who]),[['chapter.dtl',['おはよう。','雪です。'],['夏','']]]);
 assert.deepEqual(require('../services/original-engines/registry.cjs').readersFor(dir),['godot-dialogic']);
 const fingerprint=sc.fingerprint('godot-dialogic',dir);
 put('chapter.dtl',text+'\nまたね。');
 assert.notEqual(sc.fingerprint('godot-dialogic',dir),fingerprint);
 assert.equal(read()[0].lines.at(-1),'またね。');
 put('project.godot',app+'; res://addons/dialogic/plugin.cfg');assert.equal(sc.readable('godot-dialogic',dir),false);
 for(const invalid of [
  app.replace('config_version=5\n',''),
  app.replace('config_version=5','config_version=4'),
  app.replace('run/main_scene="res://main.tscn"\n','')
 ]){
  put('project.godot',invalid+plugin);
  assert.notEqual(sc.detect(dir),'godot-dialogic',invalid);
  assert.equal(sc.readable('godot-dialogic',dir),false,invalid);
 }
 for(const marker of ['[autoload]\nDialogic="*res://addons/dialogic/Core/DialogicGameHandler.gd"',
  '[editor_plugins]\nenabled=PackedStringArray("res://addons/dialogic/plugin.cfg")']){
  put('project.godot',app+marker);assert.equal(sc.readable('godot-dialogic',dir),true);
 }
 put('project.godot',app+plugin);
 put('game.pck','GDPC');assert.equal(sc.readable('godot-dialogic',dir),false);
 put('game.pck',pack(2,[['chapter.dtl','本編。']]));
 assert.deepEqual(read().flatMap(s=>s.lines),['本編。']);
 put('game.pck',pack(2,[['chapter.dtl','非公開。']],{flags:1}));
 assert.equal(sc.readable('godot-dialogic',dir),false);
});
