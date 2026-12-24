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

const busy=()=>Object.assign(Error('EBUSY'),{code:'EBUSY'});
const imported=async t=>{const g=finished();t.after(()=>fs.rmSync(g.base,{recursive:true,force:true}));await jio.apply(g.game,g.jp,'');return g;};
const YSBIN=path.join('pac','ysbin.ypf'),VOICE=path.join('pac','voice.ypf');
test('the whole folder of an import was deleted: the undo makes it again and puts every original back',async t=>{
 const g=await imported(t);fs.rmSync(path.join(g.game,'pac'),{recursive:true});
 assert.deepEqual(jio.restore(g.game).skipped,[]);assert.deepEqual(tree(g.game),g.before);
});
test('a file under the name of that folder is reported and does not stop the rest of the undo',async t=>{
 const g=await imported(t),pac=path.join(g.game,'pac');fs.rmSync(pac,{recursive:true});fs.writeFileSync(pac,'mine');
 assert.deepEqual(jio.restore(g.game).skipped,[YSBIN]);
 assert.equal(fs.readFileSync(path.join(g.game,'update1.ypf'),'utf8'),'patch-cn');assert.equal(fs.readFileSync(pac,'utf8'),'mine');
 fs.rmSync(pac);assert.deepEqual(jio.restore(g.game).skipped,[]);assert.deepEqual(tree(g.game),g.before);
});
/* the first undo stops at a file another program holds */
const stopped=(t,g)=>{const real=fs.renameSync,held=t.mock.method(fs,'renameSync',(from,to)=>{if(path.basename(to)==='update1.ypf')throw busy();return real(from,to);});
 assert.throws(()=>jio.restore(g.game),/EBUSY/);held.mock.restore();const seen=ji.detect(g.game,path.join(g.game,'game.exe'));assert.deepEqual([seen.undoing,seen.unfinished],[true,undefined],'the page says the undo did not finish');};
