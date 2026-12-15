// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { dispatch } = require('../services/novel/index.cjs');
const { GameReviews } = require('../services/game-reviews.cjs');
const { openStore } = require('../services/store.cjs');
const { lookupState } = require('../services/novel/library.cjs');
const classification = require('../services/novel/classification.cjs');
const { zip } = require('./helpers/engine-fixtures.cjs');

const epub = (title, author, language = 'ja', text = '親譲りの無鉄砲で小供の時から損ばかりしている。') => zip({
  'META-INF/container.xml': '<container><rootfile full-path="book.opf"/></container>',
  'book.opf': `<package><metadata><dc:title>${title}</dc:title><dc:creator>${author}</dc:creator><dc:language>${language}</dc:language></metadata><manifest><item id="p" href="p.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="p"/></spine></package>`,
  'p.xhtml': `<html><body><p>${text}</p></body></html>`
});
/* 只有扫描图、没有字体的 PDF：文件特征上是漫画。 */
const scanPdf = () => '%PDF-1.4\n' + Array.from({ length: 4 }, (_, index) =>
  `${index + 1} 0 obj\n<< /Type /XObject /Subtype /Image /Width 8 /Height 8 /Length 0 >>\nstream\n\nendstream\nendobj\n`).join('') + '%%EOF\n';

const media = (id, title, format, status, genres, tags) => ({ id, format, status, volumes: 13, title: { native: title }, synonyms: [], genres,
  tags: Object.entries(tags).map(([name, category]) => ({ name, category, rank: 90, isMediaSpoiler: false })),
  staff: { edges: [{ role: 'Story & Art', node: { name: { native: '佐藤' } } }] }, siteUrl: `https://anilist.co/manga/${id}` });
const aniList = {
  '医療まんが': [media(11, '医療まんが', 'MANGA', 'FINISHED', ['Drama'], { Medicine: 'Theme-Other', Seinen: 'Demographic', Work: 'Setting-Scene' })],
  '挿絵つきの物語': [media(12, '挿絵つきの物語', 'NOVEL', 'RELEASING', ['Romance', 'Fantasy'], { Isekai: 'Theme-Fantasy' })]
};
const ndlItem = (id, title, ndc) => `<item><title>${title}</title><link>https://ndlsearch.ndl.go.jp/books/R100000002-I${id}</link>
  <dc:creator>夏目, 漱石</dc:creator><dc:subject xsi:type="dcndl:NDC10">${ndc}</dc:subject></item>`;

