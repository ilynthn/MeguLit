// SPDX-License-Identifier: GPL-3.0-or-later
/* 书架联网失败的说明：服务端把搜索、导入、下载的失败统一成 7 个原因码（services/novel/source/failure.cjs 的 reasonOf），
   这里把原因码写成人能看懂的一句话，再配下一步能做什么的按钮。搜索结果、导入确认、下载管理器、发现页都用这一份，
   游戏获取面板的统一搜索也可以直接拿去用（failureCopy / failureHtml / bindFailureActions）。
   unknown 没法自动判断：让读者点顶栏「遇到问题？点这里反馈」提取日志发到 QQ 群（群号经店主同意写进界面）。 */

export const FAILURE_REASONS = ['network', 'needs_proxy', 'site_blocked', 'no_content', 'disk_full', 'corrupt', 'too_large', 'file_path', 'unknown'];

/* 每个原因配哪些按钮，按主次排；第一个是主按钮 */
const ACTIONS = {
  network: ['retry', 'network'],
  needs_proxy: ['network', 'switch'],
  site_blocked: ['retry', 'switch'],
  no_content: ['switch'],
  disk_full: ['space', 'retry'],
  corrupt: ['retry', 'switch'],
  too_large: ['switch'],
  file_path: ['retry'],
  unknown: ['logs', 'retry'],
};

const labels = {
  zh: {
    reasons: {
      network: ['连不上', '没连上网络或来源。检查一下网络，过一会儿再试。'],
      needs_proxy: ['需要网络环境', '这个来源在你现在的网络下打不开（国内网络常见）。在来源设置里填上代理，或者换一个来源。'],
      site_blocked: ['来源拒绝了访问', '来源这会儿在限流、要求验证或要登录。过一会儿再试，或者换一个来源。'],
      no_content: ['没有可读的正文', '这个来源只有书目信息，或者这一卷没有正文。换一个来源试试。'],
      disk_full: ['磁盘空间不够', '下载位置所在的盘满了。清理一些空间，或者在来源设置里把下载位置换到别的盘。'],
      corrupt: ['文件读不了', '下载到的文件损坏了，或者格式读不了。重新下载一次，或者换一个来源。'],
      too_large: ['文件太大', '文件太大或页数太多，MeguLit 读不了。分成几个小文件再导入，或者换一个来源。'],
      file_path: ['这个位置读不了', '文件名里有系统读不了的字，而且文件在网络位置或不支持链接的盘（如 U 盘）上。把文件改成英文名，或者先复制到本机硬盘再导入。'],
      unknown: ['出了没见过的错', '点顶栏的「遇到问题？点这里反馈」，再点「提取日志」，把日志压缩包发到 QQ 群 1131267542，并 @lazydoll 说明「小说导入失败」。'],
    },
    actions: { retry: '重试', switch: '换来源', network: '检查网络或代理', space: '清理空间', logs: '提取日志' },
    sources: names => names + '：',
    problem: '小说导入失败',
  },
  en: {
    reasons: {
      network: ["Can't connect", "Couldn't reach the network or the source. Check your connection and try again in a moment."],
      needs_proxy: ['Needs another network', "This source can't be opened from your current network (common in mainland China). Add a proxy in source settings, or use another source."],
      site_blocked: ['The source refused', 'The source is rate-limiting, asking for verification or a sign-in right now. Try again later, or use another source.'],
      no_content: ['No readable text', 'This source only has catalog details, or this volume has no text. Try another source.'],
      disk_full: ['Disk is full', 'The drive with your download folder is full. Free up some space, or move the download folder in source settings.'],
      corrupt: ["Can't read the file", 'The downloaded file is damaged or in a format that cannot be read. Download it again, or use another source.'],
      too_large: ['File is too large', 'The file is too large or has too many pages for MeguLit to read. Split it into smaller files, or use another source.'],
      file_path: ["Can't read this location", 'The file name has characters Windows cannot pass on here, and the file is on a network location or a drive without links (such as a USB stick). Rename it with plain letters, or copy it to a local drive first.'],
      unknown: ['Something unexpected went wrong', 'Click “Having trouble? Send feedback” in the top bar, then Export logs, send the log zip to QQ group 1131267542 and @lazydoll with “Novel import failed”.'],
    },
    actions: { retry: 'Retry', switch: 'Other sources', network: 'Check network or proxy', space: 'Free up space', logs: 'Export logs' },
    sources: names => names + ': ',
    problem: 'Novel import failed',
  },
  ja: {
    reasons: {
      network: ['接続できません', 'ネットワークまたはソースにつながりませんでした。接続を確認して、少し待ってからもう一度お試しください。'],
      needs_proxy: ['ネットワーク環境が必要', 'このソースは今のネットワークからは開けません（中国本土でよくあります）。ソース設定でプロキシを入れるか、別のソースを使ってください。'],
      site_blocked: ['ソースに拒否されました', 'ソースが今、アクセス制限・認証・ログインを求めています。時間をおいて試すか、別のソースを使ってください。'],
      no_content: ['読める本文がありません', 'このソースには書誌情報しかないか、この巻の本文がありません。別のソースを試してください。'],
      disk_full: ['ディスクの空きが足りません', 'ダウンロード先のドライブがいっぱいです。空きを作るか、ソース設定でダウンロード先を別のドライブに変えてください。'],
      corrupt: ['ファイルを読めません', 'ダウンロードしたファイルが壊れているか、読めない形式です。もう一度ダウンロードするか、別のソースを使ってください。'],
      too_large: ['ファイルが大きすぎます', 'ファイルが大きすぎるか、ページが多すぎて MeguLit では読めません。小さいファイルに分けるか、別のソースを使ってください。'],
      file_path: ['この場所は読めません', 'ファイル名にシステムが扱えない文字があり、ファイルがネットワーク上かリンクを作れないドライブ（USB メモリなど）にあります。英数字の名前に変えるか、ローカルのドライブにコピーしてから取り込んでください。'],
      unknown: ['想定外のエラーです', '画面上部の「困ったときはこちら」から「ログを書き出す」を押し、ログの ZIP を QQ グループ 1131267542 に送って、@lazydoll に「小説の取り込み失敗」と伝えてください。'],
    },
    actions: { retry: '再試行', switch: '別のソース', network: 'ネットワーク・プロキシを確認', space: '空きを作る', logs: 'ログを書き出す' },
    sources: names => names + '：',
    problem: '小説の取り込み失敗',
  },
};
const words = locale => labels[locale] || labels.zh;
export const reasonOf = value => FAILURE_REASONS.includes(value) ? value : 'unknown';

