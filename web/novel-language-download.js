// SPDX-License-Identifier: GPL-3.0-or-later
/* 按语言下载小说、漫画：先选要哪种语言的版本，小说再选要不要双语（要就再选一种语言），
   然后把每种语言能搜到的下载源全部列出来，读者自己挑，下完由服务端自动配成一组并逐句对齐。
   书架上已有的书缺哪种语言，也从这里去找（partner：下完连到那本书上）。

   - 搜索用现有的书架统一搜索（novel_search_sources / novel_search_all，services/novel/search-all.cjs），
     读者同意过公开书源说明的，再按语言查公开书源（novel_presets，services/novel/source/presets.cjs）
   - 结果的语言用服务端给的 item.variant（中文分简体、繁体），书源没写语言的照样列出，写明「语言未标明」，读者自己判断
   - 不替读者选：除了读者在搜索结果里点进来的那一条，列表默认都不选
   - 下载走现有队列（novel_downloads），任务带 pairing，配对由 services/novel/source/downloads.cjs 在下完后做
   弹窗外框和按钮用导入书架同一套毛玻璃（novel-import-dialog.js）。 */
import { importDialog } from './novel-import-dialog.js';
import { displayOf } from './novel-acquire.js';
import { downloadLabels, taskActive, taskFraction } from './novel-downloads.js';
import { presetLabels } from './novel-presets.js';
import { LANGUAGES, KINDS, languageName, pairName, wantedLanguages, sourcesByLanguage, editionLanguage, languageFamily } from './novel-language-pair.js';

const labels = {
  zh: {
    which: '要哪种语言的版本？', whichMore: have => `书架上已有${have}，再要哪种语言？`,
    bilingual: '要不要双语？', single: '只要这一种', pair: '双语', second: '和哪种语言对照？',
    next: '找下载源', back: '上一步', cancel: '取消', close: '关闭', download: '下载', read: '开始读', search: '搜索',
    searchLabel: '书名', searching: '正在搜各个下载源…', none: '没搜到这种语言的版本，换个书名再搜一次试试。',
    unknown: '语言未标明', skipPublic: '只用已有书源', translated: name => `${name} 译`,
    waiting: pair => `下完会自动配成${pair}双语。`, paired: pair => `已配成${pair}双语，可以开始读了。`,
    unpaired: '没能自动配对，可以在书的详情里手动配对。', finished: '已加入书架。',
    sources: { syosetu: '成为小说家吧', bangumi: '图书目录 Bangumi', 'book-site': '自定义书源', hosted: '我的书库', website: '自定义网站' },
  },
  en: {
    which: 'Which language edition do you want?', whichMore: have => `Your shelf has ${have}. Which other language do you want?`,
    bilingual: 'Read it bilingually?', single: 'Just this language', pair: 'Bilingual', second: 'Paired with which language?',
    next: 'Find downloads', back: 'Back', cancel: 'Cancel', close: 'Close', download: 'Download', read: 'Start reading', search: 'Search',
    searchLabel: 'Title', searching: 'Searching every source…', none: 'No edition in this language yet. Try searching another title.',
    unknown: 'Language not stated', skipPublic: 'Only my sources', translated: name => `tr. ${name}`,
    waiting: pair => `It will be paired as ${pair} when the downloads finish.`, paired: pair => `Paired as ${pair}. Ready to read.`,
    unpaired: "Couldn't pair automatically. You can pair it by hand on the book page.", finished: 'Added to your shelf.',
    sources: { syosetu: 'Shōsetsuka ni Narō', bangumi: 'Bangumi catalog', 'book-site': 'Custom book site', hosted: 'My library', website: 'Custom website' },
  },
  ja: {
    which: 'どの言語の版にしますか？', whichMore: have => `本棚には${have}があります。ほかにどの言語にしますか？`,
    bilingual: '対訳で読みますか？', single: 'この言語だけ', pair: '対訳', second: 'どの言語と対訳にしますか？',
    next: 'ダウンロード元を探す', back: '戻る', cancel: 'キャンセル', close: '閉じる', download: 'ダウンロード', read: '読みはじめる', search: '検索',
    searchLabel: '書名', searching: '各ダウンロード元を検索しています…', none: 'この言語の版は見つかりませんでした。別の書名で検索してみてください。',
    unknown: '言語の記載なし', skipPublic: '登録済みの書籍サイトだけ', translated: name => `${name} 訳`,
    waiting: pair => `ダウンロードが終わると${pair}の対訳に組み合わせます。`, paired: pair => `${pair}の対訳になりました。読みはじめられます。`,
    unpaired: '自動で組み合わせられませんでした。本の詳細で手動で組み合わせられます。', finished: '本棚に追加しました。',
    sources: { syosetu: '小説家になろう', bangumi: '書誌 Bangumi', 'book-site': 'カスタムブックサイト', hosted: 'マイライブラリ', website: 'カスタムサイト' },
  },
};
export const languageDownloadLabels = locale => labels[locale] || labels.zh;

