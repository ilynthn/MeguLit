// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 一部作品两边的值怎么合。纯计算，不碰网络和数据库。
   字段：status（库的五种状态）、rate（1–10）、ep（看到第几话）、vol（看到第几卷）；没有就是 null。
   base 是上次对过之后两边各是什么：哪边和 base 不一样，就是哪边后来改过。
   Bangumi 文档写明 updated_at 在改评分、进度时不一定更新，所以不能只比时间；只有两边都改过时才看时间，
   而且 Bangumi 的时间没有跟着变时不猜，交给用户选。
   空值从不盖掉有值的一边：任何一边删掉、清空，都不带着另一边删。
   话数和卷数只往前走：重读前面的章节不会把进度退回去。 */
const STATUS_OF = { 1: 'unplayed', 2: 'finished', 3: 'playing', 4: 'onhold', 5: 'dropped' };
const TYPE_OF = Object.fromEntries(Object.entries(STATUS_OF).map(([type, status]) => [status, Number(type)]));
const BODY = { status: 'type', rate: 'rate', ep: 'ep_status', vol: 'vol_status' };
const FORWARD = new Set(['ep', 'vol']);
/* 只能写到 Bangumi、不往库里写的字段：第几卷是从库里标了读过的单卷数出来的 */
const LOCAL_ONLY = new Set(['vol']);

const values = collection => collection ? { status: STATUS_OF[collection.collect] || null, rate: collection.rate || null,
  ep: collection.ep || null, vol: collection.vol || null } : { status: null, rate: null, ep: null, vol: null };

/* 没收藏过的条目，只有标了状态才新建；评分和进度跟着状态一起去 */
const creatable = (local, remote) => remote.status != null || local.status != null;

function differs(fields, local, remote) {
  if (!creatable(local, remote)) return [];
  return fields.filter(field => {
    const mine = local[field] ?? null, theirs = remote[field] ?? null;
    if (mine === theirs) return false;
    if (LOCAL_ONLY.has(field)) return (mine || 0) > (theirs || 0);
    return true;
  });
}

/* 用户给这一部选了一边。那边空着的字段不动另一边 */
function choose(fields, local, remote, side) {
  const push = {}, pull = {};
  for (const field of differs(fields, local, remote)) {
    if (side === 'megulit' && local[field] != null) push[field] = local[field];
    if (side === 'bangumi' && remote[field] != null && !LOCAL_ONLY.has(field)) pull[field] = remote[field];
  }
  return { push, pull, conflict: [] };
}

/* base: { local, remote, at } 或 null（还没对过）；times: { status, rate } 本机改的时间；remoteAt: Bangumi 的 updated_at；
   since: 第一次同步确认的时间。它之前就标好、又没对过的，不自动动 */
function merge(fields, local, remote, base, { times = {}, remoteAt = 0, since = 0 } = {}) {
  const push = {}, pull = {}, conflict = [];
  for (const field of differs(fields, local, remote)) {
    const mine = local[field] ?? null, theirs = remote[field] ?? null;
    if (!base || !(field in base.local)) {
      if (mine == null) pull[field] = theirs;
      else if (theirs == null && (FORWARD.has(field) || (times[field] || 0) > since)) push[field] = mine;
      else conflict.push(field);
      continue;
    }
    const mineChanged = mine != null && mine !== (base.local[field] ?? null);
    const theirsChanged = theirs != null && theirs !== (base.remote[field] ?? null);
    if (FORWARD.has(field)) {
      if (mineChanged && mine > (theirs || 0)) push[field] = mine;
      else if (theirsChanged && theirs > (mine || 0)) pull[field] = theirs;
    } else if (mineChanged && !theirsChanged) push[field] = mine;
    else if (theirsChanged && !mineChanged) pull[field] = theirs;
    else if (mineChanged && theirsChanged) {
      if (remoteAt <= base.at || !times[field]) conflict.push(field);
      else if (times[field] > remoteAt) push[field] = mine;
      else pull[field] = theirs;
    }
  }
  if (remote.status != null) return { push, pull, conflict };
  /* 还没收藏的：写了状态才会新建，评分和进度跟着一起去；状态不写就都不写 */
  if (push.status == null) return { push: {}, pull: {}, conflict };
  for (const field of fields) if (local[field] != null) push[field] = local[field];
  return { push, pull: {}, conflict: [] };
}

const body = fields => Object.fromEntries(Object.entries(fields).map(([field, value]) => [BODY[field], field === 'status' ? TYPE_OF[value] : value || 0]));

module.exports = { STATUS_OF, TYPE_OF, values, differs, choose, merge, body };
