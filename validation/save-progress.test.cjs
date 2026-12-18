process.env.MEGULIT_RELAY_BASE??='off';/* tests never reach the real relay */
// SPDX-License-Identifier: GPL-3.0-or-later
/* 2026-12-17 the 进度 tab's CG and endings (services/save-progress.cjs, services/progress-story.cjs): each engine's system save counted
   against the game's own gallery list, on small synthetic game folders; the saves are only read (bytes and times unchanged). */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),zlib=require('node:zlib');
const cg=require('../services/game-cg.cjs'),saves=require('../services/save-progress.cjs');
const tmp=()=>fs.mkdtempSync(path.join(os.tmpdir(),'megulit-progress-'));
const u32=n=>{const b=Buffer.alloc(4);b.writeUInt32LE(n>>>0);return b;};
const done=r=>r.cg.entries.filter(e=>e.done).length;
/* a save file's bytes and times, to show a reader left it as it was */
const snapshot=file=>{const s=fs.statSync(file);return [fs.readFileSync(file).toString('hex'),s.mtimeMs,s.size];};

/* literal-only Siglus LZSS, XORed with the engine's table (as services/game-cg.cjs reads it) */
function siglusPack(raw){const parts=[];for(let i=0;i<raw.length;i+=8)parts.push(Buffer.from([0xff]),raw.subarray(i,i+8));const body=Buffer.concat(parts);return Buffer.concat([u32(body.length+8),u32(raw.length),body]);}
const xorKey=b=>{const o=Buffer.from(b);for(let i=0;i<o.length;i++)o[i]^=cg.SIGLUS_KEY[i&255];return o;};
function siglusGame(){
 const dir=tmp();fs.mkdirSync(path.join(dir,'dat'));fs.mkdirSync(path.join(dir,'savedata'));
 const rec=(name,flag)=>{const r=Buffer.alloc(0x3c);r.write(name);r.writeInt32LE(flag,32);return r;};
 const head=Buffer.alloc(0x20);head.write('CGTABLE2');head.writeUInt32LE(4,16);
 fs.writeFileSync(path.join(dir,'dat','mode.cgm'),Buffer.concat([head,xorKey(siglusPack(Buffer.concat([rec('EV01A',0),rec('EV01B',1),rec('EV02A',5),rec('EV03A',6)])))]));
 siglusGlobal(dir);
 return dir;
}
/* savedata/global.sav with its CG flag table (flag n set: CG table value n is unlocked) */
function siglusGlobal(dir,cgFlags=[1,0,0,0,0,1,0,0]){
 const sec=(at,values)=>{const b=Buffer.concat(values.map(u32));return {b:Buffer.concat([u32(at+8+b.length),u32(values.length),b]),len:8+b.length};};
 const g=sec(8,[0,1,0,0,0,0,0,1,0,0]),c=sec(8+g.len,cgFlags);
 const packed=xorKey(siglusPack(Buffer.concat([Buffer.alloc(8),g.b,c.b,Buffer.alloc(16)])));
 fs.writeFileSync(path.join(dir,'savedata','global.sav'),Buffer.concat([u32(2),u32(0),u32(packed.length),packed]));
}
test('Siglus: the gallery of mode.cgm counted against the CG flag table of global.sav, which stays untouched',()=>{
 const dir=siglusGame(),save=path.join(dir,'savedata','global.sav'),before=snapshot(save);
 const r=saves.read(path.join(dir,'SiglusEngine.exe'));
 assert.equal(r.engine,'siglus');assert.equal(r.cg.total,4);assert.equal(done(r),2);
 assert.deepEqual(r.cg.entries.map(e=>e.done),[true,false,true,false],'gallery order kept: EV01A and EV02A unlocked');
 assert.deepEqual(snapshot(save),before);
});

/* SDC FORMAT 1.00, literal-only packing (HuneX global save) */
function sdcOf(raw,seed=0x300){const lz=[];for(let i=0;i<raw.length;i+=128){const c=raw.subarray(i,i+128);lz.push(Buffer.from([c.length-1]),c);}const plain=Buffer.concat(lz),enc=Buffer.alloc(plain.length);let s=seed,sum=0,x=0;
 for(let i=0;i<plain.length;i++){s=(Math.imul(s,0x15a4e35)+1)>>>0;enc[i]=(plain[i]+((s>>>16)&0xff))&0xff;sum=(sum+enc[i])&0xffff;x^=enc[i];}
 const head=Buffer.alloc(32);head.write('SDC FORMAT 1.00');head.writeUInt32LE(seed,16);head.writeUInt32LE(enc.length,20);head.writeUInt32LE(raw.length,24);head.writeUInt16LE(sum,28);head.writeUInt16LE(x,30);return Buffer.concat([head,enc]);}
test('HuneX: shown images in the .gdb that the exe gallery lists; images outside the gallery do not count',()=>{
 const dir=tmp();
 fs.writeFileSync(path.join(dir,'Witch.gdb'),sdcOf(Buffer.concat([Buffer.alloc(16),u32(3),Buffer.from('img0001.mzp\0img0002.mzp\0img0101.mzp\0')])));
 const gallery=Buffer.concat(['IMG0001.MZP',...Array.from({length:24},(_,i)=>'IMG'+String(100+i).padStart(4,'0')+'.MZP')].map(n=>{const b=Buffer.alloc(16);b.write(n);return b;}));
 fs.writeFileSync(path.join(dir,'Game.exe'),Buffer.concat([Buffer.from('MZ'),Buffer.alloc(30),gallery]));
 const r=saves.read(path.join(dir,'Game.exe'));
 assert.equal(r.engine,'hunex');assert.equal(r.cg.total,25);assert.equal(done(r),2,'img0001 and img0101; img0002 is no gallery CG');
});

/* plain XP3 with an uncompressed index */
function xp3(files){
 const MAGIC=Buffer.from([0x58,0x50,0x33,0x0d,0x0a,0x20,0x0a,0x1a,0x8b,0x67,0x01]);let at=19;const bodies=[],chunks=[];
 const chunk=(tag,body)=>{const h=Buffer.alloc(12);h.write(tag,0,'latin1');h.writeBigUInt64LE(BigInt(body.length),4);return Buffer.concat([h,body]);};
 for(const [name,data] of Object.entries(files)){const n=Buffer.from(name,'utf16le'),info=Buffer.alloc(22);info.writeBigUInt64LE(BigInt(data.length),4);info.writeBigUInt64LE(BigInt(data.length),12);info.writeUInt16LE(name.length,20);
  const segm=Buffer.alloc(28);segm.writeBigUInt64LE(BigInt(at),4);segm.writeBigUInt64LE(BigInt(data.length),12);segm.writeBigUInt64LE(BigInt(data.length),20);
  chunks.push(chunk('File',Buffer.concat([chunk('info',Buffer.concat([info,n])),chunk('segm',segm),chunk('adlr',Buffer.alloc(4))])));bodies.push(data);at+=data.length;}
 const index=Buffer.concat(chunks),flag=Buffer.alloc(9);flag.writeBigUInt64LE(BigInt(index.length),1);const head=Buffer.alloc(19);MAGIC.copy(head);head.writeBigUInt64LE(BigInt(at),11);
 return Buffer.concat([head,...bodies,flag,index]);}
