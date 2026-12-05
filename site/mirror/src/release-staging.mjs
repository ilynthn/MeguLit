// SPDX-License-Identifier: GPL-3.0-or-later
import { REPO } from './release.mjs';
import { PART_SIZE, IDLE_MS, httpError, readJson, matchesAsset, sendStream } from './release-transfer.mjs';

// These objects are private even for stable builds. Only the existing mirror cron moves latest.json.
const keyPattern = /^\/release-staging\/([0-9a-f]{64})\/(MeguLit-(v\d+\.\d+\.\d+(?:-beta\.\d+)?)(?:-win-x64(?:\.zip|-setup\.exe)|[a-z]?-hot-from-v\d+\.\d+\.\d+[a-z]?-[0-9a-f]{12}\.zip))$/;

function failure(status, reason) {
  return new Response(null, { status, headers: { 'x-megulit-release-error': reason, 'cache-control': 'no-store' } });
}

async function forward(env, ctx, file, input, fetchImpl) {
  const { releaseId, name, label } = input;
  const hotfix = name === 'next-' + file.name;
  if (!Number.isSafeInteger(releaseId) || releaseId <= 0 || (!hotfix && name !== file.name) || typeof label !== 'string')
    throw httpError(400, 'Invalid release destination');
  const headers = { authorization: 'Bearer ' + env.RELEASE_GITHUB_TOKEN, 'user-agent': 'megulit-release' };
  const route = '/repos/' + REPO + '/releases/' + releaseId;
  const release = await readJson(await fetchImpl('https://api.github.com' + route, {
    headers, redirect: 'manual', signal: AbortSignal.timeout(IDLE_MS),
  }));
  if (release.tag_name !== file.tag || release.draft !== !hotfix) throw httpError(409, 'Release tag or draft state changed');
  const object = await env.BUCKET.get(file.key);
  if (!object || object.size !== file.size) throw httpError(409, 'Missing or incomplete staged object');

  const controller = new AbortController();
  const bytes = new TextEncoder();
  const stream = new ReadableStream({
    start(out) {
      const emit = event => out.enqueue(bytes.encode(JSON.stringify(event) + '\n'));
      const run = async () => {
        try {
          const url = 'https://uploads.github.com' + route + '/assets?' + new URLSearchParams({ name, label });
          const asset = await sendStream(url, { fetchImpl, body: object.body, size: file.size,
            headers: { ...headers, 'content-type': 'application/octet-stream' }, signal: controller.signal,
            progress: progress => emit({ progress }) });
          if (!matchesAsset(asset, file)) throw httpError(409, 'GitHub digest or size differs for ' + name);
          emit({ asset: { name: asset.name, state: asset.state, size: asset.size, digest: asset.digest } });
          ctx.waitUntil(env.BUCKET.delete(file.key));
        } catch (error) {
          if (!controller.signal.aborted) emit({ error: error.message, status: error.status || 502 });
        } finally {
          if (!controller.signal.aborted) out.close();
        }
      };
      ctx.waitUntil(run());
    },
    cancel() { controller.abort(); },
  });
  return new Response(stream, { headers: { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store, no-transform' } });
}

export async function releaseStaging(request, env, ctx, fetchImpl = fetch) {
  if (!env.RELEASE_UPLOAD_TOKEN || request.headers.get('authorization') !== 'Bearer ' + env.RELEASE_UPLOAD_TOKEN)
    return failure(403, 'staging credential rejected');
  if (!env.RELEASE_GITHUB_TOKEN) return failure(503, 'Worker release credential missing');
  const url = new URL(request.url);
  const match = keyPattern.exec(url.pathname);
  const size = Number(request.headers.get('x-release-size'));
  if (!match || !Number.isSafeInteger(size) || size < 1 || size >= 2 ** 31) return new Response(null, { status: 400 });
  const key = url.pathname.slice(1);
  const file = { key, size, sha256: match[1], name: match[2], tag: match[3] };
  const action = url.searchParams.get('action');
  const id = request.headers.get('x-upload-id');
  const count = Math.ceil(size / PART_SIZE);
  try {
    if (request.method === 'POST' && action === 'start') {
      const stored = await env.BUCKET.head(key);
      if (stored?.size === size) return Response.json({ complete: true });
      const uploadId = id || (await env.BUCKET.createMultipartUpload(key)).uploadId;
      return Response.json({ uploadId });
    }
    if (request.method === 'PUT' && id) {
      const n = Number(url.searchParams.get('part'));
      if (!Number.isInteger(n) || n < 1 || n > count || !request.body ||
          Number(request.headers.get('content-length')) !== Math.min(PART_SIZE, size - (n - 1) * PART_SIZE))
        throw httpError(400, 'Invalid part or length');
      return Response.json(await env.BUCKET.resumeMultipartUpload(key, id).uploadPart(n, request.body));
    }
    if (request.method === 'POST' && action === 'complete' && id) {
      const { parts } = await request.json();
      if (!Array.isArray(parts) || parts.length !== count ||
          !parts.every((p, i) => p.partNumber === i + 1 && typeof p.etag === 'string')) throw httpError(400, 'Invalid part list');
      const object = await env.BUCKET.resumeMultipartUpload(key, id).complete(parts);
      if (object.size !== size) throw httpError(409, 'Staged size differs');
      return Response.json({ complete: true });
    }
    if (request.method === 'POST' && action === 'forward') {
      return await forward(env, ctx, file, await request.json(), fetchImpl);
    }
    return new Response(null, { status: 405 });
  } catch (error) {
    // R2 reports NoSuchUpload (expired or aborted) as 10024. The client may discard this checkpoint.
    const status = /\(10024\)$/.test(error.message) ? 410 : error.status || 502;
    console.error('Release staging', action || 'part', file.name, error.message);
    return failure(status, error.status ? error.message : status === 410 ? 'multipart session expired' : 'R2 staging failed');
  }
}
