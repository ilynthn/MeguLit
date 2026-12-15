// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 书架分类：大类（小说 / 漫画）、细分（轻小说、文学…／少年、青年…）、类型、题材和连载状态。
   书目资料由 online.cjs 取回，这里只负责解释并写进 megulit.sqlite，书架离线时只读这张表。
   大类的判定优先级：用户手动 > 权威资料（AniList > Bangumi > NDC）> 文件特征。 */
const fs = require('node:fs');
const path = require('node:path');

const KINDS = ['novel', 'comic'];
const name = (zh, en, ja, anilist = [], bangumi = []) => ({ zh, en, ja, anilist, bangumi: [zh, ...bangumi] });

/* 每一项：中、英、日显示名，AniList 里对应的 genre / tag，Bangumi 里会归到这一项的标签。
   中文名取 Bangumi 的常用标签写法。 */
const SUBKINDS = {
  novel: {
    lightNovel: name('轻小说', 'Light novels', 'ライトノベル', [], ['ライトノベル', '轻文学', '轻改']),
    literature: name('文学', 'Literature', '文学', [], ['纯文学', '日本文学', '名著', '经典']),
    webNovel: name('网络小说', 'Web novels', 'ウェブ小説', [], ['网文', 'web小说', 'web', 'なろう', '小説家になろう', 'カクヨム']),
    essay: name('随笔', 'Essays', '随筆', [], ['散文', '杂文']),
    poetry: name('诗歌', 'Poetry', '詩歌', [], ['诗集', '俳句', '短歌']),
    play: name('戏剧', 'Plays', '戯曲', [], ['剧本', '戏曲']),
    nonfiction: name('纪实', 'Non-fiction', 'ノンフィクション', [], ['非虚构', '传记'])
  },
  comic: {
    shounen: name('少年', 'Shounen', '少年', ['Shounen'], ['少年漫画', '少年向']),
    shoujo: name('少女', 'Shoujo', '少女', ['Shoujo'], ['少女漫画', '少女向']),
    seinen: name('青年', 'Seinen', '青年', ['Seinen'], ['青年漫画', '青年向']),
    josei: name('女性', 'Josei', '女性', ['Josei'], ['女性漫画', '女性向']),
    kids: name('儿童', 'Kids', '児童', ['Kids'], ['儿童向', '子供向け'])
  }
};
const GENRES = {
  satire: name('讽刺', 'Satire', '風刺', [], ['風刺', '社会讽刺']),
  autobiographical: name('私小说', 'I-novel', '私小説', [], ['私小説']),
  romance: name('恋爱', 'Romance', '恋愛', ['Romance'], ['爱情', '纯爱']),
  fantasy: name('奇幻', 'Fantasy', 'ファンタジー', ['Fantasy'], ['幻想']),
  mystery: name('悬疑', 'Mystery', 'ミステリー', ['Mystery', 'Thriller'], ['推理', '本格']),
  scifi: name('科幻', 'Sci-Fi', 'SF', ['Sci-Fi'], ['SF']),
  sliceOfLife: name('日常', 'Slice of Life', '日常', ['Slice of Life', 'Iyashikei'], ['治愈', '轻松']),
  drama: name('剧情', 'Drama', 'ドラマ', ['Drama'], ['人性', '社会']),
  comedy: name('搞笑', 'Comedy', 'コメディ', ['Comedy'], ['喜剧']),
  action: name('战斗', 'Action', 'アクション', ['Action'], ['热血', '动作']),
  adventure: name('冒险', 'Adventure', '冒険', ['Adventure']),
  horror: name('恐怖', 'Horror', 'ホラー', ['Horror'], ['惊悚', '猎奇']),
  psychological: name('心理', 'Psychological', 'サイコ', ['Psychological'], ['致郁']),
  supernatural: name('超自然', 'Supernatural', '超常', ['Supernatural'], ['灵异', '怪谈']),
  medical: name('医疗', 'Medical', '医療', ['Medicine'], ['医学', '医生']),
  historical: name('历史', 'Historical', '歴史', ['Historical'], ['时代', '时代剧']),
  sports: name('运动', 'Sports', 'スポーツ', ['Sports'], ['体育', '竞技']),
  music: name('音乐', 'Music', '音楽', ['Music']),
  mecha: name('机战', 'Mecha', 'メカ', ['Mecha'], ['机器人'])
};
const THEMES = {
  school: name('校园', 'School', '学園', ['School', 'School Club'], ['青春']),
  isekai: name('异世界', 'Isekai', '異世界', ['Isekai']),
  reincarnation: name('转生', 'Reincarnation', '転生', ['Reincarnation']),
  magic: name('魔法', 'Magic', '魔法', ['Magic']),
  timeTravel: name('穿越时空', 'Time travel', 'タイムトラベル', ['Time Manipulation', 'Time Skip', 'Time Loop'], ['穿越', '时间旅行']),
  detective: name('侦探', 'Detective', '探偵', ['Detective']),
  crime: name('犯罪', 'Crime', '犯罪', ['Crime'], ['黑帮']),
  war: name('战争', 'War', '戦争', ['War'], ['军事']),
  politics: name('政治', 'Politics', '政治', ['Politics']),
  philosophy: name('哲学', 'Philosophy', '哲学', ['Philosophy']),
  comingOfAge: name('成长', 'Coming of age', '成長', ['Coming of Age']),
  work: name('职场', 'Workplace', 'お仕事', ['Work'], ['职业']),
  family: name('家庭', 'Family', '家族', ['Family Life'], ['亲情']),
  food: name('美食', 'Food', 'グルメ', ['Food']),
  animals: name('动物', 'Animals', '動物', ['Animals']),
  travel: name('旅行', 'Travel', '旅', ['Travel']),
  survival: name('生存', 'Survival', 'サバイバル', ['Survival']),
  revenge: name('复仇', 'Revenge', '復讐', ['Revenge']),
  tragedy: name('悲剧', 'Tragedy', '悲劇', ['Tragedy']),
  vampire: name('吸血鬼', 'Vampires', '吸血鬼', ['Vampire']),
  youkai: name('妖怪', 'Youkai', '妖怪', ['Youkai', 'Ghost'], ['幽灵']),
  mythology: name('神话', 'Mythology', '神話', ['Mythology', 'Gods']),
  samurai: name('武士', 'Samurai', '侍', ['Samurai'], ['剑戟']),
  space: name('太空', 'Space', '宇宙', ['Space']),
  dystopia: name('反乌托邦', 'Dystopia', 'ディストピア', ['Dystopian', 'Post-Apocalyptic'], ['末世', '废土']),
  cyberpunk: name('赛博朋克', 'Cyberpunk', 'サイバーパンク', ['Cyberpunk']),
  games: name('游戏', 'Games', 'ゲーム', ['Video Games', 'Virtual World']),
  idol: name('偶像', 'Idols', 'アイドル', ['Idol']),
  yuri: name('百合', 'Yuri', '百合', ['Yuri']),
  boysLove: name('BL', 'Boys\' love', 'BL', ['Boys\' Love'], ['耽美']),
  educational: name('科普', 'Educational', '学習', ['Educational'], ['教育']),
  fairyTale: name('童话', 'Fairy tales', '童話', ['Fairy Tale'], ['儿童文学', '绘本'])
};
const STATUS = {
  releasing: { zh: '连载中', en: 'Ongoing', ja: '連載中' },
  finished: { zh: '已完结', en: 'Completed', ja: '完結' },
  hiatus: { zh: '休载', en: 'On hiatus', ja: '休載中' },
  cancelled: { zh: '中止', en: 'Cancelled', ja: '打ち切り' },
  upcoming: { zh: '未发售', en: 'Upcoming', ja: '未発売' }
};
const display = table => Object.fromEntries(Object.entries(table).map(([key, { zh, en, ja }]) => [key, { zh, en, ja }]));
const labels = { sub: { novel: display(SUBKINDS.novel), comic: display(SUBKINDS.comic) },
  genres: display(GENRES), themes: display(THEMES), status: display(STATUS) };
