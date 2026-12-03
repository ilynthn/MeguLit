// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 文库分类：一级（小说 / 漫画）和二级类型。书目资料由 online.cjs 取回，这里只负责解释并写进 megulit.sqlite，
   书架离线时只读这张表。判定优先级：用户手动 > 权威资料（AniList > Bangumi > NDC）> 文件特征。 */
const fs = require('node:fs');
const path = require('node:path');

const KINDS = ['novel', 'comic'];

/* 中文名取 Bangumi 的常用标签写法；anilist 是 AniList 的 genre / tag 名，bangumi 是会归到这一类的 Bangumi 标签。 */
const GENRES = {
  literature: { zh: '文学', en: 'Literature', ja: '文学', anilist: [], bangumi: ['文学', '纯文学', '日本文学', '名著', '经典'] },
  romance: { zh: '恋爱', en: 'Romance', ja: '恋愛', anilist: ['Romance'], bangumi: ['恋爱', '爱情', '纯爱', '后宫'] },
  fantasy: { zh: '奇幻', en: 'Fantasy', ja: 'ファンタジー', anilist: ['Fantasy', 'Isekai', 'Magic'], bangumi: ['奇幻', '异世界', '魔法', '幻想'] },
  mystery: { zh: '悬疑', en: 'Mystery', ja: 'ミステリー', anilist: ['Mystery', 'Thriller', 'Detective'], bangumi: ['悬疑', '推理', '本格'] },
  scifi: { zh: '科幻', en: 'Sci-Fi', ja: 'SF', anilist: ['Sci-Fi'], bangumi: ['科幻', 'SF'] },
  sliceOfLife: { zh: '日常', en: 'Slice of Life', ja: '日常', anilist: ['Slice of Life', 'Iyashikei'], bangumi: ['日常', '治愈', '轻松'] },
  drama: { zh: '剧情', en: 'Drama', ja: 'ドラマ', anilist: ['Drama'], bangumi: ['剧情', '人性', '社会'] },
  comedy: { zh: '搞笑', en: 'Comedy', ja: 'コメディ', anilist: ['Comedy'], bangumi: ['搞笑', '喜剧'] },
  action: { zh: '战斗', en: 'Action', ja: 'アクション', anilist: ['Action'], bangumi: ['战斗', '热血', '动作'] },
  adventure: { zh: '冒险', en: 'Adventure', ja: '冒険', anilist: ['Adventure'], bangumi: ['冒险'] },
  horror: { zh: '恐怖', en: 'Horror', ja: 'ホラー', anilist: ['Horror'], bangumi: ['恐怖', '惊悚', '猎奇'] },
  psychological: { zh: '心理', en: 'Psychological', ja: 'サイコ', anilist: ['Psychological'], bangumi: ['心理', '致郁'] },
  supernatural: { zh: '超自然', en: 'Supernatural', ja: '超常', anilist: ['Supernatural'], bangumi: ['超自然', '灵异', '怪谈'] },
  medical: { zh: '医疗', en: 'Medical', ja: '医療', anilist: ['Medicine'], bangumi: ['医疗', '医学', '医生'] },
  historical: { zh: '历史', en: 'Historical', ja: '歴史', anilist: ['Historical'], bangumi: ['历史', '时代', '战争'] },
  school: { zh: '校园', en: 'School', ja: '学園', anilist: ['School'], bangumi: ['校园', '青春'] },
  sports: { zh: '运动', en: 'Sports', ja: 'スポーツ', anilist: ['Sports'], bangumi: ['运动', '体育', '竞技'] },
  music: { zh: '音乐', en: 'Music', ja: '音楽', anilist: ['Music'], bangumi: ['音乐'] },
  mecha: { zh: '机战', en: 'Mecha', ja: 'メカ', anilist: ['Mecha'], bangumi: ['机战', '机器人'] },
  essay: { zh: '随笔', en: 'Essays', ja: '随筆', anilist: [], bangumi: ['随笔', '散文', '杂文'] },
  poetry: { zh: '诗歌', en: 'Poetry', ja: '詩歌', anilist: [], bangumi: ['诗歌', '诗集', '俳句', '短歌'] },
  play: { zh: '戏剧', en: 'Plays', ja: '戯曲', anilist: [], bangumi: ['戏剧', '剧本', '戏曲'] },
  nonfiction: { zh: '纪实', en: 'Non-fiction', ja: 'ノンフィクション', anilist: [], bangumi: ['纪实', '非虚构', '传记'] }
};
const genreKeys = Object.keys(GENRES);
const genreLabels = Object.fromEntries(genreKeys.map(key => [key, { zh: GENRES[key].zh, en: GENRES[key].en, ja: GENRES[key].ja }]));
const lookup = field => new Map(genreKeys.flatMap(key => GENRES[key][field].map(name => [name.toLowerCase(), key])));
const byAniList = lookup('anilist');
const byBangumi = lookup('bangumi');

/* 日本十进分类法：9 类是文学，第三位区分体裁（913 小说、914 随笔…）；726.1 是漫画。 */
function ndcClass(value) {
  const code = /^\d{3}(?:\.\d+)?/.exec(String(value || '').trim())?.[0] || '';
  if (/^726\.1/.test(code)) return { kind: 'comic', genres: [] };
  if (code[0] !== '9') return { kind: '', genres: [] };
  const form = { 1: 'poetry', 2: 'play', 3: 'literature', 4: 'essay', 5: 'essay', 6: 'nonfiction', 7: 'essay', 8: 'literature', 9: 'poetry' }[code[2]];
  return { kind: 'novel', genres: form ? [form] : ['literature'] };
}

