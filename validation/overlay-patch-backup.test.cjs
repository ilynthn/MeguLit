// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// A translation patch that replaced the game's own files and left the Japanese ones beside them (a backup folder, a
// renamed copy, its own restore pack): 换成日文 finds them, puts them back, and undo returns the patched build byte for byte.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),zlib=require('node:zlib');
const ov=require('../core/overlay-patch.cjs'),jr=require('../core/japanese-restore.cjs'),auto=require('../core/japanese-auto.cjs'),jio=require('../core/japanese-import-original.cjs');
const base=process.env.MEGULIT_TEST_TMP||os.tmpdir();fs.mkdirSync(base,{recursive:true});
function game(name,files){
 const root=fs.mkdtempSync(path.join(base,'megulit-kept-')),g=path.join(root,name);
 for(const [f,c] of Object.entries(files)){fs.mkdirSync(path.dirname(path.join(g,f)),{recursive:true});fs.writeFileSync(path.join(g,f),c);}
 return g;
}
const EXE={'game.exe':Buffer.alloc(300000)};
const gbk=(...bytes)=>Buffer.from(bytes);
/* 「汉化补丁」 in GBK, as a patch's readme is usually saved */
const README=Buffer.concat([gbk(0xBA,0xBA,0xBB,0xAF,0xB2,0xB9,0xB6,0xA1),Buffer.from(' v1.2\r\n')]);
/* plain-text scripts: hiragana in Shift-JIS, Han in GBK */
const JAPANESE=Buffer.concat(Array.from({length:400},()=>gbk(0x82,0xA0,0x82,0xA2,0x82,0xA4,0x82,0xA6,0x82,0xA8,0x0D,0x0A)));
const CHINESE=Buffer.concat(Array.from({length:400},()=>gbk(0xD6,0xD0,0xCE,0xC4,0xB5,0xC4,0xBE,0xE4,0xD7,0xD3,0x0D,0x0A)));
const read=(g,f)=>fs.readFileSync(path.join(g,f));
function zip(files){
 const locals=[],central=[];let at=0;
 for(const [name,data] of Object.entries(files)){const n=Buffer.from(name),h=Buffer.alloc(30),c=Buffer.alloc(46),crc=zlib.crc32(data);
  h.writeUInt32LE(0x04034b50,0);h.writeUInt16LE(20,4);h.writeUInt16LE(0x800,6);h.writeUInt32LE(crc,14);h.writeUInt32LE(data.length,18);h.writeUInt32LE(data.length,22);h.writeUInt16LE(n.length,26);
  c.writeUInt32LE(0x02014b50,0);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt16LE(0x800,8);c.writeUInt32LE(crc,16);c.writeUInt32LE(data.length,20);c.writeUInt32LE(data.length,24);c.writeUInt16LE(n.length,28);c.writeUInt32LE(at,42);
  locals.push(h,n,data);central.push(c,n);at+=30+n.length+data.length;}
 const cd=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(central.length/2,8);end.writeUInt16LE(central.length/2,10);end.writeUInt32LE(cd.length,12);end.writeUInt32LE(at,16);
 return Buffer.concat([...locals,cd,end]);
}