/* { title, text, actions: [{ id, label }] }；skip 去掉当前处境里做不了的按钮（比如搜索失败没有「换来源」） */
export function failureCopy(reason, locale, { skip = [] } = {}) {
  const w = words(locale);
  const key = reasonOf(reason);
  const [title, text] = w.reasons[key];
  return { reason: key, title, text, actions: ACTIONS[key].filter(id => !skip.includes(id)).map(id => ({ id, label: w.actions[id] })) };
}
export const failureTitle = (reason, locale) => words(locale).reasons[reasonOf(reason)][0];

/* 一块失败说明：标题、一句解释、按钮。sources 是失败的来源名（搜索时几个来源同一个原因合成一块） */
export function failureHtml({ reason, locale, esc, sources = [], skip = [], compact = false }) {
  const copy = failureCopy(reason, locale, { skip });
  const who = sources.length ? `<span class="nv-fail-who">${esc(words(locale).sources(sources.join('、')))}</span>` : '';
  return `<div class="nv-fail" data-nv-fail="${copy.reason}"${compact ? ' data-compact' : ''} role="status">
    <span class="nv-fail-mark" aria-hidden="true"></span>
    <div class="nv-fail-copy"><strong>${who}${esc(copy.title)}</strong><p>${esc(copy.text)}</p></div>
    ${copy.actions.length ? `<div class="nv-fail-actions">${copy.actions.map((action, index) =>
      `<button type="button" class="nv-fail-action"${index ? '' : ' data-primary'} data-nv-fail-action="${action.id}">${esc(action.label)}</button>`).join('')}</div>` : ''}
  </div>`;
}

/* 搜索结果上方：一个来源一行，只有出了什么错是红的；怎么办写在悬停里 */
export function failureLine({ reason, locale, esc, name, id }) {
  const copy = failureCopy(reason, locale), extra = copy.actions.map(action => action.id).filter(action => !['retry', 'switch'].includes(action)).slice(0, 1);
  return `<p class="nv-fail-line" data-nv-fail="${copy.reason}" data-nv-fail-source="${esc(id)}" role="status"><span class="nv-fail-who">${esc(name)}</span><span class="nv-fail-why" title="${esc(copy.text)}">${esc(copy.title)}</span>${['retry', ...extra].map(action => `<button type="button" data-nv-fail-action="${action}">${esc(words(locale).actions[action])}</button>`).join('')}</p>`;
}

/* 「提取日志」：直接打开反馈里同一个提取流程（先问一句遇到了什么，预填「书架导入失败」），存到桌面后提示 */
export async function extractLogs({ api, locale, esc, toast, version = '' }) {
  /* 反馈模块很大，只在真要提取日志时才加载 */
  const { askProblem, exportLogs } = await import('./feedback-ui.js');
  const problem = await askProblem({ locale, esc, initial: words(locale).problem });
  if (!problem) return null;
  const result = await exportLogs({ api, locale, version, problem });
  toast?.(result.text);
  return result;
}

/* 按钮的通用去处。handlers 里给 retry / switch，其余有默认：检查网络 → 来源设置，清理空间 → 打开下载文件夹，提取日志 → 上面那个 */
export function runFailureAction(action, context) {
  const { api, locale, esc, toast, openSettings, handlers = {} } = context;
  if (handlers[action]) return handlers[action](context);
  if (action === 'network') return openSettings?.('novel-sources');
  if (action === 'space') return api('novel_download_settings', { operation: 'open' }).catch(() => openSettings?.('novel-sources'));
  if (action === 'logs') return extractLogs({ api, locale, esc, toast });
  return undefined;
}

export function bindFailureActions(host, context) {
  host.addEventListener('click', event => {
    const button = event.target.closest('[data-nv-fail-action]');
    if (!button || !host.contains(button)) return;
    event.stopPropagation();
    const panel = button.closest('[data-nv-fail]');
    void Promise.resolve(runFailureAction(button.dataset.nvFailAction, { ...context, reason: panel?.dataset.nvFail, panel })).catch(() => {});
  });
}
