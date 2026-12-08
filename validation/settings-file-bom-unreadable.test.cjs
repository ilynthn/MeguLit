// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* docs/assumptions-audit.md「设置存储与迁移」6: a settings file saved with a UTF-8 BOM (PowerShell 5.1 Set-Content -Encoding utf8,
   editors' "UTF-8 with BOM") read as {}: every setting showed its default and the next save wrote the defaults over the rest of
   the file. A file with a BOM must read as written and keep its other values on the next save; a file that is there but does not
   parse (truncated, not JSON) must never be written over: it is kept beside the new one, byte for byte. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {Settings}=require('../services/settings.cjs');

const BOM='\uFEFF';
function withRoot(fn){const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit settings bom '));const old=process.env.MEGULIT_ROOT;process.env.MEGULIT_ROOT=root;
 try{return fn(root,path.join(root,'data','config'));}finally{if(old===undefined)delete process.env.MEGULIT_ROOT;else process.env.MEGULIT_ROOT=old;fs.rmSync(root,{recursive:true,force:true});}}
const readBack=file=>JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));
const keptCopies=(dir,name)=>fs.readdirSync(dir).filter(f=>f.startsWith(name+'.unreadable-'));

test('a settings file saved with a UTF-8 BOM reads as written and keeps its values on the next save', () => {
 withRoot((root,dir)=>{const s=new Settings(root);const file=path.join(dir,'native-preferences.json');
  fs.writeFileSync(file,BOM+JSON.stringify({underline_names:false,keepMe:'yes'}));
  assert.equal(s.read('lookup').underline_names,false);
  s.save({scope:'lookup',values:{}});assert.equal(readBack(file).keepMe,'yes');assert.equal(readBack(file).underline_names,false);});
});

test('translation settings and the text preset with a BOM read as written; saving one field keeps the others', () => {
 withRoot((root,dir)=>{const s=new Settings(root);fs.mkdirSync(dir,{recursive:true});
  fs.writeFileSync(path.join(dir,'preferences.json'),BOM+JSON.stringify({provider:'deepl',contextLines:12}));
  fs.writeFileSync(path.join(dir,'text-defaults.json'),BOM+JSON.stringify({japaneseSize:41,translationSize:29,spacingDefaults:1}));
  assert.equal(s.read('translation').provider,'deepl');assert.equal(s.read('translation').contextLines,12);
  assert.equal(s.read('text').japaneseSize,41);
  s.save({scope:'text',values:{translationSize:31}});
  assert.deepEqual([s.read('text').japaneseSize,s.read('text').translationSize],[41,31]);
  s.save({scope:'translation',values:{contextLines:20}});
  assert.equal(readBack(path.join(dir,'preferences.json')).provider,'deepl');});
});

for(const [kind,bytes] of [['a truncated','{"underline_names":false,"keepMe":"y'],['a non-JSON','underline_names = false'],['an array','[1,2]']]){
 test(`${kind} settings file is kept beside the new one when the page saves, never written over`, () => {
  withRoot((root,dir)=>{const s=new Settings(root);const file=path.join(dir,'native-preferences.json');fs.writeFileSync(file,bytes);
   s.save({scope:'lookup',values:{underline_names:true}});
   const kept=keptCopies(dir,'native-preferences.json');
   assert.equal(kept.length,1,'the unreadable file is kept');
   assert.equal(fs.readFileSync(path.join(dir,kept[0]),'utf8'),bytes,'the kept file is the original, byte for byte');
   assert.equal(readBack(file).underline_names,true,'the new save is written');});
 });
}

test('a readable settings file is replaced in place, nothing kept beside it', () => {
 withRoot((root,dir)=>{const s=new Settings(root);const file=path.join(dir,'native-preferences.json');fs.writeFileSync(file,JSON.stringify({keepMe:'yes'}));
  s.save({scope:'lookup',values:{underline_names:false}});s.save({scope:'lookup',values:{underline_names:true}});
  assert.deepEqual(keptCopies(dir,'native-preferences.json'),[]);assert.equal(readBack(file).keepMe,'yes');});
});

test('a truncated text preset is kept beside the new one when the text settings are saved', () => {
 withRoot((root,dir)=>{const s=new Settings(root);fs.mkdirSync(dir,{recursive:true});const file=path.join(dir,'text-defaults.json');fs.writeFileSync(file,'{"japaneseSize":4');
  s.save({scope:'text',values:{japaneseSize:38}});
  const kept=keptCopies(dir,'text-defaults.json');assert.equal(kept.length,1);assert.equal(fs.readFileSync(path.join(dir,kept[0]),'utf8'),'{"japaneseSize":4');
  assert.equal(s.read('text').japaneseSize,38);});
});

test('a one-time migration reads a global settings file with a BOM and migrates it', () => {
 withRoot((root,dir)=>{fs.mkdirSync(dir,{recursive:true});const file=path.join(dir,'gal-preferences.json');
  fs.writeFileSync(file,BOM+JSON.stringify({hideWaitMarker:true,relocateWaitMarker:true,keepMe:'yes'}));
  const result=require('../services/wait-marker-migration.cjs').migrateFiles(dir);
  assert.equal(result.global,true);const now=readBack(file);
  assert.deepEqual([now.hideWaitMarker,now.relocateWaitMarker,now.keepMe],[false,false,'yes']);});
});