const formatKind = format => format === 'NOVEL' ? 'novel' : ['MANGA', 'ONE_SHOT'].includes(format) ? 'comic' : '';
const platformKind = platform => /^(?:漫画|漫畫|マンガ|manga)$/i.test(platform || '') ? 'comic'
  : /小说|小說|小説|novel/i.test(platform || '') ? 'novel' : '';

/* records 是 online.cjs 已经配好的书目；textual 表示本地文件有正文，配到漫画条目只能是改编版，不采信。 */
function fromRecords({ anilist, bangumi, ndc: shelfmark } = {}, textual = false) {
  const ndc = ndcClass(shelfmark?.ndc);
  const verdicts = [
    ['anilist', formatKind(anilist?.format), [...(anilist?.genres || []), ...(anilist?.tags || [])].map(name => byAniList.get(String(name).toLowerCase()))],
    ['bangumi', platformKind(bangumi?.platform), (bangumi?.tags || []).map(name => byBangumi.get(String(name).toLowerCase()))],
    ['ndc', ndc.kind, ndc.genres]
  ].filter(([, kind]) => !(textual && kind === 'comic'));
  const [source = '', kind = ''] = verdicts.find(([, value]) => value) || [];
  const genres = [...new Set(verdicts.flatMap(([, , keys]) => keys).filter(Boolean))].slice(0, 6);
  return { kind, source, genres };
}

function resolve(row) {
  if (KINDS.includes(row?.manual_kind)) return { kind: row.manual_kind, source: 'manual' };
  if (KINDS.includes(row?.authority_kind)) return { kind: row.authority_kind, source: row.authority_source };
  return { kind: KINDS.includes(row?.file_kind) ? row.file_kind : '', source: 'file' };
}

/* ---------------- 文件特征 ---------------- */

function pdfIsImages(file) {
  const span = 2 * 1024 * 1024;
  let handle;
  try { handle = fs.openSync(file, 'r'); } catch { return false; }
  try {
    const { size } = fs.fstatSync(handle);
    const read = (start, length) => {
      const bytes = Buffer.alloc(length);
      return bytes.subarray(0, fs.readSync(handle, bytes, 0, length, start)).toString('latin1');
    };
    const sample = read(0, Math.min(size, span)) + (size > span ? read(Math.max(span, size - span), Math.min(span, size - span)) : '');
    const count = pattern => sample.match(pattern)?.length || 0;
    const images = count(/\/Subtype\s*\/Image\b/g);
    const fonts = count(/\/Type\s*\/Font\b|\/BaseFont\b|\/Length1\b|\/FontFile[23]?\b/g);
    return images >= 3 && images >= 4 * fonts;
  } finally { fs.closeSync(handle); }
}

function fileKind(root, row) {
  const ext = path.extname(row.local_path || '').toLowerCase();
  if (ext === '.pdf') return pdfIsImages(row.local_path) ? 'comic' : 'novel';
  let images = 0;
  try {
    images = fs.readdirSync(path.join(root, 'data', 'novel-assets', row.id)).filter(name => /^img-/.test(name)).length;
  } catch { /* A book without illustrations has no asset folder. */ }
  return images >= 8 && row.word_count / images < 150 ? 'comic' : 'novel';
}

/* ---------------- megulit.sqlite ---------------- */

const upsert = (db, id, column, values) => db.prepare(`INSERT INTO novel_classification (novel_id,${column.join(',')},updated_at)
  VALUES (?,${column.map(() => '?').join(',')},?) ON CONFLICT(novel_id) DO UPDATE SET
  ${column.map(name => `${name}=excluded.${name}`).join(',')},updated_at=excluded.updated_at`).run(id, ...values, Date.now());

function view(row) {
  let genres = [];
  try { genres = JSON.parse(row?.genres || '[]').filter(key => GENRES[key]); } catch { /* Shown without genres. */ }
  return { ...resolve(row), manual: KINDS.includes(row?.manual_kind) ? row.manual_kind : '', genres };
}

/* 书架用：一次读全表；还没看过文件的书在这里补上文件特征。 */
function forBooks(db, root, rows) {
  const saved = new Map(db.prepare('SELECT * FROM novel_classification').all().map(row => [row.novel_id, row]));
  return new Map(rows.map(row => {
    let entry = saved.get(row.id);
    if (!entry?.file_kind) {
      const kind = fileKind(root, row);
      upsert(db, row.id, ['file_kind'], [kind]);
      entry = { ...entry, file_kind: kind };
    }
    return [row.id, view(entry)];
  }));
}

/* 有正文的文件：不是 PDF，也不是以图为主的压缩包。 */
const textual = (root, row, file = fileKind(root, row)) => file === 'novel' && path.extname(row.local_path || '').toLowerCase() !== '.pdf';

function saveAuthority(db, root, row, records) {
  const file = fileKind(root, row);
  const { kind, source, genres } = fromRecords(records, textual(root, row, file));
  upsert(db, row.id, ['file_kind', 'authority_kind', 'authority_source', 'genres'], [file, kind, source, JSON.stringify(genres)]);
}

function saveManual(db, root, id, kind) {
  const row = db.prepare("SELECT id,local_path,word_count FROM novels WHERE id=? AND status='active'").get(id);
  if (!row) throw Error('NOVEL_NOT_FOUND');
  if (kind !== '' && !KINDS.includes(kind)) throw Error('NOVEL_CATEGORY_INVALID');
  upsert(db, id, ['manual_kind'], [kind]);
  return forBooks(db, root, [row]).get(id);
}

const remove = (db, id) => db.prepare('DELETE FROM novel_classification WHERE novel_id=?').run(id);

module.exports = { KINDS, GENRES, genreLabels, ndcClass, fromRecords, resolve, fileKind, textual, forBooks, saveAuthority, saveManual, remove };
