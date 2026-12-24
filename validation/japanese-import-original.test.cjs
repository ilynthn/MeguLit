'use strict';
const test=require('node:test'),assert=require('node:assert'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const jio=require('../core/japanese-import-original.cjs');
const tar=path.join(process.env.SystemRoot||'C:\\Windows','System32','tar.exe');
function put(dir,files){for(const [rel,data] of Object.entries(files)){const f=path.join(dir,rel);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,data);}}
function tree(dir){const out={};const walk=r=>{for(const e of fs.readdirSync(path.join(dir,r),{withFileTypes:true})){const rel=path.join(r,e.name);if(e.isDirectory())walk(rel);else out[rel]=fs.readFileSync(path.join(dir,rel),'utf8');}};walk('');return out;}

function setup(){
 const base=fs.mkdtempSync(path.join(os.tmpdir(),'jio-')),game=path.join(base,'game'),jp=path.join(base,'下载','女装山脈 日本語版');
 put(game,{'女装山脈.exe':'exe-jp','女装山脉cn1.1.exe':'exe-cn','pac/ysbin.ypf':'script-cn','pac/cg.ypf':'cg','update1.ypf':'cn-patch','save/s1.sav':'mine','readme.txt':'cn readme'});
 put(jp,{'女装山脈.exe':'exe-jp','pac/ysbin.ypf':'script-jp','pac/cg.ypf':'cg','pac/voice.ypf':'voice','readme.txt':'jp readme'});
 return {base,game,jp};
}

test('import from a Japanese folder: preview lists the swap, apply backs up, restore puts everything back',async()=>{
 const {base,game,jp}=setup(),before=tree(game);
 const p=await jio.preview(game,jp);
 assert.deepStrictEqual(p.replace.map(f=>f.file),[path.join('pac','ysbin.ypf')]);
 assert.deepStrictEqual(p.add.map(f=>f.file),[path.join('pac','voice.ypf')]);
 assert.deepStrictEqual(p.remove.map(f=>f.file),['update1.ypf']);
 assert.equal(p.exe,'女装山脈.exe');
 assert.deepStrictEqual(tree(game),before,'preview writes nothing');
 const r=await jio.apply(game,jp,path.join(game,'女装山脉cn1.1.exe'));
 assert.equal(r.replaced,1);assert.equal(r.added,1);assert.equal(r.removed,1);
 assert.equal(fs.readFileSync(path.join(game,'pac','ysbin.ypf'),'utf8'),'script-jp');
 assert.ok(!fs.existsSync(path.join(game,'update1.ypf')));
 assert.equal(fs.readFileSync(path.join(game,'save','s1.sav'),'utf8'),'mine','saves untouched');
 assert.ok(fs.existsSync(path.join(jp,'pac','ysbin.ypf')),'a source folder is copied, not moved');
 await assert.rejects(jio.preview(game,jp),/ALREADY_IMPORTED/);
 const u=jio.restore(game);assert.deepStrictEqual(u.skipped,[]);assert.equal(u.exe,path.join(game,'女装山脉cn1.1.exe'));
 assert.deepStrictEqual(tree(game),before,'restore returns the exact original files');
 fs.rmSync(base,{recursive:true,force:true});
});