test('an undo tried again still reports a new file the player changed, and keeps its record',async t=>{
 const g=await imported(t);fs.writeFileSync(path.join(g.game,VOICE),'changed by the player');stopped(t,g);
 assert.deepEqual(jio.restore(g.game).skipped,[VOICE]);assert.equal(fs.readFileSync(path.join(g.game,VOICE),'utf8'),'changed by the player');
 const left=jio.readManifest(g.game);assert.deepEqual([left.state,left.files.map(e=>e.file)],[undefined,[VOICE]]);
 fs.rmSync(path.join(g.game,VOICE));assert.deepEqual(jio.restore(g.game).skipped,[]);assert.deepEqual(tree(g.game),g.before);
});
test('an undo tried again reports an original that is missing from the backup (a record without hashes)',async t=>{
 const g=await imported(t),file=path.join(g.game,jio.BACKUP_DIR,'manifest.json'),m=JSON.parse(fs.readFileSync(file,'utf8'));
 for(const e of m.files)delete e.originalSha256;fs.writeFileSync(file,JSON.stringify(m));
 fs.rmSync(path.join(g.game,jio.BACKUP_DIR,'files',YSBIN));stopped(t,g);
 assert.deepEqual(jio.restore(g.game).skipped,[YSBIN]);assert.deepEqual(jio.readManifest(g.game).files.map(e=>e.file),[YSBIN]);
 assert.equal(fs.readFileSync(path.join(g.game,'update1.ypf'),'utf8'),'patch-cn');
});
test('a full disk does not stop the undo of a finished import',async t=>{
 const g=await imported(t),full=t.mock.method(fs,'writeFileSync',()=>{throw Object.assign(Error('ENOSPC'),{code:'ENOSPC'});});
 const r=jio.restore(g.game);full.mock.restore();assert.deepEqual(r.skipped,[]);assert.deepEqual(tree(g.game),g.before);
});
test('a folder under the name of an original does not stop the undo of an import that was cut off',async t=>{
 const g=finished(),real=fsp.copyFile;t.after(()=>fs.rmSync(g.base,{recursive:true,force:true}));
 const held=t.mock.method(fsp,'copyFile',async(from,to)=>{if(path.basename(from)==='voice.ypf')throw busy();return real(from,to);});
 const back=t.mock.method(fs,'renameSync',(from,to)=>{if(!String(to).endsWith('manifest.json'))throw busy();return fs.copyFileSync(from,to);});
 await assert.rejects(jio.apply(g.game,g.jp,''),/IMPORT_ROLLBACK_INCOMPLETE/);held.mock.restore();back.mock.restore();
 const ysbin=path.join(g.game,YSBIN);fs.rmSync(ysbin,{force:true});fs.mkdirSync(ysbin);
 assert.deepEqual(jio.restore(g.game).skipped,[YSBIN]);assert.equal(fs.readFileSync(path.join(g.game,'update1.ypf'),'utf8'),'patch-cn');
 fs.rmdirSync(ysbin);assert.deepEqual(jio.restore(g.game).skipped,[]);assert.deepEqual(tree(g.game),g.before);
});
test('a script port that fails leaves no copy beside script.npk',async t=>{
 for(const name of ['copyFile','rename']){
  const g=saya(),real=fsp[name];let n=0;t.after(()=>fs.rmSync(g.base,{recursive:true,force:true}));
  const held=t.mock.method(fsp,name,async(...a)=>{if(String(a[1]).endsWith(name==='copyFile'?'.check':path.join(path.basename(g.game),'script.npk'))&&++n===1)throw busy();return real(...a);});
  await assert.rejects(jio.apply(g.game,g.jp,''),/EBUSY/,name);held.mock.restore();assert.equal(n,name==='rename'?2:1,name);
  assert.deepEqual(tree(g.game),g.before,name);assert.equal(jio.readManifest(g.game),null,name);
 }
});
test('a Nitroplus import that fails at its last write takes everything back out',t=>{
 const g=nitroplus(),real=fs.renameSync;t.after(()=>fs.rmSync(g.base,{recursive:true,force:true}));let records=0;
 const held=t.mock.method(fs,'renameSync',(from,to)=>{if(path.basename(to)==='manifest.json'&&++records===2)throw busy();return real(from,to);});
 assert.throws(()=>ji.apply(g.game,g.exe,g.source),/EBUSY/);held.mock.restore();
 assert.deepEqual(tree(g.game),g.before);assert.ok(!fs.existsSync(path.join(g.game,ji.BACKUP_DIR)));
});
test('a Nitroplus file that cannot be written leaves no temporary file',t=>{
 const g=nitroplus(),real=fs.renameSync;t.after(()=>fs.rmSync(g.base,{recursive:true,force:true}));
 const held=t.mock.method(fs,'renameSync',(from,to)=>{if(path.basename(to)==='system.npa')throw busy();return real(from,to);});
 assert.throws(()=>ji.apply(g.game,g.exe,g.source),/EBUSY/);held.mock.restore();assert.deepEqual(tree(g.game),g.before);
});
test('a Nitroplus script the player deleted after the import is put back',t=>{
 const g=nitroplus();t.after(()=>fs.rmSync(g.base,{recursive:true,force:true}));ji.apply(g.game,g.exe,g.source);
 const nss=path.join(g.game,'nss.npa');fs.rmSync(nss);fs.mkdirSync(nss);assert.deepEqual(ji.restore(g.game).skipped,['nss.npa']);
 fs.rmdirSync(nss);assert.deepEqual(ji.restore(g.game).skipped,[]);assert.deepEqual(tree(g.game),g.before);
});
test('a patch the player deletes after a stopped undo put it back does not keep the record for ever',async t=>{
 const g=await imported(t),real=fs.renameSync,held=t.mock.method(fs,'renameSync',(from,to)=>{if(path.basename(to)==='ysbin.ypf')throw busy();return real(from,to);});
 assert.throws(()=>jio.restore(g.game),/EBUSY/);held.mock.restore();
 const patch=path.join(g.game,'update1.ypf');assert.equal(fs.readFileSync(patch,'utf8'),'patch-cn');fs.rmSync(patch);
 assert.deepEqual(jio.restore(g.game).skipped,[]);assert.equal(jio.readManifest(g.game),null);assert.equal(fs.readFileSync(path.join(g.game,YSBIN),'utf8'),'script-cn');
});
test('a first undo reports a changed file whose original is missing from the backup (a record without hashes)',async t=>{
 const g=await imported(t),file=path.join(g.game,jio.BACKUP_DIR,'manifest.json'),m=JSON.parse(fs.readFileSync(file,'utf8'));
 for(const e of m.files)delete e.originalSha256;fs.writeFileSync(file,JSON.stringify(m));
 fs.rmSync(path.join(g.game,jio.BACKUP_DIR,'files',YSBIN));fs.writeFileSync(path.join(g.game,YSBIN),'an update of the game');
 assert.deepEqual(jio.restore(g.game).skipped,[YSBIN]);assert.equal(fs.readFileSync(path.join(g.game,YSBIN),'utf8'),'an update of the game');
});
test('a damaged Nitroplus backup is not put back in place of a deleted script',t=>{
 const g=nitroplus();t.after(()=>fs.rmSync(g.base,{recursive:true,force:true}));ji.apply(g.game,g.exe,g.source);
 fs.rmSync(path.join(g.game,'nss.npa'));fs.writeFileSync(path.join(g.game,ji.BACKUP_DIR,'nss.npa'),'chin');
 assert.deepEqual(ji.restore(g.game).skipped,['nss.npa']);assert.ok(!fs.existsSync(path.join(g.game,'nss.npa')));assert.ok(fs.existsSync(path.join(g.game,ji.BACKUP_DIR,'nss.npa')),'the record stays');
});
