// SPDX-License-Identifier: GPL-3.0-or-later
import { importDialog } from './novel-import-dialog.js';

const labels = {
  zh: {
    title: '公开书源', hint: '浏览日文和中文小说、漫画，下载到书架', accept: '同意并继续', cancel: '取消',
    notice: '这些第三方网站与 MeguLit 无关，内容版权归原作者或相应权利人所有。请确认你有权下载，遵守各站规则并自行承担使用责任。继续后，导入的书缺少另一语言版本时，会向相关站点查询书名、别名或作品号。下载和配对前会请你确认。日文小说找不到中文版时，会使用已配置的翻译 API，可能产生费用。',
    novel: '小说', comic: '漫画', ja: '日文', zh: '中文', machine: '机译', search: '搜索', query: '输入书名', next: '下一页', prev: '上一页',
    loading: '正在读取目录…', empty: '本页没有可导入的内容', add: '下载并导入', started: '已加入书架下载队列', chapters: '选择章节',
    find: '正在找另一语言版本…', pair: '下载并配对', question: '选择同一作品、同一卷或同一话，导入后打开中日对照',
    quality: '已排除疑似扫描识别错误或乱码的版本', incomplete: '已排除缺页或字数不符的版本',
    offline: '部分书源无法访问，未找到可用版本', missing: '未找到同一作品、同一卷或同一话的另一语言版本',
    unknown: '无法判断这本书的语言', api: '使用已配置的翻译 API', episodes: n => n + ' 话', pages: n => n + ' 页',
    web: 'WEB 版', print: '出版版', first: '只下载前 5 话',
    archive: '部分 EPUB 来自扫描识别，可能有乱码或缺页', linovelib: '按卷保存纯文字 EPUB，不含插图',
    shelf: '在首页目录中搜索书名，或输入作品号', volumes: '选择卷', alias: '分卷书还会通过 Bangumi 和维基百科查找另一语言的书名。',
    serial: '按日文原名或 N 码检索，默认下载整部连载的纯文字', error: '书源请求失败，请稍后重试',
  },
  ja: {
    title: '公開書籍サイト', hint: '日本語と中国語の小説・漫画を探して本棚へ', accept: '同意して続ける', cancel: 'キャンセル',
    notice: 'これらの外部サイトと MeguLit は無関係です。著作権は原作者または各権利者に帰属します。各サイトの規約に従い、ダウンロードする権利を確認したうえで自己責任でご利用ください。同意後は取り込んだ本に対訳版がない場合、書名・別名または作品 ID をサイトに送って検索します。ダウンロードと紐付けの前に確認します。日本語の小説に中国語版が見つからない場合、設定済みの翻訳 API を使用し、料金が生じることがあります。',
    novel: '小説', comic: '漫画', ja: '日本語', zh: '中国語', machine: '機械翻訳', search: '検索', query: '書名を入力', next: '次へ', prev: '前へ',
    loading: '目録を読み込んでいます…', empty: 'このページに取り込める作品はありません', add: 'ダウンロードして追加', started: 'ダウンロード待ちに追加しました', chapters: '話を選ぶ',
    find: '別の言語の版を検索中…', pair: 'ダウンロードして紐付け', question: '同じ作品・巻・話を選ぶと、取り込み後に日中対訳で開きます',
    quality: '文字認識の誤りや文字化けが疑われる版を除外しました', incomplete: 'ページの欠落や文字数の不一致がある版を除外しました',
    offline: '一部のサイトに接続できず、別の版が見つかりませんでした', missing: '同じ作品・巻・話の別言語版が見つかりません',
    unknown: 'この本の言語を判定できません', api: '設定済みの翻訳 API を使用します', episodes: n => n + ' 話', pages: n => n + ' ページ',
    web: 'WEB 版', print: '書籍版', first: '最初の 5 話のみダウンロード',
    archive: 'スキャン由来の EPUB は文字化けや欠落がある場合があります', linovelib: '巻ごとに挿絵を除いた本文を EPUB で保存',
    shelf: 'トップページの書名を検索するか作品番号を入力', volumes: '巻を選ぶ', alias: '巻数のある本は Bangumi とウィキペディアでも別言語の書名を調べます。',
    serial: '日本語の原題または N コードで検索します。通常は連載の全文を保存します', error: '接続に失敗しました。後でもう一度お試しください',
  },
  en: {
    title: 'Public sources', hint: 'Browse Japanese and Chinese novels and manga and download to your shelf', accept: 'Agree and continue', cancel: 'Cancel',
    notice: 'These sites are independent of MeguLit. Copyright belongs to the original authors or respective rights holders. Check that you have permission to download, follow each site’s rules and use it at your own risk. After you agree, missing editions will be searched by sending titles, aliases or work IDs to relevant sites. You will be asked before downloading and pairing. If no Chinese edition of a Japanese novel is found, your configured translation API will be used and may incur charges.',
    novel: 'Novels', comic: 'Manga', ja: 'Japanese', zh: 'Chinese', machine: 'Machine translation', search: 'Search', query: 'Enter title', next: 'Next', prev: 'Previous',
    loading: 'Loading catalog…', empty: 'No downloads on this page', add: 'Download and import', started: 'Added to shelf downloads', chapters: 'Choose chapter',
    find: 'Searching for the other edition…', pair: 'Download and pair', question: 'Choose the same work, volume or chapter to open both editions after import',
    quality: 'Excluded editions with suspected OCR errors or garbled text', incomplete: 'Excluded incomplete editions or those with mismatched text length',
    offline: 'Some sites were unavailable and no edition was found', missing: 'No matching work, volume or chapter in the other language',
    unknown: 'Could not identify this book’s language', api: 'Using your configured translation API', episodes: n => n + ' episodes', pages: n => n + ' pages',
    web: 'Web edition', print: 'Published edition', first: 'Download only the first 5 episodes',
    archive: 'Scanned EPUBs may contain garbled text or missing pages', linovelib: 'Text-only EPUB per volume, without illustrations',
    shelf: 'Search titles on the home page or enter a work ID', volumes: 'Choose volume', alias: 'For numbered volumes, Bangumi and Wikipedia are also queried for translated titles.',
    serial: 'Search by Japanese title or N code. Downloads the whole serial as plain text by default.', error: 'Source request failed. Try again later',
  },
};