const ksd=vars=>Buffer.concat([Buffer.from([0xff,0xfe]),Buffer.from('%['+Object.entries(vars).map(([k,v])=>`"${k}" => ${v}`).join(',')+']','utf16le')]);
test('KiriKiri: cg_ marks of datasu.ksd against the rows of cglist.csv (a row with any variant unlocked counts once)',()=>{
 const dir=tmp();fs.mkdirSync(path.join(dir,'savedata'));
 const csv='#thumb,name,images\r\nthum_ev101,a,ev101a,ev101b\r\nthum_ev102,b,ev102a\r\nthum_ev103,c,ev103a,ev103b\r\n';
 fs.writeFileSync(path.join(dir,'data.xp3'),xp3({'main/cglist.csv':Buffer.from(csv,'utf8')}));
 fs.writeFileSync(path.join(dir,'savedata','datasu.ksd'),ksd({cg_EV101B:1,cg_EV103A:1,cg_EV102A:0,clear_a:1}));
 const save=path.join(dir,'savedata','datasu.ksd'),before=snapshot(save),root=tmp();
 const r=saves.read(path.join(dir,'game.exe'),{root});
 assert.equal(r.engine,'kirikiri');assert.equal(r.cg.total,3);assert.deepEqual(r.cg.entries.map(e=>e.done),[true,false,true]);
 assert.deepEqual(snapshot(save),before);
 /* the gallery list is kept by the archive's identity: the second read does not open the archive */
 assert.equal(fs.readdirSync(path.join(root,'cache','progress-gallery')).length,1);
 assert.deepEqual(saves.read(path.join(dir,'game.exe'),{root}).cg.entries.map(e=>e.done),[true,false,true]);
});
test('KiriKiri without a gallery list: the unlocked CGs are counted, the total stays unknown (never 0)',()=>{
 const dir=tmp();fs.mkdirSync(path.join(dir,'savedata'));
 fs.writeFileSync(path.join(dir,'savedata','datasu.ksd'),ksd({cg_EV001:1,cg_EV002:1,cg_EV003:0}));
 const r=saves.read(path.join(dir,'game.exe'));
 assert.equal(r.cg.total,null);assert.deepEqual(r.cg.entries.map(e=>e.id).sort(),['ev001','ev002']);
});
test('a folder no engine reader knows gives no progress',()=>{assert.equal(saves.read(path.join(tmp(),'game.exe')),null);});

/* NScripter: the gallery is the image paths moved into variables the script tests with fchk, unlocked when NScrflog.dat lists them;
   endings are the *endinglist tests on global variables (numalias ≥ 200), read from gloval.sav */
test('NScripter: fchk gallery against NScrflog.dat, *endinglist variables against gloval.sav',()=>{
 const dir=tmp();
 fs.writeFileSync(path.join(dir,'0.txt'),['*define','numalias end_a,200','numalias end_b,201','game','*start','mov $10,"cg\\ev01.jpg"','fchk $10','mov $11,"cg\\ev02.jpg"','fchk $11','mov $12,"bg\\room.jpg"','end','*endinglist','if %end_a>0 print 1','if %end_b>0 print 1','return','*after','end',''].join('\r\n'),'latin1');
 const quoted=s=>Buffer.concat([Buffer.from([0x22]),Buffer.from(s,'latin1').map(c=>c^0x84),Buffer.from([0x22])]);
 fs.writeFileSync(path.join(dir,'NScrflog.dat'),Buffer.concat([Buffer.from('2\n'),quoted('CG\\EV02.JPG'),quoted('BG\\ROOM.JPG')]));
 const slot=n=>Buffer.concat([Buffer.from(Int32Array.of(n).buffer),Buffer.from([0])]);
 fs.writeFileSync(path.join(dir,'gloval.sav'),Buffer.concat([slot(0),slot(3)]));
 const r=saves.read(path.join(dir,'nscr.exe'));
 assert.equal(r.engine,'nscripter');
 assert.deepEqual(r.cg.entries,[{id:'cg/ev01.jpg',done:false},{id:'cg/ev02.jpg',done:true}],'only images the script tests are the gallery');
 assert.deepEqual(r.endings.entries.map(e=>[e.id,e.done]),[['end_a',false],['end_b',true]]);
});

/* CMVS system.dat "CSS1": rotate, key and literal-only LZSS reversed here; a CG is open when its bit (from 2048) is set */
test('CMVS: the CSS1 system save decodes to the global bits',()=>{
 const raw=Buffer.alloc(16);raw[1]=0x04;   /* bit 2048+10 */
 const lz=[];for(let i=0;i<raw.length;i+=8)lz.push(Buffer.from([0xff]),raw.subarray(i,i+8));const plain=Buffer.concat(lz);
 const key=Buffer.from('YUKO_KAWAI_PURPLE_SYSTEM_SAVE_CHECK','latin1'),shift=2,body=Buffer.alloc(plain.length);
 for(let i=0;i<plain.length;i++){const r=((plain[i]+64)&255)^(key[i%key.length]&255);body[i]=((r<<shift)|(r>>(8-shift)))&255;}
 const head=Buffer.alloc(360);head.write('CSS1');head.writeUInt32LE(104,4);head.writeUInt16LE(1,76);head.writeUInt32LE(raw.length,92);head.writeUInt32LE(body.length,96);head.writeUInt32LE(360+body.length,100);
 let sum=0;for(const b of body)sum=(sum+b)&0xffff;const tail=Buffer.alloc(2);tail.writeUInt16LE(sum);
 const out=saves._internal.cmvsSystem(Buffer.concat([head,body,tail]));
 assert.deepEqual(out,raw);
});

/* BGI.gdb after its SDC layer: GDB 3.00 keeps the shown images as a counted name list after 0x100400 and the global flags at 0xC0;
   the older layout keeps them in 32-byte slots from 0x40400 and has no flags we know */
test('BGI: shown images and ending flags of a GDB 3.00 save; the older layout gives images only',()=>{
 const raw=Buffer.alloc(0x100500);raw.write('BURIKO GDB 3.00');raw[0xc0+(0xd3>>3)]|=1<<(0xd3&7);
 raw.writeUInt32LE(2,0x100410);raw.write('ev01a\0ev02b\0',0x100414,'latin1');
 const s=saves._internal.bgiSave(raw);
 assert.deepEqual([...s.seen],['ev01a','ev02b']);assert.equal(s.flag(0xd3),true);assert.equal(s.flag(0xd2),false);
 const old=Buffer.alloc(0x40460);old.write('EV09',0x40400+8,'latin1');old.write('mon01',0x40420+8,'latin1');
 const o=saves._internal.bgiSave(old);assert.deepEqual([...o.seen],['ev09','mon01']);assert.equal(o.flag,null);
});

