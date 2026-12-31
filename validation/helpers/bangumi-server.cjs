// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 本机的假 Bangumi：按 https://bangumi.github.io/api/ 的 v0 格式答，收藏写在内存里。测试从不连真的 api.bgm.tv。 */
const http = require('node:http');

const { listenWeb } = require('../library-views-perf.cjs');

async function startBangumi({ token = 'test-token-0123456789', user = { id: 7, username: 'reader7', nickname: '读书人', email: 'private@example.invalid' } } = {}) {
  const state = { token, user, collections: new Map(), subjects: new Map(), episodes: new Map(), watched: new Map(), requests: [], writes: [], offline: false, fail: null, clock: Date.now() };
  const subject = values => {
    const entry = { type: 4, name: '', name_cn: '', platform: '', date: '', summary: '', eps: 0, volumes: 0, nsfw: false, images: {}, infobox: [], ...values };
    state.subjects.set(entry.id, entry);
    return entry;
  };
  const collect = (id, values = {}) => {
    const entry = state.subjects.get(id);
    const row = { subject_id: id, subject_type: entry.type, type: 1, rate: 0, ep_status: 0, vol_status: 0, comment: null, tags: [], private: false,
      updated_at: new Date(state.clock).toISOString(), ...state.collections.get(id), ...values };
    state.collections.set(id, row);
    return row;
  };
  const slim = row => {
    const { id, type, name, name_cn, date, eps, volumes, images, summary } = state.subjects.get(row.subject_id);
    return { ...row, subject: { id, type, name, name_cn, date, eps, volumes, images, short_summary: summary } };
  };
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', part => { raw += part; });
    req.on('end', () => {
      const url = new URL(req.url, 'http://x'), body = raw ? JSON.parse(raw) : null;
      const answer = (status, value, headers = {}) => { res.writeHead(status, { 'content-type': 'application/json', ...headers }); res.end(value === undefined ? undefined : JSON.stringify(value)); };
      state.requests.push({ method: req.method, path: url.pathname + url.search, headers: req.headers, body });
      const failure = state.fail?.(req.method, url.pathname, body);
      if (failure) return answer(failure.status, { title: 'x' }, failure.headers);
      const old = /^\/search\/subject\/(.+)$/.exec(url.pathname);
      if (old) {
        const word = decodeURIComponent(old[1]).toLowerCase();
        const list = [...state.subjects.values()].filter(entry => entry.type === Number(url.searchParams.get('type')) && (entry.name + entry.name_cn).toLowerCase().includes(word));
        return list.length ? answer(200, { list }) : answer(404, { code: 404, error: 'Not Found' });
      }
      const allowed = req.headers.authorization === 'Bearer ' + state.token;
      if (req.headers.authorization && !allowed) return answer(401, { title: 'Unauthorized' });
      const one = /^\/v0\/subjects\/(\d+)$/.exec(url.pathname);
      if (one) {
        const entry = state.subjects.get(Number(one[1]));
        return entry && (!entry.nsfw || allowed) ? answer(200, entry) : answer(404, { title: 'Not Found' });
      }
      if (url.pathname === '/v0/episodes') {
        const all = state.episodes.get(Number(url.searchParams.get('subject_id'))) || [], offset = Number(url.searchParams.get('offset')), limit = Number(url.searchParams.get('limit'));
        return answer(200, { data: all.slice(offset, offset + limit), total: all.length, limit, offset });
      }
      if (!allowed) return answer(401, { title: 'Unauthorized' });
      if (url.pathname === '/v0/me') return answer(200, state.user);
      const mine = '/v0/users/' + state.user.username + '/collections';
      if (url.pathname === mine) {
        const type = Number(url.searchParams.get('subject_type')), offset = Number(url.searchParams.get('offset')), limit = Number(url.searchParams.get('limit'));
        const all = [...state.collections.values()].filter(row => row.subject_type === type);
        if (limit > 50 || offset > all.length) return answer(400, { title: 'Bad Request' });
        return answer(200, { data: all.slice(offset, offset + limit).map(slim), total: all.length, limit, offset });
      }
      const watching = /^\/v0\/users\/-\/collections\/(\d+)\/episodes$/.exec(url.pathname);
      if (watching && req.method === 'GET') {
        const id = Number(watching[1]), all = state.episodes.get(id) || [], offset = Number(url.searchParams.get('offset')), limit = Number(url.searchParams.get('limit'));
        if (!state.collections.has(id)) return answer(404, { title: 'Not Found' });
        return answer(200, { data: all.slice(offset, offset + limit).map(episode => ({ episode, type: state.watched.get(id)?.get(episode.id) || 0 })), total: all.length, limit, offset });
      }
      const read = url.pathname.startsWith(mine + '/') && state.collections.get(Number(url.pathname.slice(mine.length + 1)));
      if (req.method === 'GET') return read ? answer(200, slim(read)) : answer(404, { title: 'Not Found' });
      const write = /^\/v0\/users\/-\/collections\/(\d+)(\/episodes)?$/.exec(url.pathname);
      if (!write) return answer(404, { title: 'Not Found' });
      const id = Number(write[1]);
      const seen = state.watched.get(id) || new Map();
      state.writes.push({ id, method: req.method, body });
      if (write[2]) {
        if (!state.collections.has(id)) return answer(400, { title: 'Bad Request' });
        for (const episode of body.episode_id) seen.set(episode, body.type);
        state.watched.set(id, seen);
        state.collections.get(id).ep_status = [...seen.values()].filter(value => value === 2).length;
        return answer(204);
      }
      if (!state.subjects.has(id)) return answer(404, { title: 'Not Found' });
      if (state.subjects.get(id).type !== 1 && ('ep_status' in body || 'vol_status' in body)) return answer(400, { title: 'Bad Request' });
      state.clock = Math.max(state.clock + 1000, Date.now());
      collect(id, { ...body, updated_at: new Date(state.clock).toISOString() });
      answer(202);
    });
  });
  /* 避开 fetch 不肯连的端口（6000、6666 这些） */
  await listenWeb(server);
  const origin = 'http://127.0.0.1:' + server.address().port;
  /* 只认 api.bgm.tv：同步去连别的地址（relay、我们的服务器）时测试直接失败 */
  const fetcher = (url, init) => {
    const target = new URL(url);
    if (target.origin !== 'https://api.bgm.tv') throw Error('UNEXPECTED_HOST ' + target.host);
    if (state.offline) return Promise.reject(new TypeError('fetch failed'));
    return fetch(origin + target.pathname + target.search, init);
  };
  return { state, subject, collect, fetcher, origin, stop: () => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }) };
}

module.exports = { startBangumi };
