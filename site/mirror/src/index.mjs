// SPDX-License-Identifier: GPL-3.0-or-later
// dl.megulit.com: mirrors the latest MeguLit installer from GitHub Releases into R2, so downloads work where GitHub
// is slow or blocked. A cron trigger checks GitHub; the fetch handler serves the file and latest.json.
import { REPO, SETUP_RE, isMacName, syncDecision, shapeLatest, shapeReleases, objectKey } from './release.mjs';
import { releaseStaging } from './release-staging.mjs';

const UA = 'megulit-download-mirror';
const SITE = 'https://megulit.com';
const KEEP_FILES = 3; // the current installer and two before it, for visitors mid-download during a hotfix
// https://developers.cloudflare.com/workers/platform/limits/#cache-api-limits
const MAX_CACHE_BYTES = 512_000_000;

export default {
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(sync(env).then(r => console.log('sync', JSON.stringify(r)), e => console.error('sync failed', e?.stack || e)));
  },

  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';
    if (path.startsWith('/release-staging/')) return releaseStaging(request, env, ctx);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors() });

    if (path === '/sync' && request.method === 'POST') {
      if (!env.SYNC_TOKEN || request.headers.get('authorization') !== `Bearer ${env.SYNC_TOKEN}`)
        return new Response('forbidden', { status: 403 });
      try { return json(await sync(env, { force: url.searchParams.has('force') }), 0); }
      catch (e) { return json({ error: String(e?.message || e) }, 0, 500); }
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('method not allowed', { status: 405 });

    if (path === '/latest.json' || path === '/releases.json' || path === '/adapt-components.json' || path === '/japanese-data.json') {
      const obj = await env.BUCKET.get(path.slice(1));
      if (!obj) return json({ error: 'not synced yet' }, 0, 503);
      return new Response(request.method === 'HEAD' ? null : obj.body, {
        headers: { ...cors(), 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store, max-age=0', etag: obj.httpEtag },
      });
    }

    if (path === '/latest' || /^\/MeguLit-v[\d.]+-win-x64\.zip$/.test(path)) {
      const latest = await readJson(env, 'latest.json');
      if (!latest?.key) return Response.redirect(`https://github.com/${REPO}/releases/latest`, 302);
      return new Response(null, {
        status: 302,
        headers: { location: `${url.origin}/${latest.key}`, 'cache-control': 'no-store, max-age=0', ...cors() },
      });
    }

    if (path === '/latest-setup' || SETUP_RE.test(path.slice(1))) {
      const setup = (await readJson(env, 'latest.json'))?.setup;
      if (!setup?.key && path === '/latest-setup') return new Response(null, { status: 302, headers: {
        location: 'https://github.com/' + REPO + '/releases/latest', 'cache-control': 'no-store', ...cors(),
      } });
      if (!setup?.key || (path !== '/latest-setup' && path.slice(1) !== setup.name))
        return new Response('not found', { status: 404, headers: { ...cors(), 'cache-control': 'no-store' } });
      return new Response(null, {
        status: 302,
        headers: { location: url.origin + '/' + setup.key, 'cache-control': 'no-store, max-age=0', ...cors() },
      });
    }

    /* E443 Hugging Face model files (speech model) for networks that reach neither huggingface.co nor hf-mirror.com:
       /hf/<owner>/<repo>/resolve/<40-hex revision>/<file> is served from R2, filled from Hugging Face on the first miss.
       Only the allow-listed repositories; the client still checks every byte against its SHA-256. */
    /* E??? (user, 2026-11-13: "不能全走 r2 镜像吗"): the third-party tools MeguLit downloads (Locale Emulator, the
       llama.cpp build) also go through the mirror instead of GitHub:
       /gh/<owner>/<repo>/releases/download/<tag>/<file>, filled from GitHub on the first miss, Range supported.
       Only the allow-listed repositories; the app still checks every byte against its own SHA-256. */
    if (path.startsWith('/gh/')) return serveGh(request, env, ctx, path.slice(4));
    if (path.startsWith('/hf/')) return serveModel(request, env, ctx, path.slice(4));
    if (path.startsWith('/files/')) {
      const key = path.slice(1);
      const privateFile = url.pathname === path && isMacFile(key);
      if (privateFile || INSTALLER.test(key) || SETUP_EXE.test(key) || RUNTIME_FILE.test(key) || COMPONENT_FILE.test(key))
        return serveFile(request, env, ctx, key, privateFile);
    }
    if (path === '/') return Response.redirect(`${SITE}/#download`, 302);
    return new Response('not found', { status: 404 });
  },
};

