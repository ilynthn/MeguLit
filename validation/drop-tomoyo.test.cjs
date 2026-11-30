/* SPDX-License-Identifier: GPL-3.0-or-later */
'use strict';
/* tools/drop-tomoyo.cjs renames the project's first code name; what must stay (thanks, old names that are only read) stays. */
const test=require('node:test'),assert=require('node:assert/strict');
const {rename}=require('../tools/drop-tomoyo.cjs');

test('names are renamed by their kind',()=>{
  assert.equal(rename('.tomoyo-cn-dialog{--tomoyo-gal-color:1}'),'.megulit-cn-dialog{--megulit-gal-color:1}');
  assert.equal(rename('window.__tomoyoChinese.TomoyoGameStyle tomoyoMode dataset.tomoyoVersion'),'window.__megulitChinese.MeguLitGameStyle megulitMode dataset.megulitVersion');
  assert.equal(rename('localStorage.getItem("tomoyo-ui-language")'),'localStorage.getItem("megulit-ui-language")');
  assert.equal(rename('TOMOYO_READING_RUNTIME'),'MEGULIT_READING_RUNTIME');
});
test('a class that would land on a name already in use gets another name',()=>{
  assert.equal(rename('classList.toggle("tomoyo-dialog-hidden")'),'classList.toggle("megulit-dialog-text-hidden")');
});
test('the credited project and the old names that are only read stay',()=>{
  assert.equal(rename('see https://github.com/46daishi/tomoyo and tomoyo.exe'),'see https://github.com/46daishi/tomoyo and tomoyo.exe');
  assert.equal(rename("tags:['tomoyo_megumin','tomoyo::cardkey']"),"tags:['tomoyo_megumin','tomoyo::cardkey']");
  assert.equal(rename('title=="Tomoyo" // @legacy-tomoyo'),'title=="Tomoyo" // @legacy-tomoyo');
});

test('no old code name is left outside what is kept on purpose',()=>{
  const {spawnSync}=require('node:child_process'),path=require('node:path');
  const run=spawnSync(process.execPath,[path.join(__dirname,'..','tools','drop-tomoyo.cjs'),'--check'],{encoding:'utf8',cwd:path.join(__dirname,'..')});
  assert.equal(run.status,0,['left over (rename it, or mark the line @legacy-tomoyo when the old name is only read):',...run.stdout.split(String.fromCharCode(10)).slice(0,40)].join(String.fromCharCode(10)));
});

/* CI 把全部测试输出写到仓库根目录的 test-output.txt（ci.yml）；它不是源码，不能被上面的检查当成残留 */
test('the CI test log is ignored, so the check never reads game names in it',()=>{
  const {spawnSync}=require('node:child_process'),path=require('node:path');
  const run=spawnSync('git',['check-ignore','-q','--no-index','test-output.txt'],{cwd:path.join(__dirname,'..')});
  assert.equal(run.status,0,'test-output.txt must be listed in .gitignore');
});
