// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* #3076, #2007：第一次打开时的安装窗口被用户关掉，程序退出，却记成「运行组件不可用」的启动失败自动上报。用户自己关的不是故障；下载或安装真的
   没成功还照样上报。这里跑安装脚本里决定退出码的那个函数，和桌面程序里读退出码的那个文件（desktop/src/setup_outcome.rs，用 rustc 单独编译）。
   整个安装窗口的流程在 setup-flow.test.cjs。 */
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { spawnSync } = require('node:child_process');
const ROOT = path.join(__dirname, '..');

test('安装窗口：用户关掉是 2，失败是 1', { skip: process.platform !== 'win32' && 'Windows only' }, () => {
  const script = fs.readFileSync(path.join(ROOT, 'setup/setup-runtime.ps1'), 'utf8');
  const fn = /^function Get-SetupExitCode \{.*\}\r?$/m.exec(script)?.[0];
  assert.ok(fn, '关掉窗口和安装失败用的是同一个退出码');
  const cases = [['', true, 2], ['failed', true, 1], ['', false, 1]];
  const command = [fn, ...cases.map(([mode, closed]) => `$script:mode='${mode}'; $script:cancelRequested=$${closed}; Get-SetupExitCode`)].join('\n');
  const run = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], { encoding: 'utf8', windowsHide: true });
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(run.stdout.trim().split(/\s+/).map(Number), cases.map(c => c[2]));
  assert.match(script, /\} else \{ \$code = Get-SetupExitCode; [^\n]*exit \$code \}\s*$/, '窗口关掉后用这个退出码结束');
});

const tools = process.env.MEGULIT_BUILD_TOOLS || path.join(ROOT, '..', 'build-tools');
const rustc = [process.env.MEGULIT_RUSTC, path.join(tools, 'cargo/bin/rustc.exe'), path.join(os.homedir(), '.cargo/bin/rustc.exe')].find(file => file && fs.existsSync(file));
test('桌面程序：只有真失败才算启动失败', { skip: process.platform !== 'win32' ? 'Windows only' : !rustc ? 'rustc not found' : false }, () => {
  const temp = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'megulit-setup-outcome-'));
  try {
    const exe = path.join(temp, 'setup-outcome-test.exe'), env = { ...process.env, PATH: path.dirname(rustc) + path.delimiter + process.env.PATH };
    if (fs.existsSync(path.join(tools, 'rustup'))) env.RUSTUP_HOME ||= path.join(tools, 'rustup');
    if (fs.existsSync(path.join(tools, 'cargo'))) env.CARGO_HOME ||= path.join(tools, 'cargo');
    const build = spawnSync(rustc, ['--edition', '2021', '--test', path.join(ROOT, 'desktop/src/setup_outcome.rs'), '-o', exe], { encoding: 'utf8', windowsHide: true, env, cwd: temp });
    assert.equal(build.status, 0, build.stderr);
    const run = spawnSync(exe, [], { encoding: 'utf8', windowsHide: true });
    assert.equal(run.status, 0, run.stdout + run.stderr);
    assert.match(run.stdout, /test result: ok\. 2 passed/);
  } finally { fs.rmSync(temp, { recursive: true, force: true }); }
  const main = fs.readFileSync(path.join(ROOT, 'desktop/src/main.rs'), 'utf8');
  assert.match(main, /Setup::Left => \{ yui::mark\("closed"\); return; \}/, '用户自己关的记作正常关闭');
});