// Content-addressed files never change, so they cache forever at the edge. Range requests resume broken downloads.
// E383 runtime packs and the llama.cpp build are mirrored by hand (Release / docs); prune never touches them.
const INSTALLER = /^files\/[0-9a-f]{64}\/MeguLit-v[\d.]+-win-x64\.zip$/;
const COMPONENT_FILE = /^files\/[0-9a-f]{64}\/megulit-adapt\.zip$/;
const SETUP_EXE = /^files\/[0-9a-f]{64}\/MeguLit-v\d+\.\d+\.\d+-win-x64-setup\.exe$/;
const RUNTIME_FILE = /^files\/(runtime-v[\d.]+\/MeguLit-runtime-(base|reading|voice)-v[\d.]+\.zip|runtime-dump-v[\d.]+\/MeguLit-runtime-dump-v[\d.]+\.zip|b\d+\/llama-b\d+-bin-win-vulkan-x64\.zip|anki\/anki-[\d.]+-win-x64\.msi)$/; // anki: the official installer (ankitects/anki, GitHub release digest checked), for one-click install

function isMacFile(key) {
  const name = /^files\/[0-9a-f]{64}\/([^/]+)$/.exec(key)?.[1];
  return name === 'SHA256SUMS.txt' || isMacName(name);
}

async function serveFile(request, env, ctx, key, macos) {
  const cache = caches.default;
  const ranged = request.headers.has('range');
  if (cache && !ranged && request.method === 'GET') {
    const hit = await cache.match(request);
    if (hit) return hit;
  }
  const obj = await env.BUCKET.get(key, { range: request.headers, onlyIf: request.headers });
  // Testers' old R2 objects have the same names. Only GitHub-verified uploads may enter the public cache.
  const privateFile = macos && obj?.customMetadata?.macosRelease !== '1';
  const headers = new Headers(obj ? cors() : undefined);
  obj?.writeHttpMetadata(headers);
  if (privateFile) {
    headers.set('cache-control', 'private, no-store');
    headers.set('x-robots-tag', 'noindex, nofollow');
  }
  if (!obj) return new Response('not found', { status: 404, headers });
  if (!privateFile) headers.set('cache-control', 'public, max-age=31536000, immutable');
  headers.set('etag', obj.httpEtag);
  headers.set('accept-ranges', 'bytes');
  headers.set('content-disposition', `attachment; filename="${key.split('/').pop()}"`);
  if (!('body' in obj)) return new Response(null, { status: 304, headers });
  let status = 200;
  if (obj.range && ranged) {
    const { offset = 0, length = obj.size - offset } = obj.range;
    headers.set('content-range', `bytes ${offset}-${offset + length - 1}/${obj.size}`);
    headers.set('content-length', String(length));
    status = 206;
  } else headers.set('content-length', String(obj.size));
  const res = new Response(request.method === 'HEAD' ? null : obj.body, { status, headers });
  if (!privateFile && cache && status === 200 && request.method === 'GET' && obj.size <= MAX_CACHE_BYTES)
    ctx.waitUntil(cache.put(request, res.clone()));
  return res;
}

