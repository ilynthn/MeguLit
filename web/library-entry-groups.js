/* SPDX-License-Identifier: GPL-3.0-or-later */
/* 新版作品库的只读视图。入口键来自服务端，缺失时绝不按标题、目录或空值猜同一作品。
   canonicalId 只做显示和计数，详情、启动、单项设置仍收用户点到的真实 ID。 */
const opened = game => Math.max(game.lastPlayedAt || 0, game.lastLaunchedAt || 0);
const rank = (a, b) => (b.readingSessionCount || 0) - (a.readingSessionCount || 0)
  || opened(b) - opened(a) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export function projectLibraryEntries(model) {
  const groups = new Map(), members = new Map(), games = [];
  for (const game of model.games) {
    if (game.hidden || game.removed) continue;
    const key = !game.isBook && typeof game.launchEntryKey === 'string' && game.launchEntryKey.trim() || game;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(game);
  }
  for (const list of groups.values()) {
    if (list.length === 1) { games.push(list[0]); continue; }
    list.sort(rank);
    const first = list[0], ids = list.map(game => game.id);
    for (const id of ids) members.set(id, ids);
    const aliases = new Set(list.flatMap(game => [game.title, ...(game.aliases || [])]));
    aliases.delete(first.title);
    games.push({
      ...first, aliases: [...aliases], librarySources: [...new Set(list.map(game => game.source || 'manual'))],
      lastPlayedAt: list.reduce((last, game) => Math.max(last, opened(game)), 0) || null
    });
  }
  const canonicalId = id => members.get(id)?.[0] ?? id;
  const memberIds = id => members.get(id)?.slice() || [id];

  /* 同一入口在系列里也只算一次，优先保留代表项所属的系列。原有系列关系原样留给旧库和编辑页。 */
  let collections = model.collections;
  if (collections && (members.size || games.length !== model.games.length)) {
    const visible = new Set(games.map(game => game.id)), byGame = new Map();
    for (const item of collections.memberships || []) {
      const gameId = canonicalId(item.gameId);
      if (visible.has(gameId) && (!byGame.has(gameId) || gameId === item.gameId)) byGame.set(gameId, { ...item, gameId });
    }
    const memberships = [...byGame.values()], counts = new Map();
    for (const item of memberships) {
      if (!counts.has(item.seriesId)) counts.set(item.seriesId, { count: 0, works: new Set() });
      const own = counts.get(item.seriesId);
      own.count++;
      own.works.add(item.work || item.gameId);
    }
    const series = (collections.series || []).map(one => {
      const own = counts.get(one.id), count = own?.count || 0, works = own?.works.size || 0;
      return { ...one, count, works, kind: works <= 1 && count > 1 ? 'versions' : 'series' };
    });
    collections = { ...collections, memberships, series };
  }
  // 只在同名条目并列时附上发行版，原标题仍可用于搜索。书籍的卷册由书架处理
  const titles = new Set(), repeated = new Set();
  for (const game of games) {
    if (game.isBook) continue;
    if (titles.has(game.title)) repeated.add(game.title);
    titles.add(game.title);
  }
  if (repeated.size) {
    const editions = new Map((collections?.memberships || []).map(m => [m.gameId, m.edition]));
    games.forEach((game, index) => {
      if (game.isBook || !repeated.has(game.title)) return;
      const edition = editions.get(game.id) || game.edition;
      if (edition) games[index] = { ...game, title: game.title + ' · ' + edition, aliases: [...(game.aliases || []), game.title] };
    });
  }
  return { model: { ...model, games, collections }, canonicalId, memberIds };
}