test('a backup folder beside a patched game: found by the quick check and the scan, put back, undone byte for byte',async()=>{
 const patched={'script.pak':Buffer.from('CHINESE SCRIPT ARCHIVE'),'system.pak':Buffer.from('CN'),'system.dll':Buffer.from('PATCHED PROGRAM')};
 const original={'script.pak':Buffer.from('JP SCRIPT'),'system.pak':Buffer.from('JP'),'system.dll':Buffer.from('ORIGINAL PROGRAM LIBRARY')};
 const g=game('Game',{...EXE,...patched,'voice.pak':'VOICE','readme.txt':README,
  ...Object.fromEntries(Object.entries(original).map(([f,c])=>['bakup/'+f,c])),'bakup/config.ini':'jp','bakup/save/save.dat':'old save','save/save.dat':'my save','config.ini':'mine'});
 const d=ov.detect(g);assert.equal(d.translated,true);
 assert.deepEqual(d.backups.map(b=>b.file).sort(),['script.pak','system.dll','system.pak']);assert.ok(d.evidence.includes('readme'));
 const r=jr.detect(g);assert.equal(r.state,'restorable');assert.equal(r.adapter,'overlay-patch');assert.equal(r.files,3);
 assert.deepEqual(r.backups.find(b=>b.file==='script.pak'),{file:'script.pak',from:path.join('bakup','script.pak')});
 assert.equal(auto.decide(g).reason,'OVERLAY_PATCH_MANUAL','only on the user\'s click');
 const scan=require('../services/embedded-japanese.cjs').scan(g);
 assert.equal(scan.canRestore,false);assert.equal(scan.keptTotal,3);assert.ok(scan.kept.includes(path.join('bakup','script.pak')),'the scan names the kept files');
 const p=await jio.preview(g,g,path.join(g,'game.exe'));assert.deepEqual(p.replace.map(x=>x.file).sort(),['script.pak','system.dll','system.pak']);
 for(const f of Object.keys(patched))assert.deepEqual(read(g,f),patched[f],'preview writes nothing');
 const a=await jio.apply(g,g,path.join(g,'game.exe'));assert.equal(a.replaced,3);
 for(const f of Object.keys(original)){assert.deepEqual(read(g,f),original[f],f+' is Japanese');assert.deepEqual(read(g,'bakup/'+f),original[f],'the patch\'s own backup stays');}
 assert.equal(read(g,'save/save.dat').toString(),'my save');assert.equal(read(g,'config.ini').toString(),'mine');assert.equal(read(g,'voice.pak').toString(),'VOICE');
 assert.notEqual(jr.detect(g).state,'restorable','nothing left to put back');
 const u=jio.restore(g);assert.equal(u.restored,3);assert.deepEqual(u.skipped,[]);
 for(const f of Object.keys(patched)){assert.deepEqual(read(g,f),patched[f],f+' is the patched file again');assert.deepEqual(read(g,'bakup/'+f),original[f]);}
 assert.ok(!fs.existsSync(path.join(g,'.megulit-japanese-import')));
 assert.equal(jr.detect(g).state,'restorable','back where it started');
});

test('renamed copies with no name saying so: the kept copy reads Japanese, the file in use Chinese',async()=>{
 const g=game('Game',{...EXE,'scenario.dat':CHINESE,'scenario.dat.bak':JAPANESE,'main.bin':Buffer.from('PATCHED'),'main.bak':Buffer.from('ORIGINAL MAIN'),'data/text.dat':CHINESE,'data/text_bak.dat':JAPANESE,'se.dat':'SOUND'});
 const d=ov.detect(g);assert.deepEqual(d.evidence,['chinese-text']);
 assert.deepEqual(d.backups.map(b=>[b.file,b.from]).sort(),[[path.join('data','text.dat'),path.join('data','text_bak.dat')],['main.bin','main.bak'],['scenario.dat','scenario.dat.bak']]);
 assert.equal(jr.detect(g).adapter,'overlay-patch');
 await jio.apply(g,g,path.join(g,'game.exe'));
 assert.deepEqual(read(g,'scenario.dat'),JAPANESE);assert.deepEqual(read(g,'scenario.dat.bak'),JAPANESE);assert.equal(read(g,'main.bin').toString(),'ORIGINAL MAIN');assert.deepEqual(read(g,'data/text.dat'),JAPANESE);
 jio.restore(g);
 assert.deepEqual(read(g,'scenario.dat'),CHINESE);assert.equal(read(g,'main.bin').toString(),'PATCHED');assert.deepEqual(read(g,'data/text.dat'),CHINESE);assert.deepEqual(read(g,'data/text_bak.dat'),JAPANESE);
});

