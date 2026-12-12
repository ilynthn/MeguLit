// SPDX-License-Identifier: GPL-3.0-or-later
// 只接受小说家吧搜索、目录和正文，绝不透传调用方的请求或上游的响应头。
const deny = status => new Response(null, { status });
const api = 'https://api.syosetu.com/novelapi/api/?';
const fields = {
  out: /^json$/, of: /^(?:n|t-n-w-s-ga-nt-e)$/, lim: /^(?:[1-9]|1\d|20)$/,
  order: /^(?:hyoka|new|dailypoint|weeklypoint|monthlypoint)$/,
  ncode: /^n\d{4}[a-z]{1,3}$/, word: /^[^\p{Cc}\uFFFD]{1,100}$/u,
};

export function target(raw) {
  if (!raw || raw.length > 1600 || /[\s\\#]/.test(raw)) return null;
  const page = /^https:\/\/ncode\.syosetu\.com\/n\d{4}[a-z]{1,3}\/([1-9]\d{0,5}\/)?(?:\?p=[1-9]\d{0,2})?$/.exec(raw);
  if (page) return { url: raw, type: 'text/html', ttl: page[1] ? 604800 : 3600 };
  if (!raw.startsWith(api)) return null;
  const params = new URLSearchParams(raw.slice(api.length));
  if (params.get('out') !== 'json' || params.has('word') && params.has('ncode')) return null;
  for (const [key, value] of params) {
    if (!Object.hasOwn(fields, key) || !fields[key].test(value) || params.getAll(key).length !== 1) return null;
  }
  if (!params.has('lim')) params.set('lim', '20');
  params.sort();
  return { url: api + params, type: 'application/json', ttl: 600 };
}

// 所有机房共用一个实例。SQLite 里只存下次允许回源的时间，冷启动也不会重置间隔。
export class NovelGate {
  constructor(state) {
    this.sql = state.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS gate (id INTEGER PRIMARY KEY, next_ms INTEGER NOT NULL)');
  }
  async fetch() {
    const now = Date.now();
    const { rowsWritten } = this.sql.exec('INSERT INTO gate VALUES(1, ?) ON CONFLICT(id) DO UPDATE SET next_ms=excluded.next_ms WHERE gate.next_ms<=?', now + 1000, now);
    return deny(rowsWritten ? 204 : 503);
  }
}

const limit = 2 * 1024 * 1024;
async function readPage(upstream, type, ttl) {
  if (upstream.status !== 200 || upstream.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== type ||
      !upstream.body || Number(upstream.headers.get('content-length')) > limit) {
    await upstream.body?.cancel().catch(() => {});
    /* 原站自己的状态码带上标记，客户端据此区分「作品不存在、原站限流」和中转线路本身的失败 */
    return upstream.status === 200 ? deny(502) : new Response(null, { status: upstream.status, headers: { 'X-MeguLit-Upstream': String(upstream.status) } });
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of upstream.body) {
    size += chunk.length;
    if (size > limit) return deny(502);
    chunks.push(chunk);
  }
  if (!size) return deny(502);
  return new Response(new Blob(chunks), { headers: {
    'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'public, max-age=' + ttl,
    'Content-Security-Policy': "default-src 'none'; sandbox", 'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
  } });
}

export async function novelFetch(request, env, ip, ctx) {
  // 独立错误边界，避免把上游异常里的完整 URL 送进公共日志。
  try {
    if (request.method !== 'GET') return deny(405);
    const params = new URL(request.url).searchParams;
    const spec = params.size === 1 && target(params.get('url'));
    if (!spec) return deny(403);
    if (!(await env.RL_NOVEL.limit({ key: ip })).success) return deny(429);
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(spec.url));
    const key = 'https://api.megulit.com/novel/cache/' + Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
    const cache = caches.default;
    const hit = await cache.match(key);
    if (hit) return hit;
    const gate = env.NOVEL_GATE.get(env.NOVEL_GATE.idFromName('syosetu'));
    if (!(await gate.fetch('https://gate/')).ok) return deny(503);
    const response = await readPage(await fetch(spec.url, {
      redirect: 'manual', signal: AbortSignal.timeout(12000),
      headers: { 'User-Agent': 'MeguLit relay (+https://megulit.com)', Cookie: 'over18=yes' },
    }), spec.type, spec.ttl);
    if (response.ok) {
      const save = cache.put(key, response.clone()).catch(() => {});
      if (ctx) ctx.waitUntil(save);
      else await save;
    }
    return response;
  } catch { return deny(502); }
}
