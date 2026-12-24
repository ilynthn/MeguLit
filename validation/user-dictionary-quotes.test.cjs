// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* A meaning in an imported table that began with " and had no closing one took the rows after it with it, and the import still
   reported success. A cell is only a quoted one when its closing quote ends the cell. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const U=require('../services/user-dictionaries.cjs');
const tsv=text=>U.parseTable(text,'.tsv'),csv=text=>U.parseTable(text,'.csv');
const NEXT='鳥\tとり\t鸟\n花\tはな\t花朵\n',REST=[['鳥','とり',['鸟']],['花','はな',['花朵']]];

test('every row of a table is imported when a meaning only opens a quotation',async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-dict-quotes-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const file=path.join(root,'words.tsv');fs.writeFileSync(file,'犬\tいぬ\t"狗\n'+NEXT);
 assert.equal((await U.importDictionary(root,file)).count,3);
});
test('a quote that does not enclose the cell is part of the text',()=>{
 assert.deepEqual(tsv('犬\tいぬ\t"狗\n'+NEXT),[['犬','いぬ',['"狗']],...REST]);
 assert.deepEqual(tsv('犬\tいぬ\t"汪"的那个\n'+NEXT),[['犬','いぬ',['"汪"的那个']],...REST]);
 assert.deepEqual(tsv('犬\tいぬ\t"狗\n猫\tねこ\t"猫"\n'+NEXT),[['犬','いぬ',['"狗']],['猫','ねこ',['猫']],...REST]);
 assert.deepEqual(tsv('犬\tいぬ\t""狗\n'+NEXT),[['犬','いぬ',['""狗']],...REST]);
 assert.deepEqual(csv('犬,いぬ,"汪"的那个\n鳥,とり,鸟'),[['犬','いぬ',['"汪"的那个']],['鳥','とり',['鸟']]]);
 assert.deepEqual(tsv('\n犬\tいぬ\t"狗'),[['犬','いぬ',['"狗']]]);
 assert.deepEqual(tsv('犬\tいぬ\t狗 "汪"\n'+NEXT),[['犬','いぬ',['狗 "汪"']],...REST]);
});
test('a quoted cell is read as before',()=>{
 assert.deepEqual(csv('犬,いぬ,"狗, 犬"\r\n鳥,"とり","鸟"'),[['犬','いぬ',['狗, 犬']],['鳥','とり',['鸟']]]);
 assert.deepEqual(csv('犬,いぬ,"他说 ""汪"" 。"\n鳥,とり,鸟'),[['犬','いぬ',['他说 "汪" 。']],['鳥','とり',['鸟']]]);
 assert.deepEqual(csv('犬,いぬ,"狗\n犬"\n鳥,とり,鸟'),[['犬','いぬ',['狗\n犬']],['鳥','とり',['鸟']]]);
 for(const space of [' ','　','\t'])assert.deepEqual(csv('犬,いぬ,"狗, 犬"'+space+'\n鳥,とり,鸟'),[['犬','いぬ',['狗, 犬']],['鳥','とり',['鸟']]]);
 assert.deepEqual(tsv('犬\t""\t狗\n'+NEXT),[['犬','',['狗']],...REST]);
 assert.deepEqual(csv('犬,"",狗\n鳥,"とり" ,鸟'),[['犬','',['狗']],['鳥','とり',['鸟']]]);
 assert.deepEqual(csv('犬,いぬ,"""汪"""\n鳥,とり,鸟'),[['犬','いぬ',['"汪"']],['鳥','とり',['鸟']]]);
});
