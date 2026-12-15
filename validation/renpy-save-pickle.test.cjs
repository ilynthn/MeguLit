// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Ren'Py: saving must keep working with native/MeguLitRenpy.py in the game (live 2026-12-08, Ren'Py 7.3.5: every save
   failed with PicklingError because store.menu had been replaced by a closure). The production script in the inert host. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {runRenpySelfTest}=require('./helpers/renpy-selftest.cjs');
test('Ren\'Py: the store is never written, wrappers pickle by module and name, script menus are still found',()=>{
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'megulit-renpy-save-'));
 try{
  const got=runRenpySelfTest('savepickle.py',[path.join(dir,'ctl.txt')],1024*1024);
  assert.deepEqual(got.results.filter(x=>!x.pass),[]);
  assert.equal(got.checks,3);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