export function presetShelf({ api, esc, toast, locale, downloads, active, read }) {
  const w = labels[locale] || labels.zh;
  const call = (operation, args) => api('novel_presets', { operation, ...args });
  const cancel = { dismiss: true, label: w.cancel };
  let current, declined = false, chain = Promise.resolve();
  function dialog(title, author) {
    current = importDialog({ esc, kicker: w.title, title, author });
    return current;
  }
  function enqueue(job) {
    chain = chain.then(async () => { if (active()) await job(); }).catch(() => { if (active()) toast(w.error); });
    return chain;
  }
  async function confirm(status) {
    if (status.accepted) return true;
    const d = dialog(w.hint);
    d.body('<p>' + esc(w.notice + ' ' + w.alias) + '</p><small>' + esc([...new Set(status.sites.map(s => s.name))].join(' · ')) + '</small>');
    let accepted = false;
    d.actions([cancel, { primary: true, label: w.accept, run: async () => {
      d.busy(w.loading);
      try { accepted = (await call('accept')).accepted; }
      catch { toast(w.error); }
      d.close();
    } }]);
    await d.closed;
    declined = !accepted;
    return accepted && active();
  }

  function results(d, node, items, paired, select) {
    node.className = 'nv-pair-results';
    if (!items.length) { node.textContent = w.empty; return; }
    node.innerHTML = items.map((item, i) => {
      const line = [item.source, w[item.language], w[item.release], item.machine && w.machine, item.author, item.detail, item.format?.toUpperCase(),
        item.episodes && w.episodes(item.episodes), item.pages && w.pages(item.pages),
        item.sourceId === 'archive' && w.archive, item.sourceId === 'linovelib' && !item.series && w.linovelib,
        item.series ? (item.sourceId === 'linovelib' ? w.volumes : w.chapters) : paired ? w.pair : w.add].filter(Boolean).join(' · ');
      return '<button type="button" data-nv-partner="' + i + '"><strong>' + esc(item.title) + '</strong><small>' + esc(line) + '</small></button>';
    }).join('');
    node.onclick = async event => {
      const button = event.target.closest('button[data-nv-partner]');
      if (!button || !d.open) return;
      const item = items[Number(button.dataset.nvPartner)];
      if (item.series) { select(item); return; }
      d.busy(w.loading);
      try {
        const task = await downloads.start(item.task, { title: item.title, author: item.author,
          sourceName: item.source, edition: item.format || 'txt', episodes: item.episodes });
        if (task.phase === 'done') completed(task);
        else toast(w.started);
      } catch { toast(w.error); }
      d.close();
    };
  }

  function browse() {
    return enqueue(async () => {
      const status = await call('status');
      if (!active() || !await confirm(status)) return;
      const d = dialog(w.hint);
      const body = d.body('<label class="nv-edition-picker"><select aria-label="' + esc(w.title) + '">' + status.sites.map(site =>
        '<option>' + esc([w[site.kind], w[site.language], site.name, site.machine && w.machine].filter(Boolean).join(' · ')) + '</option>').join('') +
        '</select></label><label hidden><input type="checkbox"> ' + esc(w.first) + '</label>' +
        '<form class="nv-pair-picker"><input type="search" autocomplete="off" placeholder="' + esc(w.query) + '" aria-label="' +
        esc(w.query) + '"><button class="text-button">' + esc(w.search) + '</button></form><small></small><div data-results></div>');
      const input = body.querySelector('input[type=search]');
      const first = body.querySelector('input[type=checkbox]');
      const picker = body.querySelector('select');
      const output = body.querySelector('[data-results]');
      let site = status.sites[0], series, revision = 0;
      async function load(page = 0) {
        const run = ++revision;
        const serial = site.machine || site.key === 'syosetu-ja';
        first.parentElement.hidden = !serial;
        body.querySelector('small').textContent = series?.title || (serial ? w.serial : site.key === 'linovelib-zh' ? w.shelf : site.name);
        d.actions([cancel]);
        output.textContent = w.loading;
        try {
          const result = await call('browse', { site: site.key, query: input.value, page, series: series?.series,
            first: serial && first.checked ? 5 : undefined });
          if (!d.open || run !== revision) return;
          results(d, output, result.items, false, item => { series = item; void load(); });
          d.actions([cancel, ...(page || series ? [{ label: w.prev, run: () => {
            if (!page) series = null;
            return load(Math.max(0, page - 1));
          } }] : []), ...(result.more ? [{ label: w.next, primary: true, run: () => load(page + 1) }] : [])]);
        } catch { if (run === revision) output.textContent = w.error; }
      }
      body.querySelector('form').onsubmit = e => { e.preventDefault(); series = null; void load(); };
      first.onchange = () => { void load(); };
      picker.onchange = () => {
        site = status.sites[picker.selectedIndex]; series = null; void load();
      };
      void load();
      await d.closed;
    });
  }

  function imported(id) {
    return enqueue(async () => {
      if (declined) return;
      const status = await call('status', { id });
      if (!active() || !status.book || !await confirm(status)) return;
      const { title, language, kind } = status.book;
      const d = dialog(title);
      d.actions([cancel]);
      d.busy(w.find);
      const result = await call('find', { id }).catch(() => ({ reason: 'offline' }));
      if (!d.open || !active() || result.skip) { d.close(); return; }
      if (!result.items?.length) {
        const useApi = language === 'ja' && kind === 'novel' && (await api('novel_translation_status', { lang: 'zh' }).catch(() => ({}))).api;
        if (!d.open || !active()) { d.close(); return; }
        d.close();
        toast([title, w[result.reason], useApi && w.api].filter(Boolean).join(' · '));
        if (useApi) read(id, 'api');
        return;
      }
      const body = d.body('<p>' + esc(w.question) + '</p><div></div>');
      results(d, body.querySelector('div'), result.items, true);
      await d.closed;
    });
  }
  function completed(task) {
    if (task.readPair) void enqueue(() => read(task.readPair, 'auto'));
    else if (task.bookId && !task.duplicate && !task.wish && !['hosted', 'syosetu'].includes(task.request?.kind)) void imported(task.bookId);
  }
  return { w, browse, imported, completed, close: () => current?.close() };
}