/* 2026-12-17 the game's own read marks for reading progress (save-progress readFlags) */
/* read.sav in a savedata folder: u32 version, 0, payload size, scene count; payload as global.sav: per scene u32 name length, UTF-16
   name, u32 count, a byte per read point */
function siglusReadSav(dir,folder,scenes,{count=scenes.length,at=Date.now()}={}){
 const payload=Buffer.concat(scenes.flatMap(([name,marks])=>[u32(name.length),Buffer.from(name,'utf16le'),u32(marks.length),Buffer.from(marks)]));
 const packed=xorKey(siglusPack(payload)),file=path.join(dir,folder,'read.sav');fs.mkdirSync(path.dirname(file),{recursive:true});
 fs.writeFileSync(file,Buffer.concat([u32(1),u32(0),u32(packed.length),u32(count),packed]));const t=new Date(at);fs.utimesSync(file,t,t);return file;}
test('Siglus read.sav: read points of every scene from the newest language folder; a payload that does not fit gives nothing',()=>{
 const dir=tmp(),exe=path.join(dir,'SiglusEngine.exe');fs.writeFileSync(exe,'');
 siglusReadSav(dir,'savedata',[['_menu',[1,1]],['seen0001',[1,0,0,0]]],{at:Date.now()-86400000});
 const newer=siglusReadSav(dir,'savedata_zh',[['_menu',[1,0]],['seen0001',[1,1,1,0]],['seen0002',[0,0,0]]]);const before=snapshot(newer);
 assert.deepEqual(saves.readFlags(exe),{engine:'siglus',read:4,total:9});
 assert.deepEqual(snapshot(newer),before,'the save stays as it was');
 siglusReadSav(dir,'savedata_zh',[['seen0001',[1,1]]],{count:5});
 assert.equal(saves.readFlags(exe),null,'the scene count must match');
});
/* a BGI compiled script: push-string (3, offset from the code start) instructions, then the strings */
function bgiScript(strings){const code=[];strings.forEach(()=>code.push(3,0,0x7f));const codeLen=code.length*4,heads=[];let at=codeLen;const blobs=strings.map(t=>{const b=Buffer.concat([Buffer.from(t,'utf8'),Buffer.alloc(1)]);heads.push(at);at+=b.length;return b;});
 strings.forEach((_,i)=>{code[i*3+1]=heads[i];});const head=Buffer.alloc(32);head.write('BurikoCompiledScriptVer1.00');head.writeUInt32LE(4,28);
 return Buffer.concat([head,Buffer.concat(code.map(u32)),...blobs]);}
function bgiArc(file,entries){const head=Buffer.alloc(16);head.write('PackFile    ');head.writeUInt32LE(entries.length,12);let off=0;
 const index=entries.map(([name,data])=>{const e=Buffer.alloc(32);e.write(name,0,'latin1');e.writeUInt32LE(off,16);e.writeUInt32LE(data.length,20);off+=data.length;return e;});
 fs.writeFileSync(file,Buffer.concat([head,...index,...entries.map(e=>e[1])]));}
test('BGI GDB 3.00 run marks: a text line is read when the code of its push has run; a script never run is unread',()=>{
 const dir=tmp(),exe=path.join(dir,'BGI.exe');fs.writeFileSync(exe,'');
 /* scene01: text pushes at code 0 and 12, a file name at 24 (not text); scene02: one text line */
 bgiArc(path.join(dir,'data01000.arc'),[['scene01',bgiScript(['こんにちは','さようなら','bgm01'])],['scene02',bgiScript(['まだ'])]]);
 const record=(name,size,bits)=>{const b=Buffer.alloc(Math.ceil(size/8));for(const i of bits)b[i>>3]|=1<<(i&7);return Buffer.concat([Buffer.from(name+'\0','latin1'),u32(size),b]);};
 const raw=Buffer.alloc(0x100500);raw.write('BURIKO GDB 3.00');raw.writeUInt32LE(1,0x100410);raw.write('ev01a\0',0x100414,'latin1');
 fs.writeFileSync(path.join(dir,'BGI.gdb'),sdcOf(Buffer.concat([raw,record('Main',40,[0,1,2]),record('scene01',36,[0,1,2,3,4,5,6,7,8,9,10,11])])));
 assert.deepEqual(saves.readFlags(exe,{root:tmp()}),{engine:'bgi',read:1,total:3});
 const old=Buffer.alloc(0x40460);old.write('EV09',0x40400+8,'latin1');fs.writeFileSync(path.join(dir,'BGI.gdb'),sdcOf(old));
 assert.equal(saves.readFlags(exe,{root:tmp()}),null,'the older layout has no run marks we know');
});

/* #2522 review (Codex P2): a patch that puts a loose replacement script beside the game changes where its text pushes are; the run
   marks follow the script the game runs, so the lines are counted from that one, not the archive's own */
test('BGI run marks: a loose replacement script from a patch is the one counted',()=>{
 const dir=tmp(),exe=path.join(dir,'BGI.exe');fs.writeFileSync(exe,'');
 const packed=bgiScript(['ああ','いい']),patch=bgiScript(['se01','あア','いイ']),size=b=>b.length-32;   /* the size a record keeps: the script after its head */
 bgiArc(path.join(dir,'data01000.arc'),[['scene01',packed]]);   /* archive: text at 0 and 12 */
 fs.writeFileSync(path.join(dir,'scene01'),patch);             /* the patch's: a sound name at 0, text at 12 and 24 */
 const record=(name,size,bits)=>{const b=Buffer.alloc(Math.ceil(size/8));for(const i of bits)b[i>>3]|=1<<(i&7);return Buffer.concat([Buffer.from(name+'\0','latin1'),u32(size),b]);};
 const raw=Buffer.alloc(0x100500);raw.write('BURIKO GDB 3.00');
 fs.writeFileSync(path.join(dir,'BGI.gdb'),sdcOf(Buffer.concat([raw,record('scene01',size(patch),[24,25,26,27,28,29,30,31,32,33,34,35])])));   /* only the patch's last line ran */
 assert.deepEqual(saves.readFlags(exe,{root:tmp()}),{engine:'bgi',read:1,total:2});
 /* a scene read before the patch came: its record has the archive copy's code size, so its marks count against that copy */
 fs.writeFileSync(path.join(dir,'BGI.gdb'),sdcOf(Buffer.concat([raw,record('scene01',size(packed),[0,1,2,3,4,5,6,7,8,9,10,11])])));
 assert.deepEqual(saves.readFlags(exe,{root:tmp()}),{engine:'bgi',read:1,total:2},'the record has the archive copy\'s size: that copy ran');
});