test('the patch\'s own restore pack: only the files that differ are taken from it',async()=>{
 const pack=zip({'script.pak':Buffer.from('JP SCRIPT'),'data/font.dat':Buffer.from('JP FONT'),'voice.pak':Buffer.from('VOICE'),'notes.txt':Buffer.from('x')});
 const g=game('作品 汉化版',{...EXE,'script.pak':'CHINESE SCRIPT','data/font.dat':'CN FONT','voice.pak':'VOICE','还原补丁.zip':pack,'cg.zip':zip({'script.pak':Buffer.from('other')})});
 const d=ov.detect(g);assert.deepEqual(d.packs,[{archive:'还原补丁.zip',files:['script.pak',path.join('data','font.dat')]}]);assert.deepEqual(d.evidence,['marked']);
 const r=jr.detect(g);assert.equal(r.state,'restorable');assert.deepEqual(r.packs,['还原补丁.zip']);
 const a=await jio.apply(g,g,path.join(g,'game.exe'));assert.equal(a.replaced,2);
 assert.equal(read(g,'script.pak').toString(),'JP SCRIPT');assert.equal(read(g,'data/font.dat').toString(),'JP FONT');assert.deepEqual(read(g,'还原补丁.zip'),pack);
 assert.ok(!fs.existsSync(path.join(g,'.megulit-japanese-staging')));
 jio.restore(g);
 assert.equal(read(g,'script.pak').toString(),'CHINESE SCRIPT');assert.equal(read(g,'data/font.dat').toString(),'CN FONT');assert.equal(read(g,'voice.pak').toString(),'VOICE');
});

/* a .7z written by Windows' own tar, the reader the product lists it with */
const TAR=path.join(process.env.SystemRoot||'C:\\Windows','System32','tar.exe'),windows={skip:process.platform!=='win32'&&'Windows tar'};
function sevenZip(files){
 const dir=fs.mkdtempSync(path.join(base,'megulit-pack-')),src=path.join(dir,'src'),out=path.join(dir,'pack.7z');
 for(const [f,c] of Object.entries(files)){fs.mkdirSync(path.dirname(path.join(src,f)),{recursive:true});fs.writeFileSync(path.join(src,f),c);}
 require('node:child_process').execFileSync(TAR,['-a','-cf',out,'-C',src,...fs.readdirSync(src)],{windowsHide:true});
 const bytes=fs.readFileSync(out);fs.rmSync(dir,{recursive:true,force:true});return bytes;
}
/* a RAR 4 archive with stored members */
function rar(files){
 const crc16=b=>zlib.crc32(b)&0xffff,block=body=>{const h=Buffer.alloc(2);h.writeUInt16LE(crc16(body));return Buffer.concat([h,body]);};
 const main=Buffer.alloc(11);main[0]=0x73;main.writeUInt16LE(13,3);
 const out=[Buffer.from('526172211a0700','hex'),block(main)];
 for(const [name,data] of Object.entries(files)){const n=Buffer.from(name.replaceAll('/','\\')),h=Buffer.alloc(30);
  h[0]=0x74;h.writeUInt16LE(0x8000,1);h.writeUInt16LE(32+n.length,3);h.writeUInt32LE(data.length,5);h.writeUInt32LE(data.length,9);h[13]=2;h.writeUInt32LE(zlib.crc32(data),14);
  h.writeUInt32LE(((2024-1980)<<25|1<<21|1<<16)>>>0,18);h[22]=20;h[23]=0x30;h.writeUInt16LE(n.length,24);h.writeUInt32LE(0x20,26);
  out.push(block(Buffer.concat([h,n])),data);}
 out.push(Buffer.from('c43d7b00400700','hex'));return Buffer.concat(out);
}
/* a Windows program (headers and one section, nothing that runs) with data appended after it, as a self-extracting
   archive or an installer is built */
