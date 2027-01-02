// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 自建媒体服务器 Jellyfin / Emby。两家的接口同源，用到的这几个一样：登录、列表、搜索、分集、播放地址、字幕、播放进度，都是它们官方公开的接口。
   密码只在登录那一次用，不存；存下来的是服务器发的登录凭证，连同地址一起进系统加密存储（remote-connections.cjs）。
   能直接放的原样放；放不了的由服务器转成 HLS。字幕请服务器按 srt 给。 */
const remote = require('../remote-connections.cjs');
const { signal } = require('./guard.cjs');
const { seasonName } = require('./names.cjs');

const PROTOCOLS = ['jellyfin', 'emby'], PAGE = 60;
/* 每个账号一个固定编号，服务器的设备列表里不会越积越多 */
const deviceOf = (address, username) => require('node:crypto').createHash('sha256').update('megulit|' + address + '|' + username).digest('hex').slice(0, 32);
const PLAYABLE = 'Series,Movie,Video,Episode,Season,MusicVideo', FOLDERS = new Set(['Folder', 'CollectionFolder', 'UserView', 'BoxSet']);
const profile = can => ({
  MaxStreamingBitrate: 200000000,
  DirectPlayProfiles: [{ Type: 'Video', Container: 'mp4,m4v,mkv', VideoCodec: ['h264', 'vp9', ...(can.hevc ? ['hevc'] : []), ...(can.av1 ? ['av1'] : [])].join(','), AudioCodec: 'aac,mp3,opus,flac,vorbis,ac3,eac3' }, { Type: 'Video', Container: 'webm', VideoCodec: 'vp8,vp9,av1', AudioCodec: 'opus,vorbis' }],
  TranscodingProfiles: [{ Type: 'Video', Container: 'ts', Protocol: 'hls', Context: 'Streaming', VideoCodec: 'h264', AudioCodec: 'aac', MaxAudioChannels: '2', MinSegments: '1', BreakOnNonKeyFrames: true }],
  SubtitleProfiles: ['srt', 'vtt', 'ass'].map(Format => ({ Format, Method: 'External' }))
});
const sessions = new Map();
const word = (value, size) => typeof value === 'string' ? value.replace(/[\x00-\x1f]+/g, ' ').trim().slice(0, size) : '';
const code = error => /^VIDEO_/.test(error?.message) ? error : error?.name === 'TimeoutError' ? Error('VIDEO_SOURCE_SLOW') : Error({ HOSTED_AUTH: 'VIDEO_SERVER_AUTH', HOSTED_INSECURE: 'VIDEO_SERVER_INSECURE', HOSTED_CERT: 'VIDEO_SERVER_CERT', HOSTED_NETWORK: 'VIDEO_SERVER_OFFLINE',
  HOSTED_LIBRARY: 'VIDEO_SERVER_GONE', HOSTED_VAULT: 'VIDEO_SERVER_VAULT', HOSTED_ADDRESS: 'VIDEO_SERVER_ADDRESS', HOSTED_ORIGIN: 'VIDEO_SERVER_MOVED', HOSTED_REDIRECT: 'VIDEO_SERVER_MOVED', HOSTED_SIZE: 'VIDEO_SERVER_SIZE' }[error?.message] || 'VIDEO_SERVER_RESPONSE');

