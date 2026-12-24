// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* The ways into and out of a Japanese import that #2190 left open: the Nitroplus import (japanese-import.cjs), the Song of Saya script port, and
   the undo of a finished import. Each is stopped at every write in turn, as closing MeguLit does; an undo afterwards puts every original back. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),fsp=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const ji=require('../core/japanese-import.cjs'),jio=require('../core/japanese-import-original.cjs'),npk=require('../core/nitroplus-npk.cjs');

const put=(root,files)=>{for(const [name,data] of Object.entries(files)){const f=path.join(root,name);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,data);}};
const tree=root=>Object.fromEntries(fs.readdirSync(root,{recursive:true,withFileTypes:true}).filter(e=>e.isFile()).map(e=>path.join(e.parentPath,e.name)).sort().map(f=>[path.relative(root,f),fs.readFileSync(f).toString('base64')]));
const program=tag=>Buffer.concat([Buffer.from('MZ'+tag),Buffer.alloc(210000,tag.length)]);

/* from the n-th write on nothing reaches the disk any more */
async function cutAt(t,n,run){
 let count=0;const mocks=[];
 for(const [o,names] of [[fs,['mkdirSync','writeFileSync','renameSync','rmSync','copyFileSync','appendFileSync']],[fsp,['mkdir','writeFile','rename','rm','copyFile']]])for(const name of names){
  const real=o[name];
  mocks.push(t.mock.method(o,name,(...a)=>{if(++count>=n){const e=Object.assign(Error('CLOSED'),{code:'CLOSED'});if(o===fs)throw e;return Promise.reject(e);}return real.apply(o,a);}));
 }
 try{await run();}catch{}finally{for(const m of mocks)m.mock.restore();}
 return count<n;
}
async function everyWrite(t,make,run,check){
 for(let n=1;n<60;n++){
  const g=await make();
  try{const finished=await cutAt(t,n,()=>run(g));await check(g,'write '+n);if(finished)return n-1;}finally{fs.rmSync(g.base,{recursive:true,force:true});}
 }
 throw Error('never finished');
}

function nitroplus(){
 const base=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-cut-')),game=path.join(base,'zh'),jp=path.join(base,'ja');
 put(game,{'Muramasa_chs.exe':program('chs'),'nss.npa':'chinese script'});
 put(jp,{'Muramasa.exe':program('ja'),'nss.npa':'japanese script','system.npa':'japanese system'});
 return {base,game,exe:path.join(game,'Muramasa_chs.exe'),source:path.join(jp,'Muramasa.exe'),before:tree(game)};
}
/* an undo first when there is something to undo, then the game is as it was and can be imported */
const undone=(g,at)=>{if(ji.detect(g.game,g.exe)?.state==='imported')assert.deepEqual(ji.restore(g.game).skipped,[],at);
 const now=tree(g.game);for(const f of Object.keys(now))if(f.startsWith(ji.BACKUP_DIR))delete now[f];assert.deepEqual(now,g.before,at);};

test('Nitroplus import cut off at any write: the undo puts everything back, a second import works',async t=>{
 const writes=await everyWrite(t,nitroplus,g=>ji.apply(g.game,g.exe,g.source),(g,at)=>{undone(g,at);assert.equal(ji.apply(g.game,g.exe,g.source).imported,2,at);
  assert.equal(ji.detect(g.game,g.exe).unfinished,undefined,at);});
 assert.ok(writes>=10,String(writes));
});
test('undo of a Nitroplus import cut off at any write can be finished',async t=>{
 await everyWrite(t,()=>{const g=nitroplus();ji.apply(g.game,g.exe,g.source);return g;},g=>ji.restore(g.game),undone);
});
test('a Nitroplus import that could not be rolled back keeps the original and says so',t=>{
 const g=nitroplus(),real=fs.renameSync;t.after(()=>fs.rmSync(g.base,{recursive:true,force:true}));
 let used=false;
 const held=t.mock.method(fs,'renameSync',(from,to)=>{const name=path.basename(to);if(name==='system.npa'||name==='nss.npa'&&used)throw Object.assign(Error('EBUSY'),{code:'EBUSY'});if(name==='nss.npa')used=true;return real(from,to);});
 assert.throws(()=>ji.apply(g.game,g.exe,g.source),/IMPORT_ROLLBACK_INCOMPLETE/);held.mock.restore();
 assert.equal(fs.readFileSync(path.join(g.game,'nss.npa'),'utf8'),'japanese script','the game is half replaced');
 assert.equal(ji.detect(g.game,g.exe).unfinished,true);undone(g);
});