const kindOf = item => item.kind || (item.format === 'comic' ? 'comic' : 'novel');
const keyOf = item => (item.sourceId || item.source) + '|' + (item.id || item.task?.id);
/* 双语要逐句对齐，只有能下成 TXT / EPUB 的才配得上：网文连载和 PDF 不列 */
const pairableItem = item => !['web', 'pdf', 'comic'].includes(item.format);

const sourceName = (item, w) => item.name || w.sources[item.source] || item.source;
const formatOf = item => String(item.format && !['hosted', 'website', 'catalog'].includes(item.format) ? item.format : '').toUpperCase();
/* 下载队列和下载面板沿用「来源 · 格式」的写法 */
const sourceOf = (item, w) => [sourceName(item, w), formatOf(item)].filter(Boolean).join(' · ');

/* 列出某种语言能下的源：radio 都不默认选，读者点进来的那一条除外。
   左边书名和作者，右边来源、格式、表记、译者和出版方，同名的几份（如不同译者的中文版）靠右边分得清 */
function sourceList({ esc, w, lang, list, unknown, picked, locale }) {
  const option = (item, unlabeled) => `<label class="nv-import-option nv-ld-option">
      <input type="radio" name="nv-ld-pick-${lang}" value="${esc(keyOf(item))}" ${picked.get(lang) === keyOf(item) ? 'checked' : ''}>
      <span class="nv-ld-option-work"><strong>${esc(item.title)}</strong>${item.author ? `<small>${esc(item.author)}</small>` : ''}</span>
      <span class="nv-ld-option-from"><span>${esc(sourceName(item, w))}</span>${[formatOf(item), item.orthography,
        item.translator && w.translated(item.translator), item.publisher,
        item.machine ? presetLabels(locale).machine : '', unlabeled ? w.unknown : '']
        .filter(Boolean).map(text => `<small>${esc(text)}</small>`).join('')}</span></label>`;
  const body = list.length || unknown.length
    ? `<div class="nv-import-options">${list.map(item => option(item, false)).join('')}${unknown.map(item => option(item, true)).join('')}</div>`
    : `<p class="nv-ld-none">${esc(w.none)}</p>`;
  return `<fieldset class="nv-ld-sources" data-nv-ld-lang="${lang}"><legend>${esc(languageName(lang, locale))}</legend>${body}</fieldset>`;
}

const radios = (esc, name, list, locale, checked = '') => `<div class="nv-ld-langs" role="radiogroup">${list.map(lang =>
  `<label class="nv-ld-lang"><input type="radio" name="${name}" value="${lang}" ${lang === checked ? 'checked' : ''}><span>${esc(languageName(lang, locale))}</span></label>`).join('')}</div>`;

/* 打开流程。返回 Promise：读者关掉弹窗时结束（下载照常在队列里跑）。
   items：已经搜到的结果（书架搜索里同一部作品的各个版本），seed：读者点进来的那一条，partner：{ id, language } 书架上已有的那本 */
