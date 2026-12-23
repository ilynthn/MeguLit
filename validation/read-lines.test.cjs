'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {GameStyleSync}=require('../core/game-style-sync.cjs');
// E335: a new line handed over again (voice end, repaint, other text in between) stays unread for this run.
test('a line first seen in this run stays unread when it comes back',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'read-')),s=Object.create(GameStyleSync.prototype);
 s.profileKey='game';s.profileFile=path.join(dir,'profiles.json');
 assert.equal(s.readLine('新しい台詞です。'),false);
 assert.equal(s.readLine('名前'),false);
 assert.equal(s.readLine('新しい\n台詞です。'),false,'same line with another line break, after other text');
 const next=Object.create(GameStyleSync.prototype);next.profileKey='game';next.profileFile=s.profileFile;next.readSets=s.readSets;
 assert.equal(next.readLine('新しい台詞です。'),true,'a later run sees it as read');
 clearTimeout(s.readTimer);fs.rmSync(dir,{recursive:true,force:true});
});
/* 2026-12-23 (euphoria on a busy drive): the write held the host, and the lines of the game behind it, for 4.6 s. */
test('keeping the read lines never holds the host while the drive is slow, and a line that comes meanwhile is kept too',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'read-')),file=path.join(dir,'game-read-lines.json');t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const s=Object.create(GameStyleSync.prototype);s.profileKey='game';s.profileFile=path.join(dir,'profiles.json');
 t.mock.timers.enable({apis:['setTimeout']});
 const held=[],sync=fs.writeFileSync,write=fs.promises.writeFile;let slow=true;
 t.mock.method(fs,'writeFileSync',(...a)=>{held.push(a[0]);return sync(...a);});
 let wrote;const first=new Promise(done=>{wrote=done;}),go=[];
 t.mock.method(fs.promises,'writeFile',async(...a)=>{if(slow){slow=false;wrote();await new Promise(done=>go.push(done));}return write.call(fs.promises,...a);});
 s.readLine('一つ目の台詞。');t.mock.timers.tick(3000);
 assert.deepEqual(held,[],'the host waited for the drive');
 await first;s.readLine('二つ目の台詞。');t.mock.timers.tick(3000);go[0]();
 for(const end=Date.now()+20000;Date.now()<end&&(s.readSaving||!fs.existsSync(file));)await new Promise(setImmediate);
 assert.equal(JSON.parse(fs.readFileSync(file,'utf8')).entries.game.length,2);
});
test('a line that comes while a write is failing is still kept',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'read-')),file=path.join(dir,'game-read-lines.json');t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const s=Object.create(GameStyleSync.prototype);s.profileKey='game';s.profileFile=path.join(dir,'profiles.json');
 t.mock.timers.enable({apis:['setTimeout']});
 const write=fs.promises.writeFile;let begun,fail,first=true;const started=new Promise(done=>{begun=done;});
 t.mock.method(fs.promises,'writeFile',async(...a)=>{if(first){first=false;begun();await new Promise((_,no)=>{fail=no;});}return write.call(fs.promises,...a);});
 s.readLine('一つ目の台詞。');t.mock.timers.tick(3000);await started;
 s.readLine('二つ目の台詞。');t.mock.timers.tick(3000);fail(Object.assign(new Error('busy'),{code:'EBUSY'}));
 for(let i=0;i<2000&&(s.readSaving||!fs.existsSync(file));i++)await new Promise(setImmediate);
 assert.equal(JSON.parse(fs.readFileSync(file,'utf8')).entries.game.length,2,'no later line comes to write it');
});
