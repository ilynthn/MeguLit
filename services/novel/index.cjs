// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 文库服务入口：把 novel_* 动作路由到本地书库和联网来源。 */
const library = require('./library.cjs');
const flowSettings = require('./flow-settings.cjs');
const online = require('./online.cjs');
const local = require('./source/local.cjs');
const wenku = require('./source/wenku.cjs');
const bookSite = require('./source/book-site.cjs');
const publicCatalog = require('./source/catalogs.cjs');
const websites = require('./source/websites.cjs');
const downloads = require('./source/downloads.cjs');
const storage = require('./source/storage.cjs');
const explorer = require('../../core/explorer.cjs');
const annotate = require('./annotate.cjs');
const bilingual = require('./bilingual.cjs');
const webnovel = require('./webnovel/index.cjs');

const SOURCES = new Map([['local', local], ['wenku', wenku], ['book-site', bookSite]]);
const source = id => SOURCES.get(String(id || 'local')) || local;

function pdfBattery() {
  if (process.platform!=='win32') return {percent:null};
  const {execFile}=require('node:child_process');
  const script='Get-CimInstance Win32_Battery -OperationTimeoutSec 3 | Select-Object -First 1 -ExpandProperty EstimatedChargeRemaining';
  return new Promise(resolve=>{
    execFile('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{windowsHide:true,timeout:5000,maxBuffer:4096},
      (error,stdout)=>{
        const text=String(stdout||'').trim(), percent=Number(text);
        resolve({percent:!error&&/^\d{1,3}$/.test(text)&&percent<=100?percent:null});
      });
  });
}

const bookContext = ({ db, root, runtime }) => ({ db, root, folder: runtime?.folder || require('node:path').join(root, 'data', 'config') });

// 旧调用方捕获异常；下载面板可显式要求把异常变成结构化结果。
async function dispatch(request, ctx) {
  const structured = request.withReason === true;
  if (!structured) return invoke(request, ctx);
  const { reasonOf } = require('./source/failure.cjs');
  try {
    const result = await invoke(request, ctx);
    if (result?.error && !result.reason) return { ...result, reason: reasonOf(result, ctx.runtime) };
    return result;
  } catch (error) {
    const code = /^(?:BOOK_SITE|HOSTED|NOVEL|WEBNOVEL)_[A-Z_]+$/.test(error.message) ? error.message : 'NOVEL_SOURCE_FAILED';
    return { error: code, reason: reasonOf(error, ctx.runtime) };
  }
}

