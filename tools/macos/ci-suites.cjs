// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// Which macOS checks a change needs. .github/workflows/macos.yml runs every selected suite on one macOS machine
// (release packaging PRs and pushes to main also run the Intel suites; release branches, tags and manual
// runs select everything). Each list names the files its test actually builds, stages, loads or runs.
// Patterns follow GitHub's paths syntax: * stays inside one folder, ** crosses folders, and a later
// pattern that starts with ! takes a file back out.

// desktop/ minus the files compiled only on Windows (main.rs gates them with #[cfg(windows)] or
// #[cfg(not(target_os = "macos"))]) and the Windows-only example and schema.
const DESKTOP_MAC = [
  'desktop/**',
  '!desktop/src/webview_recovery.rs',
  '!desktop/src/webview_recovery/**',
  '!desktop/src/browser_access.rs',
  '!desktop/src/runtime_setup.rs',
  '!desktop/src/reader_pointer.rs',
  '!desktop/src/window_chrome.rs',
  '!desktop/examples/**',
  '!desktop/gen/schemas/windows-schema.json',
];
// tools/macos/stage-shell.sh and the scripts it runs.
const STAGE_SHELL = [
  'tools/macos/stage-shell.sh',
  'tools/macos/stage-dictionaries.sh',
  'tools/macos/build-key-vault.sh',
  'core/macos/KeyVault.swift',
];
const ALWAYS = ['.github/workflows/macos.yml', 'tools/macos/ci-suites.cjs'];

const SUITES = {
  // ReaderPanel tests, the WKWebView host with the Node broker, and Vision OCR.
  shell: [
    ...DESKTOP_MAC, ...STAGE_SHELL,
    'services/macos/capture.cjs',
    'services/cardinal/screen-ocr.cjs',
    'validation/macos-capture-vision.test.cjs',
  ],
  // Two Japanese pages through the native source into the reader page (web/reader/index.html) in WKWebView.
  reader: [
    ...DESKTOP_MAC, ...STAGE_SHELL,
    'core/hook-reader.js',
    'services/macos/*source.cjs',
    'services/macos/reader-events.cjs',
    'services/runtime.cjs',
    'tools/macos/test-reader-source.cjs',
    'validation/macos-reader-events.test.cjs',
    // index.html, its scripts and the modules in module-list.js. These pages never load into it:
    'web/reader/**',
    '!web/reader/library.html',
    '!web/reader/library-bootstrap.js',
    '!web/reader/library-host.css',
    '!web/reader/panel-preview.*',
    '!web/reader/replay-probe.js',
    '!web/reader/modules.json',
  ],
  // A real Win32 game under Wine read by the native reader (both architectures).
  wine: [
    'tools/wine-smoke/build-bridge.ps1',
    'tools/wine-smoke/build-window-fixture.cmd',
    'tools/wine-smoke/Fixture.c',
    'tools/wine-smoke/FixturePixels.cpp',
    'tools/wine-smoke/GdiRedrawReplay.cs',
    'native/HookBridge.cs',
    'native/HookSourceFrames.cs',
    'native/macos/**',
    'tools/macos/wine-e2e.cjs',
    'tools/macos/stage-shell.sh',
    'tools/macos/stage-dictionaries.sh',
    'desktop/macos/**',
    'desktop/src/macos_reader.rs',
    'services/macos/**',
    'web/reader/modules/hook-reader.js',
  ],
  // The developer .app: release build, bundled Python and Windows bridge, moved and relaunched (both architectures).
  bundle: [
    ...DESKTOP_MAC, ...STAGE_SHELL,
    'tools/macos/package-dev-app.sh',
    // the top bar clicked with a real mouse, and what decides whether its dialogs are drawn:
    'tools/macos/test-top-bar.sh',
    'web/idle-gate.js',
    'web/grimoire.js',
    'web/feedback-ui.js',
    'tools/macos/MeguLit-macOS-Install.md',
    'tools/macos/stage-dev-runtime.sh',
    'tools/macos/test-open-download.sh',
    'tools/wine-smoke/build-bridge.ps1',
    'native/macos/**',
    'core/macos-reading.cjs',
    'vendor/app/reading-requirements.lock.txt',
    'docs/macos-wine.md',
  ],
  // Anki, translation and secrets on native Node, and the Keychain vault.
  host: [
    'core/macos/**',
    'core/anki*.cjs',
    'core/local-llm.cjs',
    'core/secrets.cjs',
    'core/services.cjs',
    'core/v4-config.cjs',
    'services/anki-actions.cjs',
    'services/runtime.cjs',
    'services/settings.cjs',
    'web/path-picker.js',
    'web/settings.js',
    'web/translation-settings.js',
    'web/anki-review.js',
    'tools/macos/tests/service-settings-screens.cjs',
    'tools/macos/build-key-vault.sh',
    'tools/macos/tests/KeyVaultTests.swift',
    'validation/macos-host-services.test.cjs',
  ],
  // Offline tokenizing with the production dictionaries.
  learning: [
    'core/macos-reading.cjs',
    'core/learning-native.cjs',
    'core/python-installer.cjs',
    'core/reading-worker.py',
    'validation/macos-learning.test.cjs',
    'tools/macos/stage-dictionaries.sh',
    'setup/runtime.json',
  ],
};
for (const name of Object.keys(SUITES)) SUITES[name] = [...ALWAYS, ...SUITES[name]];
// Suites that also run on the Intel runner.
const INTEL = ['wine', 'bundle'];