const keysIn = (table, field) => {
  const index = new Map(Object.keys(table).flatMap(key => table[key][field].map(word => [word.toLowerCase(), key])));
  return words => [...new Set((words || []).map(word => index.get(String(word).toLowerCase())).filter(Boolean))];
};
const read = Object.fromEntries(Object.entries({ genres: GENRES, themes: THEMES, novel: SUBKINDS.novel, comic: SUBKINDS.comic })
  .map(([group, table]) => [group, { anilist: keysIn(table, 'anilist'), bangumi: keysIn(table, 'bangumi') }]));

/* 日本十进分类法：9 类是文学，第三位区分体裁（913 小说、914 随笔…）；726.1 是漫画。 */
function ndcClass(value) {
  const code = /^\d{3}(?:\.\d+)?/.exec(String(value || '').trim())?.[0] || '';
  if (/^726\.1/.test(code)) return { kind: 'comic', form: '' };
  if (code[0] !== '9') return { kind: '', form: '' };
  return { kind: 'novel', form: { 1: 'poetry', 2: 'play', 4: 'essay', 5: 'essay', 6: 'nonfiction', 7: 'essay', 9: 'poetry' }[code[2]] || 'literature' };
}

const formatKind = format => format === 'NOVEL' ? 'novel' : ['MANGA', 'ONE_SHOT'].includes(format) ? 'comic' : '';
const platformKind = platform => /^(?:漫画|漫畫|マンガ|manga)$/i.test(platform || '') ? 'comic'
  : /小说|小說|小説|novel/i.test(platform || '') ? 'novel' : '';