async function sync(env, { force = false } = {}) {
  const state = (await readJson(env, 'state.json')) || {};
  const gh = await github(env, `/repos/${REPO}/releases/latest`, force || !state.macosFiles ? null : state.etag);
  if (gh.status === 304) return { changed: false, reason: 'not-modified' };
  if (!gh.ok) throw new Error(`GitHub API ${gh.status}`);
  const release = await gh.json();
  const prev = force ? null : await readJson(env, 'latest.json');
  const base = env.PUBLIC_BASE || 'https://dl.megulit.com';
  const decision = syncDecision(prev, release, { base, previousSums: state.macosSums || null });
  if (decision.reason === 'setup-pending') return { changed: false, reason: decision.reason };
  const now = new Date().toISOString();
  let macosPending = false;

  if (decision.sync || decision.metaOnly) {
    for (const { asset, sha256 } of [decision, decision.setup].filter(file => file?.sync)) {
      const key = objectKey(sha256, asset.name);
      const existing = await env.BUCKET.head(key);
      if (!existing || existing.size !== asset.size) await mirrorAsset(env, asset, key, sha256, release);
    }
    const { macos, ...latest } = shapeLatest(release, decision.asset, decision.sha256, { base, syncedAt: now });
    // Publish Windows first. While continuing a Mac set, don't rewrite the same R2 key
    // just to change syncedAt (R2 limits writes to the same key to one per second).
    if (JSON.stringify({ ...prev, syncedAt: now }) !== JSON.stringify(latest)) {
      await putJson(env, 'releases.json', shapeReleases(await releasesList(env)));
      await putJson(env, 'latest.json', latest);
    }
    const files = [latest.key, ...(state.files || []).filter(k => k !== latest.key)].slice(0, KEEP_FILES);
    const setupFiles = [latest.setup?.key, ...(state.setupFiles || [])].filter(Boolean);
    state.setupFiles = [...new Set(setupFiles)].slice(0, KEEP_FILES);
    await prune(env, [...files, ...state.setupFiles]);
    state.files = files;
    if (macos) {
      macosPending = true;
      try {
        if (await syncMacos(env, state, decision.macos, release)) {
          await putJson(env, 'latest.json', { ...latest, macos });
          macosPending = false;
        }
      } catch (error) {
        console.error('macOS sync failed', release.tag_name, error.message);
      }
    }
    state.macosSums = macosPending ? null : decision.macos?.sums?.sha256 || null;
  }
  // A 304 would prevent the next tick from continuing an unfinished set or retrying a failed file.
  state.etag = macosPending ? null : gh.headers.get('etag') || null;
  state.setupFiles ||= [];
  state.macosFiles ||= [];
  state.checkedAt = now;
  await putJson(env, 'state.json', state);
  return { changed: Boolean(decision.sync || decision.metaOnly), reason: decision.reason, label: decision.label || null, macosPending };
}

// Each tick transfers at most one Mac asset. R2's verified objects are the progress record.
async function syncMacos(env, state, files, release) {
  const keys = [];
  let transferred = false;
  for (const { asset, sha256 } of Object.values(files)) {
    const key = objectKey(sha256, asset.name);
    keys.push(key);
    const existing = await env.BUCKET.head(key);
    if (existing?.size === asset.size && existing.customMetadata?.macosRelease === '1') continue;
    if (transferred) return false;
    await mirrorAsset(env, asset, key, sha256, release);
    transferred = true;
  }
  // Only expire keys recorded by this sync, never unrelated private test uploads.
  const groups = state.macosFiles || [];
  if (JSON.stringify(groups[0]) !== JSON.stringify(keys)) groups.unshift(keys);
  state.macosFiles = groups.slice(0, KEEP_FILES);
  const keep = new Set(state.macosFiles.flat());
  const stale = groups.slice(KEEP_FILES).flat().filter(key => !keep.has(key));
  if (stale.length) await env.BUCKET.delete(stale);
  return true;
}