// Minimal zip writer: deflate entries, names in Shift-JIS without the UTF-8 flag, as Japanese archivers write them.
function zipOf(dir,prefix){const zlib=require('node:zlib'),files=[],walk=r=>{for(const e of fs.readdirSync(path.join(dir,r),{withFileTypes:true})){const rel=r?r+'/'+e.name:e.name;if(e.isDirectory())walk(rel);else files.push(rel);}};walk('');
 const enc=s=>{const out=[];for(const ch of s){const c=ch.codePointAt(0);if(c<128){out.push(c);continue;}const m={'女':[0x8F,0x97],'装':[0x91,0x95],'山':[0x8E,0x52],'脈':[0x96,0xAC],'日':[0x93,0xFA],'本':[0x96,0x7B],'語':[0x8C,0xEA],'版':[0x94,0xC5],'　':[0x81,0x40]}[ch];assert.ok(m,ch);out.push(...m);}return Buffer.from(out);};
 const crc=b=>{let c=~0;for(const x of b){c^=x;for(let k=0;k<8;k++)c=c&1?(c>>>1)^0xEDB88320:c>>>1;}return ~c>>>0;};
 const locals=[],central=[];let off=0;
 for(const rel of files){const data=fs.readFileSync(path.join(dir,rel)),comp=zlib.deflateRawSync(data),name=enc(prefix+'/'+rel.replace(/ /g,'　'));
  const h=Buffer.alloc(30);h.writeUInt32LE(0x04034b50,0);h.writeUInt16LE(20,4);h.writeUInt16LE(8,8);h.writeUInt32LE(crc(data),14);h.writeUInt32LE(comp.length,18);h.writeUInt32LE(data.length,22);h.writeUInt16LE(name.length,26);
  const c=Buffer.alloc(46);c.writeUInt32LE(0x02014b50,0);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt16LE(8,10);c.writeUInt32LE(crc(data),16);c.writeUInt32LE(comp.length,20);c.writeUInt32LE(data.length,24);c.writeUInt16LE(name.length,28);c.writeUInt32LE(off,42);
  locals.push(h,name,comp);central.push(c,name);off+=30+name.length+comp.length;}
 const cd=Buffer.concat(central),e=Buffer.alloc(22);e.writeUInt32LE(0x06054b50,0);e.writeUInt16LE(files.length,8);e.writeUInt16LE(files.length,10);e.writeUInt32LE(cd.length,12);e.writeUInt32LE(off,16);
 return Buffer.concat([...locals,cd,e]);}

test('import from a zip with Shift-JIS names (no UTF-8 flag), unpacked into a staging folder',async()=>{
 const {base,game,jp}=setup(),before=tree(game),zip=path.join(base,'jp.zip');
 fs.writeFileSync(zip,zipOf(jp,'女装山脈'));
 const p=await jio.preview(game,zip);assert.equal(p.replace.length,1);assert.equal(p.remove.length,1);assert.equal(p.exe,'女装山脈.exe');
 await jio.apply(game,zip,'');
 assert.equal(fs.readFileSync(path.join(game,'pac','ysbin.ypf'),'utf8'),'script-jp');
 assert.ok(!fs.existsSync(path.join(game,'.megulit-japanese-staging')),'staging removed after apply');
 jio.restore(game);assert.deepStrictEqual(tree(game),before);
 fs.rmSync(base,{recursive:true,force:true});
});

test('zip entries cannot escape the target folder',async()=>{
 const z=require('../core/zip-extract.cjs'),base=fs.mkdtempSync(path.join(os.tmpdir(),'zip-'));put(path.join(base,'src'),{'a.txt':'x'});
 fs.writeFileSync(path.join(base,'bad.zip'),zipOf(path.join(base,'src'),'..'));
 await assert.rejects(z.extract(path.join(base,'bad.zip'),path.join(base,'out')),/IMPORT_EXTRACT_FAILED/);
 fs.rmSync(base,{recursive:true,force:true});
});

test('a folder of another game is refused',async()=>{
 const {base,game}=setup(),other=path.join(base,'other');put(other,{'a.exe':'x','data.xp3':'y'});
 await assert.rejects(jio.preview(game,other),/IMPORT_SOURCE_NO_MATCH/);
 fs.rmSync(base,{recursive:true,force:true});
});

