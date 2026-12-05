// SPDX-License-Identifier: GPL-3.0-or-later
import { pathToFileURL } from 'node:url';
import { IDLE_MS, LIMIT_MS, httpError, readJson, matchesAsset, sendStream } from '../site/mirror/src/release-transfer.mjs';
import { fileStream, uploadViaR2 } from './release-r2.mjs';
import { releaseHttp } from './release-http.mjs';

function transient(error) {
  return error.status == null || error.status >= 500 || [408, 410, 422, 429].includes(error.status);
}

export async function uploadReleaseAssets({ repo, releaseId, stagedHotfix, files, systemProxies }, {
  token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN, mirrorToken = process.env.MEGULIT_RELEASE_UPLOAD_TOKEN,
  api = 'https://api.github.com', uploads = 'https://uploads.github.com', log = console.log,
  idleMs = IDLE_MS, limitMs = LIMIT_MS, ...options
} = {}) {
  const route = '/repos/' + repo + '/releases/' + releaseId;
  const fetchImpl = releaseHttp(systemProxies);
  const headers = { authorization: 'Bearer ' + token, 'user-agent': 'megulit-release' };
  const metadata = async (method, url, signal) => readJson(await fetchImpl(api + url, {
    method, headers, signal,
  }));
  async function reconcile(file) {
    const signal = AbortSignal.timeout(idleMs);
    const release = await metadata('GET', route, signal);
    // GitHub omitted the 1.4.33 starter from release.assets but returned it from List release assets.
    let existing;
    for (let page = 1; ; page++) {
      const assets = await metadata('GET', route + '/assets?per_page=100&page=' + page, signal);
      existing = assets.find(a => a.name === file.name);
      if (existing || assets.length < 100) break;
    }
    if (matchesAsset(existing, file)) return true;
    if (release.draft !== !stagedHotfix || (stagedHotfix && !file.name.startsWith('next-')))
      throw httpError(409, 'Release state changed; refusing to replace ' + file.name);
    if (existing) {
      if (existing.state !== 'starter') throw httpError(409, 'GitHub digest or size differs for ' + file.name);
      log(file.name + ' removing incomplete starter ' + existing.id);
      await metadata('DELETE', '/repos/' + repo + '/releases/assets/' + existing.id, signal);
    }
    return false;
  }
  async function upload(file) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      const prefix = file.name + ' attempt ' + attempt + '/2 ';
      const note = message => log(prefix + message);
      const logProgress = (leg, p) => note(leg + ' ' + p.phase + ' ' + p.sent + '/' + p.size + ' bytes, ' + p.speed + ' B/s');
      note(mirrorToken ? 'checking draft for R2 transfer' : 'checking draft for direct GitHub upload');
      let posting = false;
      try {
        if (await reconcile(file)) { note('verified existing asset'); return; }
        posting = true;
        const signal = AbortSignal.timeout(limitMs);
        const asset = mirrorToken
          ? await uploadViaR2(file, { ...options, releaseId, mirrorToken, signal, idleMs, fetchImpl, log: note, logProgress })
          : await sendStream(uploads + route + '/assets?' + new URLSearchParams({ name: file.name, label: file.label }), {
            body: fileStream(file.path), size: file.size, signal, idleMs, limitMs, fetchImpl, reportMs: options.reportMs,
            headers: { ...headers, 'content-type': 'application/octet-stream' }, progress: p => logProgress('GitHub', p),
          });
        if (asset.name !== file.name || !matchesAsset(asset, file)) throw httpError(409, 'GitHub digest or size differs for ' + file.name);
        note('GitHub verified ' + file.size + ' bytes');
        return;
      } catch (error) {
        let reason = error.message + (error.cause?.code ? ' (' + error.cause.code + ')' : '');
        let retry = transient(error);
        note(reason);
        // A lost response can mean a fully committed asset, a starter or no asset at all.
        if (posting) {
          try { if (await reconcile(file)) { note('verified after lost response'); return; } }
          catch (check) {
            reason += '; could not reconcile GitHub asset: ' + check.message;
            note('could not reconcile GitHub asset: ' + check.message);
            retry = retry && transient(check);
          }
        }
        if (attempt === 2 || !retry) {
          throw new Error(prefix + reason);
        }
      }
    }
  }
  const queue = files.values();
  async function worker() { for (const file of queue) await upload(file); }
  const results = await Promise.allSettled([worker(), worker()]);
  const failures = results.filter(r => r.status === 'rejected');
  if (failures.length) throw new Error(failures.map(r => r.reason.message).join('\n'));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    let encoded = '';
    for await (const chunk of process.stdin.setEncoding('ascii')) encoded += chunk;
    await uploadReleaseAssets(JSON.parse(Buffer.from(encoded, 'base64').toString('utf8')));
  } catch (error) {
    console.log('Release upload failed: ' + error.message);
    process.exitCode = 1;
  }
}
