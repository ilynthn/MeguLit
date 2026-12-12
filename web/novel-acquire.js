// SPDX-License-Identifier: GPL-3.0-or-later
/* 书架搜索里点联网结果之后的那一步：先说清要导入的是哪一卷、哪个版本，读者点了确认才开始。
   - 能直接读的（网文、青空文庫、书库、书源文件）：写明卷、来源、格式，确认后进下载队列（novel_downloads）
   - 只有书目的一卷（图书目录）：先找这一卷的正文（novel_text_find）。同一卷的书库文件可以直接选；
     整部网文（服务端标 requiresConfirmation）只作为候选列出并写明「这是整部网文，不是第 N 卷」，不默认选中，
     选了才单独按 { kind: 'syosetu' } 入队。以前这里默认选第一个，点哪一卷都导入同一部 677 话的网文
   - 原站阅读的（少年ジャンプ＋ 免费章节）：说明会用浏览器在原站打开，不下载漫画图片
   - 失败的：按原因码给说明和下一步按钮（novel-failure.js）
   弹窗外框和按钮用发现页导入书架同一个（novel-import-dialog.js）。 */
import { importDialog } from './novel-import-dialog.js';
import { failureHtml, bindFailureActions } from './novel-failure.js';

const labels = {
  zh: {
    confirmKicker: '确认导入', externalKicker: '在原站阅读', failedKicker: '没能导入',
    volume: '哪一卷', version: '哪个版本', what: '会怎样',
    add: '加入书架', cancel: '取消', close: '关闭', openSite: '在原站打开', confirm: '导入这一卷', addWish: '作为待读书加入',
    whole: '整部作品',
    kinds: {
      syosetu: n => n ? `整部 Web 连载（${n} 话）。加入书架只读目录，读到哪一话再取那一话的正文。` : '整部 Web 连载。加入书架只读目录，读到哪一话再取那一话的正文。',
      aozora: '青空文庫的公有领域文本（TXT），下载后在 MeguLit 里读。',
      file: format => `下载 ${format} 文件放进书架，下完就能在 MeguLit 里读。`,
    },
    external: (site, until) => `「${site}」的免费章节在原站阅读：点「在原站打开」会用浏览器打开这一话，MeguLit 不下载漫画图片。需要你的网络能打开这个网站。${until ? `免费期到 ${until}。` : ''}`,
    finding: volume => `正在找「${volume}」的正文…`,
    found: '找到了下面这些，选一个：',
    none: volume => `现有书源里没有「${volume}」的正文。`,
    wishOption: '先作为待读书放进书架', wishHint: '封面、简介、作者都在；以后导入下载好的文件，就接在这本书上。',
    hosted: name => `我的书库 · ${name}`, syosetuName: '成为小说家吧', syosetu: '成为小说家吧 · 整部 Web 连载', episodes: n => `${n} 话`,
    notThisVolume: volume => `这是整部网文，不是「${volume}」，内容和文库版不完全一样。确定要的话再选它。`,
    sameVolume: volume => `同一卷：${volume}`,
    wishAdded: '已作为待读书放进书架。',
  },
  en: {
    confirmKicker: 'Confirm import', externalKicker: 'Read on the site', failedKicker: "Couldn't import",
    volume: 'Volume', version: 'Edition', what: 'What happens',
    add: 'Add to shelf', cancel: 'Cancel', close: 'Close', openSite: 'Open on the site', confirm: 'Import this volume', addWish: 'Add as want-to-read',
    whole: 'Whole work',
    kinds: {
      syosetu: n => `The whole web serial${n ? ` (${n} episodes)` : ''}. Adding it only reads the table of contents; each episode's text is fetched when you read it.`,
      aozora: 'A public-domain text from Aozora Bunko (TXT), downloaded and read in MeguLit.',
      file: format => `Downloads the ${format} file to your shelf so you can read it in MeguLit.`,
    },
    external: (site, until) => `Free chapters on ${site} are read on the site: “Open on the site” opens this chapter in your browser; MeguLit does not download the comic pages. Your network needs to reach the site.${until ? ` Free until ${until}.` : ''}`,
    finding: volume => `Looking for the text of “${volume}”…`,
    found: 'Found these. Pick one:',
    none: volume => `None of your sources has the text of “${volume}”.`,
    wishOption: 'Add it as a want-to-read book for now', wishHint: 'Cover, summary and author are kept; a file you import later attaches to this book.',
    hosted: name => `My library · ${name}`, syosetuName: 'Shōsetsuka ni Narō', syosetu: 'Shōsetsuka ni Narō · whole web serial', episodes: n => `${n} episodes`,
    notThisVolume: volume => `This is the whole web serial, not “${volume}”, and it differs from the printed volume. Pick it only if that is what you want.`,
    sameVolume: volume => `Same volume: ${volume}`,
    wishAdded: 'Added as a want-to-read book.',
  },
  ja: {
    confirmKicker: '取り込みの確認', externalKicker: 'サイトで読む', failedKicker: '取り込めませんでした',
    volume: 'どの巻', version: 'どの版', what: 'どうなるか',
    add: '本棚に追加', cancel: 'キャンセル', close: '閉じる', openSite: 'サイトで開く', confirm: 'この巻を取り込む', addWish: '「読みたい」で追加',
    whole: '作品全体',
    kinds: {
      syosetu: n => `Web 連載の全体${n ? `（全${n}話）` : ''}。本棚には目次だけ入れ、読む話の本文をそのつど取得します。`,
      aozora: '青空文庫のパブリックドメインのテキスト（TXT）。ダウンロードして MeguLit で読めます。',
      file: format => `${format} ファイルをダウンロードして本棚に入れ、MeguLit で読めるようにします。`,
    },
    external: (site, until) => `「${site}」の無料話はサイトで読みます。「サイトで開く」でこの話をブラウザーで開きます。MeguLit は漫画の画像をダウンロードしません。このサイトに接続できるネットワークが必要です。${until ? `無料期間は ${until} まで。` : ''}`,
    finding: volume => `「${volume}」の本文を探しています…`,
    found: '次のものが見つかりました。ひとつ選んでください：',
    none: volume => `今のソースには「${volume}」の本文がありません。`,
    wishOption: 'ひとまず「読みたい」として本棚に入れる', wishHint: '表紙・あらすじ・著者は残ります。あとで取り込んだファイルはこの本につながります。',
    hosted: name => `マイライブラリ · ${name}`, syosetuName: '小説家になろう', syosetu: '小説家になろう · Web 連載の全体', episodes: n => `全${n}話`,
    notThisVolume: volume => `これは Web 連載の全体で、「${volume}」ではありません。文庫版とは内容が一部違います。それでよければ選んでください。`,
    sameVolume: volume => `同じ巻：${volume}`,
    wishAdded: '「読みたい」として本棚に入れました。',
  },
};
export const acquireLabels = locale => labels[locale] || labels.zh;