// E328: after the Japanese import, the Chinese files moved aside are the translation patch for zero-latency translation.
test('Japanese import then zero-latency translation from the files that were moved aside',async()=>{
 const base=fs.mkdtempSync(path.join(os.tmpdir(),'jio-z-')),game=path.join(base,'game'),jp=path.join(base,'jp');
 const ja=['今日はいい天気ですね。','そうだね、散歩に行こうか。','あの公園まで歩いていこう。','桜がきれいに咲いているよ。','お弁当も持っていこうね。','楽しみだなあ、早く行こう。'];
 const zh=['今天天气真好呢。','是啊，去散步吧。','走到那个公园去吧。','樱花开得很漂亮哦。','也带上便当吧。','好期待啊，快走吧。'];
 const ks=lines=>Buffer.from('﻿*start\n'+lines.map((t,i)=>'[voice file="v'+i+'"]\n'+t+'[p]\n').join(''),'utf8');
 put(game,{'game.exe':'exe','scenario/first.ks':ks(zh)});
 put(jp,{'game.exe':'exe','scenario/first.ks':ks(ja)});
 await jio.apply(game,jp,path.join(game,'game.exe'));
 const {DatabaseSync}=require('node:sqlite'),db=new DatabaseSync(':memory:');db.exec('CREATE TABLE games(id TEXT,executable TEXT,removed_at TEXT)');
 db.prepare('INSERT INTO games VALUES(?,?,NULL)').run('1',path.join(game,'game.exe'));
 const ot=require('../services/original-text.cjs'),data=path.join(base,'data');
 const r=await ot.autoPatch(data,db,'1',{drives:false,force:true});
 assert.ok(r.found&&r.found.includes('.megulit-japanese-import'),JSON.stringify(r));
 assert.strictEqual(ot.provider(data,path.join(game,'game.exe')).resolve('あの公園まで歩いていこう。').translation.trim(),'走到那个公园去吧。');
 fs.rmSync(base,{recursive:true,force:true});
});

// E338: a Japanese release of another build (Steam Saya_Steam.exe + *.npk vs the 2003 saya.exe + *.pak) is set up as its own copy.
test('a Japanese release of another build becomes the game program instead of being swapped in',async()=>{
 const base=fs.mkdtempSync(path.join(os.tmpdir(),'jio-sep-')),game=path.join(base,'steam'),jp=path.join(base,'saya-jp');
 put(game,{'Saya_Steam.exe':'x','script.npk':'a','cg.npk':'b'});
 put(jp,{'saya.exe':Buffer.alloc(45056),'script.pak':'c','image.pak':'d'});
 const before=tree(game);
 const p=await jio.preview(game,jp);assert.equal(p.state,'separate');assert.equal(p.exe,'saya.exe');assert.equal(p.target,jp);assert.equal(p.copy,false);
 const r=await jio.apply(game,jp,'');assert.equal(r.separate,true);assert.equal(r.exe,path.join(jp,'saya.exe'));
 assert.deepStrictEqual(tree(game),before,'the current game files are not touched');
 fs.rmSync(base,{recursive:true,force:true});
});

test('Japanese file import chooses the Japanese sibling through preview and apply',async t=>{
 const base=fs.mkdtempSync(path.join(os.tmpdir(),'jio-multilingual-'));
 t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
 for(const layout of ['shared','separate','installed']){
  const separate=layout==='separate',game=path.join(base,layout,'game'),jp=path.join(base,layout,'source');
  put(game,separate?{'Game_zh.exe':'host','script.pak':'zh'}:{'Game_zh.exe':'host','data.xp3':'zh','image.xp3':'cg'});
  put(jp,{'Game_English.exe':Buffer.alloc(52000),'Game.exe':Buffer.alloc(46000),'data.xp3':'ja','image.xp3':'cg'});
  put(layout==='installed'?game:jp,{'Game_JP.exe':Buffer.alloc(separate?12000:40000)});
  const executable=path.join(game,'Game_zh.exe'),before=tree(game);
  const preview=await jio.preview(game,jp,executable);
  assert.equal(preview.state,separate?'separate':'preview');
  assert.equal(preview.exe,'Game_JP.exe');
  const applied=await jio.apply(game,jp,executable);
  assert.equal(applied.exe,path.join(separate?jp:game,'Game_JP.exe'));
  if(!separate)jio.restore(game);
  assert.deepStrictEqual(tree(game),before);
 }
});

