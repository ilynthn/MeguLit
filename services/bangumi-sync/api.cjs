// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Bangumi 收藏接口（https://bangumi.github.io/api/ 的 v0），带用户自己的 Access Token。
   - 令牌只出现在发往 api.bgm.tv 的 Authorization 头里：不写日志，不进错误信息，不走 relay。
   - 请求排在 core/bangumi.cjs 那一条队里（一次一个，隔 1.1 秒，同一个 User-Agent），和认条目共用。
   - 写收藏只发要改的字段。文档写明字段都可选，没发的（短评、标签、可见性）Bangumi 原样留着。
   - 接口没有「删除收藏」。 */
const bangumi = require('../../core/bangumi.cjs');

const ORIGIN = bangumi.API;
const PAGE = 50; // 文档给的上限
const TIMEOUT = 15000;
/* 单集：0 没收藏，1 想看，2 看过，3 抛弃 */
const EPISODE = { none: 0, wish: 1, done: 2, dropped: 3 };

const whole = value => Math.max(0, Math.trunc(Number(value) || 0));
const text = (value, max) => String(value ?? '').slice(0, max);

/* 用户在小说漫画来源里设过代理就照那条线路走；没有就直连。连不上才换下一条，Bangumi 给了答复就用那个答复。 */
function routed(root) {
  return async (url, init) => {
    const site = require('../novel/source/book-site.cjs');
    let failure;
    for (const proxy of site.connectionRoutes(site.readConfig(root), ORIGIN)) {
      try {
        if (!proxy) return await fetch(url, { ...init, redirect: 'error' });
        const answer = await site.requestStream(url, proxy, { method: init.method, headers: init.headers, body: init.body, signal: init.signal, timeout: TIMEOUT });
        const empty = [204, 205, 304].includes(answer.statusCode);
        if (empty) answer.resume();
        return new Response(empty ? null : require('node:stream').Readable.toWeb(answer), { status: answer.statusCode, headers: answer.headers });
      } catch (error) {
        init.signal?.throwIfAborted();
        failure = error;
      }
    }
    throw failure;
  };
}

function collection(raw) {
  const subject = raw?.subject || {};
  return {
    id: whole(raw?.subject_id), type: whole(raw?.subject_type), collect: whole(raw?.type),
    rate: whole(raw?.rate), ep: whole(raw?.ep_status), vol: whole(raw?.vol_status), private: raw?.private === true,
    updatedAt: Date.parse(raw?.updated_at) || 0, comment: raw?.comment ?? null, tags: Array.isArray(raw?.tags) ? raw.tags : [],
    name: text(subject.name, 200), nameCn: text(subject.name_cn, 200), date: text(subject.date, 20),
    cover: text(subject.images?.common || subject.images?.medium, 300), eps: whole(subject.eps), volumes: whole(subject.volumes),
    summary: text(subject.short_summary, 1000)
  };
}

class BangumiApi {
  constructor({ root, token, fetcher, gap }) {
    this.token = token;
    this.fetcher = fetcher || routed(root);
    this.gap = gap;
  }

  request(path, { method = 'GET', body, signal } = {}) {
    return bangumi.ask(ORIGIN + path, { fetcher: this.fetcher, timeout: TIMEOUT, ...(this.gap === undefined ? {} : { gap: this.gap }),
      method, body, signal, write: method !== 'GET', headers: { Authorization: 'Bearer ' + this.token() } });
  }

  /* 这个令牌是谁的。答复里还有邮箱和注册时间，用不上，不留。 */
  async me(signal) {
    const user = await this.request('/v0/me', { signal });
    if (!user?.id) throw Error('BANGUMI_BAD_ANSWER');
    return { id: whole(user.id), username: text(user.username, 60), nickname: text(user.nickname, 60) };
  }

  async collectionPage(username, subjectType, offset, signal) {
    const page = await this.request('/v0/users/' + encodeURIComponent(username) + '/collections?' +
      new URLSearchParams({ subject_type: subjectType, limit: PAGE, offset }), { signal });
    if (!Array.isArray(page?.data)) throw Error('BANGUMI_BAD_ANSWER');
    return { total: whole(page.total), items: page.data.map(collection).filter(item => item.id) };
  }

  /* 一条收藏；没收藏是 null */
  async collection(username, id, signal) {
    const raw = await this.request('/v0/users/' + encodeURIComponent(username) + '/collections/' + whole(id), { signal });
    return raw ? collection(raw) : null;
  }

  /* fields：type 1–5、rate 0–10（0 是去掉评分）、ep_status、vol_status（只有书籍能写）、private。没有收藏就新建。 */
  saveCollection(id, fields, signal) {
    return this.request('/v0/users/-/collections/' + whole(id), { method: 'POST', body: fields, signal });
  }

  /* 带令牌查条目：账号看得到 R18 时，R18 条目也查得到。没有（或这个账号看不到）是 null */
  async subject(id, signal) {
    const raw = await this.request('/v0/subjects/' + whole(id), { signal });
    return raw && { id: whole(raw.id), type: whole(raw.type), name: text(raw.name, 200), nameCn: text(raw.name_cn, 200), nsfw: raw.nsfw === true,
      platform: text(raw.platform, 40), date: text(raw.date, 20), summary: text(raw.summary, 4000), eps: whole(raw.eps), volumes: whole(raw.volumes),
      cover: text(raw.images?.common || raw.images?.medium, 300),
      author: text((Array.isArray(raw.infobox) ? raw.infobox : []).find(row => ['作者', '原作', '著者'].includes(row?.key))?.value, 90) };
  }

  /* 动画和三次元看到第几集不能直接写，要一集一集标看过，Bangumi 自己重算。标单集要先有这部的收藏。
     本篇按集数排好；state 是用户在那边标的，没收藏过的都当没看 */
  async watchList(id, collected, signal) {
    if (!collected) return (await this.episodes(id, signal)).map(row => ({ ...row, state: EPISODE.none }));
    const all = [];
    for (let offset = 0; ; offset += 1000) {
      const page = await this.request('/v0/users/-/collections/' + whole(id) + '/episodes?' + new URLSearchParams({ episode_type: 0, limit: 1000, offset }), { signal });
      const rows = Array.isArray(page?.data) ? page.data : [];
      all.push(...rows.map(row => ({ id: whole(row.episode?.id), sort: Number(row.episode?.sort) || 0, state: whole(row.type) })));
      if (!rows.length || offset + 1000 >= whole(page.total)) return all.sort((a, b) => a.sort - b.sort);
    }
  }
  async episodes(id, signal) {
    const all = [];
    for (let offset = 0; ; offset = all.length) {
      const page = await this.request('/v0/episodes?' + new URLSearchParams({ subject_id: whole(id), type: 0, limit: 200, offset }), { signal });
      const rows = Array.isArray(page?.data) ? page.data : [];
      all.push(...rows.map(row => ({ id: whole(row.id), sort: Number(row.sort) || 0, ep: Number(row.ep) || 0, name: text(row.name, 200), nameCn: text(row.name_cn, 200) })));
      if (!rows.length || all.length >= whole(page.total)) return all.sort((a, b) => a.sort - b.sort);
    }
  }

  saveEpisodes(id, episodeIds, state = EPISODE.done, signal) {
    return this.request('/v0/users/-/collections/' + whole(id) + '/episodes', { method: 'PATCH', body: { episode_id: episodeIds.map(whole), type: state }, signal });
  }
}

module.exports = { BangumiApi, EPISODE, PAGE, ORIGIN };
