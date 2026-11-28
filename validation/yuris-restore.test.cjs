'use strict';
require('./helpers/test-tmp.cjs');/* local runs keep temp files off C: (MEGULIT_TEST_TMP) */
const test=require('node:test'),assert=require('node:assert'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const jr=require('../core/japanese-restore.cjs');
function ypf(names){const idx=Buffer.concat(names.map(n=>Buffer.from(n,'latin1').map(x=>x^0xFF)));return Buffer.concat([Buffer.from('YPF\0','latin1'),Buffer.alloc(28),idx]);}
test('YU-RIS: a Chinese update*.ypf over ysbin is moved aside and put back',t=>{
 /* the fixture's empty .exe files never run; the machine-wide process scan (GameProcess.exe, then PowerShell) could run past
    its timeouts on a loaded runner and throw PROCESS_QUERY_FAILED. Running-game detection is japanese-restore-running.test.cjs */
 const cp=require('node:child_process'),old=cp.execFileSync;cp.execFileSync=exe=>/powershell/i.test(String(exe))?'':'absent';t.after(()=>{cp.execFileSync=old;});
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'yuris-'));fs.mkdirSync(path.join(dir,'pac'));
 fs.writeFileSync(path.join(dir,'pac','ysbin.ypf'),ypf(['ysbin\\yst00001.ybn']));
 const patch=ypf(['ysbin\\yst00001.ybn','cgsys\\name\\a.png']);fs.writeFileSync(path.join(dir,'update1.ypf'),patch);
 fs.writeFileSync(path.join(dir,'game.exe'),'');
 assert.equal(jr.detect(dir).state,'none','no Chinese patch marker: official update archives stay untouched');
 fs.writeFileSync(path.join(dir,'gamecn1.1.exe'),'');
 const d=jr.detect(dir);assert.equal(d.state,'restorable');assert.equal(d.adapter,'yuris-update');
 assert.equal(jr.apply(dir).applied,1);assert.ok(!fs.existsSync(path.join(dir,'update1.ypf')));assert.equal(jr.detect(dir).state,'applied');
 assert.equal(jr.restore(dir).restored,1);assert.ok(fs.readFileSync(path.join(dir,'update1.ypf')).equals(patch));assert.equal(jr.detect(dir).state,'restorable');
 fs.rmSync(dir,{recursive:true,force:true,maxRetries:10,retryDelay:150});
});