test('removing a same-folder overlay reports the Japanese sibling before writing files',async t=>{
 const game=fs.mkdtempSync(path.join(os.tmpdir(),'jio-overlay-multilingual-'));
 t.after(()=>fs.rmSync(game,{recursive:true,force:true}));
 put(game,{'Game_en.exe':'english','Game_jp.exe':'japanese','data.xp3':'release','data.xp3.sig':'sig','patch.xp3':'patch'});
 const executable=path.join(game,'Game_en.exe'),before=tree(game);
 assert.equal((await jio.preview(game,game,executable)).exe,'Game_jp.exe');
 assert.deepEqual(tree(game),before);
 assert.equal((await jio.apply(game,game,executable)).exe,path.join(game,'Game_jp.exe'));
 jio.restore(game);
 assert.deepEqual(tree(game),before);
});

test('a disc image is reported as one, not as another game',async()=>{
 const base=fs.mkdtempSync(path.join(os.tmpdir(),'jio-disc-')),game=path.join(base,'steam'),jp=path.join(base,'disc');
 put(game,{'Saya_Steam.exe':'x','script.npk':'a'});put(jp,{'saya.cue':'FILE "saya.bin" BINARY','saya.bin':'x'});
 await assert.rejects(jio.preview(game,jp),/IMPORT_DISC_(IMAGE|UNREADABLE)/);
 fs.rmSync(base,{recursive:true,force:true});
});

// E339: ISO 9660 read from a raw 2352-byte .bin (Mode 1) with Shift-JIS names; an installer disc is offered as an .iso.
test('disc images: files are read from a raw bin, an installer disc becomes an iso',async()=>{
 const disc=require('../core/disc-image.cjs'),base=fs.mkdtempSync(path.join(os.tmpdir(),'disc-'));
 const sectors=24,user=Buffer.alloc(sectors*2048);
 const pvd=user.subarray(16*2048);pvd[0]=1;pvd.write('CD001',1,'latin1');pvd[156]=34;pvd.writeUInt32LE(18,156+2);pvd.writeUInt32LE(2048,156+10);pvd[156+25]=2;
 user.subarray(17*2048)[0]=255;user.subarray(17*2048).write('CD001',1,'latin1');
 const rec=(name,lba,size,dir)=>{const n=Buffer.from(name,'latin1'),len=33+n.length+(n.length%2?0:1),r=Buffer.alloc(len);r[0]=len;r.writeUInt32LE(lba,2);r.writeUInt32LE(size,10);r[25]=dir?2:0;r[32]=n.length;n.copy(r,33);return r;};
 const sj=Buffer.from([0x8d,0xb9,0x96,0xeb]); /* 沙耶 in Shift-JIS */
 const name=Buffer.concat([sj,Buffer.from('.TXT;1','latin1')]).toString('latin1');
 Buffer.concat([rec('\x00',18,2048,true),rec('\x01',18,2048,true),rec('SETUP.EXE;1',19,5,false),rec(name,20,3,false)]).copy(user,18*2048);
 user.write('hello',19*2048,'latin1');user.write('abc',20*2048,'latin1');
 const raw=Buffer.alloc(sectors*2352);for(let i=0;i<sectors;i++){const s=raw.subarray(i*2352);Buffer.from([0,255,255,255,255,255,255,255,255,255,255,0]).copy(s);s[15]=1;user.copy(s,16,i*2048,i*2048+2048);}
 const bin=path.join(base,'GAME.bin');fs.writeFileSync(bin,raw);fs.writeFileSync(path.join(base,'GAME.cue'),'FILE "GAME.bin" BINARY');
 assert.equal(disc.imageOf(path.join(base,'GAME.cue')),bin);
 assert.equal(await disc.extract(bin,path.join(base,'out')),2);
 assert.equal(fs.readFileSync(path.join(base,'out','沙耶.TXT'),'utf8'),'abc');
 const iso=await disc.toIso(bin,path.join(base,'GAME.iso'));assert.equal(fs.statSync(iso).size,sectors*2048);
 assert.equal(await disc.extract(iso,path.join(base,'out2')),2);
 fs.rmSync(base,{recursive:true,force:true});
});