function open(config, { token = '', user = '', device }) {
  const product = `MediaBrowser Client="MeguLit", Device="MeguLit", DeviceId="${device}", Version="1.0"`, held = { token };
  /* 同一段登录信息，Jellyfin 现在只认标准的 Authorization，Emby 认自己的两个头 */
  const headers = () => config.protocol === 'jellyfin' ? { Authorization: product + (held.token ? `, Token="${held.token}"` : '') } : { 'X-Emby-Authorization': product, ...(held.token ? { 'X-Emby-Token': held.token } : {}) };
  const base = config.address.endsWith('/') ? config.address : config.address + '/';
  const link = remote.client({ protocol: config.protocol, address: base, auth: 'key', allowHttp: config.allowHttp, sessionHeaders: headers });
  /* 每个请求都有自己的时限，跟着页面翻走一起取消 */
  const { request } = link;
  link.request = (href, options = {}) => { const own = options.signal || signal(); return request(href, { ...options, signal: own }).catch(error => { throw own.aborted ? Error('VIDEO_SOURCE_SLOW') : error; }); };
  link.json = async (href, body) => { const { bytes } = await link.request(href, { body, accept: 'application/json', max: 8 * 1024 * 1024 }); try { return JSON.parse(bytes); } catch { throw Error('HOSTED_RESPONSE'); } };
  /* 服务器给的地址有的以 / 开头，指的是服务器自己的根，前面可能还有反向代理的一段路径 */
  const at = (href, query) => {
    const url = new URL(String(href).replace(/^\//, ''), base);
    for (const [name, value] of Object.entries(query || {})) if (value !== '' && value != null) url.searchParams.set(name, value);
    return url.href;
  };
  return { link, at, user, device, held };
}
async function login(config, username, password) {
  const opened = open(config, { device: deviceOf(config.address, username) });
  const answer = await opened.link.json(opened.at('Users/AuthenticateByName'), { Username: username, Pw: password });
  const token = word(answer?.AccessToken, 500), user = word(answer?.User?.Id, 100);
  if (!token || !user) throw Error('VIDEO_SERVER_RESPONSE');
  return { token, user, device: opened.device };
}
function session(root, id, crypt) {
  if (!sessions.has(id)) {
    const pending = Promise.resolve().then(() => { const config = remote.load(root, id, crypt); return open(config, JSON.parse(config.secret)); });
    sessions.set(id, pending);
    pending.catch(() => sessions.delete(id));
  }
  return sessions.get(id);
}
async function use(root, id, crypt, run) {
  try { return await run(await session(root, id, crypt)); } catch (error) { throw code(error); }
}

/* 停用的、还没登录的也算同一个：再登一次还是原来那条 */
const list = root => remote.list(root, PROTOCOLS, { every: true });
/* 名字只写是哪种服务器：服务器地址和用户名不留在明文文件里 */
async function connect(root, input, crypt) {
  const username = String(input.username || '').trim(), password = String(input.password || '');
  if (!PROTOCOLS.includes(input.protocol)) throw Error('VIDEO_SERVER_ADDRESS');
  if (!username || /[\r\n\0]/.test(username + password)) throw Error('VIDEO_SERVER_AUTH');
  try {
    const config = remote.settings({ protocol: input.protocol, address: /^[a-z]+:\/\//i.test(input.address || '') ? input.address : 'http://' + input.address, allowHttp: input.allowHttp === true });
    /* 同一台服务器同一个账号再登一次（登录过期、换了地址）：沿用原来的编号，库里的作品和进度都接得上 */
    const device = deviceOf(config.address, username), known = input.replace && /^[a-f0-9-]{36}$/.test(input.replace) ? String(input.replace) : list(root).find(one => { try { return JSON.parse(remote.load(root, one.id, crypt).secret).device === device; } catch { return false; } })?.id || '';
    const label = input.protocol === 'emby' ? 'Emby' : 'Jellyfin', same = list(root).filter(one => one.id !== known && one.name.startsWith(label)).length, before = list(root).find(one => one.id === known)?.name;
    const secret = JSON.stringify(await login(config, username, password));
    if (known) sessions.delete(known);
    return remote.save(root, { ...config, auth: 'key', secret, name: before || (same ? label + ' ' + (same + 1) : label) }, crypt, known);
  } catch (error) { throw code(error); }
}
const forget = id => sessions.delete(id);

/* 动画还是真人：看服务器自己写的类型；电影就是电影 */
const formOf = one => one.Type === 'Movie' ? 'film' : (one.Genres || []).some(name => /anime|アニメ|动画|動畫/i.test(name)) ? 'anime' : 'series';
const item = one => ({ id: word(one.Id, 200), kind: FOLDERS.has(one.Type) ? 'folder' : 'work', title: word(one.Name, 300), subtitle: one.Type === 'Season' ? word(one.SeriesName, 200) : '',
  year: one.ProductionYear ? String(one.ProductionYear).slice(0, 4) : '', image: !!one.ImageTags?.Primary });
const minutes = one => Math.round((Number(one.RunTimeTicks) || 0) / 6e8);
function browse(root, { connection, parent = '', start = 0, query = '' }, crypt) {
  return use(root, connection, crypt, async ({ link, at, user }) => {
    const from = Math.max(0, Number(start) || 0);
    if (!parent && !query) {
      const views = await link.json(at(`Users/${encodeURIComponent(user)}/Views`));
      return { items: (views?.Items || []).filter(one => !one.CollectionType || ['movies', 'tvshows', 'homevideos', 'mixed', 'boxsets'].includes(one.CollectionType)).map(one => ({ ...item(one), kind: 'folder' })), total: 0, next: '' };
    }
    const page = await link.json(at(`Users/${encodeURIComponent(user)}/Items`, { ParentId: parent, SearchTerm: query, Recursive: query ? 'true' : '', IncludeItemTypes: query ? 'Series,Movie,Video' : '',
      StartIndex: String(from), Limit: String(PAGE), SortBy: query ? '' : 'IsFolder,SortName', SortOrder: query ? '' : 'Ascending' }));
    if (!Array.isArray(page?.Items)) throw Error('VIDEO_SERVER_RESPONSE');
    const items = page.Items.slice(0, PAGE).filter(one => FOLDERS.has(one?.Type) || PLAYABLE.split(',').includes(one?.Type)).map(item);
    const total = Number(page.TotalRecordCount) || 0, reached = from + page.Items.length;
    return { items, total, next: page.Items.length && reached < total ? String(reached) : '' };
  });
}
/* 一季算一部。点开整部时先给第一季（特别篇排在后面），别的季列在详情页上切换；从单集点进来（接着看）就找到它所在的那一季 */
function work(root, { connection, id, locale }, crypt) {
  return use(root, connection, crypt, async ({ link, at, user }) => {
    const get = one => link.json(at(`Users/${encodeURIComponent(user)}/Items/${encodeURIComponent(one)}`)).then(info => { if (!info?.Id) throw Error('VIDEO_SERVER_RESPONSE'); return info; });
    let info = await get(id), episode = '';
    if (info.Type === 'Episode' && info.SeriesId) { episode = info.Id; info = info.SeasonId ? { Type: 'Season', Id: info.SeasonId, SeriesId: info.SeriesId, SeriesName: info.SeriesName } : await get(info.SeriesId); }
    const base = { source: 'server', year: '', summary: '' }, year = one => one?.ProductionYear ? String(one.ProductionYear).slice(0, 4) : '';
    if (info.Type !== 'Series' && info.Type !== 'Season') return { work: { ...base, key: connection + '|' + info.Id, title: word(info.Name, 300), form: info.Type === 'Movie' ? 'film' : '', ref: { connection, item: info.Id }, summary: word(info.Overview, 4000), year: year(info) }, image: info.ImageTags?.Primary ? info.Id : '',
      episodes: [{ key: info.Id, title: word(info.Name, 300), minutes: minutes(info), ref: { connection, item: info.Id } }], episode };
    const series = info.Type === 'Series' ? info : await get(info.SeriesId || info.Id);
    const answer = await link.json(at(`Shows/${encodeURIComponent(series.Id)}/Seasons`, { UserId: user })), seasons = (Array.isArray(answer?.Items) ? answer.Items : []).filter(one => one?.Id && one.LocationType !== 'Virtual').slice(0, 200);
    const season = seasons.length > 1 ? seasons.find(one => one.Id === info.Id) || seasons.find(one => one.IndexNumber > 0) || seasons[0] : null, found = [];
    for (let start = 0; start < 3000;) {
      const page = await link.json(at(`Shows/${encodeURIComponent(series.Id)}/Episodes`, { UserId: user, SeasonId: season?.Id || '', Fields: 'Overview', StartIndex: String(start), Limit: '300' }));
      if (!Array.isArray(page?.Items) || !page.Items.length) break;
      found.push(...page.Items); start += page.Items.length;
      if (start >= (Number(page.TotalRecordCount) || 0)) break;
    }
    const called = one => seasonName(word(one.Name, 200), Number.isInteger(one.IndexNumber) ? one.IndexNumber : null, locale), name = season ? called(season) : '', whole = word(series.Name, 300), item = season?.Id || series.Id;
    return { work: { ...base, key: connection + '|' + item, title: name && !name.includes(whole) ? whole + ' ' + name : name || whole, form: formOf(series), ref: { connection, item, ...(season ? { seasons: seasons.map(one => ({ id: word(one.Id, 200), title: called(one) })) } : {}) }, guess: season?.IndexNumber === 0 ? '' : word(series.OriginalTitle, 200) || whole, summary: word(season?.Overview || series.Overview, 4000), year: year(season) || year(series) },
      image: season?.ImageTags?.Primary ? season.Id : series.ImageTags?.Primary ? series.Id : '', episode,
      episodes: found.filter(one => one?.Id && one.LocationType !== 'Virtual').map(one => ({ key: one.Id, ref: { connection, item: one.Id, ...(one.ImageTags?.Primary ? { picture: one.Id } : {}) }, about: word(one.Overview, 1000), minutes: minutes(one), number: Number.isInteger(one.IndexNumber) ? one.IndexNumber : null, title: [Number.isInteger(one.IndexNumber) ? one.IndexNumber + '.' : '', word(one.Name, 250)].filter(Boolean).join(' ') })) };
  });
}
/* 认每一集的标题要用的：服务器给这部作品记的各家编号、原名、第几季，各集的播出日期。作品、季的编号都是它自己的 */
function facts(root, { connection, item: id }, crypt) {
  return use(root, connection, crypt, async ({ link, at, user }) => {
    const get = one => link.json(at(`Users/${encodeURIComponent(user)}/Items/${encodeURIComponent(one)}`, { Fields: 'ProviderIds,OriginalTitle' })), info = await get(id);
    if (!['Series', 'Season'].includes(info?.Type)) return null;
    const series = info.Type === 'Season' && info.SeriesId ? await get(info.SeriesId) : info, known = Object.fromEntries(Object.entries(series?.ProviderIds || {}).map(([name, value]) => [name.toLowerCase(), String(value)])), episodes = {};
    for (let start = 0; start < 3000;) {
      const page = await link.json(at(`Shows/${encodeURIComponent(series.Id)}/Episodes`, { UserId: user, SeasonId: info.Type === 'Season' ? id : '', Fields: 'PremiereDate', StartIndex: String(start), Limit: '300' }));
      if (!Array.isArray(page?.Items) || !page.Items.length) break;
      for (const one of page.Items) if (one?.Id) episodes[one.Id] = { date: /^(?!0001)\d{4}-\d{2}-\d{2}/.exec(one.PremiereDate || '')?.[0] || '', season: Number.isInteger(one.ParentIndexNumber) ? one.ParentIndexNumber : null };
      start += page.Items.length;
      if (start >= (Number(page.TotalRecordCount) || 0)) break;
    }
    return { ids: { imdb: /^tt\d+$/.test(known.imdb || '') ? known.imdb : '', tvdb: /^\d+$/.test(known.tvdb || '') ? Number(known.tvdb) : 0 }, original: word(series.OriginalTitle, 200), name: word(series.Name, 200), season: Number.isInteger(info.IndexNumber) && info.Type === 'Season' ? info.IndexNumber : null, episodes };
  });
}
function resume(root, connection, crypt) {
  return use(root, connection, crypt, async ({ link, at, user }) => {
    const page = await link.json(at(`Users/${encodeURIComponent(user)}/Items/Resume`, { Limit: '12', MediaTypes: 'Video' }));
    return (Array.isArray(page?.Items) ? page.Items : []).slice(0, 12).filter(one => one?.Id && ['Episode', 'Movie', 'Video'].includes(one.Type)).map(one => ({ id: word(one.Id, 200), title: word(one.SeriesName || one.Name, 300),
      episode: one.SeriesName ? [Number.isInteger(one.IndexNumber) ? one.IndexNumber + '.' : '', word(one.Name, 250)].filter(Boolean).join(' ') : '', image: one.ImageTags?.Primary ? word(one.Id, 200) : one.SeriesPrimaryImageTag ? word(one.SeriesId, 200) : '',
      number: one.SeriesName && Number.isInteger(one.IndexNumber) ? one.IndexNumber : null, seconds: Math.max(0, Number(one.UserData?.PlaybackPositionTicks) || 0) / 1e7, duration: Math.max(0, Number(one.RunTimeTicks) || 0) / 1e7 }));
  });
}
function play(root, ref, crypt, can = {}) {
  return use(root, ref.connection, crypt, async ({ link, at, user, device }) => {
    const id = encodeURIComponent(ref.item);
    const info = await link.json(at(`Items/${id}/PlaybackInfo`, { UserId: user }), { UserId: user, DeviceProfile: profile(can), EnableDirectPlay: true, EnableDirectStream: true, EnableTranscoding: true, AutoOpenLiveStream: false });
    const media = info?.MediaSources?.[0];
    if (!media?.Id) throw Error('VIDEO_SERVER_RESPONSE');
    const direct = media.SupportsDirectPlay === true, hls = !direct && typeof media.TranscodingUrl === 'string' && media.TranscodingUrl;
    if (!direct && !hls) throw Error('VIDEO_FORMAT_UNSUPPORTED');
    const source = encodeURIComponent(media.Id);
    const watched = await link.json(at(`Users/${encodeURIComponent(user)}/Items/${id}`)).catch(() => null);
    const stream = direct ? { kind: 'file', type: /webm/i.test(media.Container || '') ? 'video/webm' : 'video/mp4', href: at(`Videos/${id}/stream`, { static: 'true', MediaSourceId: media.Id }) }
      : { kind: 'hls', type: 'application/vnd.apple.mpegurl', href: at(media.TranscodingUrl) };
    const subtitles = (media.MediaStreams || []).filter(one => one.Type === 'Subtitle' && one.IsTextSubtitleStream !== false).slice(0, 60).map(one => ({
      embedded: !one.IsExternal, label: word(one.DisplayTitle || one.Title || one.Language, 100), language: word(one.Language, 20).toLowerCase(),
      read: () => link.request(one.DeliveryUrl && !one.IsExternalUrl ? at(one.DeliveryUrl) : at(`Videos/${id}/${source}/Subtitles/${Number(one.Index) || 0}/0/Stream.srt`), { max: require('./subtitles.cjs').MAX_BYTES }).then(result => result.bytes, error => { throw code(error); })
    }));
    const tell = (path, seconds, paused = false) => link.request(at(path), { body: { ItemId: ref.item, MediaSourceId: media.Id, PlaySessionId: info.PlaySessionId, PositionTicks: Math.round(seconds * 1e7), IsPaused: paused, CanSeek: true, PlayMethod: direct ? 'DirectPlay' : 'Transcode' } }).then(() => {}, () => {});
    return { streams: [{ label: '', client: link, ...stream }], subtitles, position: Math.max(0, Number(watched?.UserData?.PlaybackPositionTicks) || 0) / 1e7,
      report: (event, seconds, paused) => tell({ start: 'Sessions/Playing', progress: 'Sessions/Playing/Progress', stop: 'Sessions/Playing/Stopped' }[event], seconds, paused),
      /* 关掉播放器时让服务器停下转码 */
      release: hls ? () => link.request(at('Videos/ActiveEncodings', { DeviceId: device, PlaySessionId: info.PlaySessionId }), { method: 'DELETE' }).catch(() => {}) : null };
  });
}
function image(root, { connection, id }, crypt) {
  return use(root, connection, crypt, async ({ link, at }) => (await link.request(at(`Items/${encodeURIComponent(id)}/Images/Primary`, { maxHeight: '480', quality: '85' }), { max: 4 * 1024 * 1024 })).bytes);
}

module.exports = { PROTOCOLS, code, connect, forget, browse, work, facts, resume, play, image };
