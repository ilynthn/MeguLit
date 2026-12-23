// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const {SUITES, select, outputs, pattern} = require('../tools/macos/ci-suites.cjs');

const root = path.join(__dirname, '..');

test('a change starts only the macOS suites whose tests use the changed files', () => {
  assert.deepEqual(select(['HANDOFF.md', 'README.md', 'web/home.css']), []);
  assert.deepEqual(select(['web/settings.js']), ['host']);
  assert.deepEqual(select(['desktop/src/main.rs']), ['shell', 'reader', 'bundle']);
  assert.deepEqual(select(['desktop/macos/ReaderPanel.m']), ['shell', 'reader', 'wine', 'bundle']);
  assert.deepEqual(select(['web/reader/modules/hook-reader.js']), ['reader', 'wine']);
  assert.deepEqual(select(['web/reader/modules/backlog.js']), ['reader']);
  assert.deepEqual(select(['native/HookBridge.cs']), ['wine']);
  assert.deepEqual(select(['core/anki.cjs', 'services/anki-actions.cjs']), ['host']);
  assert.deepEqual(select(['setup/runtime.json']), ['learning']);
  assert.deepEqual(select(['.github/workflows/macos.yml']), Object.keys(SUITES));
});

test('files the macOS builds and pages never read start nothing', () => {
  // Compiled only on Windows (#[cfg(windows)] in desktop/src/main.rs), and reader pages the WKWebView test never opens.
  for (const file of ['desktop/src/window_chrome.rs', 'desktop/src/webview_recovery/locks.rs', 'desktop/src/runtime_setup.rs',
    'desktop/examples/bootstrap-probe.rs', 'web/reader/library.html', 'web/reader/panel-preview.js',
    'tools/wine-smoke/build-hide.cmd', 'tools/wine-smoke/verify.cjs']) assert.deepEqual(select([file]), [], file);
  const main = fs.readFileSync(path.join(root, 'desktop/src/main.rs'), 'utf8');
  for (const mod of ['webview_recovery', 'browser_access', 'reader_pointer', 'window_chrome'])
    assert.match(main, new RegExp(`#\\[cfg\\(windows\\)\\]\\s*mod ${mod};`));
  assert.match(main, /#\[cfg\(not\(target_os = "macos"\)\)\]\s*mod runtime_setup;/);
});

test('ordinary pull requests use Apple silicon, release packaging adds Intel for the bundle', () => {
  assert.deepEqual(JSON.parse(outputs(select(['desktop/macos/ReaderPanel.m']), {intel:false}).runners), ['macos-15']);
  assert.deepEqual(JSON.parse(outputs(Object.keys(SUITES), {intel:false}).runners), ['macos-15']);
  for (const file of ['tools/macos/package-dev-app.sh','tools/macos/MeguLit-macOS-Install.md','.github/workflows/macos.yml']) {
    const suites = select([file]);
    assert.ok(suites.includes('bundle'));
    assert.deepEqual(JSON.parse(outputs(suites, {intel:true}).runners), ['macos-15', 'macos-15-intel']);
  }
  assert.deepEqual(JSON.parse(outputs(Object.keys(SUITES), {intel:true}).runners), ['macos-15', 'macos-15-intel']);
  assert.deepEqual(JSON.parse(outputs(['host'], {intel:true}).runners), ['macos-15']);
  const none = outputs([], {intel:true});
  assert.equal(none.any, false);
  assert.equal(none.runners, '[]');
});

test('a draft pull request starts no macOS machine, and its checks run when it is ready for review', () => {
  const workflow = fs.readFileSync(path.join(root, '.github/workflows/macos.yml'), 'utf8').replace(/\r\n/g, '\n');
  const trigger = workflow.match(/\n  pull_request:\n([\s\S]*?)\n  push:/)[1];
  assert.match(trigger, /types: \[[^\]]*\bsynchronize\b[^\]]*\bready_for_review\b[^\]]*\]/);
  const jobs = workflow.slice(workflow.indexOf('\njobs:\n')).split(/\n(?=  [a-z][\w-]*:\n)/).slice(1);
  const [first, ...rest] = jobs;
  assert.match(first, /^  changes:\n/);
  assert.match(first, /\n    if: .*!\(github\.event_name == 'pull_request' && github\.event\.pull_request\.draft\)/);
  assert.ok(rest.length >= 3);
  for (const job of rest) assert.match(job, /\n    needs: (?:changes|\[[^\]]*\bchanges\b[^\]]*\])\n/, job.split('\n')[0]);
});

test('every file pattern still names a file in the repository', () => {
  const files = execFileSync('git', ['ls-files'], {cwd:root, encoding:'utf8'}).split('\n').filter(Boolean);
  for (const [suite, globs] of Object.entries(SUITES)) for (const glob of globs) {
    if (glob.startsWith('!')) continue;
    assert.ok(files.some(file => pattern(glob).test(file)), `${suite}: ${glob}`);
  }
});