/* #2190: an import that stops halfway keeps saying what to put back. */
test('a rollback that could not finish can be finished later by restore',async t=>{
 const {base,game,jp}=setup(),before=tree(game),fsp=require('node:fs/promises');
 t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
 const copy=fsp.copyFile,rename=fs.renameSync;
 t.mock.method(fsp,'copyFile',async(from,to)=>{if(from.endsWith('voice.ypf'))throw Object.assign(Error('ENOSPC'),{code:'ENOSPC'});return copy(from,to);});
 t.mock.method(fs,'renameSync',(from,to)=>{if(to===path.join(game,'pac','ysbin.ypf'))throw Object.assign(Error('EBUSY'),{code:'EBUSY'});return rename(from,to);});
 await assert.rejects(jio.apply(game,jp,path.join(game,'女装山脉cn1.1.exe')),/IMPORT_ROLLBACK_INCOMPLETE/);
 t.mock.restoreAll();
 assert.equal(fs.existsSync(path.join(game,'pac','ysbin.ypf')),false,'the game is half replaced');
 assert.equal(jio.readManifest(game).adapter,jio.ADAPTER);
 const found=require('../core/japanese-import.cjs').detect(game,path.join(game,'女装山脈.exe'));
 assert.equal(found.state,'imported','the page offers the undo button');assert.equal(found.unfinished,true);assert.equal(found.files,3);
 await assert.rejects(jio.preview(game,jp),/ALREADY_IMPORTED/,'no second import over a half replaced game');
 const u=jio.restore(game);
 assert.deepEqual(u.skipped,[]);assert.equal(u.exe,path.join(game,'女装山脉cn1.1.exe'));
 assert.deepEqual(tree(game),before);
});

/* Ends the process at the n-th time the import writes, before it or after it (a copy: half done), as closing MeguLit does. */
const CUT=`const fsp=require('node:fs/promises'),fs=require('node:fs'),[lib,game,source,exe,n,when]=process.argv.slice(1),jio=require(lib);let count=0;
const hit=()=>++count===+n;
for(const [o,name] of [[fsp,'mkdir'],[fsp,'rename'],[fsp,'copyFile'],[fs,'appendFileSync'],[fs,'writeFileSync'],[fs,'renameSync']]){const real=o[name];
 o[name]=o===fsp?async(...a)=>{const stop=hit();if(stop&&when==='before'){if(name==='copyFile')fs.appendFileSync.real(a[1],'x');process.exit(9);}const r=await real(...a);if(stop)process.exit(9);return r;}
  :(...a)=>{const stop=hit();if(stop&&when==='before')process.exit(9);const r=real(...a);if(stop)process.exit(9);return r;};
 o[name].real=real;}
jio.apply(game,source,exe).then(()=>process.exit(0),e=>{console.error(e);process.exit(2);});`;
const LIB=path.join(__dirname,'..','core','japanese-import-original.cjs');
const cut=(game,jp,n,when)=>new Promise(done=>{const c=require('node:child_process').spawn(process.execPath,['-e',CUT,LIB,game,jp,path.join(game,'女装山脉cn1.1.exe'),String(n),when],{windowsHide:true,stdio:['ignore','ignore','pipe']});let err='';c.stderr.on('data',d=>err+=d);c.on('close',code=>done({code,err}));});
test('MeguLit closed at any moment of an import: restore puts every file back, a second import works',async()=>{
 let last=0,undone=0;
 const one=async(n,when)=>{
  const {base,game,jp}=setup(),before=tree(game),at=`${when} write ${n}`;
  try{
   const run=await cut(game,jp,n,when);
   if(run.code===0)return;
   assert.equal(run.code,9,at+' '+run.err);last=Math.max(last,n);
   if(jio.readManifest(game)){const u=jio.restore(game);assert.deepEqual(u.skipped,[],at);assert.equal(u.exe,path.join(game,'女装山脉cn1.1.exe'));undone++;}
   assert.deepEqual(Object.fromEntries(Object.entries(tree(game)).filter(([f])=>!f.endsWith('.megulit-tmp'))),before,at);
   await jio.apply(game,jp,'');
  }finally{fs.rmSync(base,{recursive:true,force:true});}
 };
 const jobs=[];for(let n=1;n<=40;n++)for(const when of ['before','after'])jobs.push([n,when]);
 await Promise.all(Array.from({length:6},async()=>{while(jobs.length)await one(...jobs.shift());}));
 assert.ok(last>15&&last<40,'every write was reached: '+last);assert.ok(undone>20,String(undone));
});