async function invoke(request, ctx) {
  const { db, root, runtime } = ctx;

  const pick = () => source(request.source);
  switch (String(request.action || '')) {
    case 'novel_shelf': {
      const shelf = library.shelf(db, root, request.locale);
      /* peek：首页「精选推荐」只读阅读记录（进度、打开时间、类型），不拉起补全、分类和下载这些后台活 */
      if (request.peek === true) return { books: shelf.books };
      // Metadata for private libraries comes from their own catalog. Local imports retain normal enrichment.
      const versions = book => (book.editions || [book]).filter(edition => edition.source !== 'hosted').map(edition => edition.id);
      online.resume(root, runtime, shelf.books.filter(book => book.source !== 'hosted').map(book => book.id));
      online.classify(root, runtime, shelf.books.flatMap(versions));
      for (const book of shelf.books) book.classificationPending = versions(book).some(id => online.classifying(root, runtime, id));
      websites.resume(root, runtime);
      const queue = downloads.list(ctx);
      return { ...shelf, downloads: queue.tasks.filter(task => !['done', 'failed', 'canceled'].includes(task.phase)), flowSettings: flowSettings.read(root) };
    }
    case 'novel_scan':
      return require('./import-folders.cjs').scanSelection(root, request);
    case 'novel_import':
      return require('./import-folders.cjs').importBooks(ctx, request.paths, request.attach ? { attach: String(request.attach) } : undefined);
    case 'novel_import_folders':
      return require('./import-folders.cjs').manage(request, ctx);
    case 'novel_hosted_library':
      return require('./hosted/index.cjs').dispatch(request, ctx);
    case 'novel_picture_page':
      return require('./picture-pages.cjs').page(ctx, String(request.id || ''), request.page);
    case 'novel_detail': {
      const id = String(request.id || '');
      if (request.preview === true) return library.preview(db, root, id);
      if (request.onlineOnly === true) {
        const row = db.prepare("SELECT id, cover FROM novels WHERE id=? AND status='active'").get(id);
        if (!row) throw Error('NOVEL_NOT_FOUND');
        const book = library.onlineDetails(root, id);
        return { book: { ...book, cover: library.bookCover(root, row, book.online, book.onlineLookup) } };
      }
      const detail = library.detail(db, root, id);
      if (!['hosted-preview', 'hosted'].includes(detail.book.source)) online.schedule(root, runtime, [id], true);
      detail.book.onlineLookup = library.lookupState(root, id);
      if (detail.editions.length > 1) void bilingual.prepare(db, root, id, detail.editions);
      return detail;
    }
    case 'novel_progress_excerpt': {
      const id = String(request.id || ''), local = library.progressExcerpt(db, root, id);
      const remote = local.paragraphs.length ? null : db.prepare("SELECT remote_id FROM novels WHERE id=? AND source='syosetu' AND remote_id<>''").get(id);
      return remote ? { ...local, paragraphs: await webnovel.excerpt(root, { id: remote.remote_id, index: local.chapterIdx, place: request.place }, ctx.web) } : local;
    }
    case 'novel_image':
      return library.image(root, String(request.id || ''), request.name);
    case 'novel_reveal_file': {
      const file = library.sourceFile(db, root, String(request.id || ''));
      try { await explorer.reveal(file); }
      catch { throw Error('NOVEL_OPEN_LOCATION_FAILED'); }
      return { opened: true };
    }
    case 'novel_download_settings': {
      if (request.operation === 'save') return storage.saveSettings(root, request.directory);
      if (request.operation === 'open') {
        const directory = storage.directoryForDownload(root);
        try { await explorer.open(directory); }
        catch { throw Error('NOVEL_OPEN_LOCATION_FAILED'); }
        return { opened: true };
      }
      return storage.settings(root);
    }
    case 'novel_pdf_cover_save':
      return library.savePdfCover(db, root, String(request.id || ''), request.data);
    case 'novel_pdf':
      return library.pdfRange(db, root, String(request.id || ''), request);
    case 'novel_pdf_battery':
      return pdfBattery();
    case 'novel_comic_ocr':
      return require('./comic.cjs').pageText(db, root, request);
    case 'novel_comic_pair':
      return require('./comic-pair.cjs').dispatch(db, root, request);
    case 'novel_website_sources':
      return websites.dispatch(request, ctx);
    case 'novel_source_config':
      return bookSite.configuration(request, ctx);
    case 'novel_source_cover': {
      const source = ['bangumi', 'openlibrary', 'syosetu'].includes(request.source) ? publicCatalog : bookSite;
      const image = await source.cover(request, ctx).catch(() => null);
      return image?.data ? image : { data: '', fallback: 'plainCover' };
    }
    case 'novel_source_detail':
      return bookSite.detail(request, ctx);
    case 'novel_source_download_start':
      return downloads.start(request, ctx);
    case 'novel_source_download_status':
      return downloads.status(request, ctx);
    /* 书架统一搜索和下载管理器（services/novel/search-all.cjs、source/downloads.cjs） */
    case 'novel_presets':
      return require('./source/presets.cjs').dispatch(request, ctx);
    case 'novel_search_sources':
      return require('./search-all.cjs').sources(ctx);
    case 'novel_search_all':
      return require('./search-all.cjs').search(request, ctx);
    case 'novel_downloads':
      return downloads.dispatch(request, ctx);
    case 'novel_source_import': {
      const result = await bookSite.download(request, ctx);
      online.schedule(root, runtime, result.imported.map(book => book.id));
      const incoming = new Set(result.imported.map(book => book.id));
      if (incoming.size) for (const group of library.editionGroups(db, root)) {
        if (group.length < 2 || !group.some(book => incoming.has(book.id))) continue;
        const original = group.find(book => /^(?:ja|jpn)/i.test(book.languages));
        if (original) void bilingual.prepare(db, root, original.id, group);
      }
      return result;
    }
    case 'novel_chapter': {
      const id = String(request.id || '');
      return annotate.withSourceRuby(db, id, library.chapter(db, root, id, request.index),
        request.includeRuby === true ? root : undefined);
    }
    case 'novel_edition_candidates':
      return { books: library.pairingCandidates(db, root, request.id) };
    case 'novel_edition_pair':
      return library.setEditionPair(db, request.id, request.partnerId);
    case 'novel_language_link': {
      const result = library.linkLanguages(db, request.ids);
      void bilingual.prepare(db, root, result.ids[0]);
      return result;
    }
    case 'novel_bilingual':
      if (request.screen) return require('./translation-screen.cjs').dispatch(db, root, request);
      return bilingual.chapter(db, root, String(request.id || ''), request.index, request.correction, request.to);
    /* 无汉化的书用用户自己配置的翻译 API 翻译，书本档案随每段发送（services/novel/book-translate.cjs） */
    case 'novel_translation_status':
      return require('./book-translate.cjs').status(bookContext(ctx), request);
    case 'novel_translate':
      return require('./book-translate.cjs').translate(bookContext(ctx), request, { log: line => { try { runtime?.log?.(line); } catch {} } });
    case 'novel_book_memory':
      return require('./book-translate.cjs').profile(bookContext(ctx), request);
    case 'novel_book_memory_edit':
      return require('./book-translate.cjs').edit(bookContext(ctx), request);
    case 'novel_book_memory_generate':
      return require('./book-translate.cjs').regenerate(bookContext(ctx), request);
    case 'novel_find':
      return library.findInBook(db, root, String(request.id || ''), request);
    case 'novel_online_search':
      return online.search(db, runtime, String(request.id || ''), request, root);
    case 'novel_online_bangumi_retry':
      return online.retryBangumi(db, root, runtime, String(request.id || ''));
    case 'novel_online_save':
      return online.save(db, root, runtime, String(request.id || ''), request);
    case 'novel_online_clear':
      return online.clear(db, root, String(request.id || ''), request);
    case 'novel_online_reviews':
      return online.reviews(db, root, runtime, String(request.id || ''), request);
    case 'novel_community_score':
      return online.worldScore(db, root, runtime, String(request.id || ''), request.provider);
    case 'novel_category_save':
      return { classification: require('./classification.cjs').saveManual(db, root, String(request.id || ''), String(request.kind || '')) };
    case 'novel_remove':
      return library.remove(db, root, String(request.id || ''));
    case 'novel_progress':
      return library.getProgress(db, String(request.id || ''));
    case 'novel_progress_save':
      return library.saveProgress(db, String(request.id || ''), request);
    case 'novel_bookmarks':
      return library.bookmarks(db, String(request.id || ''));
    case 'novel_bookmark_add':
      return library.addBookmark(db, String(request.id || ''), request);
    case 'novel_bookmark_remove':
      return library.removeBookmark(db, String(request.id || ''), request.bookmarkId);
    case 'novel_history_cover':
      return { cover: library.historyCover(db, root, String(request.id || '')) };
    case 'novel_history_status':
      return { enabled: require('./history.cjs').enabled(root) };
    case 'novel_event':
      return request.history
        ? require('./history.cjs').recordBatch(db, root, request)
        : library.recordEvent(db, String(request.id || ''), request);
    case 'novel_excerpts':
      return library.excerpts(db, String(request.id || ''));
    case 'novel_excerpt_add':
      return library.addExcerpt(db, String(request.id || ''), request);
    case 'novel_excerpt_translate':
      return library.translateExcerpt(db, String(request.id || ''), request);
    case 'novel_excerpt_remove':
      return library.removeExcerpt(db, String(request.id || ''), request.excerptId);
    /* 注音与点读：走 runtime 的 Sudachi + JMdict（services/novel/annotate.cjs） */
    case 'novel_annotate':
      if (request.comicLines !== undefined) return annotate.comic(runtime, request.comicLines);
      return annotate.chapter(root, runtime, String(request.id || ''), request.index, db, request.range);
    case 'novel_lookup':
      return annotate.lookup(root, db, ctx.runtime, request);
    case 'novel_save_word':
      return annotate.save(root, db, ctx.runtime, request);
    /* 内置网文来源与日中对照（services/novel/webnovel/） */
    case 'novel_web_config':
      return webnovel.config(root, request);
    case 'novel_web_test':
      return webnovel.test(root, request);
    case 'novel_web_search': {
      const result = await require('./search-all.cjs').webSearch(request, ctx);
      for (const item of result.items) item.shelfId = library.remoteBook(db, item.source, item.id);
      return result;
    }
    case 'novel_web_work': {
      const result = await webnovel.work(root, request, ctx.web);
      /* 只取了目录第一页（partial）或上一次存的结果（cached）时不改书架上的章节表 */
      if (result.ja) result.shelfId = result.partial || result.ja.partial || result.cached ? library.remoteBook(db, 'syosetu', result.ja.id) : library.syncRemote(db, 'syosetu', result.ja);
      return result;
    }
    case 'novel_web_shelf': {
      const bookId = library.addRemote(db, await webnovel.shelfEntry(root, request, ctx.web));
      online.schedule(root, runtime, [bookId]);
      return { bookId };
    }
    /* 发现里只有书目的书：到现有来源找正文，找不到就作为待读书进书架（services/novel/discover-import.cjs） */
    case 'novel_text_find':
      return require('./discover-import.cjs').findText(request, ctx);
    case 'novel_wish_find':
      return library.wishFind(db, String(request.provider || ''), request.ids);
    case 'novel_wish_add':
      return require('./discover-import.cjs').addWish(request, ctx);
    case 'novel_web_pair':
      return webnovel.pair(root, request);
    /* 导入 / 移除用户自己的汉化（只存本机） */
    case 'novel_web_import':
      return webnovel.importTranslation(root, request);
    case 'novel_web_import_remove':
      return webnovel.removeTranslation(root, request);
    case 'novel_web_check':
      return webnovel.check(root, request, { runtime });
    case 'novel_web_chapter':
      return webnovel.chapter(root, request, { runtime });
    /* 阅读页关掉了：它还没算完的对齐不要了（webnovel/index.cjs chapter 的 reader） */
    case 'novel_web_cancel':
      return webnovel.cancel(request);
    case 'novel_web_image':
      return webnovel.image(root, request, ctx.web);
    case 'novel_web_zh_pages':
      return webnovel.savePages(root, request);
    case 'novel_web_open':
      return webnovel.open(request, root);
    /* 桌面端验证窗口要的配对来源规则（desktop/src/source_verify.rs） */
    case 'novel_web_verify_rules':
      return webnovel.verifyRules();
    /* 书架里的网页读成书架自己的界面（pages.cjs）：read 读一页，verify 弹验证窗口，open 是读不出来时的窗口退路 */
    case 'novel_page_read':
      return require('./pages.cjs').read(root, request);
    case 'novel_page_verify':
      return require('./pages.cjs').verify(root, request);
    case 'novel_page_open':
      return require('./pages.cjs').open(root, request.url, request.locale);
    case 'novel_source_test':
      return pick().test(request, ctx);
    case 'novel_discover':
    case 'novel_search': {
      if (request.source === 'syosetu') return require('./source/builtin-catalog.cjs').discover('syosetu', request, ctx);
      if (['bangumi', 'openlibrary'].includes(request.source)) return publicCatalog.discover(request.source, request, ctx);
      /* 显式选了自定义来源也带上 provider（自动选择那一支本来就带）：书页导入待读书时要用 */
      if (request.source !== 'auto') return { ...(request.source ? { provider: String(request.source) } : {}),
        ...await (request.action === 'novel_search' ? pick().search(request, ctx) : pick().discover(request, ctx)) };
      const targets = ['book-site', 'bangumi', 'openlibrary'];
      const start = Math.max(0, targets.indexOf(request.preferred));
      let first;
      for (const provider of targets.slice(start)) {
        const result = provider === 'book-site' ? await bookSite.discover(request, ctx) : await publicCatalog.discover(provider, request, ctx);
        result.provider ??= provider;
        if (result.provider !== provider) result.requestedProvider = provider;
        if (!result.error || result.auth) return first?.error && first.error !== 'BOOK_SITE_UNCONFIGURED'
          ? { ...result, fallbackError: first.error } : result;
        if (!first) first = result;
      }
      return first;
    }
    default:
      throw Error('UNKNOWN_ACTION');
  }
}

module.exports = { dispatch };