// Streams the asset from GitHub into R2. R2 itself rejects the upload when the bytes do not match the digest GitHub
// published (the sha256 put option), so nothing unverified is ever stored. With VERIFY_IN_WORKER (default on) the
// Worker also hashes the stream as a second check; set it to "0" on the free plan if the 10 ms CPU limit is hit.
async function mirrorAsset(env, asset, key, sha256, release) {
  const res = await fetch(asset.browser_download_url, { headers: { 'user-agent': UA, accept: 'application/octet-stream' }, redirect: 'follow' });
  if (!res.ok || !res.body) throw new Error(`download ${res.status}`);
  const selfCheck = env.VERIFY_IN_WORKER !== '0';
  let toStore = res.body, digest = null;
  if (selfCheck) {
    // One reader: each chunk is hashed before it moves on to R2. tee() made the runtime buffer whatever the slower
    // branch had not read yet, and a 470 MB macOS ZIP exceeded that buffer on every cron tick (v1.4.44).
    digest = new crypto.DigestStream('SHA-256');
    const hasher = digest.getWriter();
    toStore = res.body.pipeThrough(new TransformStream({
      async transform(chunk, controller) { await hasher.write(chunk); controller.enqueue(chunk); },
      async flush() { await hasher.close(); },
    }));
  }
  const fixed = new FixedLengthStream(asset.size);
  const piping = toStore.pipeTo(fixed.writable);
  const contentType = SETUP_EXE.test(key) ? 'application/vnd.microsoft.portable-executable'
    : key.endsWith('.md') ? 'text/markdown; charset=utf-8'
    : key.endsWith('.txt') ? 'text/plain; charset=utf-8' : 'application/zip';
  const putting = env.BUCKET.put(key, fixed.readable, {
    sha256,
    httpMetadata: { contentType },
    customMetadata: { tag: release.tag_name, title: release.name || '', ...(isMacName(asset.name) ? { macosRelease: '1' } : {}) },
  });
  try {
    await Promise.all([piping, putting]);
    if (selfCheck) {
      const got = hex(await digest.digest);
      if (got !== sha256) throw new Error(`sha256 mismatch: expected ${sha256}, got ${got}`);
    }
  } catch (e) {
    await env.BUCKET.delete(key).catch(() => {});
    throw e;
  }
}

async function releasesList(env) {
  const res = await github(env, `/repos/${REPO}/releases?per_page=60`);
  return res.ok ? res.json() : [];
}

async function prune(env, keep) {
  const listed = await env.BUCKET.list({ prefix: 'files/' });
  const stale = listed.objects.map(o => o.key).filter(k => (INSTALLER.test(k) || SETUP_EXE.test(k)) && !keep.includes(k));
  if (stale.length) await env.BUCKET.delete(stale);
}

function github(env, path, etag) {
  const headers = { 'user-agent': UA, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28' };
  if (env.GITHUB_TOKEN) headers.authorization = `Bearer ${env.GITHUB_TOKEN}`;
  if (etag) headers['if-none-match'] = etag;
  return fetch(`https://api.github.com${path}`, { headers });
}

async function readJson(env, key) {
  const obj = await env.BUCKET.get(key);
  if (!obj) return null;
  try { return await obj.json(); } catch { return null; }
}

function putJson(env, key, value) {
  return env.BUCKET.put(key, JSON.stringify(value), { httpMetadata: { contentType: 'application/json; charset=utf-8' } });
}

function json(value, maxAge = 60, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { ...cors(), 'content-type': 'application/json; charset=utf-8', 'cache-control': `public, max-age=${maxAge}` },
  });
}

