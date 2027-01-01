// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2027-01-01 (maintainer): the translation stands under the Japanese as it comes, over it for who asks for it (Alt+T 译文位置). The setting
   is the work's own and can be the default for all; settings saved before it existed mean 日文下面 and are not written anew. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const defaults=require('../core/text-defaults.cjs');
for(const side of ['core','web/reader/modules'])test(side+': old settings mean below, the choice is kept with the work',()=>{
 const style=require('../'+side+'/game-style.js'),profile=require('../'+side+'/game-profile.js');
 const old={translationSize:30,translationAutoPlace:true};
 assert.equal(style.clean(old).translationPlace,'below');assert.equal(style.clean(old).translationAutoPlace,true);
 for(const bad of ['','top',true,null,1])assert.equal(style.clean({translationPlace:bad}).translationPlace,'below');
 assert.equal(style.clean(style.clean({translationPlace:'above'})).translationPlace,'above');
 const entry=profile.normalize({savedAt:5,prefs:{translationSize:30}});
 assert.equal('translationPlace' in entry.prefs,false,'nothing is added to what a work has saved');
 assert.equal(profile.normalize({savedAt:5,prefs:{translationPlace:'above'}}).prefs.translationPlace,'above');
 assert.ok(profile.pick({translationPlace:'above'},'text').translationPlace);
});
test('as the default for every work, in a file that had no such key',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-place-'));
 try{
  const file=path.join(dir,defaults.FILE),saved=JSON.stringify({translationSize:31,spacingDefaults:1});fs.writeFileSync(file,saved);
  assert.equal(defaults.workBase(dir).translationPlace,'below');assert.equal(fs.readFileSync(file,'utf8'),saved,'reading it writes nothing');
  defaults.write(dir,{translationPlace:'above'});
  const base=defaults.workBase(dir);assert.deepEqual([base.translationPlace,base.translationSize],['above',31]);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