/* an Inno Setup uninstall log's header: signature, app id, app name */
function innoLog(app){const b=Buffer.alloc(448);b.write('Inno Setup Uninstall Log (b)',0,'latin1');b.write(app,64,'utf8');b.write(app,192,'utf8');return b;}
function program(...appended){
 const head=Buffer.alloc(512),section=Buffer.alloc(512,0xcc);
 head.write('MZ');head.writeUInt32LE(64,60);head.write('PE\0\0',64,'latin1');head.writeUInt16LE(0x14c,68);head.writeUInt16LE(1,70);
 head.write('.text',88);head.writeUInt32LE(512,88+16);head.writeUInt32LE(512,88+20);
 return Buffer.concat([head,section,...appended]);
}
const names=g=>fs.readdirSync(g,{recursive:true}).sort(),sorted=packs=>packs.map(p=>({...p,files:[...p.files].sort()}));

test('a 7z or rar restore pack is read before anything is asked of the user: same name, other content',windows,async()=>{
 const members={'script.pak':Buffer.from('JP SCRIPT'),'data/font.dat':Buffer.from('JP FONT'),'voice.pak':Buffer.from('VOICE'),'extra.pak':Buffer.from('only in the pack')};
 const patched={...EXE,'script.pak':'CHINESE SCRIPT','data/font.dat':'CN FONT','voice.pak':'VOICE'};
 for(const [packName,bytes] of [['还原补丁.7z',sevenZip(members)],['恢复原版.rar',rar(members)]]){
  const g=game('作品 汉化版',{...patched,[packName]:bytes}),before=names(g);
  const d=ov.detect(g);assert.deepEqual(sorted(d.packs),[{archive:packName,files:[path.join('data','font.dat'),'script.pak']}],packName+': another size, and the same size with other bytes');
  assert.deepEqual(d.uninstallers,[]);
  const r=jr.detect(g);assert.equal(r.state,'restorable');assert.deepEqual(r.packs,[packName]);
  assert.deepEqual(names(g),before,'reading the pack leaves nothing in the game folder');
  const p=await jio.preview(g,g,path.join(g,'game.exe'));assert.deepEqual(p.replace.map(x=>x.file).sort(),[path.join('data','font.dat'),'script.pak']);jio.cleanup(g);
  const a=await jio.apply(g,g,path.join(g,'game.exe'));assert.equal(a.replaced,2);assert.equal(a.added,0);
  assert.equal(read(g,'script.pak').toString(),'JP SCRIPT');assert.equal(read(g,'data/font.dat').toString(),'JP FONT');assert.ok(!fs.existsSync(path.join(g,'extra.pak')));
  assert.deepEqual(read(g,packName),bytes);assert.ok(!fs.existsSync(path.join(g,'.megulit-japanese-staging')));
  jio.restore(g);
  assert.equal(read(g,'script.pak').toString(),'CHINESE SCRIPT');assert.equal(read(g,'data/font.dat').toString(),'CN FONT');assert.deepEqual(names(g),before);
 }
});

test('a 7z or rar that is no restore pack: equal content, other files, not an archive, no sign of a translation',windows,async()=>{
 const same={'script.pak':Buffer.from('CHINESE SCRIPT'),'voice.pak':Buffer.from('VOICE')};
 for(const [packName,make] of [['还原.7z',sevenZip],['还原.rar',rar]]){
  const equal=game('作品 汉化版',{...EXE,'script.pak':'CHINESE SCRIPT','voice.pak':'VOICE',[packName]:make(same)});
  assert.equal(ov.detect(equal).translated,false,packName+': every member equals the file in use');
  assert.notEqual(jr.detect(equal).adapter,'overlay-patch');
  const other=game('作品 汉化版',{...EXE,'script.pak':'CHINESE SCRIPT',[packName]:make({'bonus.pak':Buffer.from('BONUS'),'omake/cg.pak':Buffer.from('CG')})});
  assert.equal(ov.detect(other).translated,false,packName+': the game has none of its files');
  const broken=game('作品 汉化版',{...EXE,'script.pak':'CHINESE SCRIPT',[packName]:Buffer.from('not an archive, only the name of one')});
  assert.equal(ov.detect(broken).translated,false,packName+': a name alone is not enough');
  const official=game('Game',{...EXE,'data.pak':'VERSION 1.1',['restore'+path.extname(packName)]:make({'data.pak':Buffer.from('VERSION 1.0')}),'readme.txt':'Update 1.1'});
  assert.equal(ov.detect(official).translated,false,packName+': an updater\'s pack');
  const unnamed=game('作品 汉化版',{...EXE,'script.pak':'CHINESE SCRIPT',['cg'+path.extname(packName)]:make({'script.pak':Buffer.from('JP SCRIPT')})});
  assert.equal(ov.detect(unnamed).translated,false,packName+': not named as a restore pack');
 }
});