export function languageDownload({ api, esc, locale = 'zh', downloads, kind = 'novel', title, author = '', aliases = [],
  items = [], seed = null, partner = null, have = [], onOpenBook }) {
  const w = languageDownloadLabels(locale);
  const d = downloadLabels(locale);
  const dialog = importDialog({ esc, kicker: '', title, author });
  dialog.element.classList.add('nv-language-dialog');
  dialog.element.dataset.nvLanguageDownload = 'language';
  const owned = [...new Set([...have, partner?.language].filter(Boolean))];
  const offered = LANGUAGES.filter(lang => !owned.includes(lang));
  const seedLanguage = editionLanguage(seed);
  const choice = { primary: partner ? '' : seedLanguage, second: '', bilingual: false };
  const canPairKind = KINDS[kind]?.bilingual;
  let query = title;
  let found = [...items];
  const picked = new Map(seedLanguage ? [[seedLanguage, keyOf(seed)]] : []);
  let stopWatching = null;
  const done = dialog.closed.then(() => stopWatching?.());
  /* 三步共用同一个 body，换步时撤掉上一步的监听 */
  let stepListeners = null;
  const enterStep = name => {
    stepListeners?.abort();
    stepListeners = new AbortController();
    dialog.element.dataset.nvLanguageDownload = name;
    return stepListeners.signal;
  };

  /* 第一步：选语言；小说再选要不要双语 */
  function chooseLanguages() {
    const signal = enterStep('language');
    const ask = partner ? w.whichMore(owned.map(lang => languageName(lang, locale)).join(locale === 'en' ? ', ' : '、')) : w.which;
    const body = dialog.body(`<p class="nv-ld-ask">${esc(ask)}</p>${radios(esc, 'nv-ld-primary', offered, locale, choice.primary)}
      ${canPairKind && !partner ? `<p class="nv-ld-ask">${esc(w.bilingual)}</p><div class="nv-ld-langs" role="radiogroup">
        <label class="nv-ld-lang"><input type="radio" name="nv-ld-mode" value="single" ${choice.bilingual ? '' : 'checked'}><span>${esc(w.single)}</span></label>
        <label class="nv-ld-lang"><input type="radio" name="nv-ld-mode" value="pair" ${choice.bilingual ? 'checked' : ''}><span>${esc(w.pair)}</span></label>
      </div><div data-nv-ld-second hidden></div>` : ''}`);
    const second = body.querySelector('[data-nv-ld-second]');
    const sync = () => {
      choice.primary = body.querySelector('[name=nv-ld-primary]:checked')?.value || '';
      choice.bilingual = body.querySelector('[name=nv-ld-mode]:checked')?.value === 'pair';
      if (second) {
        second.hidden = !choice.bilingual;
        const others = LANGUAGES.filter(lang => lang !== choice.primary);
        if (choice.second === choice.primary) choice.second = '';
        second.innerHTML = `<p class="nv-ld-ask">${esc(w.second)}</p>${radios(esc, 'nv-ld-second', others, locale, choice.second)}`;
      }
      const next = dialog.element.querySelector('[data-import-action="next"]');
      if (next) next.disabled = !choice.primary || (choice.bilingual && !choice.second);
    };
    body.addEventListener('change', event => {
      if (event.target.name === 'nv-ld-second') choice.second = event.target.value;
      else sync();
      const next = dialog.element.querySelector('[data-import-action="next"]');
      if (next) next.disabled = !choice.primary || (choice.bilingual && !choice.second);
    }, { signal });
    dialog.actions([{ label: w.cancel, dismiss: true }, { id: 'next', label: w.next, primary: true, run: () => findSources() }]);
    sync();
  }

  const wanted = () => wantedLanguages({ ...choice, have: owned });
  const needsPair = () => canPairKind && (Boolean(partner) || (choice.bilingual && wanted().length > 1));

  /* 统一搜索里的青空文庫本来就能下全文 TXT，公开书源的青空文庫不再重复查。
     成为小说家吧在统一搜索里只是按需阅读的网文，公开书源那边能下全文 TXT 用来配对，两边都留 */
  const usable = site => site.kind === kind && wanted().some(lang => languageFamily(lang) === site.language) && site.key !== 'aozora-ja';
  /* 公开书源：null 还没问过，false 读者没同意，否则是要查的站点 */
  let publicSites = null;
  async function search(words) {
    let list = [];
    try { list = (await api('novel_search_sources')).sources || []; } catch { list = []; }
    const terms = [...new Set([words, ...(words === title ? aliases : [])].map(value => String(value || '').trim()).filter(Boolean))].slice(0, 3);
    const sites = (publicSites || []).filter(usable);
    /* 公开书源的条目没有 id，下载凭证 task.id 就是它的标识；要再选章节的系列条目不列 */
    const browse = site => term => api('novel_presets', { operation: 'browse', site: site.key, query: term })
      .then(result => ({ items: (result.items || []).filter(item => item.task).map(item => ({ ...item, kind })) }), () => ({ items: [] }));
    const results = await Promise.all([...list.filter(source => source.id !== 'local').flatMap(source =>
      terms.map(term => api('novel_search_all', { source: source.id, query: term }).catch(() => ({ items: [] })))),
      ...sites.flatMap(site => terms.slice(0, 2).map(browse(site)))]);
    const seen = new Set(found.map(keyOf));
    for (const item of results.flatMap(result => result.items || [])) {
      if (seen.has(keyOf(item))) continue;
      seen.add(keyOf(item));
      found.push(item);
    }
  }

  /* 第一次用公开书源先给说明，读者同意了才向那些站点发书名；不同意就只搜已有书源 */
  async function askPublic() {
    let status = null;
    try { status = await api('novel_presets', { operation: 'status' }); } catch { status = null; }
    if (!dialog.open) return false;
    const sites = status?.sites || [];
    const names = [...new Set(sites.filter(usable).map(site => site.name))];
    /* 这次要的语言没有公开书源时不必问 */
    if (!status || status.accepted || !names.length) {
      publicSites = status?.accepted ? sites : null;
      return true;
    }
    const p = presetLabels(locale);
    enterStep('public');
    dialog.body(`<p class="nv-ld-ask">${esc(p.title)}</p><p class="nv-ld-notice">${esc(p.notice)}</p>
      <p class="nv-ld-sites">${names.map(name => `<span>${esc(name)}</span>`).join('')}</p>`);
    dialog.actions([{ id: 'back', label: w.back, run: () => chooseLanguages() },
      { id: 'skip', label: w.skipPublic, run: () => { publicSites = false; return findSources(); } },
      { id: 'accept', label: p.accept, primary: true, run: async () => {
        try { publicSites = (await api('novel_presets', { operation: 'accept' })).accepted ? sites : false; }
        catch { publicSites = false; }
        return findSources();
      } }]);
    return false;
  }

  /* 第二步：每种语言列出全部下载源 */
  async function findSources() {
    if (publicSites === null && !await askPublic()) return;
    enterStep('sources');
    dialog.busy(w.searching);
    await search(query);
    if (!dialog.open) return;
    paintSources();
  }

  function paintSources() {
    const signal = enterStep('sources');
    const languages = wanted();
    const candidates = found.filter(item => kindOf(item) === kind && (!needsPair() || pairableItem(item)));
    const { groups, unknown } = sourcesByLanguage(candidates, languages);
    const body = dialog.body(`<form class="nv-ld-search" data-nv-ld-search role="search">
        <input type="search" name="q" value="${esc(query)}" aria-label="${esc(w.searchLabel)}" autocomplete="off" spellcheck="false">
        <button type="submit" class="nv-glass-cta nv-glass-quiet">${esc(w.search)}</button></form>
      ${languages.map(lang => sourceList({ esc, w, lang, list: groups.get(lang), unknown, picked, locale })).join('')}`);
    body.querySelector('[data-nv-ld-search]').addEventListener('submit', async event => {
      event.preventDefault();
      query = String(new FormData(event.target).get('q') || '').trim() || title;
      dialog.busy(w.searching);
      await search(query);
      if (dialog.open) paintSources();
    });
    const sync = () => {
      for (const lang of languages) {
        const value = body.querySelector(`[name="nv-ld-pick-${lang}"]:checked`)?.value;
        if (value) picked.set(lang, value);
      }
      const start = dialog.element.querySelector('[data-import-action="download"]');
      if (start) start.disabled = !languages.some(lang => picked.has(lang));
    };
    body.addEventListener('change', sync, { signal });
    dialog.actions([{ id: 'back', label: w.back, run: () => chooseLanguages() },
      { id: 'download', label: w.download, primary: true, run: () => startDownloads(languages) }]);
    sync();
  }

  /* 第三步：入队，看进度，配好了就能读 */
  async function startDownloads(languages) {
    const byKey = new Map(found.map(item => [keyOf(item), item]));
    const chosen = languages.filter(lang => picked.has(lang) && byKey.has(picked.get(lang))).map(lang => ({ lang, item: byKey.get(picked.get(lang)) }));
    if (!chosen.length) return;
    const group = needsPair() ? 'pair-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8) : '';
    enterStep('progress');
    dialog.busy(w.searching);
    const started = [];
    for (const { lang, item } of chosen) {
      const pairing = group ? { group, lang, partner: partner?.id || '' } : null;
      const task = await downloads.start({ ...item.task, ...(pairing ? { pairing } : {}) },
        displayOf(item, { sourceName: sourceOf(item, w), edition: sourceOf(item, w), cover: '' })).catch(() => null);
      started.push({ lang, item, task });
    }
    if (!dialog.open) return;
    /* 正文语言：从搜索进来按读者选的第一种；从书架上的书进来，组里有日文就从日文读 */
    const langs = [partner?.language, ...chosen.map(entry => entry.lang)].filter(Boolean);
    const main = partner ? (langs.includes('ja') ? 'ja' : partner.language) : chosen[0].lang;
    const pair = group ? pairName(main, langs.find(lang => lang !== main) || main, locale) : '';
    const body = dialog.body(`<ul class="nv-ld-progress">${started.map(({ lang, item }, index) => `<li data-nv-ld-row="${index}">
        <span class="nv-ld-progress-lang">${esc(languageName(lang, locale))}</span>
        <span class="nv-ld-progress-title">${esc(item.title)}<small>${[sourceName(item, w), formatOf(item)].filter(Boolean).map(text => `<span>${esc(text)}</span>`).join('')}</small></span>
        <span class="nv-ld-progress-phase" data-nv-ld-phase></span></li>`).join('')}</ul>
      <p data-nv-ld-pair role="status"></p>`);
    let readId = '', readLang = '';
    /* 配成双语的，把这次的语言对交给阅读器，打开就是对照 */
    const read = async () => {
      const paired = Boolean(group) && pairing() === 'paired';
      if (paired) (await import('./novel-reader.js')).rememberPair(readLang, langs.find(lang => lang !== readLang));
      dialog.close();
      onOpenBook?.(readId, undefined, paired);
    };
    let pairing = () => '';
    dialog.actions([{ label: w.close, dismiss: true }, { id: 'read', label: w.read, primary: true, run: read }]);
    const readButton = dialog.element.querySelector('[data-import-action="read"]');
    readButton.disabled = true;
    const paint = state => {
      const tasks = started.map(entry => entry.task && state.tasks.find(task => task.id === entry.task.id));
      tasks.forEach((task, index) => {
        const cell = body.querySelector(`[data-nv-ld-row="${index}"] [data-nv-ld-phase]`);
        if (!cell) return;
        const phase = task?.phase || 'failed';
        const fraction = task ? taskFraction(task) : null;
        cell.textContent = d[phase] + (taskActive(task) && fraction ? ` ${Math.round(fraction * 100)}%` : '');
        cell.dataset.phase = phase;
      });
      const settled = tasks.every(task => task && !taskActive(task) && task.phase !== 'paused');
      const pairState = tasks.find(task => task?.pairing)?.pairing?.state;
      pairing = () => pairState;
      const note = body.querySelector('[data-nv-ld-pair]');
      note.textContent = !group ? (settled ? w.finished : '') : pairState === 'paired' ? w.paired(pair) : settled && pairState === 'failed' ? w.unpaired : w.waiting(pair);
      const done = tasks.map((task, index) => ({ task, lang: started[index].lang })).filter(({ task }) => task?.phase === 'done' && task.bookId);
      const pick = done.find(entry => entry.lang === main) || (pairState === 'paired' && partner ? { task: { bookId: partner.id }, lang: partner.language } : done[0]);
      readId = pick?.task.bookId || '';
      readLang = pick?.lang || '';
      readButton.disabled = !settled || !readId || (group && pairState !== 'paired' && pairState !== 'failed');
    };
    stopWatching = downloads.subscribe(paint);
  }

  chooseLanguages();
  return done;
}
