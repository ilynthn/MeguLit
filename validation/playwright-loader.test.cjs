// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* The browser tests load playwright-core only through validation/helpers/playwright.cjs. CI had no playwright-core and
   every one of them skipped its browser part on every run, unnoticed. Under CI the helper must fail the file instead of
   letting it skip; on a developer machine without playwright-core it still throws so the test can skip. */
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const { spawnSync, execFileSync } = require('node:child_process');
const root = path.join(__dirname, '..');
const helper = path.join(__dirname, 'helpers', 'playwright.cjs');

const load = env => spawnSync(process.execPath, ['-e', `try{require(${JSON.stringify(helper)});console.log('LOADED')}catch(e){console.log('THREW '+e.message)}`],
  { encoding: 'utf8', windowsHide: true, env: { ...process.env, CI: '', MEGULIT_PLAYWRIGHT: path.join(root, 'no-such-playwright-core'), ...env } });

test('under CI a missing playwright-core fails the test file instead of skipping it', () => {
  const r = load({ CI: 'true' });
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.doesNotMatch(r.stdout, /THREW|LOADED/, 'the caller\'s catch must not see an error it can turn into a skip');
  assert.match(r.stderr, /::error::playwright-core not found/);
});

test('on a developer machine a missing playwright-core throws, so the test can skip its browser part', () => {
  const r = load({ CI: '' });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^THREW playwright-core not found .*npm ci --ignore-scripts/m);
});

test('no test loads playwright-core around the helper', () => {
  const files = execFileSync('git', ['ls-files', 'validation'], { cwd: root, encoding: 'utf8', windowsHide: true }).split('\n')
    .filter(f => /\.c?js$/.test(f) && f !== 'validation/helpers/playwright.cjs' && f !== 'validation/playwright-loader.test.cjs');
  const direct = files.filter(f => /require\([^)]*['"](?:[^'"]*\/)?playwright-core['"]/.test(fs.readFileSync(path.join(root, f), 'utf8'))
    && !/original-scan-[a-z-]+-integration\.cjs$/.test(f)); // manual scripts with their own ORIGINAL_SCAN_PLAYWRIGHT, not run by CI
  assert.deepEqual(direct, [], 'load it with require(\'./helpers/playwright.cjs\') so CI cannot skip it silently');
  const users = files.filter(f => /require\('[./]*helpers\/playwright\.cjs'\)/.test(fs.readFileSync(path.join(root, f), 'utf8')));
  assert.ok(users.length >= 60, `${users.length} files use the helper`);
});

test('CI installs the pinned playwright-core and points the helper at it', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'tools', 'playwright', 'package.json'), 'utf8'));
  const lock = JSON.parse(fs.readFileSync(path.join(root, 'tools', 'playwright', 'package-lock.json'), 'utf8'));
  assert.match(pkg.devDependencies['playwright-core'], /^\d+\.\d+\.\d+$/, 'an exact version');
  assert.equal(lock.packages['node_modules/playwright-core'].version, pkg.devDependencies['playwright-core']);
  const ci = fs.readFileSync(path.join(root, '.github', 'workflows', 'ci.yml'), 'utf8');
  const tests = ci.slice(ci.indexOf('\n  tests:'), ci.indexOf('\n  full-build:'));
  assert.match(tests, /working-directory: tools\/playwright[\s\S]*?npm ci --ignore-scripts[\s\S]*?MEGULIT_PLAYWRIGHT=/);
});

test('under CI the helper finds playwright-core', { skip: !process.env.CI && 'only checked on CI' }, () => {
  assert.equal(typeof require('./helpers/playwright.cjs').chromium?.launch, 'function');
});