/* 轻小说文库レーベル：书目里写着这些名字的小说算轻小说。 */
const lightNovelLabel = /電撃文庫|ファンタジア文庫|MF文庫J|GA文庫|スニーカー文庫|ガガガ文庫|ダッシュエックス文庫|スーパーダッシュ文庫|HJ文庫|オーバーラップ|ファミ通文庫|講談社ラノベ文庫|電撃の新文芸|ヒーロー文庫|アース・スターノベル|GCノベルズ|カドカワBOOKS|MFブックス|TOブックス|ビーズログ文庫|一迅社文庫/;
const aniListStatus = { RELEASING: 'releasing', FINISHED: 'finished', HIATUS: 'hiatus', CANCELLED: 'cancelled', NOT_YET_RELEASED: 'upcoming' };

/* records 是 online.cjs 已经配好的书目；textual 表示本地文件有正文，配到漫画条目只能是改编版，不采信。 */
function fromRecords({ anilist, bangumi, ndc: shelfmark } = {}, textual = false) {
  const ndc = ndcClass(shelfmark?.ndc);
  const sources = [
    ['anilist', formatKind(anilist?.format), anilist], ['bangumi', platformKind(bangumi?.platform), bangumi], ['ndc', ndc.kind, shelfmark]
  ].filter(([, kind, record]) => record && !(textual && kind === 'comic'));
  const [source = '', kind = ''] = sources.find(([, value]) => value) || [];
  const used = key => sources.find(([origin]) => origin === key)?.[2];
  const ani = used('anilist'), bgm = used('bangumi');
  const aniWords = [...(ani?.genres || []), ...(ani?.tags || [])];
  const both = group => [...new Set([...read[group].anilist(aniWords), ...read[group].bangumi(bgm?.tags)])];
  const lightNovel = ani?.format === 'NOVEL' || lightNovelLabel.test([bgm?.label, bgm?.publisher].join(' '));
  const forms = read.novel.bangumi(bgm?.tags);
  const novel = lightNovel || forms.includes('lightNovel') ? 'lightNovel'
    : forms.includes('webNovel') ? 'webNovel' : (used('ndc') && ndc.kind === 'novel' && ndc.form) || forms[0] || '';
  const comic = read.comic.anilist(ani?.demographics)[0] || read.comic.bangumi(bgm?.tags)[0] || '';
  const tagged = pattern => (bgm?.tags || []).some(tag => pattern.test(tag));
  const status = aniListStatus[ani?.status] || (bgm?.ended || tagged(/^(?:已完结|完结)$/) ? 'finished' : tagged(/^连载中?$/) ? 'releasing' : '');
  return { kind, source, facets: { sub: { novel, comic }, genres: both('genres').slice(0, 6), themes: both('themes').slice(0, 8), status } };
}

