// SPDX-License-Identifier: GPL-3.0-or-later
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync, execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const windowsGit = {
  skip: process.platform !== 'win32' || spawnSync('git', ['--version']).status !== 0,
};

function interruptedRelease(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'release-retry-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const root = path.join(dir, 'repo');
  const env = { ...process.env, TEMP: dir, GH_TOKEN: 'fixture', MEGULIT_ROOT: root, MEGULIT_WORK: dir };
  delete env.PSModulePath;
  const put = (name, data) => {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    fs.writeFileSync(path.join(root, name), data);
  };
  const fromRepo = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
  put('tools/Release.ps1', fromRepo('tools/Release.ps1'));
  put('tools/release-assets.ps1', fromRepo('tools/release-assets.ps1'));
  put('tools/release-ci-parent.cjs', fromRepo('tools/release-ci-parent.cjs'));
  put('tools/release-signing.ps1', fromRepo('tools/release-signing.ps1') + "\nfunction Get-ReleaseSignablePaths { 'MeguLit.exe' }\n");
  put('tools/publish-signed-release.ps1', fromRepo('tools/publish-signed-release.ps1') + '\n' + fromRepo('validation/helpers/release-retry-api.ps1'));
  // Release.ps1 builds The Seed index before packing: the real tool and the rule sources it loads (seed.RULES)
  for (const name of ['tools/seed-index.cjs', ...require('../core/profiles/seed.cjs').RULES.map(f => 'core/' + f)]) put(name, fromRepo(name));
  put('The Seed/README.md', 'fixture');
  put('tools/adapt-component-release-keys.cjs', '');
  put('tools/native-stale.cjs', '');
  put('tools/package-vc-runtime.ps1', 'function New-VcRuntimeReleaseFiles { @{} }');
  put('tools/package-text-detect.ps1', "function New-TextDetectReleaseFiles($d) { $f = Join-Path $d 'det.onnx'; Set-Content -LiteralPath $f fixture; @{ 'native/text-detect/ch_PP-OCRv4_det_infer.onnx' = $f; 'native/text-detect/japan_PP-OCRv4_rec_infer.onnx' = $f } }");
  put('tools/package-text-erase.ps1', "function New-TextEraseReleaseFiles($d) { $f = Join-Path $d 'aot.onnx'; Set-Content -LiteralPath $f fixture; @{ 'native/text-erase/aot.onnx' = $f } }");
  put('tools/package-setup-exe.ps1', `param($ZipPath, $OutputPath)
Copy-Item $ZipPath $OutputPath
Add-Content $OutputPath ([guid]::NewGuid().ToString())
Add-Content (Join-Path $env:TEMP packages.txt) (Get-FileHash $ZipPath).Hash`);
  put('tools/Build.ps1', 'Set-Content MeguLit.exe fixture');
  put('.gitignore', '*.exe\n/The Seed/index.json\n');
  put('web/about.js', "export const VERSION='2.0.0';");
  put('desktop/Cargo.toml', 'version = "2.0.0"');
  put('desktop/Cargo.lock', 'name = "megulit"\nversion = "2.0.0"');
  put('desktop/tauri.conf.json', '{"version": "2.0.0"}');
  put('site/public/assets/updates.json', JSON.stringify([{
    date: '2026-12-04', text: '2.0.0：更新说明', text_en: '2.0.0: Release notes', text_ja: '2.0.0：更新内容',
  }]));
  for (const name of ['README.md', 'setup/Install MeguLit.cmd', 'setup/setup-vc-runtime.ps1', 'setup/setup-runtime.ps1',
    'setup/vc-runtime.json', 'setup/uninstall.ps1', 'services/uninstall.cjs']) put(name, 'fixture');
  put('docs/release-notes.md', 'zh\n---\nen');
  // Release.ps1 reads the Unity text plugin pack list and refuses a package without its files
  put('setup/unity-text/LICENSES.txt', 'fixture');
  put('setup/unity-text/pack.json', JSON.stringify({ files: [{ path: 'LICENSES.txt', size: 7 }] }));
  const git = (...args) => execFileSync('git', args, { cwd: root, windowsHide: true });
  git('init', '-qb', 'main');
  git('add', '.');
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'fixture');
  git('remote', 'add', 'origin', '.');
  const run = () => spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'tools/Release.ps1',
    '-Version', '2.0.0', '-Notes', 'docs/release-notes.md', '-Unsigned'], { cwd: root, env, encoding: 'utf8', windowsHide: true });
  const first = run();
  assert.notEqual(first.status, 0);
  assert.match(first.stderr, /simulated interrupted upload/);
  const saved = fs.readdirSync(dir).find(name => name.startsWith('megulit-unsigned-'));
  const manifest = path.join(dir, saved, 'unsigned-release.json');
  const original = fs.readFileSync(manifest, 'utf8');
  const draftPath = path.join(dir, 'draft.json');
  const partialDraft = fs.readFileSync(draftPath, 'utf8');
  return { dir, put, git, run, original, manifest, draftPath, partialDraft, firstLog: first.stdout };
}

