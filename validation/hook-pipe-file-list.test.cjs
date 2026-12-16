// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {describe,it} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const {execFile} = require('node:child_process');
const run = require('node:util').promisify(execFile);
const {findRoslynCompiler} = require('./helpers/roslyn-compile.cjs');

const native = path.join(__dirname,'../native/megulithook');
describe('a disconnected host cannot grow the file list or start a partial session',
  {skip:process.platform!=='win32',concurrency:true}, () => {
  for(const arch of ['x86','x64']) it(arch, async t => {
    const tmp = fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP || os.tmpdir(),'pipe-file-list-'));
    t.after(() => fs.rmSync(tmp,{recursive:true,force:true}));
    const source = fs.readFileSync(path.join(native,'main.cc'),'utf8');
    const handshake = source.match(/^void CommunicationInitialize\([^]*?^\}/m);
    assert.ok(handshake,'production connection handshake');
    fs.writeFileSync(path.join(tmp,'handshake.inc'),handshake[0]);
    fs.copyFileSync(path.join(native,'selftest','pipe-file-list.cpp'),path.join(tmp,'replay.cpp'));
    const vs = process.env.MEGULIT_VS || path.resolve(path.dirname(findRoslynCompiler()),'../../../../Common7/Tools/VsDevCmd.bat');
    fs.writeFileSync(path.join(tmp,'build.cmd'),[
      '@echo off','call "%MEGULIT_VS%" -arch='+arch+' -host_arch=x64 -no_logo >nul || exit /b 1',
      'cl /nologo /std:c++17 /EHsc /utf-8 replay.cpp /Fe:replay.exe',''
    ].join('\r\n'));
    const opts = {cwd:tmp,windowsHide:true,encoding:'utf8',env:{...process.env,MEGULIT_VS:vs,MEGULIT_WORK:tmp,MEGULIT_ROOT:tmp}};
    await run('cmd.exe',['/d','/c','.\\build.cmd'],opts);
    const {stdout} = await run(path.join(tmp,'replay.exe'),[],opts);
    assert.match(stdout,/Reconnect sees only the new files/);
  });
});
