// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Ren'Py: saving must keep working with native/MeguLitRenpy.py in the game (live 2026-12-08, Ren'Py 7.3.5: every save
   failed with PicklingError because store.menu had been replaced by a closure). The production script in the inert host. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
const root=path.join(__dirname,'..');
test('Ren\'Py: the store is never written, wrappers pickle by module and name, script menus are still found',()=>{
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'megulit-renpy-save-'));
 try{
  const r=spawnSync('python',['-I',path.join(root,'native/renpytext/selftest/savepickle.py'),path.join(root,'native/MeguLitRenpy.py'),path.join(dir,'ctl.txt')],{encoding:'utf8',windowsHide:true,timeout:30000});
  assert.ok(r.stdout,r.stderr);
  const got=JSON.parse(r.stdout);
  assert.deepEqual(got.results.filter(x=>!x.pass),[]);
  assert.equal(got.checks,3);
  assert.equal(r.status,0,r.stderr);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