test('retry completes the same unsigned draft with the original installer and ZIP', windowsGit, t => {
  const { dir, run, original, manifest, draftPath, partialDraft, firstLog } = interruptedRelease(t);
  assert.match(firstLog, /build installer .*setup\.exe[\s\S]*hash release packages[\s\S]*saved verified files[\s\S]*verify .*setup\.exe \(\d+ bytes\)[\s\S]*locate v2\.0\.0/);
  for (const [section, key, mismatch] of [
    ['package', 'version', '2.0.1'], ['package', 'tag', 'v2.0.1'], ['package', 'sourceCommit', '0'.repeat(40)],
    ['package', 'hotfix', true], ['setup', 'name', 'different.exe'],
  ]) {
    const invalid = JSON.parse(original);
    invalid[section][key] = mismatch;
    fs.writeFileSync(manifest, JSON.stringify(invalid));
    const rejected = run();
    assert.notEqual(rejected.status, 0, key);
    assert.match(rejected.stderr, /Saved unsigned files belong to a different release/);
    assert.equal(fs.readFileSync(draftPath, 'utf8'), partialDraft, key);
  }
  fs.writeFileSync(manifest, original);
  const second = run();
  assert.equal(second.status, 0, second.stderr);
  const draft = JSON.parse(fs.readFileSync(draftPath, 'utf8'));
  assert.equal(draft.draft, false);
  assert.equal(draft.assets.length, 2);
  const packages = fs.readFileSync(path.join(dir, 'packages.txt'), 'utf8').trim().split(/\r?\n/);
  assert.equal(packages.length, 1, 'the retry packaged the release again');
  assert.equal(draft.assets.find(a => a.name.endsWith('.zip')).digest, 'sha256:' + packages[0].toLowerCase());
  const { setup } = JSON.parse(original);
  assert.equal(draft.assets.find(a => a.name === setup.name)?.digest, 'sha256:' + setup.sha256);
});

test('metadata-only advances publish the original saved bytes and keep their draft and tag commit', windowsGit, t => {
  const { dir, put, git, run, original, draftPath } = interruptedRelease(t);
  const saved = JSON.parse(original);
  put('HANDOFF.md', 'claim');
  git('add', '-f', 'HANDOFF.md');
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'claim');
  put('docs/release-notes.md', 'new notes\n---\nEnglish');
  git('add', '-f', 'docs/release-notes.md');
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'notes');
  const result = run();
  assert.equal(result.status, 0, result.stderr);
  const release = JSON.parse(fs.readFileSync(draftPath));
  assert.equal(release.draft, false);
  assert.equal(release.target_commitish, saved.package.sourceCommit);
  assert.equal(release.assets.find(a => a.name === saved.setup.name).digest, 'sha256:' + saved.setup.sha256);
  assert.equal(fs.readFileSync(path.join(dir, 'packages.txt'), 'utf8').trim().split(/\r?\n/).length, 1);
});

test('a program change even when reverted invalidates saved unsigned files', windowsGit, t => {
  const { dir, put, git, run, draftPath } = interruptedRelease(t);
  const commit = () => git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '-qam', 'program');
  put('services/uninstall.cjs', 'changed code');
  commit();
  put('services/uninstall.cjs', 'fixture');
  commit();
  // The operator discarded the old draft. The next release must now use the new build.
  fs.unlinkSync(draftPath);
  const result = run();
  assert.equal(result.status, 0, result.stderr);
  assert.equal(fs.readFileSync(path.join(dir, 'packages.txt'), 'utf8').trim().split(/\r?\n/).length, 2);
  assert.equal(JSON.parse(fs.readFileSync(draftPath)).target_commitish, git('rev-parse', 'HEAD').toString().trim());
});
