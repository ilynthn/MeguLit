// SPDX-License-Identifier: GPL-3.0-or-later
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

test('unsigned release refuses changed and untracked package inputs before building', {
  skip: process.platform !== 'win32' || spawnSync('git', ['--version']).status !== 0,
}, t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'release-inputs-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const put = (name, data) => {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), data);
  };
  const git = (...args) => execFileSync('git', args, { cwd: dir, windowsHide: true });
  for (const name of ['tools/Release.ps1', 'tools/release-signing.ps1']) {
    put(name, fs.readFileSync(path.join(__dirname, '..', name)));
  }
  fs.appendFileSync(path.join(dir, 'tools/release-signing.ps1'), "\nfunction Get-ReleaseSignablePaths { 'MeguLit.exe' }\n");
  // Release.ps1 builds The Seed index before packing: the real tool and the rule sources it loads (seed.RULES)
  for (const name of ['tools/seed-index.cjs', ...require('../core/profiles/seed.cjs').RULES.map(f => 'core/' + f)]) {
    put(name, fs.readFileSync(path.join(__dirname, '..', name)));
  }
  put('The Seed/README.md', 'fixture');
  put('tools/adapt-component-release-keys.cjs', '');
  put('tools/native-stale.cjs', '');
  put('tools/package-vc-runtime.ps1', 'function New-VcRuntimeReleaseFiles { @{} }');
  put('tools/package-text-detect.ps1', "function New-TextDetectReleaseFiles($d) { $f = Join-Path $d 'det.onnx'; Set-Content -LiteralPath $f fixture; @{ 'native/text-detect/ch_PP-OCRv4_det_infer.onnx' = $f; 'native/text-detect/japan_PP-OCRv4_rec_infer.onnx' = $f } }");
  put('tools/package-text-erase.ps1', "function New-TextEraseReleaseFiles($d) { $f = Join-Path $d 'aot.onnx'; Set-Content -LiteralPath $f fixture; @{ 'native/text-erase/aot.onnx' = $f } }");
  put('tools/Build.ps1', 'Set-Content MeguLit.exe built');
  put('tools/release-assets.ps1', '');
  put('tools/publish-signed-release.ps1', '');
  put('web/about.js', "export const VERSION='2.0.0';");
  put('setup/Install MeguLit.cmd', 'original');
  put('desktop/Cargo.toml', 'version = "2.0.0"');
  put('desktop/Cargo.lock', 'name = "megulit"\nversion = "2.0.0"');
  put('desktop/tauri.conf.json', '{"version": "2.0.0"}');
  put('README.md', 'release');
  const history = JSON.stringify([{ date: '2026-12-04', text: '2.0.0：更新内容' }]);
  put('site/public/assets/updates.json', history);
  put('WebView2Loader.dll', 'tracked test loader');
  put('.gitignore', '*.exe\n*.local\nweb/reader/modules/local-font.js\n/The Seed/index.json\n');
  put('docs/release-notes.md', 'zh\n---\nen');
  // Release.ps1 reads the Unity text plugin pack list and refuses a package without its files
  put('setup/unity-text/LICENSES.txt', 'fixture');
  put('setup/unity-text/pack.json', JSON.stringify({ files: [{ path: 'LICENSES.txt', size: 7 }] }));
  put('run.ps1', `function Invoke-RestMethod {
  if (-not $env:PACKAGE_STAGE) { throw 'reached previous release lookup' }
  $asset = 'MeguLit-v1.0.0-win-x64.zip'
  $previous = Join-Path $env:TEMP "megulit-release-1.0.0/$asset"
  if (-not (Test-Path $previous)) {
    [void][IO.Directory]::CreateDirectory((Split-Path $previous))
    $old = [IO.Compression.ZipFile]::Open($previous, 'Create')
    try {
      foreach ($name in 'payload.txt','legacy.local','WebView2Loader.dll','web/reader/modules/local-font.js') { [void]$old.CreateEntry("MeguLit/$name") }
    } finally { $old.Dispose() }
  }
  @{tag_name='v1.0.0'; name='v1.0.0'; assets=@(@{name=$asset;digest='sha256:'+(Get-FileHash $previous).Hash.ToLowerInvariant()})}
}
& ./tools/Release.ps1 -Unsigned -Version 2.0.0 -Notes docs/release-notes.md`);
  git('init', '-qb', 'main');
  git('add', '.');
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'fixture');
  git('remote', 'add', 'origin', '.');
  const env = { ...process.env, TEMP: dir, GH_TOKEN: 'fixture', MEGULIT_ROOT: dir, MEGULIT_WORK: dir };
  delete env.PSModulePath;
  const run = (packageStage = '') => spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'run.ps1'],
    { cwd: dir, windowsHide: true, env: { ...env, PACKAGE_STAGE: packageStage }, encoding: 'utf8' }).stderr;
  put('notes-local.md', 'local notes');
  put('native/HookBridge.exe', 'build output');
  assert.match(run(), /reached previous release lookup/);
  for (const name of ['core/new.cjs', 'services/new.cjs', 'web/new.js', 'setup/new.ps1', 'The Seed/new.json', 'setup/Install MeguLit.cmd']) {
    put(name, 'local change');
    const error = run();
    assert.match(error, /Uncommitted program files/, name + ': ' + error);
    assert.ok(error.includes(name), error);
    if (name.endsWith('.cmd')) git('restore', '--', name);
    else fs.unlinkSync(path.join(dir, name));
  }
  for (const name of ['payload.txt', 'legacy.local', 'WebView2Loader.dll']) {
    put(name, 'local override');
    const error = run('package');
    assert.match(error, /Uncommitted program files/);
    assert.ok(error.includes(name), error);
    if (name.endsWith('.dll')) git('restore', '--', name);
    else fs.unlinkSync(path.join(dir, name));
  }
  // The ignored build output and the unchanged loader get through both guards and into the ZIP; so does the reader's
  // local-font.js, which the build writes from tracked sources (1.4.29 was refused over it).
  put('web/reader/modules/local-font.js', '// No optional local font asset was found');
  assert.match(run('package'), /Package has no setup\/setup-vc-runtime.ps1/);
  const archive = fs.readdirSync(dir, { recursive: true }).find(name => path.basename(name) === 'MeguLit-v2.0.0-win-x64.zip');
  const packed = execFileSync(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe'), ['-tf', path.join(dir, archive)], { encoding: 'utf8', windowsHide: true });
  assert.ok(packed.includes('MeguLit/Install MeguLit.cmd'), 'the installer entry point is at the top of the package');
  assert.ok(!packed.includes('MeguLit/setup/Install MeguLit.cmd'), 'and only there');
  /* Windows 自带的 tar（bsdtar）。Git Bash 里 PATH 上先是 GNU tar，它把 C:\ 开头的路径当成远程主机「C」（tar: Cannot connect to C: resolve failed） */
  assert.equal(execFileSync(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe'), ['-xOf', path.join(dir, archive), 'MeguLit/setup/site-updates.json'],
    { encoding: 'utf8', windowsHide: true }), history);
});