/* Artemis saveg.dat "BOWG": u32 version, u32 size, zlib of the script heads and the key/value pairs */
test('Artemis: saveg.dat key/value pairs (g.bg_check, g.S_SpFlag) read back',()=>{
 const str=s=>{const b=Buffer.from(s,'utf8');return Buffer.concat([u32(b.length),b]);};
 const pairs=[['g.bg_check.size','1'],['g.bg_check.1.name','ev_a01'],['g.bg_check.1.data','1'],['g.S_SpFlag.size','1'],['g.S_SpFlag.1.name','alto_end'],['g.S_SpFlag.1.num','1']];
 const body=Buffer.concat([u32(1),str('system/first.ast'),Buffer.alloc(16),u32(pairs.length),...pairs.flatMap(([k,v])=>[str(k),str(v)])]);
 const z=zlib.deflateSync(body),file=Buffer.concat([Buffer.from('BOWG'),u32(1002),u32(z.length),z]);
 const kv=saves._internal.artemisKv(file);
 assert.equal(kv.get('g.bg_check.1.name'),'ev_a01');assert.equal(kv.get('g.S_SpFlag.1.num'),'1');
 assert.equal(saves._internal.artemisKv(Buffer.from('NOPE')),null);
});

/* progress-story merge: the save decides, the read lines add, unknown never shows as 0 */
const story=require('../services/progress-story.cjs');
test('endings merge: a story.json whose endings are all unknown is not shown as 0/N; the save then counts',()=>{
 const unknown={complete:true,entries:[{id:'a',label:{ja:'A'},state:'unknown'},{id:'b',label:{ja:'B'},state:'unknown'}]};
 const r=story.merge({saveEndings:{total:3,entries:[{id:'x',name:{ja:'X'},done:true},{id:'y',name:{ja:'Y'},done:false},{id:'z',name:{ja:'Z'},done:false}]}},unknown);
 assert.equal(r.endings.done,1);assert.equal(r.endings.total,3);
 assert.equal(story.merge({},unknown).endings,null,'no save, no lines: nothing to show');
});
test('endings merge: an ending only the read lines know about is counted and says so; unread ones stay hidden',()=>{
 const r=story.merge({saveEndings:{total:2,entries:[{id:'x',name:{ja:'X'},done:false},{id:'y',name:{ja:'Y'},done:false}]},readEndings:{total:2,entries:[{id:'x',label:{ja:'X'},done:true},{id:'y',label:{ja:'Y'},done:false}]}});
 assert.equal(r.endings.done,1);assert.equal(r.endings.total,2);
 const [x,y]=r.endings.items;assert.equal(x.basis,'read');assert.equal(x.done,true);assert.equal(y.hidden,true);assert.deepEqual(y.label,{ja:'Y'},'its name stays, folded by the page');
});
test('endings merge: a story.json not declared complete yields to the game\'s own ending list with a total',()=>{
 const partial={complete:false,entries:[{id:'s1',label:{ja:'S1'},state:'locked'}]};
 const r=story.merge({saveEndings:{total:2,entries:[{id:'a',name:{ja:'A'},done:true},{id:'b',name:{ja:'B'},done:false}]}},partial);
 assert.equal(r.endings.total,2);assert.equal(r.endings.done,1);
 assert.equal(story.merge({},partial).endings.total,null,'alone, it still counts with an unknown total');
});
test('endings merge: an ending the game names only in a picture goes by its place in the list',()=>{
 const r=story.merge({saveEndings:{total:3,entries:[{id:'ending1',name:null,done:false},{id:'ending2',name:null,done:true},{id:'ending3',name:null,done:false}]}});
 assert.deepEqual(r.endings.items.filter(i=>i.done).map(i=>i.label),[{zh:'结局 2',en:'Ending 2',ja:'エンディング 2'}]);
});
test('endings merge: without a total only the endings reached are listed',()=>{
 const r=story.merge({readEndings:{total:null,entries:[{id:'x',label:{ja:'X'},done:true},{id:'y',label:{ja:'Y'},done:false}]}});
 assert.equal(r.endings.total,null);assert.deepEqual(r.endings.items.map(i=>i.id),['x']);
});

/* CatSystem2: an unencrypted KIF of config.int (startup.xml naming the save folder, cglist.dat) and fes.int (omake_ending.fes); the save
   folder sits under %APPDATA%, pointed at a temporary folder here */
function kifOf(files){const n=files.length,dir=Buffer.alloc(n*0x48),parts=[];let at=8+dir.length;
 files.forEach(([name,data],i)=>{dir.write(name,i*0x48,'latin1');dir.writeUInt32LE(at,i*0x48+0x40);dir.writeUInt32LE(data.length,i*0x48+0x44);parts.push(data);at+=data.length;});
 return Buffer.concat([Buffer.from('KIF\0','latin1'),u32(n),dir,...parts]);}
const fixed=(s,n)=>{const b=Buffer.alloc(n);b.write(s,'latin1');return b;};
test('CatSystem2: cglist.dat entries against the registered images of savegen.dat, endings from the #SET_CLEARDATA bits',()=>{
 const dir=tmp(),appdata=tmp(),before=process.env.APPDATA;
 const xml=Buffer.from('<document><FOLDER><save>%USERPROFILE%\\%brand%\\%title%</save></FOLDER><APP><title>GAME</title><brand>BRAND</brand></APP></document>','latin1');
 const entry=(thumb,images)=>Buffer.concat([u32(0),fixed(thumb,64),u32(images.length),...images.map(i=>fixed(i,64))]);
 const cglist=Buffer.concat([u32(0),u32(0),u32(3),entry('thumb01',['ev01a','ev01b']),entry('thumb02',['ev02a']),entry('thumb03',['ev03a'])]);
 fs.writeFileSync(path.join(dir,'config.int'),kifOf([['startup.xml',xml],['cglist.dat',cglist]]));
 const fes=Buffer.from('ENDINGMAX 3\n#SET_CLEARDATA\nif(($600&(1<<0))!=0) a\nif(($600&(1<<1))!=0) b\nif(($601&1)!=0) c\n#END\n','latin1');
 fs.writeFileSync(path.join(dir,'fes.int'),kifOf([['omake_ending.fes',Buffer.concat([Buffer.alloc(16),zlib.deflateSync(fes)])]]));
 const flags=Buffer.alloc(2048);flags.writeInt32LE(2,(600-512)*4);   /* $600 bit 1: the second ending */
 const image=name=>Buffer.concat([u32(0),fixed(name,64),Buffer.alloc(8)]);
 const images=Buffer.concat([image('EV01B'),image('ev03a')]);
 const raw=Buffer.concat([u32(0),u32(0),flags,u32(0),u32(0),u32(0),u32(images.length),images]);
 const folder=path.join(appdata,'BRAND','GAME');fs.mkdirSync(folder,{recursive:true});
 const save=path.join(folder,'savegen.dat');fs.writeFileSync(save,Buffer.concat([Buffer.from('CSS\0','latin1'),u32(0),u32(raw.length),u32(0),zlib.deflateSync(raw)]));
 const snap=snapshot(save);
 try{process.env.APPDATA=appdata;const r=saves.read(path.join(dir,'cs2.exe'));
  assert.equal(r.engine,'catsystem2');
  assert.deepEqual(r.cg.entries.map(e=>e.done),[true,false,true],'an entry opens with any of its images');
  assert.deepEqual(r.endings.entries.map(e=>e.done),[false,true,false]);assert.equal(r.endings.total,3);
 }finally{if(before===undefined)delete process.env.APPDATA;else process.env.APPDATA=before;}
 assert.deepEqual(snapshot(save),snap);
});

