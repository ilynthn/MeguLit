// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 本地文件和贴的链接没有资料：拿认出来的片名去 Bangumi 查动画（type 2）和三次元（type 6：日剧、欧美剧、华语剧、电影），走小说查询用的同一条网络路（novel/bangumi-network.cjs）。
   只发片名，不发文件名原文、路径和链接。名字完全对得上而且只有一部才直接用，其余给候选让用户挑。 */
const { api, routedFetch, searchOptions } = require('../novel/bangumi-network.cjs');
const { fold } = require('./names.cjs');

const text = (value, size) => typeof value === 'string' ? value.replace(/\r\n?/g, '\n').replace(/[\x00-\x09\x0b-\x1f]+/g, ' ').trim().slice(0, size) : '';
const picture = value => /^https?:\/\/lain\.bgm\.tv\/[\w./-]+\.(jpe?g|png|webp)$/i.test(value || '') ? value.replace(/^http:/, 'https:') : '';
const formOf = one => one.type === 2 ? 'anime' : /电影|movie/i.test(one.platform || '') ? 'film' : 'series';
/* 说的是哪种语言：动画是日语，真人剧看它标的地区；没标就不猜 */
const REGIONS = [['ja', /日剧|日本/], ['en', /欧美剧|美剧|英剧|美国|英国/], ['ko', /韩剧|韩国/], ['zh', /华语剧|国产剧|中国|香港|台湾/]];
const languageOf = one => one.type === 2 ? 'ja' : REGIONS.find(([, match]) => match.test([one.platform, ...(Array.isArray(one.meta_tags) ? one.meta_tags : [])].join(' ')))?.[0] || '';
const subject = one => ({ language: languageOf(one), film: /剧场版|电影/.test(one.platform || ''), id: Number(one.id), form: formOf(one), name: text(one.name, 200), nameCn: text(one.name_cn, 200), year: /^\d{4}/.exec(one.date || '')?.[0] || '', summary: text(one.summary, 4000),
  image: picture(one.images?.common) || picture(one.images?.large), large: picture(one.images?.large) });
const aliases = one => [one.name, one.name_cn, ...(Array.isArray(one.infobox) ? one.infobox.filter(row => /^(别名|中文名)$/.test(row?.key)).flatMap(row => Array.isArray(row.value) ? row.value.map(item => item?.v) : [row.value]) : [])];

async function limited(answer, max) {
  const chunks = []; let size = 0;
  for await (const chunk of answer.body) { size += chunk.length; if (size > max) throw Error('VIDEO_INFO_OFFLINE'); chunks.push(chunk); }
  return Buffer.concat(chunks);
}
async function search(root, title, { season = null, fetcher = fetch, signal } = {}) {
  const [url, init] = searchOptions(title, 'match', 8, 0, [2, 6]);
  let data;
  try { data = JSON.parse(await limited(await routedFetch(root, fetcher, url, { ...init, signal }), 2 * 1024 * 1024)); } catch { throw Error('VIDEO_INFO_OFFLINE'); }
  const list = (Array.isArray(data?.data) ? data.data : []).filter(one => [2, 6].includes(Number(one?.type)) && Number.isSafeInteger(one.id)).slice(0, 8);
  /* 写着第二季以后的，光片名对上的多半是第一季：要连季数一起对上，不然让用户挑 */
  const wanted = (season > 1 ? [`第${season}期`, `第${season}季`, `第${'一二三四五六七八九十'[season - 1]}季`, `Season ${season}`, `${season}`].map(one => title + one) : [title]).map(fold);
  const exact = list.filter(one => aliases(one).some(name => name && wanted.includes(fold(name))));
  return { match: exact.length === 1 ? subject(exact[0]) : null, options: list.slice(0, 5).map(subject) };
}
/* 每一集的名字：{ n: 第几集, cn: 中文名, name: 原文名, about: 简介 }。拿不到就算了，照用原来的 */
async function episodes(root, id, { fetcher = fetch, signal } = {}) {
  try {
    const answer = await routedFetch(root, fetcher, `${api}/episodes?subject_id=${Number(id)}&type=0&limit=200`, { headers: { Accept: 'application/json' }, signal }), { data } = JSON.parse(await limited(answer, 2 * 1024 * 1024));
    return (Array.isArray(data) ? data : []).slice(0, 200).map(one => ({ n: Number(one?.ep) || Number(one?.sort) || 0, cn: text(one?.name_cn, 200), name: text(one?.name, 200), about: text(one?.desc, 600) })).filter(one => one.n && (one.cn || one.name));
  } catch { return []; }
}
async function cover(root, one, { fetcher = fetch, signal } = {}) {
  for (const url of [one.image, one.large].filter(Boolean)) {
    try { const answer = await routedFetch(root, fetcher, url, { signal }); if (answer.ok) return await limited(answer, 4 * 1024 * 1024); } catch { /* 换下一张 */ }
  }
  return null;
}
module.exports = { search, cover, episodes, subject, picture, limited };