async function library(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-novel-categories-'));
  const db = openStore(root);
  const previous = process.env.MEGULIT_RELAY_BASE;
  process.env.MEGULIT_RELAY_BASE = 'off';
  const sent = [];
  let online = true;
  const fetcher = async (href, options = {}) => {
    const url = new URL(href);
    sent.push(url.href + ' ' + (options.body || ''));
    if (!online) throw Error('fetch failed');
    if (url.hostname === 'graphql.anilist.co') {
      const { search, formats } = JSON.parse(options.body).variables;
      return Response.json({ data: { Page: { media: (aniList[search] || []).filter(item => formats.includes(item.format)) } } });
    }
    if (url.hostname === 'ndlsearch.ndl.go.jp' && url.searchParams.get('title') === '坊っちゃん') {
      assert.equal(url.searchParams.get('creator'), '夏目漱石');
      return new Response(`<rss version="2.0">${ndlItem('000000000001', '坊っちゃん', '913.6')}${ndlItem('000000000002', '漱石全集', '918.68')}
        ${ndlItem('000000000003', 'こころ・坊っちゃん', '913.6')}${ndlItem('000000000004', 'まんがで読破 坊っちゃん', '726.1')}</rss>`);
    }
    if (url.hostname === 'ndlsearch.ndl.go.jp') return new Response('<rss version="2.0"></rss>');
    throw Error('fetch failed');
  };
  const reviews = new GameReviews(root, fetcher);
  const runtime = { root, reviews: () => reviews };
  t.after(() => {
    reviews.stop();
    runtime.stopped = true;
    db.close();
    fs.rmSync(root, { recursive: true, force: true });
    if (previous === undefined) delete process.env.MEGULIT_RELAY_BASE;
    else process.env.MEGULIT_RELAY_BASE = previous;
  });
  const call = (action, values = {}) => dispatch({ action, ...values }, { root, db, runtime });
  const files = {
    '坊っちゃん.epub': epub('坊っちゃん', '夏目漱石'),
    '坊っちゃん 中文.epub': epub('坊っちゃん', '夏目漱石', 'zh', '俺爹传给我一副鲁莽性子，从小就净吃亏。'),
    '医療まんが 第1巻.pdf': scanPdf(),
    '挿絵つきの物語.pdf': scanPdf() + '\n',
    'だれも知らない画集.pdf': scanPdf() + '\n\n'
  };
  for (const [name, bytes] of Object.entries(files)) fs.writeFileSync(path.join(root, name), bytes);
  const { imported, failed } = await call('novel_import', { paths: Object.keys(files).map(name => path.join(root, name)) });
  assert.deepEqual(failed, []);
  const ids = imported.map(book => book.id);
  await call('novel_shelf');
  assert.ok(ids.every(id => !lookupState(root, id)), '批量导入后刷新书架不发起联网分类');
  for (const id of ids) await call('novel_detail', { id });
  const early = await call('novel_shelf');
  assert(early.books.some(book => book.classificationPending), '分类还在查的时候书架会带上待查标志，前端据此轮询');
  for (let waited = 0; ids.some(id => lookupState(root, id)?.pending !== false); waited += 100) {
    assert(waited < 60000, 'the catalogue lookups finish');
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  const shelf = async () => {
    const data = await call('novel_shelf');
    return { ...data, byTitle: Object.fromEntries(data.books.map(book => [book.title.replace(/\s.*$/, ''), book])) };
  };
  return { root, call, shelf, sent, imported, offline: () => { online = false; } };
}

test('文库分类：手动 > 权威资料 > 文件特征，离线仍按本地库筛选，只发书名和作者', { timeout: 120000 }, async t => {
  const { root, call, shelf, sent, imported, offline } = await library(t);
  let { byTitle, books, categoryLabels } = await shelf();
  assert.equal(books.length, 4, '同一本书的日文版和中文版合成一张书卡');
  assert(books.every(book => !book.classificationPending), '查完后不再带待查标志');
  const view = title => { const { manual, ...shown } = byTitle[title].classification; return shown; };
  const medical = { kind: 'comic', source: 'anilist', sub: 'seinen', genres: ['drama', 'medical'], themes: ['work'], status: 'finished' };

  assert.deepEqual(view('医療まんが'), medical, 'AniList 的 MANGA 归漫画：读者向取 Demographic 标签，类型取 genres 和高票 tags，另有题材和连载状态');
  assert.deepEqual(view('坊っちゃん'), { kind: 'novel', source: 'ndc', sub: 'literature', genres: [], themes: [], status: '' },
    'AniList 没有的经典文学用 NDC 913 归小说 › 文学，有正文的书不采信漫画改编的 726.1');
  assert.deepEqual(view('挿絵つきの物語'), { kind: 'novel', source: 'anilist', sub: 'lightNovel', genres: ['romance', 'fantasy'], themes: ['isekai'], status: 'releasing' },
    '扫描图 PDF 的文件特征是漫画，AniList 写明 NOVEL 时以 AniList 为准，归小说 › 轻小说');
  assert.deepEqual(view('だれも知らない画集'), { kind: 'comic', source: 'file', sub: '', genres: [], themes: [], status: '' }, '查不到资料时按文件特征：图片为主的 PDF 归漫画');

  const id = byTitle['挿絵つきの物語'].id;
  assert.deepEqual((await call('novel_category_save', { id, kind: 'comic' })).classification,
    { kind: 'comic', source: 'manual', manual: 'comic', sub: '', genres: ['romance', 'fantasy'], themes: ['isekai'], status: 'releasing' },
    '手动改的优先于 AniList；轻小说是小说下的细分，改成漫画后不再带着');
  assert.equal((await call('novel_detail', { id })).book.classification.source, 'manual', '详情页读到手动分类');
  assert.deepEqual((await call('novel_detail', { id: byTitle['医療まんが'].id })).book.catalog,
    { volumes: 13, author: '佐藤', artist: '佐藤', illustrator: '', label: '', serial: '' }, '详情页拿到 AniList 的卷数和作画');
  await assert.rejects(call('novel_category_save', { id, kind: 'magazine' }), /NOVEL_CATEGORY_INVALID/);

  const requests = sent.filter(line => /anilist|ndlsearch/.test(line)).join('\n');
  assert.match(requests, /"search":"医療まんが"/, 'AniList 按不带卷号的书名查');
  assert(!requests.includes(root) && !requests.includes(encodeURIComponent(root)) && !/\.(?:pdf|epub)/i.test(requests), '请求里没有本机路径和文件名');

  /* 上次查询失败的书，过了 20 分钟的重试期限后重新打开书架会再查一次。 */
  const unknown = byTitle['だれも知らない画集'].id;
  const stale = lookupState(root, unknown);
  lookupState(root, unknown, { ...stale, sources: { ...stale.sources, anilist: { status: 'failed', at: Date.now() - 21 * 60_000 } } });
  assert.equal((await shelf()).byTitle['だれも知らない画集'].classificationPending, true, '重新排队后书架带上待查标志');
  for (let waited = 0; lookupState(root, unknown).pending !== false; waited += 100) {
    assert(waited < 60000, 'the retry finishes');
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.equal(lookupState(root, unknown).sources.anilist.status, 'missing', '重试后记下新的查询结果');

  offline();
  const before = sent.length;
  ({ byTitle, books } = await shelf());
  assert.equal(sent.length, before, '离线打开书架不再联网');
  assert.deepEqual(view('医療まんが'), medical, '离线时读 megulit.sqlite 里存下的分类');
  assert.equal(view('挿絵つきの物語').source, 'manual', '手动分类离线也在');

  const { matchesCategory, categoryOptions } = await import('../web/novel-categories.js');
  const shown = state => books.filter(book => matchesCategory(book.classifications || [book.classification], state)).map(book => book.title.replace(/\s.*$/, '')).sort();
  assert.deepEqual(shown({ kind: 'novel' }), ['坊っちゃん'], '选「小说」书架只剩小说');
  assert.deepEqual(shown({ kind: 'comic' }), ['だれも知らない画集', '医療まんが', '挿絵つきの物語'], '选「漫画」书架只剩漫画');
  assert.deepEqual(shown({ kind: 'comic', sub: 'seinen' }), ['医療まんが'], '漫画下选「青年」只剩青年漫画');
  assert.deepEqual(shown({ kind: 'novel', sub: 'literature' }), ['坊っちゃん'], '小说下选「文学」只剩文学');
  assert.deepEqual(shown({ kind: 'comic', genres: ['medical'] }), ['医療まんが'], '漫画下再选「医疗」只剩这一本');
  assert.deepEqual(shown({ genres: ['romance', 'fantasy'], themes: ['isekai'] }), ['挿絵つきの物語'], '类型和题材多选时要同时具备');
  assert.deepEqual(shown({ status: 'finished' }), ['医療まんが'], '按连载状态筛选');
  assert.deepEqual(shown({ kind: 'comic', genres: ['medical', 'romance'] }), [], '同时具备不了的组合没有书');
  const options = categoryOptions(books.map(book => [book.classification]), { kind: 'comic', sub: '', genres: ['drama'], themes: [], status: '' });
  const counts = list => Object.fromEntries(list.map(item => [item.key, item.count]));
  assert.deepEqual(options.kinds, { '': 1, novel: 1, comic: 1 }, '按切换大类后实际保留的条件计数');
  assert.deepEqual(counts(options.sub), { seinen: 1 }, '细分只列当前大类下有书的');
  assert.deepEqual(counts(options.genres), { drama: 1, medical: 1 }, '已选「剧情」后，只列加选以后还有书的类型，数字是加选后的本数');
  assert.deepEqual(counts(options.themes), { work: 1 });
  assert.deepEqual(counts(options.status), { finished: 1 });
  assert.equal(options.active, true);
  assert.equal(categoryLabels.genres.medical.zh, '医疗');
  assert.equal(categoryLabels.sub.comic.seinen.ja, '青年');

  await call('novel_category_save', { id, kind: '' });
  assert.equal((await shelf()).byTitle['挿絵つきの物語'].classification.source, 'anilist', '改回自动后回到权威资料');

  /* 合并成一张书卡的日中两个版本：在中文版上手动改成漫画，书架按漫画也能筛到这张卡。 */
  const chinese = imported.find(book => book.path.endsWith('中文.epub')).id;
  await call('novel_category_save', { id: chinese, kind: 'comic' });
  const merged = (await shelf()).byTitle['坊っちゃん'];
  assert.deepEqual(merged.classifications.map(item => item.kind).sort(), ['comic', 'novel']);
  assert.equal(matchesCategory(merged.classifications, { kind: 'comic' }), true);
  assert.equal(matchesCategory(merged.classifications, { kind: 'novel', sub: 'literature' }), true);
});

test('大类细分、类型、题材、状态和分类条文字中、英、日三语齐全', async () => {
  const tables = { ...classification.SUBKINDS, genres: classification.GENRES, themes: classification.THEMES, status: classification.STATUS };
  for (const [group, table] of Object.entries(tables)) {
    for (const [key, entry] of Object.entries(table)) {
      for (const locale of ['zh', 'en', 'ja']) assert(entry[locale]?.trim(), `${group}.${key} 缺 ${locale} 名`);
    }
  }
  for (const key of ['lightNovel', 'literature', 'webNovel']) assert(classification.SUBKINDS.novel[key], key);
  for (const key of ['shounen', 'shoujo', 'seinen', 'josei']) assert(classification.SUBKINDS.comic[key], key);
  for (const key of ['romance', 'fantasy', 'mystery', 'scifi', 'sliceOfLife', 'medical', 'historical']) assert(classification.GENRES[key], key);
  const { categoryMessages } = await import('../web/novel-categories.js');
  const shape = value => Object.entries(value).map(([key, item]) => key + (item && typeof item === 'object' ? ':' + Object.keys(item).join(',') : '')).join('|');
  assert.equal(shape(categoryMessages('en')), shape(categoryMessages('zh')));
  assert.equal(shape(categoryMessages('ja')), shape(categoryMessages('zh')));
  assert.equal(categoryMessages('zh').all, '全部');
  assert.equal(categoryMessages('en').comic, 'Manga');
  assert.equal(categoryMessages('ja').novel, '小説');
});

test('NDC 兜底：913 是小说 › 文学，914 是随笔，726.1 是漫画', () => {
  assert.deepEqual(classification.ndcClass('913.6'), { kind: 'novel', form: 'literature' });
  assert.deepEqual(classification.ndcClass('914.6'), { kind: 'novel', form: 'essay' });
  assert.deepEqual(classification.ndcClass('911.56'), { kind: 'novel', form: 'poetry' });
  assert.deepEqual(classification.ndcClass('726.1'), { kind: 'comic', form: '' });
  assert.deepEqual(classification.ndcClass('491.8'), { kind: '', form: '' });
});

test('Bangumi 的平台、标签和レーベル也能给出细分、题材和完结状态', () => {
  const ln = classification.fromRecords({ bangumi: { platform: '小说', label: '電撃文庫', tags: ['恋爱', '校园', '已完结'] } });
  assert.deepEqual(ln, { kind: 'novel', source: 'bangumi', facets: { sub: { novel: 'lightNovel', comic: '' }, genres: ['romance'], themes: ['school'], status: 'finished' } });
  const web = classification.fromRecords({ bangumi: { platform: '小说', tags: ['网络小说', '异世界', '连载中'] } });
  assert.equal(web.facets.sub.novel, 'webNovel');
  assert.equal(web.facets.status, 'releasing');
  const manga = classification.fromRecords({ bangumi: { platform: '漫画', tags: ['少女漫画', '恋爱'], ended: '2010-03-01' } });
  assert.deepEqual([manga.kind, manga.facets.sub.comic, manga.facets.status], ['comic', 'shoujo', 'finished']);
  const adapted = classification.fromRecords({ bangumi: { platform: '漫画', tags: ['少年漫画'] }, ndc: { ndc: '913' } }, true);
  assert.deepEqual([adapted.kind, adapted.source, adapted.facets.sub], ['novel', 'ndc', { novel: 'literature', comic: '' }], '有正文的书配到漫画条目时不采信，按 NDC 归文学');
});

test('分类更新时标明计数待定，完成后同一类型的数字与筛出的书架格数一致', async t => {
  const { createCategoryBar } = await import('../web/novel-categories.js');
  let click;
  /* 筛选控件分成筛选按钮、大类分段、已选条件、筛选面板几块（novel-filter.js），HTML 合起来看 */
  const made = [];
  const nav = { get innerHTML() { return made.map(node => node.innerHTML || '').join(''); } };
  const oldDocument = globalThis.document;
  globalThis.document = { createElement:() => {
    const node = { style:{}, dataset:{}, setAttribute() {}, toggleAttribute() {}, contains:() => false, querySelector:() => null, matches:() => false, hidePopover() {},
      addEventListener(type, callback) { if (type === 'click') click = callback; } };
    made.push(node);
    return node;
  } };
  t.after(() => { if (oldDocument === undefined) delete globalThis.document; else globalThis.document = oldDocument; });
  let shown;
  const select = (facet, key) => click({ target:{ closest:() => ({ dataset:{ nvFacet:facet, nvKey:key } }) } });
  const bar = createCategoryBar({ esc:String, locale:'zh', onChange:() => { shown=entries.filter(bar.matches).length; } });
  const row = (kind, sub, genres) => [{ kind, sub, genres, themes:[], status:'' }];
  const entries = [row('novel','literature',['satire']),row('novel','literature',[]),
    row('comic','seinen',['drama']),row('comic','seinen',[]),row('comic','seinen',[])];
  const count = (facet,key) => new RegExp('data-nv-facet="'+facet+'" data-nv-key="'+key+'"[^>]*>[^<]*<small>([^<]*)').exec(nav.innerHTML)?.[1];
  bar.update(entries, classification.labels, true);
  assert.equal(count('genres','drama'),'…');
  assert.match(nav.innerHTML,/分类资料更新中/);
  entries[3][0].genres = ['drama'];
  bar.update(entries, classification.labels, false);
  assert.equal(count('genres','drama'),'2');
  select('genres','drama');
  assert.equal(Number(count('kind','comic')),2);
  select('kind','comic'); assert.equal(shown,2);
  select('kind','novel'); assert.equal(shown,2);
  assert.equal(Number(count('sub','literature')),shown);
  select('sub','literature'); assert.equal(shown,2);
  bar.update([], classification.labels, false);
  bar.update(entries, classification.labels, false);
  assert.equal(entries.filter(bar.matches).length,2,'清空搜索后仍保留选中的文学分类');
});

test('旧书目按已绑定的小说条目补标签，小说类型随书架保存并可离线筛选', async t => {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'novel-old-tags-'));
  const db=openStore(root);
  t.after(() => { db.close();fs.rmSync(root,{recursive:true,force:true}); });
  const bookTitle='羅生門', file=path.join(root,'story.epub');
  fs.writeFileSync(file,epub(bookTitle,'芥川龍之介'));
  const library=require('../services/novel/library.cjs'), online=require('../services/novel/online.cjs');
  const { imported:[{id}] }=await library.importFiles(root,db,[file]);
  const binding={subjectId:148304,title:bookTitle,platform:'小说',author:'芥川龍之介',fetchedAt:12};
  library.setOnlineInfo(db,root,id,binding,null);
  t.mock.timers.enable({apis:['Date'],now:Date.now()});
  const previous={status:'missing',at:Date.now(),matchVersion:3};
  const providers=['bangumi','anilist','openlibrary','ndl','ndc','moegirl','weread','douban','shlibrary','anobii','bookmeter'];
  const sources=Object.fromEntries(providers.map(key=>[key,{...previous}]));
  sources.bangumi={status:'matched',at:12};
  lookupState(root,id,{editionCheck:online.editionCheck,sources,cover:previous});
  const calls=[];
  let unavailable=true;
  const source={
    cached:(_key,_ttl,load)=>load(),
    request:async href=>{
      const url=new URL(href);
      if(url.pathname==='/v0/subjects/148304'){
        calls.push(url.pathname);
        if(unavailable)throw Error('HTTP_503');
        return {id:148304,type:1,platform:'小说',name:bookTitle,tags:[{name:'讽刺',count:6},{name:'推理',count:1}]};
      }
      throw Error('fixture missing');
    }
  };
  const runtime={reviews:()=>source};
  await online.enrich(root,runtime,id);
  assert.deepEqual(calls,['/v0/subjects/148304']);
  assert.deepEqual(library.readOnlineInfo(root,id),binding,'失败后保留原绑定、原作者和资料时间');
  unavailable=false;
  t.mock.timers.tick(20*60_000-1);
  await online.enrich(root,runtime,id);
  assert.equal(calls.length,1,'单个来源的短暂停顿已经结束，标签仍应等满自己的重试间隔');
  assert.deepEqual(library.readOnlineInfo(root,id),binding);
  t.mock.timers.tick(1);
  await online.enrich(root,runtime,id);
  assert.deepEqual(calls,['/v0/subjects/148304','/v0/subjects/148304']);
  assert.deepEqual(library.shelf(db,root).books[0].classification.genres,['satire']);
  assert.equal(library.readOnlineInfo(root,id).subjectId,148304);
  await online.enrich(root,runtime,id);
  assert.equal(calls.length,2,'同一份资料只迁移一次');
});
