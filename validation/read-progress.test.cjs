'use strict';
const test=require('node:test'),assert=require('node:assert'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {DatabaseSync}=require('node:sqlite');
const rp=require('../services/read-progress.cjs');

function setup(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'rp-')),cfg=path.join(root,'data/config'),game=path.join(root,'game');
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 fs.mkdirSync(cfg,{recursive:true});fs.mkdirSync(game);
 const exe=path.join(game,'game.exe');fs.writeFileSync(exe,'exe-bytes');
 const index=path.join(root,'index.json');fs.writeFileSync(index,JSON.stringify({schema:1,lines:['kaga_000026','「え？　あの……」','「はい」','','第二行です','「はい」']}));
 fs.writeFileSync(path.join(cfg,'original-text.json'),JSON.stringify({g1:{runtime:{engine:'bgi',file:game,sha256:'fp1',index}}}));
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());db.exec('CREATE TABLE games(id TEXT,executable TEXT,removed_at INTEGER)');db.prepare('INSERT INTO games VALUES(?,?,NULL)').run('g1',exe);
 return {root,cfg,exe,index,db};
}
const seen=(cfg,exe,lines)=>{const key=crypto.createHash('sha256').update(fs.readFileSync(exe)).digest('hex');fs.writeFileSync(path.join(cfg,'game-read-lines.json'),JSON.stringify({version:1,entries:{[key]:lines.map(rp.lineHash)}}));};

test('total counts text lines; read counts script lines MeguLit has shown for this executable',t=>{
 const {root,cfg,exe,db}=setup(t);
 assert.deepStrictEqual(rp.progress(root,db,'g1'),{id:'g1',engine:'bgi',total:4,read:null,ratio:null,source:null});
 seen(cfg,exe,['「え？ あの……」','「はい」','not in script']);
 const p=rp.progress(root,db,'g1');assert.strictEqual(p.total,4);assert.strictEqual(p.read,3);assert.strictEqual(p.ratio,0.75);assert.strictEqual(p.source,'megulit-seen');
});

test('the count is cached by fingerprint and redone only when the script changes',t=>{
 const {root,index,db}=setup(t);rp.progress(root,db,'g1');
 fs.writeFileSync(index,JSON.stringify({schema:1,lines:['ひとつ']}));
 assert.strictEqual(rp.progress(root,db,'g1').total,4);
 const f=path.join(root,'data/config/original-text.json'),s=JSON.parse(fs.readFileSync(f,'utf8'));s.g1.runtime.sha256='fp2';fs.writeFileSync(f,JSON.stringify(s));
 assert.strictEqual(rp.progress(root,db,'g1').total,1);
});

/* 2026-12-17 the game's own read marks (services/save-progress.cjs readFlags) win over the seen lines; read and total are then both
   the game's own count, also for a game whose script MeguLit cannot list (Siglus Scene.pck) */
test('the game\'s own read marks win over the seen lines, with their own total; unknown games throw',t=>{
 const {root,cfg,exe,db}=setup(t);seen(cfg,exe,['「はい」']);
 const sp=require('../services/save-progress.cjs'),{readFlags}=sp;sp.readFlags=(file)=>file===exe?{engine:'siglus',read:30,total:120}:null;
 try{assert.deepStrictEqual(rp.progress(root,db,'g1'),{id:'g1',engine:'siglus',total:120,read:30,ratio:0.25,source:'save'});}finally{sp.readFlags=readFlags;}
 assert.strictEqual(rp.progress(root,db,'g1').source,'megulit-seen','no marks: the seen lines');
 assert.throws(()=>rp.progress(root,db,'nope'),/GAME_NOT_FOUND/);
});
test('a Siglus read.sav beside a game MeguLit has no script index for still gives its reading progress',t=>{
 const {root,db}=setup(t),dir=fs.mkdtempSync(path.join(os.tmpdir(),'rp-siglus-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const exe=path.join(dir,'SiglusEngine.exe');fs.writeFileSync(exe,'');db.prepare('INSERT INTO games VALUES(?,?,NULL)').run('g2',exe);
 const key=require('../services/game-cg.cjs').SIGLUS_KEY,u32=n=>{const b=Buffer.alloc(4);b.writeUInt32LE(n);return b;};
 const payload=Buffer.concat([u32(8),Buffer.from('seen0001','utf16le'),u32(4),Buffer.from([1,1,0,0])]),lz=[];for(let i=0;i<payload.length;i+=8)lz.push(Buffer.from([0xff]),payload.subarray(i,i+8));
 const body=Buffer.concat(lz),packed=Buffer.concat([u32(body.length+8),u32(payload.length),body]);for(let i=0;i<packed.length;i++)packed[i]^=key[i&255];
 fs.mkdirSync(path.join(dir,'savedata'));fs.writeFileSync(path.join(dir,'savedata','read.sav'),Buffer.concat([u32(1),u32(0),u32(packed.length),u32(1),packed]));
 assert.deepStrictEqual(rp.progress(root,db,'g2'),{id:'g2',engine:'siglus',total:4,read:2,ratio:0.5,source:'save'});
});

test('hash packing round-trips',()=>{const a=[0,1,4294967295,123456789];assert.deepStrictEqual(rp._internal.unpackHashes(rp._internal.packHashes(a)),a);});