function cors() {
  return { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, HEAD, OPTIONS', 'access-control-expose-headers': 'content-length, content-range, etag' };
}

function hex(buf) {
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

const HF_REPOS = new Set(['tsukumijima/deberta-v2-large-japanese-char-wwm-onnx', 'LeeAeron/uvr_mdx-net', 'deepghs/anime_rating']);
/* E448 offline translation models (GGUF, up to ~8 GB, too large to keep in R2): streamed straight from Hugging Face,
   Range passed through so the app can resume. Only these repositories. */
const HF_PROXY = new Set(['SakuraLLM/GalTransl-v4-4B-2601','SakuraLLM/Sakura-GalTransl-7B-v3.7','SakuraLLM/Sakura-7B-Qwen2.5-v1.0-GGUF','SakuraLLM/Sakura-GalTransl-14B-v3.8','SakuraLLM/Sakura-14B-Qwen2.5-v1.0-GGUF','Qwen/Qwen3-8B-GGUF']);
async function serveModel(request, env, ctx, rest) {
  const p = /^([\w.-]+\/[\w.-]+)\/resolve\/main\/([\w.%-]+\.gguf)$/.exec(rest);
  if (p && HF_PROXY.has(p[1])) {
    const headers = new Headers();
    const range = request.headers.get('range'); if (range) headers.set('range', range);
    const up = await fetch(`https://huggingface.co/${p[1]}/resolve/main/${p[2]}?download=true`, { headers, redirect: 'follow' });
    const out = new Headers(cors());
    for (const h of ['content-length', 'content-range', 'accept-ranges', 'content-type', 'etag']) { const v = up.headers.get(h); if (v) out.set(h, v); }
    return new Response(request.method === 'HEAD' ? null : up.body, { status: up.status, headers: out });
  }
  // files may sit in a folder of the repository (deepghs/anime_rating: <model>/model.onnx); no '..' segment
  const m = /^([\w.-]+\/[\w.-]+)\/resolve\/([0-9a-f]{40})\/([\w.-]+(?:\/[\w.-]+){0,3})$/.exec(rest);
  if (!m || !HF_REPOS.has(m[1]) || m[3].split('/').some(part => part === '..' || part === '.')) return new Response('not found', { status: 404 });
  const key = `files/hf/${m[1]}/${m[2]}/${m[3]}`;
  let obj = await env.BUCKET.head(key);
  if (!obj) {
    const up = await fetch(`https://huggingface.co/${m[1]}/resolve/${m[2]}/${m[3]}`, { redirect: 'follow' });
    if (!up.ok || !up.body) return new Response('upstream ' + up.status, { status: 502 });
    const len = Number(up.headers.get('content-length') || 0), encoded = up.headers.has('content-encoding');
    const body = len > 8e6 && !encoded ? up.body.pipeThrough(new FixedLengthStream(len)) : await up.arrayBuffer();
    await env.BUCKET.put(key, body, { httpMetadata: { contentType: 'application/octet-stream' } });
  }
  const ranged = request.headers.has('range');
  obj = await env.BUCKET.get(key, ranged ? { range: request.headers } : {});
  if (!obj) return new Response('missing', { status: 404 });
  const headers = new Headers(cors());
  obj.writeHttpMetadata(headers);
  headers.set('etag', obj.httpEtag);
  headers.set('accept-ranges', 'bytes');
  headers.set('cache-control', 'public, max-age=31536000, immutable');
  const status = ranged && obj.range ? 206 : 200;
  if (status === 206) headers.set('content-range', `bytes ${obj.range.offset}-${obj.range.offset + obj.range.length - 1}/${obj.size}`);
  return new Response(request.method === 'HEAD' ? null : obj.body, { status, headers });
}

const GH_REPOS = new Set(['xupefei/Locale-Emulator', 'ggml-org/llama.cpp', 'ankitects/anki']);
async function serveGh(request, env, ctx, rest) {
  const m = /^([\w.-]+\/[\w.-]+)\/releases\/download\/([\w.-]+)\/([\w.%-]+)$/.exec(rest);
  if (!m || !GH_REPOS.has(m[1]) || [m[2], m[3]].some(p => p === '..' || p === '.')) return new Response('not found', { status: 404 });
  const key = `files/gh/${m[1]}/${m[2]}/${m[3]}`;
  if (!(await env.BUCKET.head(key))) {
    const up = await fetch(`https://github.com/${m[1]}/releases/download/${m[2]}/${m[3]}`, { redirect: 'follow' });
    if (!up.ok || !up.body) return new Response('upstream ' + up.status, { status: 502 });
    const len = Number(up.headers.get('content-length') || 0), encoded = up.headers.has('content-encoding');
    const body = len > 8e6 && !encoded ? up.body.pipeThrough(new FixedLengthStream(len)) : await up.arrayBuffer();
    await env.BUCKET.put(key, body, { httpMetadata: { contentType: 'application/octet-stream' } });
  }
  const ranged = request.headers.has('range');
  const obj = await env.BUCKET.get(key, ranged ? { range: request.headers } : {});
  if (!obj) return new Response('missing', { status: 404 });
  const headers = new Headers(cors());
  obj.writeHttpMetadata(headers);
  headers.set('etag', obj.httpEtag);
  headers.set('accept-ranges', 'bytes');
  headers.set('cache-control', 'public, max-age=31536000, immutable');
  const status = ranged && obj.range ? 206 : 200;
  if (status === 206) headers.set('content-range', `bytes ${obj.range.offset}-${obj.range.offset + obj.range.length - 1}/${obj.size}`);
  return new Response(request.method === 'HEAD' ? null : obj.body, { status, headers });
}