function saya(){
 const base=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-cut-')),game=path.join(base,'The Song of Saya'),jp=path.join(base,'jp'),line=text=>'<voice NAME="A" SRC="2'+String.fromCharCode(92)+'000104">'+text+'<k>';
 put(game,{'Saya_Steam.exe':'exe','script.npk':npk.createNpk({'media/script/main.nut':Buffer.from('main'),'media/script/nps/sy010.nps':Buffer.from('<MARKER NAME="#1">\r\n'+line('中文'),'utf8')})});
 put(jp,{'saya.exe':'exe','script.pak':npk.createPak({'script/saya.txt':Buffer.from('<MARKER NAME="#1">\r'+line('ABC'),'latin1')})});
 return {base,game,jp,before:tree(game)};
}
const sayaUndone=(g,at)=>{if(jio.readManifest(g.game))assert.deepEqual(jio.restore(g.game).skipped,[],at);
 const now=tree(g.game);for(const f of Object.keys(now))if(f.startsWith(jio.BACKUP_DIR)||f.endsWith('.megulit-new'))delete now[f];assert.deepEqual(now,g.before,at);};
test('the Song of Saya script port cut off at any write: the undo puts script.npk back, a second import works',async t=>{
 const writes=await everyWrite(t,saya,g=>jio.apply(g.game,g.jp,''),async(g,at)=>{sayaUndone(g,at);assert.equal((await jio.apply(g.game,g.jp,'')).port,true,at);
  assert.equal(jio.readManifest(g.game).state,undefined,at);});
 assert.ok(writes>=8,String(writes));
});
test('a script port that cannot be put back keeps the only original in the backup',async t=>{
 const g=saya(),real=fsp.rename;t.after(()=>fs.rmSync(g.base,{recursive:true,force:true}));
 const held=t.mock.method(fsp,'rename',async(from,to)=>{if(path.basename(to)==='script.npk'&&!to.includes(jio.BACKUP_DIR))throw Object.assign(Error('EBUSY'),{code:'EBUSY'});return real(from,to);});
 await assert.rejects(jio.apply(g.game,g.jp,''),/IMPORT_ROLLBACK_INCOMPLETE/);held.mock.restore();
 sayaUndone(g);assert.ok(!fs.existsSync(path.join(g.game,'script.npk.megulit-new')),'the ported copy is cleared away');
});

function finished(){
 const base=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-cut-')),game=path.join(base,'zh'),jp=path.join(base,'ja');
 put(game,{'game.exe':'program','pac/ysbin.ypf':'script-cn','update1.ypf':'patch-cn','save/s1.dat':'save'});
 put(jp,{'game.exe':'program','pac/ysbin.ypf':'script-jp','pac/voice.ypf':'voice-jp'});
 return {base,game,jp,before:tree(game)};
}
test('undo of a finished import cut off at any write can be finished',async t=>{
 await everyWrite(t,async()=>{const g=finished();await jio.apply(g.game,g.jp,'');return g;},g=>jio.restore(g.game),(g,at)=>{
  if(jio.readManifest(g.game))assert.deepEqual(jio.restore(g.game).skipped,[],at);
  assert.deepEqual(tree(g.game),g.before,at);
 });
});
test('an undo that can put nothing back leaves a finished import finished',async t=>{
 const g=finished();t.after(()=>fs.rmSync(g.base,{recursive:true,force:true}));fs.rmSync(path.join(g.game,'update1.ypf'));fs.rmSync(path.join(g.jp,'pac','voice.ypf'));
 await jio.apply(g.game,g.jp,'');fs.writeFileSync(path.join(g.game,'pac','ysbin.ypf'),'an update of the game');
 assert.deepEqual(jio.restore(g.game),{restored:0,skipped:[path.join('pac','ysbin.ypf')],exe:''});
 assert.equal(jio.readManifest(g.game).state,undefined);
});
test('a folder under the name of an original is reported and does not stop the rest of the undo',async t=>{
 const g=finished();t.after(()=>fs.rmSync(g.base,{recursive:true,force:true}));await jio.apply(g.game,g.jp,'');
 fs.rmSync(path.join(g.game,'pac','ysbin.ypf'));fs.mkdirSync(path.join(g.game,'pac','ysbin.ypf'));
 assert.deepEqual(jio.restore(g.game).skipped,[path.join('pac','ysbin.ypf')]);
 assert.equal(fs.readFileSync(path.join(g.game,'update1.ypf'),'utf8'),'patch-cn');
 fs.rmdirSync(path.join(g.game,'pac','ysbin.ypf'));assert.deepEqual(jio.restore(g.game).skipped,[]);assert.deepEqual(tree(g.game),g.before);
});
