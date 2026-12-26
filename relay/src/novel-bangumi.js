// SPDX-License-Identifier: GPL-3.0-or-later
import { boundedJSON } from './ordinary-seed.js';

const prefix = '/api/novel/bangumi';
const api = 'https://api.bgm.tv/v0';
const userAgent = 'ilynthn/MeguLit (https://github.com/ilynthn/MeguLit)';
const imageLimit = 600 * 1024;

function queryFor(url) {
  const key = new URL(url.origin + url.pathname);
  const subject = /^\/subjects\/([1-9]\d{0,9})$/.exec(url.pathname.slice(prefix.length));
  if (subject) return { key, upstream: `${api}/subjects/${subject[1]}`, id: Number(subject[1]), age: 900 };
  // Other editions of the same book: the home page takes a Chinese summary from one when the book has only a Japanese one.
  const related = /^\/subjects\/([1-9]\d{0,9})\/subjects$/.exec(url.pathname.slice(prefix.length));
  if (related) return { key, upstream: `${api}/subjects/${related[1]}/subjects`, related: true, age: 900 };
  if (url.pathname === `${prefix}/search`) {
    const q = (url.searchParams.get('q') || '').trim();
    const sort = url.searchParams.get('sort') || 'match';
    const limit = Number(url.searchParams.get('limit') ?? 12);
    const offset = Number(url.searchParams.get('offset') ?? 0);
    if (!q || q.length > 180 || !['match', 'heat'].includes(sort) ||
        !Number.isInteger(limit) || limit < 1 || limit > 24 || !Number.isInteger(offset) || offset < 0 || offset > 11976) return null;
    key.search = new URLSearchParams({ q, sort, limit, offset });
    const upstream = `${api}/search/subjects?${new URLSearchParams({ limit, offset })}`;
    const body = JSON.stringify({ keyword: q, sort, filter: { type: [1], nsfw: false } });
    return { key, upstream, body, age: 300 };
  }
  if (url.pathname === `${prefix}/cover`) {
    const path = url.searchParams.get('path') || '';
    if (path.length > 180 || !/^\/pic\/cover\/[a-z0-9/_-]+\.(?:jpe?g|png|webp|gif)$/i.test(path)) return null;
    key.searchParams.set('path', path);
    return { key, upstream: `https://lain.bgm.tv${path}`, cover: true, age: 604800 };
  }
  return null;
}

async function coverBytes(response) {
  if (Number(response.headers.get('content-length')) > imageLimit) throw Error('image too large');
  const data = new Uint8Array(imageLimit);
  let size = 0;
  for await (const chunk of response.body) {
    if (chunk.length > imageLimit - size) throw Error('image too large');
    data.set(chunk, size);
    size += chunk.length;
  }
  return data.subarray(0, size);
}

const validBook = value => value?.type === 1 && value.nsfw === false && Number.isSafeInteger(value.id) && value.id > 0;

export async function novelBangumiGet(url, { fail, ctx }, fetcher = fetch, cache = globalThis.caches?.default) {
  const job = queryFor(url);
  if (!job) return fail('NOVEL_BANGUMI_INVALID_QUERY', 400);
  const key = new Request(job.key.href);
  const saved = await cache?.match(key).catch(() => null);
  if (saved) return saved;
  try {
    const type = job.cover ? 'image/*' : 'application/json';
    const headers = { 'User-Agent': userAgent, Accept: type, ...(job.body ? { 'Content-Type': 'application/json' } : {}) };
    const upstream = await fetcher(job.upstream, { method: job.body ? 'POST' : 'GET', body: job.body,
      headers, redirect: 'manual', /* Workers rejects 'error' at this compatibility_date; a redirect is not ok and becomes 502 */ signal: AbortSignal.timeout(4000) });
    if (!upstream.ok) return fail('NOVEL_BANGUMI_UPSTREAM', upstream.status === 404 ? 404 : 502);
    const responseHeaders = { 'Cache-Control': `public, max-age=${job.age}` };
    let payload;
    if (job.cover) {
      const mime = (upstream.headers.get('content-type') || '').split(';')[0];
      if (!/^image\/(?:jpe?g|png|webp|gif)$/i.test(mime) || !upstream.body) throw Error('invalid image');
      payload = await coverBytes(upstream);
      if (!payload.length) throw Error('empty image');
      responseHeaders['Content-Type'] = mime;
    } else {
      const { value } = await boundedJSON(upstream, 512 * 1024);
      if (job.related) {
        if (!Array.isArray(value)) throw Error('invalid relations');
        payload = JSON.stringify(value.filter(r => r?.type === 1 && Number.isSafeInteger(r.id) && r.id > 0)
          .map(({ id, type, relation, name, name_cn }) => ({ id, type, relation: String(relation || ''), name: String(name || ''), name_cn: String(name_cn || '') })));
      } else {
        if (job.id && (!validBook(value) || value.id !== job.id)) return fail('NOVEL_BANGUMI_BOOK_NOT_FOUND', 404);
        if (!job.id && !Array.isArray(value?.data)) throw Error('invalid catalogue');
        payload = JSON.stringify(job.id ? value : { total: Number(value.total) || 0, data: value.data.filter(validBook) });
      }
      responseHeaders['Content-Type'] = 'application/json; charset=utf-8';
    }
    const response = new Response(payload, { headers: responseHeaders });
    if (cache) {
      const save = cache.put(key, response.clone()).catch(() => {});
      if (ctx?.waitUntil) ctx.waitUntil(save);
      else await save;
    }
    return response;
  } catch { return fail('NOVEL_BANGUMI_UPSTREAM', 502); }
}
