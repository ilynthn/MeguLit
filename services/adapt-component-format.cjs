// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const packs = require('./adapter-packs.cjs');
const keys = require('./adapt-component-keys.json').keys;

const catalogName = 'adapt-components.json';
const maxCatalog = 1024 * 1024;
const maxArchive = 32 * 1024 * 1024;
// Native files a pack may replace, at their installed paths. Each has one per-launch consumer (services/adapt-components.cjs).
const nativeFiles = /^(?:native\/megulit-engine\.exe|runtime\/megulithook\/MeguLitHook(?:32|64)\.dll|runtime\/unity-text\/MeguLitUnityText(?:\.IL2CPP)?\.dll)$/;
const semver = /^\d{1,8}\.\d{1,8}\.\d{1,8}(?:-[0-9A-Za-z]+(?:\.[0-9A-Za-z]+)*)?$/;
const lettered = /^(\d{1,8}\.\d{1,8}\.\d{1,8})([a-z])$/;
const validApp = v => typeof v === 'string' && v.length <= 64 && (semver.test(v) || lettered.test(v));
const releaseNumber = v => typeof v === 'string' && (/^[1-9]\d{0,7}$/.test(v) || semver.test(v));
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const objectKey = entry => 'files/' + entry.sha256 + '/megulit-adapt.zip';
const tag = ({engine,version}) => engine + '/' + version;
const scope = ({engine,work}) => work ? engine + ':' + work.vndb : engine;

function validId(id) {
  return typeof id === 'string' && id.length <= 64 && /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(id) &&
    !Object.hasOwn(Object.prototype, id) && !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/.test(id);
}
function jsPath(engine, rel) {
  const reader = 'services/original-engines/' + engine;
  return typeof rel === 'string' && (rel === 'core/profiles/engines/' + engine + '.cjs' || rel === reader + '.cjs' ||
    (rel.startsWith(reader + '-') && /^[a-z0-9]+(?:-[a-z0-9]+)*\.cjs$/.test(rel.slice(reader.length + 1))));
}
// The installed host a hook DLL must match (manifest.host.sha256), and the first MeguLit that loads native packages.
const hostPath = 'runtime/megulithook/MeguLitHost64.dll';
const nativeMinApp = '1.4.47';
function nativePath(rel) {
  return typeof rel === 'string' && nativeFiles.test(rel);
}
function appVersion(root) {
  // Release.ps1 stamps the displayed version in both fresh ZIPs (no update receipt) and lettered hotfixes.
  try {
    const about = fs.readFileSync(path.join(root, 'web', 'about.js'), 'utf8');
    const label = /^export const VERSION='([^']+)';/m.exec(about)?.[1];
    if (validApp(label)) return label;
  } catch { /* Earlier installations can use their existing version record. */ }
  return packs.appVersion(root);
}
function compareApp(a, b) {
  const x = lettered.exec(a), y = lettered.exec(b);
  return packs.semverCompare(x?.[1] || a, y?.[1] || b) || (x?.[2] || '').localeCompare(y?.[2] || '', 'en');
}
function checkTarget({minApp, maxApp, work}) {
  if (!validApp(minApp) || !validApp(maxApp) || compareApp(minApp, maxApp) > 0) throw Error('MANIFEST');
  if (work !== undefined && (!work || typeof work.vndb !== 'string' || !/^v[1-9]\d{0,7}$/.test(work.vndb) ||
      typeof work.title !== 'string' || !work.title.trim() || work.title.length > 180 || /[\x00-\x1f\x7f]/.test(work.title))) throw Error('WORK');
}
function checkApp(entry, app) {
  if (!validApp(app)) throw Error('MANIFEST');
  if (compareApp(app, entry.minApp) < 0) throw Error('APP_TOO_OLD');
  if (compareApp(app, entry.maxApp) > 0) throw Error('APP_TOO_NEW');
}
function checkSignature(signed, keyList = keys) {
  const result = packs.verifySignature(signed, keyList.filter(k => k.alg === 'ed25519' && !k.revoked));
  if (!result.ok) throw Error(result.error);
}
function checkCatalog(catalog, keyList = keys) {
  if (catalog?.schema !== 'megulit.adapt-component-feed' || catalog.format !== 1 ||
      !Number.isSafeInteger(catalog.revision) || catalog.revision < 1 || !Array.isArray(catalog.entries) ||
      catalog.entries.length > 2048) throw Error('CATALOG');
  checkSignature(catalog, keyList);
  const versions = new Map();
  for (const entry of catalog.entries) {
    if (!validId(entry?.engine) || !releaseNumber(entry.version) || entry.version.length > 64 ||
        typeof entry.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(entry.sha256) || !Number.isSafeInteger(entry.size) ||
        entry.size <= 0 || entry.size > maxArchive ||
        (entry.revoked !== undefined && typeof entry.revoked !== 'boolean') ||
        (entry.channel !== undefined && entry.channel !== 'test')) throw Error('CATALOG_ENTRY');
    checkTarget(entry);
    const previous = versions.get(entry.engine) || [];
    if (previous.some(v => !packs.semverCompare(entry.version, v))) throw Error('VERSION_CONFLICT');
    previous.push(entry.version);
    versions.set(entry.engine, previous);
  }
  return catalog;
}
module.exports = {catalogName, maxCatalog, maxArchive, keys, hash, tag, scope, objectKey, validId, releaseNumber,
  validApp, appVersion, jsPath, nativePath, hostPath, nativeMinApp, checkTarget, checkApp, compareApp, checkSignature, checkCatalog};
