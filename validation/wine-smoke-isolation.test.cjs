// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('node:assert/strict');
const {spawnSync} = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

test('direct Windows smoke verification starts its fixture on a separate private desktop',
  {skip: process.platform !== 'win32'}, t => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit smoke isolation '));
    t.after(() => fs.rmSync(root, {recursive: true, force: true, maxRetries: 5}));
    const folder = path.join(root, '32');
    fs.mkdirSync(folder);
    const fixture = path.join(folder, 'WineReaderFixture.exe');
    const compiler = path.join(process.env.SystemRoot, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
    const source = path.join(root, 'DesktopProbe.cs');
    // This probe has no window. Capture the caller's desktop separately so the
    // assertion also works when CI has already isolated the test runner itself.
    fs.writeFileSync(source, `using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
class DesktopProbe {
    [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
    [DllImport("user32.dll")] static extern IntPtr GetThreadDesktop(uint thread);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)]
    static extern bool GetUserObjectInformation(IntPtr handle, int index, StringBuilder value, int bytes, out int needed);
    static int Main(string[] args) {
        int needed;
        var name = new StringBuilder(256);
        if (!GetUserObjectInformation(GetThreadDesktop(GetCurrentThreadId()), 2, name, name.Capacity * 2, out needed)) return 1;
        File.WriteAllText(args.Length == 0 ? "caller.txt" : "fixture.txt", name.ToString());
        return args.Length == 0 ? 0 : 17;
    }
}`);
    function run(exe, args) {
      const result = spawnSync(exe, args, {cwd: root, encoding: 'utf8', windowsHide: true, timeout: 30000});
      if (result.error) throw result.error;
      return result;
    }
    const build = run(compiler, ['/nologo', '/target:exe', '/out:' + fixture, source]);
    assert.equal(build.status, 0, build.stdout + build.stderr);
    assert.equal(run(fixture, []).status, 0);
    const verify = path.resolve(__dirname, '../tools/wine-smoke/verify.cjs');
    const result = run(process.execPath, [verify, root, '32']);
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /fixture exit/);
    const desktop = file => fs.readFileSync(path.join(root, file), 'utf8');
    assert.notEqual(desktop('fixture.txt'), desktop('caller.txt'), 'fixture reused caller desktop');
    assert.match(desktop('fixture.txt'), /^MeguLitTest-[0-9a-f]{32}$/i);
  });