function pattern(glob) {
  let source = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*' && glob[i + 1] === '*') {
      i++;
      if (glob[i + 1] === '/') { i++; source += '(?:.*/)?'; } else source += '.*';
    } else if (c === '*') source += '[^/]*';
    else if (c === '?') source += '[^/]';
    else source += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp('^' + source + '$');
}
const compiled = Object.fromEntries(Object.entries(SUITES).map(([name, globs]) => [name,
  globs.map(g => g.startsWith('!') ? {exclude:true, re:pattern(g.slice(1))} : {exclude:false, re:pattern(g)})]));

function matches(suite, file) {
  let hit = false;
  for (const {exclude, re} of compiled[suite]) if (re.test(file)) hit = !exclude;
  return hit;
}

function select(files) {
  return Object.keys(SUITES).filter(suite => files.some(file => matches(suite, file)));
}

// Outputs for macos.yml: one true/false per suite, plus the runners to start.
function outputs(selected, {intel}) {
  const out = Object.fromEntries(Object.keys(SUITES).map(name => [name, selected.includes(name)]));
  const runners = selected.length ? ['macos-15'] : [];
  if (intel && selected.some(name => INTEL.includes(name))) runners.push('macos-15-intel');
  out.pe = out.wine || out.bundle;
  out.runners = JSON.stringify(runners);
  out.any = runners.length > 0;
  return out;
}

module.exports = {SUITES, INTEL, select, outputs, matches, pattern};

if (require.main === module) {
  // node tools/macos/ci-suites.cjs all [--intel]
  // node tools/macos/ci-suites.cjs diff <base> <head> [--intel]
  const args = process.argv.slice(2);
  const intel = args.includes('--intel');
  const [mode, base, head] = args.filter(a => a !== '--intel');
  let selected;
  if (mode === 'all') selected = Object.keys(SUITES);
  else if (mode === 'diff' && base && head) {
    const files = require('node:child_process').execFileSync('git', ['diff', '--name-only', '--no-renames', base, head],
      {encoding:'utf8'}).split('\n').filter(Boolean);
    selected = select(files);
    console.log(`${files.length} changed files`);
  } else {
    console.error('Usage: ci-suites.cjs all|diff <base> <head> [--intel]');
    process.exit(2);
  }
  const out = outputs(selected, {intel});
  const lines = Object.entries(out).map(([k, v]) => `${k}=${v}`);
  console.log(lines.join('\n'));
  if (process.env.GITHUB_OUTPUT) require('node:fs').appendFileSync(process.env.GITHUB_OUTPUT, lines.join('\n') + '\n');
}