const rowHtml = (esc, rows) => `<dl class="nv-acq-facts">${rows.filter(([, value]) => value)
  .map(([name, value]) => `<div><dt>${esc(name)}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>`;

/* 能直接读的这一条导入时说什么：网文、青空文庫、其余按文件格式 */
function whatHappens(w, item) {
  if (item.task?.kind === 'syosetu') return w.kinds.syosetu(item.episodes);
  if (item.task?.kind === 'aozora') return w.kinds.aozora;
  return w.kinds.file(String(item.format && item.format !== 'hosted' ? item.format : 'EPUB / PDF').toUpperCase());
}

/* 下载队列里显示的东西（novel_downloads 的 display）：书名用实际导入的那一卷 */
export const displayOf = (item, { sourceName, edition, cover }) => ({
  title: item.title, author: item.author, cover: cover || '',
  coverFrom: item.coverFrom ? { url: item.cover, ...item.coverFrom } : null,
  source: item.source, sourceName, edition, episodes: item.episodes || 0,
});

/* 能直接读的结果：确认卷和版本 → 入队。返回 'started' 或 null（取消） */
export function confirmDirect({ esc, locale, item, volume, sourceLine, start }) {
  const w = acquireLabels(locale);
  const dialog = importDialog({ esc, kicker: w.confirmKicker, title: item.workTitle || item.title, author: item.author });
  dialog.element.dataset.nvAcquire = 'direct';
  dialog.body(rowHtml(esc, [[w.volume, volume], [w.version, sourceLine], [w.what, whatHappens(w, item)]]));
  return new Promise(resolve => {
    dialog.closed.then(() => resolve(null));
    dialog.actions([{ label: w.cancel, dismiss: true },
      { id: 'confirm', label: w.add, primary: true, run: async () => { dialog.close(); await start(item.task); resolve('started'); } }]);
  });
}

/* 原站阅读的结果（少年ジャンプ＋）：说明后用浏览器打开 */
export function confirmExternal({ api, esc, locale, item, siteName }) {
  const w = acquireLabels(locale);
  const until = item.end ? new Intl.DateTimeFormat(locale, { month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(item.end) : '';
  const dialog = importDialog({ esc, kicker: w.externalKicker, title: item.title, author: item.author });
  dialog.element.dataset.nvAcquire = 'external';
  dialog.body(`<p>${esc(w.external(siteName, until))}</p>`);
  return new Promise(resolve => {
    dialog.closed.then(() => resolve(null));
    dialog.actions([{ label: w.cancel, dismiss: true },
      { id: 'open', label: w.openSite, primary: true, run: async () => { dialog.close(); await api('novel_web_open', { url: item.url }); resolve('opened'); } }]);
  });
}

/* 只有书目的一卷：找这一卷的正文，读者选。返回 { started } / { wish: bookId } / null */
export async function confirmCatalog({ api, esc, locale, item, volume, sourceName, start, failureContext }) {
  const w = acquireLabels(locale);
  const dialog = importDialog({ esc, kicker: `${volume} · ${sourceName}`, title: item.workTitle || item.title, author: item.author });
  dialog.element.dataset.nvAcquire = 'catalog';
  let outcome = null;
  dialog.actions([{ label: w.cancel, dismiss: true }]);
  dialog.busy(w.finding(volume));
  const task = item.task || {};
  let found;
  try {
    found = await api('novel_text_find', { title: task.title || item.title, author: task.author || item.author, alternate: task.alternate,
      aliases: task.aliases, bookKind: task.bookKind || item.kind });
  } catch (error) {
    found = { items: [], failures: [{ source: 'syosetu', error: error?.message, reason: 'network' }] };
  }
  if (!dialog.open) return null;
  const items = found.items || [];
  /* 默认选中：第一个不用另外确认的（同一卷的书库文件）；只有整部网文时默认「待读书」，不替读者选整部网文 */
  const preferred = items.findIndex(entry => !entry.requiresConfirmation);
  const option = (value, title, detail, warning, checked) => `<label class="nv-import-option${warning ? ' nv-acq-whole' : ''}">
      <input type="radio" name="nv-acq-source" value="${value}" ${checked ? 'checked' : ''}>
      <span><strong>${esc(title)}</strong>${detail ? `<small>${esc(detail)}</small>` : ''}${warning ? `<em class="nv-acq-warn">${esc(warning)}</em>` : ''}</span></label>`;
  const facts = entry => entry.source === 'syosetu'
    ? [w.syosetu, entry.episodes ? w.episodes(entry.episodes) : '', entry.author].filter(Boolean).join(' · ')
    : [w.hosted(entry.library || ''), w.sameVolume(volume)].join(' · ');
  /* 没搜到的来源按原因合成一块，写上是哪个来源（成为小说家吧、我的书库「…」） */
  const failures = found.failures || [];
  const failureReasons = [...new Set(failures.map(entry => entry.reason).filter(Boolean))];
  const failedNames = reason => [...new Set(failures.filter(entry => entry.reason === reason)
    .map(entry => entry.source === 'hosted' ? w.hosted(entry.library || '') : w.syosetuName))];
  const body = dialog.body(`${items.length ? `<p>${esc(w.found)}</p>` : `<p>${esc(w.none(volume))}</p>`}
    <div class="nv-import-options" role="radiogroup">
      ${items.map((entry, index) => option(index, entry.title, facts(entry), entry.requiresConfirmation ? w.notThisVolume(volume) : '', index === preferred)).join('')}
      ${option('wish', w.wishOption, w.wishHint, '', preferred < 0)}
    </div>
    ${failureReasons.map(reason => failureHtml({ reason, locale, esc, compact: true, sources: failedNames(reason), skip: ['switch', 'retry'] })).join('')}`);
  if (failureContext) bindFailureActions(body, failureContext);
  return new Promise(resolve => {
    dialog.closed.then(() => resolve(outcome));
    dialog.actions([{ label: w.cancel, dismiss: true }, {
      id: 'confirm', label: w.confirm, primary: true,
      run: async () => {
        const value = body.querySelector('[name=nv-acq-source]:checked')?.value ?? 'wish';
        const chosen = value === 'wish' ? null : items[Number(value)];
        dialog.busy(w.finding(volume));
        try {
          if (!chosen) {
            const { bookId } = await api('novel_wish_add', { provider: task.provider, id: task.id, title: task.title || item.title, author: task.author,
              intro: task.intro, cover: task.cover, url: task.url, isbn: task.isbn, year: task.year, publisher: task.publisher, bookKind: task.bookKind || item.kind });
            outcome = { wish: bookId };
          } else if (chosen.source === 'syosetu') {
            await start({ kind: 'syosetu', id: chosen.id }, { title: chosen.title, author: chosen.author, source: 'syosetu', episodes: chosen.episodes || 0 });
            outcome = { started: 'syosetu', id: chosen.id };
          } else {
            /* 同一卷的书库文件：按这一卷的书目任务入队，服务端只认同一卷（downloads.cjs perform） */
            await start(item.task);
            outcome = { started: 'catalog' };
          }
        } finally { dialog.close(); }
      },
    }]);
    /* 主按钮跟着选项改字：选的是待读书就写「作为待读书加入」 */
    const confirm = dialog.element.querySelector('[data-import-action="confirm"]');
    const relabel = () => { confirm.textContent = body.querySelector('[name=nv-acq-source]:checked')?.value === 'wish' ? w.addWish : w.confirm; };
    body.addEventListener('change', relabel);
    relabel();
  });
}

/* 失败的那一条：原因、说明和下一步 */
export function showFailure({ esc, locale, item, reason, failureContext }) {
  const w = acquireLabels(locale);
  const dialog = importDialog({ esc, kicker: w.failedKicker, title: item.title, author: item.author });
  dialog.element.dataset.nvAcquire = 'failed';
  const body = dialog.body(failureHtml({ reason, locale, esc }));
  bindFailureActions(body, { ...failureContext, handlers: Object.fromEntries(Object.entries(failureContext?.handlers || {})
    .map(([action, run]) => [action, context => { dialog.close(); return run(context); }])) });
  dialog.actions([{ label: w.close, dismiss: true }]);
  return dialog.closed;
}