/* a cut-off import, made by hand: script and patch moved, the script replaced, the new voice file in place */
function half(){
 const s=setup(),{game}=s,B=path.join(game,jio.BACKUP_DIR),sha=t=>require('node:crypto').createHash('sha256').update(t).digest('hex');
 const files=[{file:path.join('pac','ysbin.ypf'),kind:'replace'},{file:'update1.ypf',kind:'remove'},{file:path.join('pac','voice.ypf'),kind:'add'}];
 const originals=files.slice(0,2).map(f=>fs.readFileSync(path.join(game,f.file),'utf8'));
 fs.mkdirSync(path.join(B,'files','pac'),{recursive:true});for(const f of files.slice(0,2))fs.renameSync(path.join(game,f.file),path.join(B,'files',f.file));
 put(game,{'pac/ysbin.ypf':'script-jp','pac/voice.ypf':'voice-jp'});
 fs.writeFileSync(path.join(B,'manifest.json'),JSON.stringify({version:1,adapter:jio.ADAPTER,state:'writing',previousExe:'',files}));
 const placed=(i,text)=>({...files[i],size:text.length,mtime:1,patchedSha256:sha(text),...(i?{}:{originalSha256:sha(originals[0])})});
 const lines=[placed(0,'script-jp'),{...files[1],originalSha256:sha(originals[1])},placed(2,'voice-jp')].map(e=>JSON.stringify(e)+'\n');
 return {...s,B,journal:path.join(B,'files.jsonl'),lines,originals};
}
test('a journal that is gone, cut short or unreadable never costs an original',()=>{
 for(const [name,text] of [['whole',l=>l.join('')],['gone',()=>null],['zeros',l=>'\0'.repeat(l.join('').length)],['last line cut',l=>l.join('').slice(0,-30)],['first line only',l=>l[0]],['a folder',()=>undefined]]){
  const {base,game,B,journal,lines,originals}=half();
  try{
   const t=text(lines);if(t===undefined)fs.mkdirSync(journal);else if(t!==null)fs.writeFileSync(journal,t);
   const u=jio.restore(game);
   for(const [i,file] of [path.join('pac','ysbin.ypf'),'update1.ypf'].entries()){
    const back=fs.existsSync(path.join(game,file))&&fs.readFileSync(path.join(game,file),'utf8')===originals[i],kept=fs.existsSync(path.join(B,'files',file))&&fs.readFileSync(path.join(B,'files',file),'utf8')===originals[i];
    assert.ok(back||kept,name+': '+file);assert.equal(back,!u.skipped.includes(file),name+': '+file+' is reported while it is not back');
   }
   assert.equal(fs.existsSync(B),u.skipped.length>0,name);assert.equal(u.skipped.length===0,['whole','last line cut','first line only'].includes(name),name);
  }finally{fs.rmSync(base,{recursive:true,force:true});}
 }
});
test('an original the list does not name stays in the backup',()=>{
 const {base,game,B,journal,lines}=half();
 try{
  fs.writeFileSync(journal,lines.join(''));put(B,{'files/other.ypf':'only copy'});
  assert.deepEqual(jio.restore(game).skipped,['other.ypf']);assert.equal(fs.readFileSync(path.join(B,'files','other.ypf'),'utf8'),'only copy');
 }finally{fs.rmSync(base,{recursive:true,force:true});}
});
test('restore after a cut-off import leaves what the player changed since, and finishes later',()=>{
 const {base,game,B,journal,lines,originals}=half(),script=path.join('pac','ysbin.ypf'),voice=path.join('pac','voice.ypf');
 try{
  const staging=path.join(game,'.megulit-japanese-staging');put(staging,{'left.ypf':'unpacked'});
  fs.writeFileSync(journal,lines.join(''));put(game,{'pac/ysbin.ypf':'mine too!','pac/voice.ypf':'my voice'});
  assert.deepEqual(jio.restore(game).skipped.sort(),[voice,script].sort());
  assert.equal(fs.readFileSync(path.join(game,script),'utf8'),'mine too!');assert.equal(fs.readFileSync(path.join(game,voice),'utf8'),'my voice');
  assert.equal(fs.readFileSync(path.join(game,'update1.ypf'),'utf8'),originals[1]);assert.equal(fs.readFileSync(path.join(B,'files',script),'utf8'),originals[0]);
  put(game,{'update1.ypf':'a newer patch'});fs.rmSync(path.join(game,script));fs.rmSync(path.join(game,voice));
  assert.deepEqual(jio.restore(game).skipped,[],'the patch that came back the first time is no longer asked for');
  assert.equal(fs.readFileSync(path.join(game,script),'utf8'),originals[0]);assert.equal(fs.readFileSync(path.join(game,'update1.ypf'),'utf8'),'a newer patch');assert.equal(fs.existsSync(B),false);
  assert.equal(fs.existsSync(staging),false,'what the cut-off import had unpacked is gone too');
 }finally{fs.rmSync(base,{recursive:true,force:true});}
});
test('a damaged backup stops the restore of a cut-off import before anything moves',()=>{
 const {base,game,B,journal,lines}=half();
 try{
  fs.writeFileSync(journal,lines.join(''));put(B,{'files/pac/ysbin.ypf':'broken'});const now=tree(game);
  assert.throws(()=>jio.restore(game),/RESTORE_HASH_MISMATCH/);assert.deepEqual(tree(game),now);
 }finally{fs.rmSync(base,{recursive:true,force:true});}
});
test('a folder that has the name of a new file stops the import and the game stays as it was',async()=>{
 const {base,game,jp}=setup();
 try{
  fs.mkdirSync(path.join(game,'pac','voice.ypf'));const before=tree(game);
  await assert.rejects(jio.apply(game,jp,''));
  assert.deepEqual(tree(game),before);assert.equal(fs.existsSync(path.join(game,jio.BACKUP_DIR)),false);
 }finally{fs.rmSync(base,{recursive:true,force:true});}
});
test('a finished import is not called unfinished and leaves no half copied file behind',async t=>{
 const {base,game,jp}=setup(),before=tree(game),fsp=require('node:fs/promises'),rename=fsp.rename;
 t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
 /* a virus scanner holds the fresh copy: it cannot be renamed, only copied */
 t.mock.method(fsp,'rename',async(from,to)=>{if(path.basename(from)==='part')throw Object.assign(Error('EPERM'),{code:'EPERM'});return rename(from,to);});
 await jio.apply(game,jp,'');t.mock.restoreAll();
 assert.equal('unfinished' in require('../core/japanese-import.cjs').detect(game,path.join(game,'女装山脈.exe')),false);
 assert.equal(fs.existsSync(path.join(game,jio.BACKUP_DIR,'part')),false);assert.equal(fs.readFileSync(path.join(game,'pac','voice.ypf'),'utf8'),'voice');
 for(const e of jio.readManifest(game).files)assert.deepEqual(Object.keys(e).filter(k=>!['file','kind','originalSha256','size','mtime','patchedSha256'].includes(k)),[]);
 assert.deepEqual(jio.restore(game).skipped,[]);assert.deepEqual(tree(game),before);
});
test('a game file another program holds stops the import and the game stays as it was',async t=>{
 const {base,game,jp}=setup(),before=tree(game),fsp=require('node:fs/promises'),rename=fsp.rename;
 t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
 t.mock.method(fsp,'rename',async(from,to)=>{if(from===path.join(game,'update1.ypf'))throw Object.assign(Error('EBUSY'),{code:'EBUSY'});return rename(from,to);});
 await assert.rejects(jio.apply(game,jp,''),/EBUSY/);
 assert.deepEqual(tree(game),before);
});
test('an archive import that failed is unpacked again, so the second try leaves nothing out',async t=>{
 const {base,game,jp}=setup(),zip=path.join(base,'jp.zip'),fsp=require('node:fs/promises'),rename=fsp.rename;
 t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
 fs.writeFileSync(zip,zipOf(jp,'女装山脈'));
 t.mock.method(fsp,'rename',async(from,to)=>{if(from===path.join(game,'pac','ysbin.ypf'))throw Object.assign(Error('EBUSY'),{code:'EBUSY'});return rename(from,to);});
 await assert.rejects(jio.apply(game,zip,''),/EBUSY/);t.mock.restoreAll();
 const r=await jio.apply(game,zip,'');assert.equal(r.replaced,1);assert.equal(r.added,1);
 assert.equal(fs.readFileSync(path.join(game,'pac','ysbin.ypf'),'utf8'),'script-jp');
});
test('restore after a cut-off import: originals the player put back count as restored, a new file of the player stays',()=>{
 const {base,game,B,journal,lines,originals}=half(),script=path.join('pac','ysbin.ypf');
 try{
  fs.writeFileSync(journal,lines.slice(0,2).join(''));fs.writeFileSync(path.join(game,script),originals[0]);put(game,{'pac/voice.ypf':'my voice'});
  const u=jio.restore(game);assert.deepEqual(u.skipped,[]);assert.equal(u.restored,2);
  assert.equal(fs.readFileSync(path.join(game,script),'utf8'),originals[0]);assert.equal(fs.readFileSync(path.join(game,'update1.ypf'),'utf8'),originals[1]);
  assert.equal(fs.readFileSync(path.join(game,'pac','voice.ypf'),'utf8'),'my voice');assert.equal(fs.existsSync(B),false,'the game is whole again, the record is gone');
 }finally{fs.rmSync(base,{recursive:true,force:true});}
});
test('a cut-off import whose backup the player deleted is over: nothing is left to put back',()=>{
 const {base,game,B,journal,lines}=half();
 try{
  fs.writeFileSync(journal,lines.join(''));fs.rmSync(path.join(B,'files'),{recursive:true});
  assert.deepEqual(jio.restore(game).skipped,[]);assert.equal(fs.existsSync(B),false);
 }finally{fs.rmSync(base,{recursive:true,force:true});}
});
test('a backup folder that cannot be read is not taken for an empty one',t=>{
 const {base,game,B,journal,lines}=half(),read=fs.readdirSync;
 t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
 fs.writeFileSync(journal,lines.join(''));
 t.mock.method(fs,'readdirSync',(dir,...a)=>{if(dir===path.join(B,'files'))throw Object.assign(Error('EPERM'),{code:'EPERM'});return read(dir,...a);});
 assert.throws(()=>jio.restore(game),/EPERM/);t.mock.restoreAll();
 assert.equal(fs.existsSync(B),true);assert.deepEqual(jio.restore(game).skipped,[]);
});