/* Ren'Py: the script's end_* labels (a compiled .rpyc) against _seen_ever of game/saves/persistent, by name or FNV-1a 64 (8.x) */
const pkStr=s=>{const b=Buffer.from(s,'utf8');return Buffer.concat([Buffer.from([0x58]),u32(b.length),b]);};
const pkObj=(cls,pairs)=>Buffer.concat([Buffer.from('c'+cls.replace(/\.(\w+)$/,'\n$1\n'),'latin1'),Buffer.from([0x29,0x81,0x7d]),...pairs.flatMap(([k,v])=>[pkStr(k),v,Buffer.from([0x73])]),Buffer.from([0x62])]);
const pkLong=n=>{const bytes=[];let v=BigInt(n);while(v>0n){bytes.push(Number(v&255n));v>>=8n;}if(bytes[bytes.length-1]&0x80)bytes.push(0);return Buffer.from([0x8a,bytes.length,...bytes]);};
const fnv64=s=>{let h=0xcbf29ce484222325n;for(const c of Buffer.from(s,'utf8')){h^=BigInt(c);h=(h*0x100000001b3n)&((1n<<64n)-1n);}return h;};
test('Ren\'Py: end_* labels reached per the persistent file, by label name or by its FNV-1a 64 hash',()=>{
 const dir=tmp(),game=path.join(dir,'game');fs.mkdirSync(path.join(game,'saves'),{recursive:true});
 const label=name=>pkObj('renpy.ast.Label',[['name',pkStr(name)]]);
 const script=Buffer.concat([Buffer.from([0x80,2,0x7d,0x5d,0x28]),label('start'),label('end_good'),label('end_bad'),label('true_ending'),Buffer.from([0x65,0x86,0x2e])]);
 fs.writeFileSync(path.join(game,'script.rpyc'),zlib.deflateSync(script));
 const seen=Buffer.concat([Buffer.from([0x7d,0x28]),pkStr('end_good'),Buffer.from([0x88]),pkLong(fnv64('true_ending')),Buffer.from([0x88,0x75])]);
 const persistent=Buffer.concat([Buffer.from([0x80,2]),pkObj('renpy.persistent.Persistent',[['_seen_ever',seen]]),Buffer.from([0x2e])]);
 const file=path.join(game,'saves','persistent');fs.writeFileSync(file,zlib.deflateSync(persistent));const snap=snapshot(file);
 const r=saves.read(path.join(dir,'game.exe'));
 assert.equal(r.engine,'renpy');assert.equal(r.cg,null,'Ren\'Py has no standard gallery: no CG total claimed');
 assert.deepEqual(r.endings.entries.map(e=>[e.id,e.done]),[['end_good',true],['end_bad',false],['true_ending',true]]);
 assert.deepEqual(snapshot(file),snap);
});

/* the endings read in MeguLit: an ending's closing lines against the lines MeguLit recorded for this executable (game-read-lines.json) */
test('script inference: an ending counts as read when one of its closing lines was shown; no recorded lines gives no answer',()=>{
 const root=tmp(),dir=tmp(),exe=path.join(dir,'game.exe');fs.writeFileSync(exe,'exe');
 const {lineHash}=require('../services/read-progress.cjs'),scriptEndings=require('../services/script-endings.cjs');
 const tables=saves.endingTables;
 saves.endingTables=()=>[{id:'clear_a',name:'A エピローグ',closing:[lineHash('おしまい。'),lineHash('ありがとう')]},{id:'clear_b',name:'B エピローグ',closing:[lineHash('さよなら')]}];
 try{
  assert.equal(scriptEndings.read(root,{executable:exe}),null,'nothing recorded yet: no answer, never 0');
  const key=require('node:crypto').createHash('sha256').update('exe').digest('hex');
  fs.mkdirSync(path.join(root,'data','config'),{recursive:true});
  fs.writeFileSync(path.join(root,'data','config','game-read-lines.json'),JSON.stringify({version:1,entries:{[key]:[lineHash('ありがとう'),lineHash('ほかの行')]}}));
  const r=scriptEndings.read(root,{executable:exe});
  assert.equal(r.total,2);assert.deepEqual(r.entries.map(e=>[e.id,e.done]),[['clear_a',true],['clear_b',false]]);
  const merged=story.merge({readEndings:r});assert.equal(merged.endings.items[0].basis,'read');
 }finally{saves.endingTables=tables;}
});

/* #2519 review: the library's kept counts follow the save (a new unlock shows on the card without opening the game page) */
/* the library card asks the disk nothing on the request; the saves are checked after it, at most every so often per game (shortened
   here), and the card then shows the new count */
test('library progress: the kept counts are read again once the save changes, checked after the request',async t=>{
 const dir=siglusGame(),root=tmp(),game={id:'g-siglus',title:'fixture',executable:path.join(dir,'SiglusEngine.exe'),original:null};
 const cgSource=story.SOURCES.find(s=>s.id==='game-cg');
 assert.equal((await cgSource.track(root,game,'zh')).done,2);
 assert.deepEqual(cgSource.summary(root,game),{done:2,total:3},'by scene: EV01A/B are one');
 let calls=0;for(const name of ['statSync','existsSync','readFileSync']){const real=fs[name];t.mock.method(fs,name,function(...a){calls++;return real.apply(this,a);});}
 cgSource.summary(root,game);cgSource.summary(root,game);assert.equal(calls,0,'the request itself reads nothing');t.mock.restoreAll();
 const save=path.join(dir,'savedata','global.sav');siglusGlobal(dir,[1,0,0,0,0,1,1,0]);   /* EV03A unlocked too */
 const later=new Date(Date.now()+60000);fs.utimesSync(save,later,later);
 story._internal.checkEvery(0);
 try{let now=null;for(let i=0;i<100&&now?.done!==3;i++){now=cgSource.summary(root,game);if(now?.done!==3)await new Promise(r=>setTimeout(r,100));}
  assert.deepEqual(now,{done:3,total:3},'the card shows the new unlock');}finally{story._internal.checkEvery(10*6e4);}
});

