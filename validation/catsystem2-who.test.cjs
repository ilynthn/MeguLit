// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* CatSystem2 scripts name the speaker before each message (0x21 then 0x20); the reader keeps it as `who`, parallel to lines
   ('' = narration), the script index stores it and the provider gives it with a resolved line. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),zlib=require('node:zlib');
const cs2=require('../services/original-engines/catsystem2.cjs'),original=require('../services/original-text.cjs');
const {probeGame}=require('../services/adapter-probe-core.cjs');
const {encodeSjis}=require('../services/original-engines/kit.cjs');
const strings=items=>Buffer.concat(items.map(([c,b])=>Buffer.concat([Buffer.from([1,c]),b,Buffer.from([0])])));
const scene=items=>{const body=Buffer.concat([Buffer.alloc(16),strings(items)]),z=zlib.deflateSync(body),head=Buffer.alloc(16);
 head.write('CatScene',0,'latin1');head.writeUInt32LE(z.length,8);head.writeUInt32LE(body.length,12);return Buffer.concat([head,z]);};
const kif=entries=>{const head=Buffer.alloc(8);head.write('KIF\0',0,'latin1');head.writeUInt32LE(entries.length,4);
 const dir=Buffer.alloc(entries.length*0x48);let off=8+dir.length;
 entries.forEach(([name,data],i)=>{dir.write(name,i*0x48,'latin1');dir.writeUInt32LE(off,i*0x48+0x40);dir.writeUInt32LE(data.length,i*0x48+0x44);off+=data.length;});
 return Buffer.concat([head,dir,...entries.map(e=>e[1])]);};
const S=t=>encodeSjis(t);
const LINES=['「おはよう、兄さん」','朝の光が差し込む。','「わたしはアヤメちゃん」'];

function game(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'cs2-who-')),dir=path.join(root,'game');t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 fs.mkdirSync(dir);fs.writeFileSync(path.join(dir,'game.exe'),'MZ');
 fs.writeFileSync(path.join(dir,'scene.int'),kif([['s001.cst',scene([[0x21,S('九条')],[0x20,S(LINES[0])],[0x20,S(LINES[1])],[0x21,S('アヤメ')],[0x20,S(LINES[2])]])]]));
 return {root,dir,exe:path.join(dir,'game.exe')};
}

test('CatSystem2: the reader outputs the speaker of each line, narration is empty',t=>{
 const {dir}=game(t),sc=cs2.scenes(dir);assert.equal(sc.length,1);
 const r=cs2.parse(sc[0].read());
 assert.deepEqual(r.lines,LINES);
 assert.deepEqual(r.who,['九条','','アヤメ']);
});

test('CatSystem2: the script index keeps the speakers and the provider gives them with a resolved line',t=>{
 const {root,exe}=game(t);
 const state=original.scanRunning(root,'1',exe);assert.equal(state.runtime?.engine,'catsystem2');
 assert.deepEqual(JSON.parse(fs.readFileSync(state.runtime.index,'utf8')).who,['九条','','アヤメ']);
 const p=original.provider(root,exe,{id:'1'});assert.ok(p);
 assert.equal(p.resolve(LINES[0])?.speaker,'九条');
 assert.equal(p.resolve(LINES[2])?.speaker,'アヤメ');
 assert.equal(p.resolve(LINES[1])?.speaker,undefined,'narration has no speaker');
});

test('CatSystem2: the adapter probe reads the same Japanese lines as the original text reader',t=>{
 const {dir,exe}=game(t);
 const probe=probeGame({dir,executable:exe,title:'CatSystem2 fixture'});
 const {error,scenes,japaneseLines}=probe.engines.find(engine=>engine.id==='catsystem2');
 assert.deepEqual({error,scenes,japaneseLines},{error:'',scenes:1,japaneseLines:LINES.length});
 assert.equal(probe.step,'ok');
 assert.equal(probe.detected,'catsystem2');
 assert.deepEqual(original.ADAPTERS.catsystem2.read(dir).lines,LINES);
});

test('CatSystem2 probe distinguishes a translation-only KIF from a truncated original',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cat-probe-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const patch=path.join(dir,'cnscene.int'),base=path.join(dir,'scene.int');
 fs.writeFileSync(patch,Buffer.from('KIF\0\x01\0\0\0'));
 let r=probeGame({dir});
 assert.deepEqual([r.step,r.unsupported?.code],['no-script','CS2_MISSING_SCENE']);
 fs.renameSync(patch,base);
 r=probeGame({dir});assert.deepEqual([r.step,r.unsupported?.code],['parse-failed','CS2_INVALID_KIF']);
});
