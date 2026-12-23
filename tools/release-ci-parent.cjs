// SPDX-License-Identifier: GPL-3.0-or-later
// Print the mainline parent only when all commits introduced since it are release metadata.
const { execFileSync } = require('node:child_process');
const git = (...args) => execFileSync('git', args, { windowsHide: true });
const notes = new Set(['docs/release-notes.md', 'site/public/assets/updates.json', 'HANDOFF.md', 'docs/HANDOFF-done.md']);

// Keep every byte outside the release version slots, including whitespace and line endings.
// The prefix capture binds Cargo versions to the application's own package.
const versionSlots = new Map([
  ['web/about.js', /^(export const VERSION=')\d+\.\d+\.\d+(?:[a-z]|-beta\.\d+)?(?=';)/m],
  ['desktop/Cargo.toml', /^(\[package\]\r?\nname = "megulit"\r?\nversion = ")\d+\.\d+\.\d+(?="$)/m],
  ['desktop/Cargo.lock', /^(\[\[package\]\]\r?\nname = "megulit"\r?\nversion = ")\d+\.\d+\.\d+(?="$)/m],
  ['desktop/tauri.conf.json', /^(  "version": ")\d+\.\d+\.\d+(?=",?$)/m],
  ['README.md', /(下载 v|MeguLit-v(?=\d+\.\d+\.\d+-win-x64-setup\.exe))\d+\.\d+\.\d+/g],
]);

function versionOnly(path, before, after) {
  const slot = versionSlots.get(path);
  if (!slot) return false;
  const read = id => new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(git('cat-file', 'blob', id));
  const oldText = read(before);
  const newText = read(after);
  if (oldText.includes('\0') || newText.includes('\0')) return false;
  if (path === 'desktop/tauri.conf.json' && JSON.parse(oldText).version === JSON.parse(newText).version) return false;
  return oldText.replace(slot, '$1\0') === newText.replace(slot, '$1\0');
}

function metadataCommit(commit, parent) {
  const revisions = parent ? [parent, commit] : ['--root', commit];
  const entries = git('diff-tree', '--no-commit-id', '--raw', '--no-abbrev', '--no-renames', '--ignore-submodules=none', '-r', '-z', ...revisions)
    .toString('utf8').split('\0');
  for (let i = 0; i < entries.length - 1; i += 2) {
    const [oldMode, newMode, before, after, status] = entries[i].slice(1).split(' ');
    const path = entries[i + 1];
    if (notes.has(path) && [oldMode, newMode].every(mode => mode === '000000' || mode === '100644')) continue;
    if (status !== 'M' || oldMode !== '100644' || newMode !== oldMode || !versionOnly(path, before, after)) return false;
  }
  return true;
}

const commit = process.argv[2];
const [, parent, mergeParent] = git('rev-list', '--parents', '-1', commit).toString().trim().split(' ');
if (parent) {
  // For a merge, inspect side-branch commits too, including changes reverted before the merge.
  const introduced = mergeParent
    ? git('rev-list', '--parents', parent + '..' + commit).toString().trim().split('\n').map(line => line.split(' '))
    : [[commit, parent]];
  if (introduced.every(([sha, firstParent]) => metadataCommit(sha, firstParent))) console.log(parent);
}
