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