/* #2519 review: an ending not reached keeps its name in the data; the page folds it until the reader asks */
test('endings: the names of endings not reached are kept for the reveal, and stay hidden until then',async()=>{
 const r=story.merge({saveEndings:{total:2,entries:[{id:'a',name:{ja:'雪の日'},done:true},{id:'b',name:{ja:'真実'},done:false}]}});
 assert.deepEqual(r.endings.items[1],{id:'b',label:{ja:'真実'},done:false,hidden:true,basis:'save'});
 const {progressItemsHTML}=await import('../web/detail-progress.js');
 const esc=s=>String(s).replace(/[&<>"]/g,c=>'&#'+c.charCodeAt(0)+';');
 const track={kind:'endings',items:r.endings.items.map(({label,basis,...item})=>({...item,name:label.ja}))};
 assert.ok(!progressItemsHTML(track,{esc,locale:'zh'}).includes('真実'),'folded: no spoiler');
 assert.match(progressItemsHTML(track,{esc,locale:'zh',reveal:true}),/<b>真実<\/b>/,'Show lists its name');
});

/* #2519 review: a Ren'Py release whose compiled scripts sit in a sub-folder: changing them refreshes the kept ending list */
test('Ren\'Py: scripts in a sub-folder of game/ are part of the ending list\'s cache identity',()=>{
 const dir=tmp(),root=tmp(),game=path.join(dir,'game');fs.mkdirSync(path.join(game,'saves'),{recursive:true});fs.mkdirSync(path.join(game,'scripts'));
 const label=name=>pkObj('renpy.ast.Label',[['name',pkStr(name)]]);
 const script=names=>zlib.deflateSync(Buffer.concat([Buffer.from([0x80,2,0x7d,0x5d,0x28]),...names.map(label),Buffer.from([0x65,0x86,0x2e])]));
 const file=path.join(game,'scripts','script.rpyc');fs.writeFileSync(file,script(['start','end_good']));
 const seen=Buffer.concat([Buffer.from([0x7d,0x28]),pkStr('end_good'),Buffer.from([0x88,0x75])]);
 fs.writeFileSync(path.join(game,'saves','persistent'),zlib.deflateSync(Buffer.concat([Buffer.from([0x80,2]),pkObj('renpy.persistent.Persistent',[['_seen_ever',seen]]),Buffer.from([0x2e])])));
 assert.equal(saves.read(path.join(dir,'game.exe'),{root}).endings.total,1);
 fs.writeFileSync(file,script(['start','end_good','end_bad','end_true']));const later=new Date(Date.now()+60000);fs.utimesSync(file,later,later);
 assert.deepEqual(saves.read(path.join(dir,'game.exe'),{root}).endings.entries.map(e=>e.id),['end_good','end_bad','end_true']);
});

/* the CG grid's thumbnails come from the 回想 page's pipeline (card-wall memoriesThumb / memoriesQueue): only the keys the last reading found
   unlocked are served, a picture without a content rating is tagged #r18 (veiled while the NSFW switch is off), missing ones are queued */
test('CG thumbnails: only unlocked keys, 回想\'s adult rule, missing pictures queued to its thumbnailer',async()=>{
 const root=tmp(),dir=tmp(),game={id:'g-thumbs',title:'fixture',executable:path.join(dir,'game.exe'),original:null};fs.writeFileSync(game.executable,'');
 const file=story._internal.cacheFile(root,game);fs.mkdirSync(path.dirname(file),{recursive:true});
 fs.writeFileSync(file,JSON.stringify({cg:{done:2,total:3},endings:null,saves:[],stamp:'',icons:['save:ev01a','save:ev02a']}));
 const cards=require('../services/card-wall.cjs'),{memoriesThumb,memoriesQueue}=cards,queued=[];
 cards.memoriesThumb=(r,exe,name)=>name==='ev01a'?{src:'data:image/jpeg;base64,AAAA',w:480,h:270}:null;
 cards.memoriesQueue=(r,exe,names)=>{queued.push(...names);return {pending:names.length};};
 try{
  const r=await story._internal.icons(root,game,['save:ev01a','save:ev02a','save:ev03a']);
  assert.deepEqual(r,{icons:{'save:ev01a':'data:image/jpeg;base64,AAAA#r18'},pending:1});
  assert.deepEqual(queued,['ev02a'],'the locked ev03a is neither served nor drawn');
 }finally{cards.memoriesThumb=memoriesThumb;cards.memoriesQueue=memoriesQueue;}
});
/* 2026-12-17 a picture with no rating of its own takes the game's VNDB age rating (services/story-content-rating.cjs, shared with 回想):
   every release under 18 → shown plainly; any 18+ release, or no verdict → tagged #r18 */
test('CG thumbnails: an all-ages game is not veiled; an 18+ or unknown game is',async()=>{
 const root=tmp(),dir=tmp();fs.mkdirSync(path.join(root,'data','config'),{recursive:true});const now=Date.now();
 fs.writeFileSync(path.join(root,'data','config','cover-ratings.json'),JSON.stringify({vn:{v4:{sexual:0,violence:0,at:now,dv:2,age:'all-ages'},v5:{sexual:0,violence:0,at:now,dv:2,age:'adult'},v6:{sexual:0,violence:0,at:now,dv:2,age:'unknown'}}}));
 const cards=require('../services/card-wall.cjs'),{memoriesThumb,memoriesQueue}=cards;
 cards.memoriesThumb=()=>({src:'data:image/jpeg;base64,AAAA',w:480,h:270});cards.memoriesQueue=()=>({pending:0});
 const of=async vndb=>{const game={id:'g-age-'+vndb,title:'fixture',executable:path.join(dir,'game.exe'),original:JSON.stringify({library:{vndbId:vndb}})};fs.writeFileSync(game.executable,'');
  const file=story._internal.cacheFile(root,game);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,JSON.stringify({cg:{done:1,total:1},endings:null,saves:[],stamp:'',icons:['save:ev01a']}));
  return (await story._internal.icons(root,game,['save:ev01a'])).icons['save:ev01a'];};
 try{
  assert.equal(await of('v4'),'data:image/jpeg;base64,AAAA','all-ages: plain');
  assert.equal(await of('v5'),'data:image/jpeg;base64,AAAA#r18','an 18+ release: veiled');
  assert.equal(await of('v6'),'data:image/jpeg;base64,AAAA#r18','no verdict: veiled');
 }finally{cards.memoriesThumb=memoriesThumb;cards.memoriesQueue=memoriesQueue;}
});
/* 2026-12-17 variants of one scene share a cell: neighbours named alike but for a trailing letter (the card wall's rule); a gallery slot
   that already holds several pictures is a scene by itself; counts stay per gallery slot */
test('CG scenes: neighbouring variants group, a multi-picture slot stands alone, counts unchanged',()=>{
 const entries=[{id:'EV01A'},{id:'EV01B'},{id:'EV02A'},{id:'ev03a'},{id:'ev03b'},{id:'ev03c'},{id:'slot1',images:['ev04a','ev04b']},{id:'ev01c'}];
 const items=story._internal.scenes(entries.map((e,i)=>({id:e.id,name:'CG '+(i+1)})),entries);
 assert.deepEqual(items.map(i=>i.group||''),['s0','s0','','s3','s3','s3','',''],'EV01A/B and ev03a–c are scenes; ev01c is not next to EV01B');
});
/* the owner, 2026-12-17: CG is counted by scene. A gallery listing picture by picture (Siglus, as CLANNAD) counts its scenes; a gallery
   whose rows are scenes already (KiriKiri cglist) counts as before. The same numbers feed the card, the row and the bar. */
test('CG count by scene: one picture per slot counts scenes; a cglist of scenes counts as before',async()=>{
 const root=tmp(),dir=siglusGame();siglusGlobal(dir,[1,1,0,0,0,1,0,0]);   /* EV01A, EV01B (one scene) and EV02A */
 const siglus=story._internal.files(root,{id:'g-scenes',title:'fixture',executable:path.join(dir,'SiglusEngine.exe'),original:null}).cg;
 assert.deepEqual({done:siglus.done,total:siglus.total},{done:2,total:3},'EV01A/B, EV02A, EV03A: three scenes, two with something unlocked');
 assert.equal(siglus.items.length,4,'every picture still has its cell entry, for ×N');
 const kk=tmp();fs.mkdirSync(path.join(kk,'savedata'));
 fs.writeFileSync(path.join(kk,'data.xp3'),xp3({'main/cglist.csv':Buffer.from('#thumb,name,images\r\nthum_ev101,a,ev101a,ev101b\r\nthum_ev101b,b,ev101c\r\nthum_ev103,c,ev103a\r\n','utf8')}));
 fs.writeFileSync(path.join(kk,'savedata','datasu.ksd'),ksd({cg_EV101B:1,cg_EV101C:1}));
 const kirikiri=story._internal.files(root,{id:'g-cglist',title:'fixture',executable:path.join(kk,'game.exe'),original:null}).cg;
 assert.deepEqual({done:kirikiri.done,total:kirikiri.total},{done:2,total:3},'cglist rows are scenes already: thum_ev101 and thum_ev101b stay two');
 assert.ok(kirikiri.items.every(item=>!item.group));
});
test('CG grid: a scene is one cell with its first unlocked picture and ×N; the variants open after it',async()=>{
 const {progressItemsHTML}=await import('../web/detail-progress.js');const esc=s=>String(s).replace(/[&<>"]/g,c=>'&#'+c.charCodeAt(0)+';');
 const items=[{id:'a',name:'CG 1',done:true,icon:'save:a',group:'s0'},{id:'b',name:'CG 2',done:true,icon:'save:b',group:'s0'},{id:'c',name:'CG 3',done:true,icon:'save:c',group:'s0'},
  {id:'d',name:'CG 4',done:false,hidden:true,group:'s3'},{id:'e',name:'CG 5',done:true,icon:'save:e',group:'s3'},
  {id:'f',name:'CG 6',done:false,hidden:true,group:'s5'},{id:'g',name:'CG 7',done:false,hidden:true,group:'s5'},{id:'h',name:'CG 8',done:true,icon:'save:h'}];
 const html=progressItemsHTML({kind:'cg',items},{esc,locale:'zh'});
 const shown=html.replace(/<li[^>]* hidden[ >].*?<\/li>/g,'');
 assert.equal((shown.match(/<li /g)||[]).length,4,'three scenes and one single picture');
 assert.match(shown,/data-gp-scene="s0"[^>]*>.*data-icon="save:a".*<span class="gp-cg-count">×3<\/span>/,'all unlocked: the first picture, ×3');
 assert.match(shown,/title="CG 1–3"/);
 assert.match(shown,/data-gp-scene="s3"[^>]*>.*data-icon="save:e".*<span class="gp-cg-count">1\/2<\/span>/,'partly unlocked: the unlocked picture, 1/2');
 assert.equal((shown.match(/is-locked/g)||[]).length,1,'a scene with nothing unlocked is one card back');
 assert.equal((html.match(/data-gp-of="s0" hidden/g)||[]).length,2,'the other two variants wait folded');
 assert.match(html,/is-locked" data-gp-of="s3" hidden/,'a locked variant opens as a card back');
 assert.match(html,/aria-label="CG 1–3 · 差分 3 张"/);
 for(const locale of ['en','ja'])assert.ok(!progressItemsHTML({kind:'cg',items},{esc,locale}).includes('差分 3 张'));
});
test('CG grid: a locked CG is a card back that tells nothing; the grid follows the NSFW switch like 回想',async()=>{
 const {progressItemsHTML}=await import('../web/detail-progress.js');const esc=s=>String(s).replace(/[&<>"]/g,c=>'&#'+c.charCodeAt(0)+';');
 const html=progressItemsHTML({kind:'cg',items:[{id:'a',name:'CG 1',done:true,icon:'save:a'},{id:'b',name:'CG 2',done:false,hidden:true}]},{esc,locale:'zh'});
 assert.match(html,/^<ol class="gp-cg" data-story-nsfw>/);
 assert.equal((html.match(/gp-cg-tile/g)||[]).length,2,'gallery order, one cell per slot');
 assert.ok(!html.includes('CG 2'),'a locked cell shows no name');assert.match(html,/is-locked" aria-label="未解锁"><span class="gp-cg-back">/);
});

/* Codex #2521: the thumbnailer's batch (card-wall memoriesQueue, shared with 回想) was cut to 24 before the pictures that failed before were
   set aside, so a gallery whose first 24 pictures cannot be decoded never had the later ones made: pending 0, the page stopped asking */
test('CG thumbnails: pictures that failed before do not hold back the ones after them',t=>{
 const root=tmp(),exe=path.join(tmp(),'game.exe'),cards=require('../services/card-wall.cjs'),crypto=require('node:crypto');t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const items=Array.from({length:30},(_,i)=>({file:path.join(root,'pictures','ev'+String(i).padStart(2,'0')+'.png')}));
 const key=crypto.createHash('sha1').update(path.resolve(exe).toLowerCase()).digest('hex').slice(0,16),dir=path.join(root,'data','cards');fs.mkdirSync(dir,{recursive:true});
 fs.writeFileSync(path.join(dir,'warm-'+key+'-failed.json'),JSON.stringify(items.slice(0,25).map(it=>'file:'+it.file)));
 /* a thumbnailer already at work: nothing is started, the answer still counts what is waiting */
 fs.writeFileSync(path.join(dir,'warm-'+key+'.json'),JSON.stringify({pid:process.pid,at:Date.now(),done:0,total:1}));
 assert.deepEqual(cards.memoriesQueue(root,exe,items),{pending:5,failed:25,paused:false});
});

/* Codex #2521: KiriKiri CGs that story.json composes from PIMG layers are listed only once its recipes are installed (game-cg setRecipes).
   The story data installs them on the main thread when its identity check passes; the progress reading runs in a new worker, which had
   none, so those unlocked CGs got no thumbnail. The worker's job is now sent after the story data, with its recipes, and installs them first. */
test('CG thumbnails: the progress worker gets the story data\'s PIMG recipes and installs them before looking for pictures',async t=>{
 const Module=require('node:module'),recipes=[{variant:'ev1ab'}];
 const load=overrides=>{const file=path.join(__dirname,'..','services','progress-story.cjs'),m=new Module(file,module);m.filename=file;m.paths=Module._nodeModulePaths(path.dirname(file));const normal=m.require.bind(m);m.require=id=>Object.hasOwn(overrides,id)?overrides[id]:normal(id);m._compile(fs.readFileSync(file,'utf8'),file);return m.exports;};
 const root=tmp(),dir=tmp(),game={id:'g-pimg',title:'fixture',executable:path.join(dir,'game.exe'),original:null};fs.writeFileSync(game.executable,'');
 t.after(()=>{fs.rmSync(root,{recursive:true,force:true});fs.rmSync(dir,{recursive:true,force:true});});
 /* the main thread: the story data is still being checked at first; the worker starts once it is ready, with the recipes it installed */
 let asked=0,installed=[];const started=[];
 class FakeWorker extends require('node:events'){postMessage(job){started.push({data:job,installed:[...installed]});queueMicrotask(()=>this.emit('message',null));}terminate(){}}
 const main=load({'node:worker_threads':{Worker:FakeWorker,isMainThread:true,parentPort:null,workerData:null},
  './story-data.cjs':{find:()=>{if(++asked<3)return {status:'preparing'};installed=recipes;return {status:'ready',data:{endings:[]}};}},
  './game-cg.cjs':{_recipes:()=>installed,storyProgress:()=>({state:'unknown',flags:new Map()})}});
 await main._internal.collect(root,game);
 assert.equal(started.length,1);assert.deepEqual(started[0].installed,recipes,'the job goes to the worker after the story data installed its recipes');assert.deepEqual(started[0].data.recipes,recipes);
 /* the worker: the recipes are installed before the gallery's pictures are looked for */
 let set=null,posted;
 let receive;load({'node:worker_threads':{Worker:FakeWorker,isMainThread:false,parentPort:{on:(event,fn)=>{if(event==='message')receive=fn;},postMessage:v=>{posted=v;}},workerData:{job:'progress-story'}},
  './game-cg.cjs':{setRecipes:(exe,rows)=>{set={exe,rows};}},
  './save-progress.cjs':{read:()=>({cg:{entries:[{id:'ev1ab',images:['ev1ab'],done:true}],total:1,scenes:true}}),stampOf:()=>''},
  './card-wall.cjs':{sources:()=>set?.rows===recipes?[{source:'save',kind:'cg',name:'ev1ab'}]:[]},
  './script-endings.cjs':{read:()=>null}});
 receive({root,game,recipes});
 assert.deepEqual(set,{exe:game.executable,rows:recipes});
 assert.equal(posted.cg.items[0].icon,'save:ev1ab','the composed CG gets its thumbnail key');
});

/* 2026-12-18 (perf) a first listing queues every game of the library. Each game used to get a new worker (its own start and
   module loading, ~70 ms), 100 games kept a core busy for 7 s after start. One worker now reads the whole queue and leaves when it is
   empty; a worker that dies takes only its own game with it. */
test('progress reading: one worker reads a whole library queue, ends when it is done, and a crash loses only that game',async t=>{
 const Module=require('node:module');
 const load=overrides=>{const file=path.join(__dirname,'..','services','progress-story.cjs'),m=new Module(file,module);m.filename=file;m.paths=Module._nodeModulePaths(path.dirname(file));const normal=m.require.bind(m);m.require=id=>Object.hasOwn(overrides,id)?overrides[id]:normal(id);m._compile(fs.readFileSync(file,'utf8'),file);return m.exports;};
 const root=tmp();t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const workers=[];let crash='';
 class FakeWorker extends require('node:events'){constructor(file,options){super();this.jobs=[];this.ended=false;workers.push(this);if(options?.workerData?.game)this.postMessage(options.workerData);}
  postMessage(job){this.jobs.push(job.game.id);setImmediate(()=>{if(job.game.id===crash){this.ended=true;this.emit('exit',1);return;}
   this.emit('message',{cg:{done:1,total:2,items:[]},saveEndings:null,readEndings:null,saves:[]});});}
  terminate(){this.ended=true;setImmediate(()=>this.emit('exit',1));}}
 const story=load({'node:worker_threads':{Worker:FakeWorker,isMainThread:true,parentPort:null,workerData:null},
  './story-data.cjs':{find:()=>({status:'missing'})},'./game-cg.cjs':{_recipes:()=>[]},'./save-progress.cjs':{stampOf:()=>''}});
 const games=Array.from({length:40},(_,i)=>({id:'g'+i,title:'fixture '+i,executable:path.join(root,'g'+i,'game.exe'),original:null}));
 const all=await Promise.all(games.map(game=>story._internal.collect(root,game)));
 assert.equal(workers.length,1,'one worker for the whole queue');
 assert.deepEqual(workers[0].jobs,games.map(g=>g.id),'every game read, in order');
 assert.ok(all.every(value=>value.cg.done===1&&value.cg.total===2),'every game gets its own result');
 await new Promise(resolve=>setImmediate(resolve));
 assert.ok(workers[0].ended,'the worker ends once the queue is empty');
 /* the next listing starts one again; a worker that dies mid-game: that game reads as nothing, the rest go on in a new one */
 crash='h1';
 const more=[0,1,2].map(i=>({id:'h'+i,title:'fixture h'+i,executable:path.join(root,'h'+i,'game.exe'),original:null}));
 const after=await Promise.all(more.map(game=>story._internal.collect(root,game)));
 assert.equal(workers.length,3);assert.deepEqual(workers.slice(1).map(w=>w.jobs),[['h0','h1'],['h2']]);
 assert.deepEqual(after.map(v=>v.cg?.done??null),[1,null,1]);
});

/* Codex #2521: while the game's age rating is still being asked, its pictures are tagged #r18 for now; the answer says so (checking), and
   the page asks again for all of them (web/detail-progress.js) */
test('CG thumbnails: the answer says when the game\'s age rating is not in yet',async t=>{
 const root=tmp(),dir=tmp();t.after(()=>{fs.rmSync(root,{recursive:true,force:true});fs.rmSync(dir,{recursive:true,force:true});});
 const cards=require('../services/card-wall.cjs'),{memoriesThumb,memoriesQueue}=cards;
 cards.memoriesThumb=()=>({src:'data:image/jpeg;base64,AAAA',w:480,h:270});cards.memoriesQueue=()=>({pending:0});
 const game={id:'g-age-wait',title:'fixture',executable:path.join(dir,'game.exe'),original:JSON.stringify({library:{vndbId:'v77'}})};fs.writeFileSync(game.executable,'');
 const file=story._internal.cacheFile(root,game);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,JSON.stringify({cg:{done:1,total:1},endings:null,saves:[],stamp:'',icons:['save:ev01a']}));
 try{
  fs.mkdirSync(path.join(root,'data','config'),{recursive:true});fs.writeFileSync(path.join(root,'data','config','cover-ratings.json'),JSON.stringify({vn:{},failedAt:Date.now()}));
  assert.deepEqual(await story._internal.icons(root,game,['save:ev01a']),{icons:{'save:ev01a':'data:image/jpeg;base64,AAAA#r18'},pending:0,checking:true});
  fs.writeFileSync(path.join(root,'data','config','cover-ratings.json'),JSON.stringify({vn:{v77:{sexual:0,violence:0,at:Date.now(),dv:2,age:'all-ages'}}}));
  assert.deepEqual(await story._internal.icons(root,game,['save:ev01a']),{icons:{'save:ev01a':'data:image/jpeg;base64,AAAA'},pending:0});
 }finally{cards.memoriesThumb=memoriesThumb;cards.memoriesQueue=memoriesQueue;}
});