test('a restore program that is a self-extracting archive is read as the archive, never started',windows,async()=>{
 const members={'script.pak':Buffer.from('JP SCRIPT'),'data/font.dat':Buffer.from('JP FONT'),'voice.pak':Buffer.from('VOICE')};
 const config=Buffer.from(';!@Install@!UTF-8!\nTitle="restore"\n;!@InstallEnd@!');
 for(const [exe,bytes,kind] of [['卸载汉化.exe',program(config,sevenZip(members)),'7z'],['还原.exe',program(rar(members)),'rar'],['uninstall.exe',program(zip(members)),'zip']]){
  assert.equal(require('../core/patch-pack.cjs').embedded(path.join(game('x',{[exe]:bytes}),exe)).ext,kind);
  const g=game('作品 汉化版',{...EXE,'script.pak':'CHINESE SCRIPT','data/font.dat':'CN FONT','voice.pak':'VOICE',[exe]:bytes}),before=names(g);
  /* started, this file would fail: it has headers and no code. It is only ever read. */
  const d=ov.detect(g);assert.deepEqual(sorted(d.packs),[{archive:exe,files:[path.join('data','font.dat'),'script.pak']}],exe);assert.deepEqual(d.uninstallers,[]);
  const r=jr.detect(g);assert.equal(r.state,'restorable');assert.deepEqual(r.packs,[exe]);assert.equal(r.uninstallers,undefined);
  assert.deepEqual(names(g),before,'reading it leaves nothing in the game folder');
  const a=await jio.apply(g,g,path.join(g,'game.exe'));assert.equal(a.replaced,2);
  assert.equal(read(g,'script.pak').toString(),'JP SCRIPT');assert.equal(read(g,'data/font.dat').toString(),'JP FONT');assert.deepEqual(read(g,exe),bytes,'the program is untouched');
  assert.ok(!fs.existsSync(path.join(g,'.megulit-japanese-staging')));
  jio.restore(g);
  assert.equal(read(g,'script.pak').toString(),'CHINESE SCRIPT');assert.equal(read(g,'data/font.dat').toString(),'CN FONT');assert.deepEqual(names(g),before);
 }
});

