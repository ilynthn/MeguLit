'use strict';
const test=require('node:test'),assert=require('node:assert'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {DatabaseSync}=require('node:sqlite');
const rp=require('../services/read-progress.cjs');

function setup(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'rp-')),cfg=path.join(root,'data/config'),game=path.join(root,'game');
 t.after(async()=>{await rp._internal.stop();fs.rmSync(root,{recursive:true,force:true});});   /* the background reading stops before its folder goes */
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

/* 2026-12-17 the game's own read marks (services/save-progress.cjs readFlags) win over the seen lines; read and total are then both the
   game's own count, also for a game whose script MeguLit cannot list (Siglus Scene.pck). #2522 review: reading them can take seconds,
   so a request on the service's thread never parses a save: it answers from the last background reading, MeguLit's own record until then. */
function siglusGame(t,marks){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'rp-siglus-'));t.after(async()=>{await rp._internal.stop();fs.rmSync(dir,{recursive:true,force:true});});
 const exe=path.join(dir,'SiglusEngine.exe');fs.writeFileSync(exe,'');
 const key=require('../services/game-cg.cjs').SIGLUS_KEY,u32=n=>{const b=Buffer.alloc(4);b.writeUInt32LE(n);return b;};
 const payload=Buffer.concat([u32(8),Buffer.from('seen0001','utf16le'),u32(marks.length),Buffer.from(marks)]),lz=[];for(let i=0;i<payload.length;i+=8)lz.push(Buffer.from([0xff]),payload.subarray(i,i+8));
 const body=Buffer.concat(lz),packed=Buffer.concat([u32(body.length+8),u32(payload.length),body]);for(let i=0;i<packed.length;i++)packed[i]^=key[i&255];
 fs.mkdirSync(path.join(dir,'savedata'));fs.writeFileSync(path.join(dir,'savedata','read.sav'),Buffer.concat([u32(1),u32(0),u32(packed.length),u32(1),packed]));
 return exe;
}
test('a library request never parses the save itself; the game\'s own marks come from a background reading and then win',async t=>{
 const {root,cfg,db}=setup(t),exe=siglusGame(t,[1,1,0,0]);db.prepare('INSERT INTO games VALUES(?,?,NULL)').run('g2',exe);
 const sp=require('../services/save-progress.cjs'),{readFlags}=sp;let parsed=0;sp.readFlags=(...a)=>{parsed++;return readFlags(...a);};
 try{
  assert.deepStrictEqual(rp.progress(root,db,'g2'),{id:'g2',engine:null,total:null,read:null,ratio:null,source:null},'first ask: nothing yet, MeguLit\'s own record (none here)');
  assert.strictEqual(parsed,0,'no read.sav or GDB parse on the request');
  await rp._internal.settled();
  assert.deepStrictEqual(rp.progress(root,db,'g2'),{id:'g2',engine:'siglus',total:4,read:2,ratio:0.5,source:'save'});
  assert.strictEqual(parsed,0,'still none on the requesting thread');
  assert.ok(fs.existsSync(path.join(root,'cache','read-flags')),'kept for the next start');
 }finally{sp.readFlags=readFlags;}
 /* with marks, the game's count wins over the seen lines of the same game */
 const {root:r2,cfg:c2,exe:e2,db:d2}=setup(t);seen(c2,e2,['「はい」']);assert.strictEqual(rp.progress(r2,d2,'g1').source,'megulit-seen','no marks: the seen lines');
 assert.throws(()=>rp.progress(root,db,'nope'),/GAME_NOT_FOUND/);
});
test('a save that changes is read again in the background after a while',async t=>{
 const {root,db}=setup(t),exe=siglusGame(t,[1,0,0,0]);db.prepare('INSERT INTO games VALUES(?,?,NULL)').run('g3',exe);
 rp.progress(root,db,'g3');await rp._internal.settled();assert.strictEqual(rp.progress(root,db,'g3').read,1);
 fs.copyFileSync(path.join(path.dirname(siglusGame(t,[1,1,1,0])),'savedata','read.sav'),path.join(path.dirname(exe),'savedata','read.sav'));
 assert.strictEqual(rp.progress(root,db,'g3').read,1,'within the interval: the last reading');
 rp._internal.recheckEvery(0);try{rp.progress(root,db,'g3');await rp._internal.settled();assert.strictEqual(rp.progress(root,db,'g3').read,3);}finally{rp._internal.recheckEvery(10*6e4);}
});

test('hash packing round-trips',()=>{const a=[0,1,4294967295,123456789];assert.deepStrictEqual(rp._internal.unpackHashes(rp._internal.packHashes(a)),a);});

/* CI (#2522): a background reading that ended after its data folder was removed made the folder again (the cleanup test found rp-*
   left behind). A result is now kept only under a folder that is still there, and stop() ends the reading. */
test('a background reading that ends after its data folder is gone does not make the folder again',async t=>{
 const {root,db}=setup(t),exe=siglusGame(t,[1,0]);db.prepare('INSERT INTO games VALUES(?,?,NULL)').run('g4',exe);
 rp.progress(root,db,'g4');fs.rmSync(root,{recursive:true,force:true});
 await rp._internal.settled();
 assert.strictEqual(fs.existsSync(root),false);
});