/* 详情页用的书目事实：漫画看卷数和作画，小说看レーベル和插画。 */
function facts({ anilist, bangumi } = {}) {
  const volumes = anilist?.volumes || Number.parseInt(bangumi?.volumes, 10) || null;
  return { volumes, author: anilist?.author || bangumi?.author || '', artist: anilist?.artist || bangumi?.artist || '',
    illustrator: bangumi?.illustrator || anilist?.illustrator || '',
    label: bangumi?.label || '', serial: bangumi?.serial || '' };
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
    const slice = (start, length) => {
      const bytes = Buffer.alloc(length);
      return bytes.subarray(0, fs.readSync(handle, bytes, 0, length, start)).toString('latin1');
    };
    const sample = slice(0, Math.min(size, span)) + (size > span ? slice(Math.max(span, size - span), Math.min(span, size - span)) : '');
    const count = pattern => sample.match(pattern)?.length || 0;
    const images = count(/\/Subtype\s*\/Image\b/g);
    const fonts = count(/\/Type\s*\/Font\b|\/BaseFont\b|\/Length1\b|\/FontFile[23]?\b/g);
    return images >= 3 && images >= 4 * fonts;
  } finally { fs.closeSync(handle); }
}

function fileKind(root, row) {
  if (row.source === 'wish') {
    try { if (JSON.parse(row.original || '{}').bookKind === 'comic') return 'comic'; } catch {}
  }
  if (require('./picture-pages.cjs').localFormat(row) === 'comic' || /\.cbz$/i.test(row.local_path || '')) return 'comic';
  const ext = path.extname(row.local_path || '').toLowerCase();
  if (ext === '.pdf') return pdfIsImages(row.local_path) ? 'comic' : 'novel';
  let images = 0;
  try {
    images = fs.readdirSync(path.join(root, 'data', 'novel-assets', row.id)).filter(file => /^img-/.test(file)).length;
  } catch { /* A book without illustrations has no asset folder. */ }
  return images >= 8 && row.word_count / images < 150 ? 'comic' : 'novel';
}

/* 有正文的文件配到漫画条目只能是改编版：分类不采信它（fromRecords），配书目、取封面也不用它（online.cjs） */
const adaptation = (isTextual, record) => Boolean(isTextual && record && platformKind(record.platform) === 'comic');
/* 有正文的文件：不是 PDF，也不是以图为主的压缩包。 */
const textual = (root, row, file = fileKind(root, row)) => file === 'novel' && path.extname(row.local_path || '').toLowerCase() !== '.pdf';

/* ---------------- megulit.sqlite ---------------- */

const upsert = (db, id, column, values) => db.prepare(`INSERT INTO novel_classification (novel_id,${column.join(',')},updated_at)
  VALUES (?,${column.map(() => '?').join(',')},?) ON CONFLICT(novel_id) DO UPDATE SET
  ${column.map(key => `${key}=excluded.${key}`).join(',')},updated_at=excluded.updated_at`).run(id, ...values, Date.now());

function view(row) {
  let facets = {};
  try { facets = JSON.parse(row?.facets || '{}'); } catch { /* Shown without the finer categories. */ }
  const verdict = resolve(row);
  const known = (list, table) => (Array.isArray(list) ? list : []).filter(key => table[key]);
  const sub = facets.sub?.[verdict.kind];
  return { ...verdict, manual: KINDS.includes(row?.manual_kind) ? row.manual_kind : '',
    sub: SUBKINDS[verdict.kind]?.[sub] ? sub : '', genres: known(facets.genres, GENRES), themes: known(facets.themes, THEMES),
    status: STATUS[facets.status] ? facets.status : '' };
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

function saveAuthority(db, root, row, records) {
  const file = fileKind(root, row);
  const { kind, source, facets } = fromRecords(records, textual(root, row, file));
  upsert(db, row.id, ['file_kind', 'authority_kind', 'authority_source', 'facets'], [file, kind, source, JSON.stringify(facets)]);
}

function saveManual(db, root, id, kind) {
  const row = db.prepare("SELECT id,local_path,original,word_count FROM novels WHERE id=? AND status='active'").get(id);
  if (!row) throw Error('NOVEL_NOT_FOUND');
  if (kind !== '' && !KINDS.includes(kind)) throw Error('NOVEL_CATEGORY_INVALID');
  upsert(db, id, ['manual_kind'], [kind]);
  return forBooks(db, root, [row]).get(id);
}

const remove = (db, id) => db.prepare('DELETE FROM novel_classification WHERE novel_id=?').run(id);

module.exports = { platformKind, formatKind, KINDS, SUBKINDS, GENRES, THEMES, STATUS, labels, ndcClass, fromRecords, facts, resolve, fileKind, textual, adaptation, forBooks, saveAuthority, saveManual, remove };