test('an uninstaller that is not an archive is named and left alone; the dialog says MeguLit will not run it',windows,async()=>{
 /* NSIS: flags, EF BE AD DE "NullsoftInst", sizes, one compressed stream */
 const nsis=program(Buffer.from('00000000efbeadde','hex'),Buffer.from('NullsoftInst'),Buffer.alloc(8),require('node:crypto').randomBytes(4096));
 const bare=program(),before={'script.pak':'CHINESE SCRIPT','voice.pak':'VOICE'};
 /* the patch's own: its name says so, or Inno Setup installed it after the game (unins001 beside unins000) */
 const g=game('作品 汉化版',{...EXE,...before,'卸载汉化补丁.exe':nsis,'unins000.exe':bare,'unins000.dat':innoLog('作品'),'unins001.exe':bare,'unins001.dat':innoLog('作品')});
 const d=ov.detect(g);assert.equal(d.translated,false,'nothing to put back');assert.deepEqual(d.uninstallers.sort(),['unins001.exe','卸载汉化补丁.exe']);
 const r=jr.detect(g);assert.equal(r.state,'none');assert.deepEqual(r.uninstallers.sort(),['unins001.exe','卸载汉化补丁.exe']);
 await assert.rejects(jio.preview(g,g,path.join(g,'game.exe')),/IMPORT_SOURCE_SAME_FOLDER/);
 for(const [f,c] of Object.entries(before))assert.equal(read(g,f).toString(),c);assert.deepEqual(read(g,'卸载汉化补丁.exe'),nsis);
 /* a lone Inno Setup uninstaller is the patch's when its log names the patch */
 assert.deepEqual(ov.detect(game('作品 汉化版',{...EXE,...before,'unins000.exe':bare,'unins000.dat':innoLog('作品 汉化补丁')})).uninstallers,['unins000.exe']);
 /* beside a backup folder it is still named, and the backup is what gets put back */
 const both=game('作品 汉化版',{...EXE,...before,'bak/script.pak':'JP SCRIPT','汉化卸载.exe':nsis});
 const rb=jr.detect(both);assert.equal(rb.state,'restorable');assert.deepEqual(rb.uninstallers,['汉化卸载.exe']);assert.deepEqual(rb.packs,[]);
 /* a game's own uninstaller, with no sign of a translation, is not spoken of; nor is a program not named as one */
 assert.equal(jr.detect(game('Game',{...EXE,...before,'unins000.exe':bare,'uninstall.exe':nsis})).uninstallers,undefined);
 const launcher=game('作品 汉化版',{...EXE,...before,'launcher.exe':program(sevenZip({'script.pak':Buffer.from('JP SCRIPT')}))});
 assert.equal(ov.detect(launcher).translated,false);assert.deepEqual(ov.detect(launcher).uninstallers,[]);
 const app=fs.readFileSync(path.join(__dirname,'../web/app.js'),'utf8'),from=app.indexOf('const keptSome='),to=app.indexOf(" const w={zh:{title:",from);
 const words=new Function(app.slice(from,to)+';return uninstallerWords;')();
 const said=['zh','en','ja'].map(locale=>words[locale](r));
 for(const s of said){assert.match(s,/卸载汉化补丁\.exe/);assert.match(s,/unins001\.exe/);assert.doesNotMatch(s,/undefined/);}
 assert.match(said[0],/补丁带了卸载程序.*MeguLit 不会运行它/);assert.match(said[1],/MeguLit will not run it/);assert.match(said[2],/MeguLit はこれを実行せず/);
 assert.ok(app.includes("if(r.uninstallers?.length)status.textContent+="),'the dialog adds it to the status');
});

/* 2026-12-14, OZMAFIA!!（OZMAFIA!!）with a fan patch: unins000.exe and unins000.dat in the folder are the 2013 Japanese
   installer's (its log lists ozmafia.exe and pac\ysbin.ypf). The folder says 汉化版, so the dialog told the player the patch had
   an uninstaller and to run it to go back to Japanese; running it removes the whole game. */
test('the game\'s own uninstaller in a translated folder is never offered as the patch\'s',windows,async()=>{
 const nsis=program(Buffer.from('00000000efbeadde','hex'),Buffer.from('NullsoftInst'),Buffer.alloc(8),require('node:crypto').randomBytes(4096));
 const g=game('OZMAFIA!! 汉化版',{...EXE,'ozmafia_cn.exe':Buffer.alloc(1000),'pac/update1.ypf':'CN','unins000.exe':program(),'unins000.dat':innoLog('Ozmafia!!'),'uninst.exe':nsis,'卸载.exe':nsis});
 assert.deepEqual(ov.detect(g).uninstallers,[]);
 assert.equal(jr.detect(g).uninstallers,undefined,'the dialog does not tell the player to run it');
 const {found,patchActive}=require('../services/cn-version-guide.cjs').scanRestore(g,path.join(g,'ozmafia_cn.exe'));
 assert.ok(!found.some(f=>f.kind==='uninstaller'||f.reveal),'the Chinese-build guide does not point at it either: '+JSON.stringify(found));assert.equal(patchActive,false);
});

test('not a translation: an updater\'s backups, a copy kept the other way round, a copy equal to the file in use',async()=>{
 const updated=game('Game',{...EXE,'data.pak':'VERSION 1.1','backup/data.pak':'VERSION 1.0','main.dll':'NEW','main.dll.bak':'OLD','restore.zip':zip({'data.pak':Buffer.from('VERSION 1.0')}),'readme.txt':'Update 1.1'});
 assert.equal(ov.detect(updated).translated,false,'no sign of a translation');
 assert.notEqual(jr.detect(updated).adapter,'overlay-patch');
 await assert.rejects(jio.preview(updated,updated,path.join(updated,'game.exe')),/IMPORT_SOURCE_SAME_FOLDER/);
 assert.equal(require('../services/embedded-japanese.cjs').scan(updated).kept,undefined);
 /* the player already went back to Japanese by hand and kept the Chinese files */
 const reversed=game('作品 汉化版',{...EXE,'scenario.dat':JAPANESE,'汉化备份/scenario.dat':CHINESE});
 assert.equal(ov.detect(reversed).translated,false,'the copy is the Chinese one');assert.notEqual(jr.detect(reversed).adapter,'overlay-patch');
 const same=game('作品 汉化版',{...EXE,'script.pak':'SAME','bak/script.pak':'SAME','script.pak.bak':'SAME'});
 assert.equal(ov.detect(same).translated,false);
});

test('the dialog and the scan say it in all three languages',async()=>{
 const scanView=await import('data:text/javascript;base64,'+fs.readFileSync(path.join(__dirname,'../web/original-scan.js')).toString('base64'));
 const result={state:'unknown',adapter:'folder-diagnostic',engine:'',canRestore:false,scanToken:'',partial:false,coverage:{japaneseLines:0,localTranslations:0,missingTranslations:0},sources:[],
  kept:['bakup\\script.pak','bakup\\system.pak','bakup\\system.dll','bakup\\more.pak'],keptTotal:4};
 const preview=scanView.normalizeOriginalScanPreview(result),{kept,keptTotal,...bare}=result,plain=scanView.normalizeOriginalScanPreview(bare);
 const statuses=['zh','en','ja'].map(locale=>scanView.originalScanPresentation({phase:'preview',gameId:'g',preview},locale).status);
 for(const s of statuses)assert.match(s,/bakup\\script\.pak/);
 assert.match(statuses[0],/恢复日文/);assert.match(statuses[1],/Restore Japanese/);assert.match(statuses[2],/日本語に戻す/);assert.equal(new Set(statuses).size,3);
 assert.notEqual(scanView.originalScanPresentation({phase:'preview',gameId:'g',preview:plain}).status,statuses[0]);
 assert.throws(()=>scanView.normalizeOriginalScanPreview({...result,kept:[5]}),/ORIGINAL_SCAN_PROTOCOL/);
 const app=fs.readFileSync(path.join(__dirname,'../web/app.js'),'utf8'),from=app.indexOf('const keptSome='),to=app.indexOf(" const w={zh:{title:",from);
 assert.ok(from>0&&to>from);
 const words=new Function(app.slice(from,to)+';return {keptWords,keptAny};')();
 const n={adapter:'overlay-patch',backups:[{file:'script.pak',from:'bakup\\script.pak'},{file:'system.dll',from:'bakup\\system.dll'}],packs:[]};
 assert.equal(words.keptAny(n),true);assert.equal(words.keptAny({overlays:['patch.xp3']}),false);
 for(const locale of ['zh','en','ja']){const s=words.keptWords[locale](n);assert.match(s,/script\.pak/);assert.match(s,/bakup/);assert.doesNotMatch(s,/undefined/);
  assert.match(words.keptWords[locale]({packs:['还原补丁.zip']}),/还原补丁\.zip/);}
 for(const locale of ['zh','en','ja'])assert.ok(app.includes("keptAny(n)?keptWords."+locale+"(n)"),locale+' uses it');
});
