// SPDX-License-Identifier: GPL-3.0-or-later
import { mountAggregate, aggregateWords } from './remote-aggregate.js';
import { openConnections, connectionList, connectionForm, connectionWords, connectionError, connectionFix, httpConsentButton, protocolIcon, protocolName, protocolBlurb, protocols } from './remote-connections.js';
const labels = {
  zh:{ unset:'未设置，点「更改」选择', preset:'（清单入口）',  loadFailed:'没能读取连接列表',
    tags:{ label:'入口标签', kind:{ original:'日文原版', translated:'中文版' }, kindTitle:{ original:'入口标为日文原版', translated:'入口标为中文版' },
      language:{ 'zh-Hans':'简体中文', 'zh-Hant':'繁体中文', ja:'日文', en:'英文' },
      type:{ manual:'人工翻译', ai:'AI 翻译', machine_polishing:'机翻润色', machine:'机翻', save:'存档', crack:'破解', fix:'修正', mod:'魔改', r18:'R18', decensor:'去码', image:'修图' } },
    sites:'清单入口', sitesOn:'来自你安装的本机清单，与 MeguLit 无关', confirmOnce:'第一次使用前需要确认', packsIgnored:'这些扩展清单没有载入：', packWhy:{ code:{ sign:'没有有效的签名', changed:'组件文件被改过或不完整', api:'需要另一个版本的 MeguLit', broken:'组件格式不对，没有启用' }, JSON:'JSON 写法有误', size:'文件超过 512 KB', LIMIT:'超过 64 份的上限', field:f => '这一项不符合要求：' + f, read:'读不出这个文件' }, configSkipped:'导入的配置里这些条目没有使用：', configUnread:'导入的配置文件读不出来，整份没有使用', siteUnavailable:'此站暂不支持站内下载', siteMirrors:n => `${n} 个备用地址`, siteMore:'更多地址', galgame:'Galgame', otome:'乙女游戏', mirrors:'备用地址',
    browserErrors:{ CHALLENGE:'这个站要求的验证没有完成，再点一次会重新弹出验证窗口', BROWSER:'需要电脑上装有 Edge 或 Chrome，MeguLit 用它在后台读取入口', CANCELLED:'窗口已关闭，没有开始下载', TIMEOUT:'等了太久没有开始下载，可以再点一次「下载」' },
    siteHint:'这是 {site} 的网页，不是文件目录。请改用「{list}」里的「{site}」按钮。',
    consentKicker:'本机清单', consentTitle:'使用清单入口之前', consentPoints:['这些入口来自你自己安装的本机清单，不是 MeguLit 提供的，和 MeguLit 没有任何关系。','MeguLit 不提供、不托管、也不审核入口里的任何内容，只是按清单打开它们。','是否使用、取用什么，由你自己决定，并由你自己负责。'],
    consentNote:'确认后不再询问。可以随时在 设置 → 游戏库 → 更多 里撤回。', accept:'我已了解，开始使用', sitesRowHelp:'已同意本机清单说明。点击撤回，下次使用会重新确认', sitesRevoked:'已撤回，下次使用清单入口时会重新确认',
    settings:'我的书库与网盘', manage:'管理连接', manageDone:'完成', search:'搜索', query:'搜索当前目录及子目录', up:'上一级', more:'继续浏览', download:'下载', location:'下载到', change:'更改', empty:'此目录没有条目', noMatch:'没有找到匹配的游戏', noSource:'添加网页目录、NAS 或网盘后即可浏览', close:'关闭', loading:'正在读取…', folder:'文件夹', archive:'压缩包', drive:'网盘文件', page:'网盘要登录或验证：下载时弹出窗口，登录后点下载由 MeguLit 接管', program:'程序', file:'文件', pause:'暂停', resume:'继续', dismiss:'移除任务', queued:'排队中', checking:'正在检查文件与空间', downloading:'下载中', extracting:'正在解压', importing:'正在识别', paused:'已暂停', done:'下载完成，已加入游戏库', unrecognized:'已保存，未找到可识别的游戏程序', error:'下载失败', space:'磁盘空间不足', changed:'远端文件已变更，请重试', format:'无法读取此目录或压缩包格式', limit:'条目过多，请选择更小的目录', destination:'请选择本地磁盘上的文件夹', missing:'找不到文件或连接', size:'无法确定文件大小', path:'包含无法安全保存的文件名', expired:'目录已过期，请重新搜索', emptyGame:'这个文件夹里没有文件',
    sources:'连接', add:'添加连接', emptyTitle:'还没有连接', emptyText:'连上放游戏的网页目录、NAS、自建网盘或共享文件夹，就能在这里浏览，一键下载入库。', supports:'支持的类型', crumbs:'路径', folderOffer:'这个文件夹里有游戏程序（.exe）', downloadFolder:'下载整个文件夹', retry:'重试', jobs:'下载', jobsHint:'下载完成后会自动解压并加入游戏库', cancel:'取消', remove:'从列表移除（不删文件）', openWork:'打开作品页', pickExe:'选择启动程序', downloaded:'已下载', left:x => '还剩 ' + x, ok:'已连接', bad:'连接失败', busy:'正在连接', idle:'未打开', added:'已加入游戏库：', results:'搜索结果' },
  en:{ unset:'Not set, click Change to choose', preset:' (list entry)',  loadFailed:'Could not read your connections',
    tags:{ label:'Entry tags', kind:{ original:'Japanese original', translated:'Chinese' }, kindTitle:{ original:'The entry marks this as the Japanese original', translated:'The entry marks this as the Chinese edition' },
      language:{ 'zh-Hans':'Simplified Chinese', 'zh-Hant':'Traditional Chinese', ja:'Japanese', en:'English' },
      type:{ manual:'Human translation', ai:'AI translation', machine_polishing:'Edited MT', machine:'Machine translation', save:'Save data', crack:'Crack', fix:'Fix', mod:'Mod', r18:'R18', decensor:'Uncensor', image:'Image edit' } },
    sites:'List entries', sitesOn:'From local lists you installed, not part of MeguLit', confirmOnce:'confirmed once before first use', packsIgnored:'These local lists were not loaded: ', packWhy:{ code:{ sign:'no valid signature', changed:'its files were changed or are incomplete', api:'it needs a different MeguLit version', broken:'it is not in the expected format, so it was not enabled' }, JSON:'not valid JSON', size:'larger than 512 KB', LIMIT:'more than the 64-file limit', field:f => 'this entry is not valid: ' + f, read:'the file could not be read' }, configSkipped:'These entries of the imported settings were not used: ', configUnread:'The imported settings file could not be read and was not used', siteUnavailable:'In-app downloads are not available for this site', siteMirrors:n => n === 1 ? '1 mirror' : `${n} mirrors`, siteMore:'More addresses', galgame:'Galgame', otome:'Otome games', mirrors:'Mirrors',
    browserErrors:{ CHALLENGE:'The site check was not finished. Try again and the check window opens again', BROWSER:'MeguLit reads these entries with Edge or Chrome; install one of them', CANCELLED:'The window was closed before a download started', TIMEOUT:'No download started for a long time. Click Download again' },
    siteHint:'This is a page of {site}, not a file directory. Use the {site} button under {list} instead.',
    consentKicker:'Local lists', consentTitle:'Before you use list entries', consentPoints:['These entries come from local lists you installed yourself. MeguLit does not provide them and has nothing to do with them.','MeguLit does not provide, host or review anything they lead to; it only opens them as the list says.','Whether to use them and what to take from them is your own decision and your own responsibility.'],
    consentNote:'You will not be asked again. You can withdraw this any time in Settings → Library → More.', accept:'I understand, start using them', sitesRowHelp:'You accepted the local list notice. Click to withdraw; you will be asked again next time', sitesRevoked:'Withdrawn. You will be asked again the next time you use a list entry',
    settings:'My book servers and storage', manage:'Manage connections', manageDone:'Done', search:'Search', query:'Search this folder and its subfolders', up:'Up', more:'Load more', download:'Download', location:'Download to', change:'Change', empty:'This folder is empty', noMatch:'No matching games', noSource:'Add a web directory, NAS or drive to browse its files', close:'Close', loading:'Loading…', folder:'Folder', archive:'Archive', drive:'Drive file', page:'The drive asks you to sign in or verify: a window opens when you download, and MeguLit takes over the download you start there', program:'Program', file:'File', pause:'Pause', resume:'Resume', dismiss:'Dismiss transfer', queued:'Queued', checking:'Checking files and disk space', downloading:'Downloading', extracting:'Extracting', importing:'Identifying game', paused:'Paused', done:'Downloaded and added to the library', unrecognized:'Saved. No game program was identified', error:'Download failed', space:'Not enough disk space', changed:'The remote file changed. Retry the download', format:'Unsupported directory or archive format', limit:'Too many entries. Choose a smaller folder', destination:'Choose a folder on a local disk', missing:'File or connection not found', size:'Could not determine the file size', path:'A filename cannot be saved safely', expired:'Listing expired. Search again', emptyGame:'This folder contains no files',
    sources:'Connections', add:'Add connection', emptyTitle:'No connections yet', emptyText:'Connect the web directory, NAS, self-hosted drive or shared folder that holds your games, then browse it here and download with one click.', supports:'Supported types', crumbs:'Path', folderOffer:'This folder contains a game program (.exe)', downloadFolder:'Download the whole folder', retry:'Retry', jobs:'Downloads', jobsHint:'Finished downloads are extracted and added to the library', cancel:'Cancel', remove:'Remove from list (keeps files)', openWork:'Open the work', pickExe:'Choose the game program', downloaded:'Downloaded', left:x => x + ' left', ok:'Connected', bad:'Connection failed', busy:'Connecting', idle:'Not opened', added:'Added to the library: ', results:'Search results' },
  ja:{ unset:'未設定です。「変更」で選んでください', preset:'（リストの入口）',  loadFailed:'接続一覧を読み込めませんでした',
    tags:{ label:'入口のタグ', kind:{ original:'日本語原版', translated:'中国語版' }, kindTitle:{ original:'入口が日本語原版としています', translated:'入口が中国語版としています' },
      language:{ 'zh-Hans':'簡体字中国語', 'zh-Hant':'繁体字中国語', ja:'日本語', en:'英語' },
      type:{ manual:'人力翻訳', ai:'AI 翻訳', machine_polishing:'機械翻訳＋校正', machine:'機械翻訳', save:'セーブデータ', crack:'クラック', fix:'修正', mod:'改造', r18:'R18', decensor:'モザイク除去', image:'画像修正' } },
    sites:'リストの入口', sitesOn:'インストールしたローカルリストの項目で、MeguLit とは無関係です', confirmOnce:'初回のみ確認があります', packsIgnored:'読み込まなかった拡張リスト：', packWhy:{ code:{ sign:'有効な署名がありません', changed:'コンポーネントのファイルが変更されているか欠けています', api:'別のバージョンの MeguLit が必要です', broken:'形式が正しくないため有効にしていません' }, JSON:'JSON の書き方が正しくありません', size:'512 KB を超えています', LIMIT:'64 件の上限を超えています', field:f => 'この項目が正しくありません：' + f, read:'ファイルを読み込めません' }, configSkipped:'読み込んだ設定のうち使わなかった項目：', configUnread:'読み込んだ設定ファイルを読み込めないため、使っていません', siteUnavailable:'このサイトはアプリ内ダウンロードに対応していません', siteMirrors:n => `予備アドレス ${n} 件`, siteMore:'ほかのアドレス', galgame:'ギャルゲー', otome:'乙女ゲーム', mirrors:'予備アドレス',
    browserErrors:{ CHALLENGE:'サイトの認証が完了していません。もう一度押すと認証ウィンドウが開きます', BROWSER:'入口の読み込みに Edge または Chrome が必要です', CANCELLED:'ダウンロードが始まる前にウィンドウが閉じられました', TIMEOUT:'ダウンロードが始まらないまま時間が経ちました。もう一度「ダウンロード」を押してください' },
    siteHint:'これは {site} のページで、ファイル一覧ではありません。「{list}」の「{site}」ボタンを使ってください。',
    consentKicker:'ローカルリスト', consentTitle:'リストの入口を使う前に', consentPoints:['これらの入口はご自身でインストールしたローカルリストのもので、MeguLit が提供するものではなく、一切関係がありません。','MeguLit は入口の先の内容を提供・ホスト・審査していません。リストのとおりに開くだけです。','使うかどうか、何を取り込むかはご自身で判断し、ご自身の責任で行ってください。'],
    consentNote:'今後は確認しません。設定 → ライブラリ → その他 でいつでも取り消せます。', accept:'理解しました。使い始める', sitesRowHelp:'ローカルリストの説明に同意済みです。クリックで取り消し、次回また確認します', sitesRevoked:'取り消しました。次にリストの入口を使うときにまた確認します',
    settings:'自分の書庫とストレージ', manage:'接続を管理', manageDone:'完了', search:'検索', query:'このフォルダー以下を検索', up:'上の階層へ', more:'続きを表示', download:'ダウンロード', location:'保存先', change:'変更', empty:'このフォルダーは空です', noMatch:'該当するゲームはありません', noSource:'Web ディレクトリ、NAS、ストレージを追加するとファイルを閲覧できます', close:'閉じる', loading:'読み込み中…', folder:'フォルダー', archive:'圧縮ファイル', drive:'ストレージのファイル', page:'ログインまたは認証が必要なストレージです。ダウンロード時にウィンドウが開き、そこで始めたダウンロードは MeguLit が引き継ぎます', program:'プログラム', file:'ファイル', pause:'一時停止', resume:'再開', dismiss:'タスクを削除', queued:'待機中', checking:'ファイルと空き容量を確認中', downloading:'ダウンロード中', extracting:'展開中', importing:'ゲームを識別中', paused:'一時停止中', done:'ダウンロード完了、ライブラリに追加しました', unrecognized:'保存しました。ゲームの実行ファイルは見つかりませんでした', error:'ダウンロード失敗', space:'空き容量が不足しています', changed:'リモートファイルが変更されました。再試行してください', format:'未対応の一覧または圧縮形式です', limit:'項目が多すぎます。小さいフォルダーを選択してください', destination:'ローカルディスクのフォルダーを選択してください', missing:'ファイルまたは接続が見つかりません', size:'ファイルサイズを取得できません', path:'安全に保存できないファイル名があります', expired:'一覧の有効期限が切れました。検索し直してください', emptyGame:'フォルダーにファイルがありません',
    sources:'接続', add:'接続を追加', emptyTitle:'接続がまだありません', emptyText:'ゲームを置いている Web ディレクトリ、NAS、自前ストレージ、共有フォルダーをつなぐと、ここで閲覧してワンクリックで取り込めます。', supports:'対応している種類', crumbs:'パス', folderOffer:'このフォルダーにはゲームの実行ファイル（.exe）があります', downloadFolder:'フォルダーごとダウンロード', retry:'再試行', jobs:'ダウンロード', jobsHint:'完了すると自動で展開してライブラリに追加します', cancel:'キャンセル', remove:'一覧から外す（ファイルは残す）', openWork:'作品ページを開く', pickExe:'実行ファイルを選ぶ', downloaded:'ダウンロード済み', left:x => '残り ' + x, ok:'接続済み', bad:'接続失敗', busy:'接続中', idle:'未接続', added:'ライブラリに追加しました：', results:'検索結果' }
};
export const remoteSettingsTitle = locale => (labels[locale] || labels.zh).settings;
/* display text an installed local list carries for its entries (site-packs.cjs labels, in the sites state): the list's own words
   first, the neutral default otherwise */
export const listLabel = (state, key, locale, fallback) => state?.labels?.[key]?.[locale] || fallback;
const glyph = (d, size = 18) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const shapes = {
  folder:'M3 7.5A1.5 1.5 0 0 1 4.5 6H9l2 2h8.5A1.5 1.5 0 0 1 21 9.5v8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z',
  archive:'M5.5 3.5h13v17h-13zM12 3.5v2M12 7.5v2M12 11.5v2M10.5 15h3v2.5h-3z',
  program:'M3.5 5h17v14h-17zM3.5 9h17M6.5 7h.01M9 7h.01',
  file:'M6.5 3h7.5l4 4v14h-11.5zM14 3v4h4',
  download:'M12 4v10.5M7.5 10 12 14.5 16.5 10M5 19.5h14',
  done:'M5 12.5l4.5 4.5L19 7.5',
  plus:'M12 5v14M5 12h14',
  globe:'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM3.6 9h16.8M3.6 15h16.8M12 3c2.4 2.6 3.4 5.6 3.4 9s-1 6.4-3.4 9c-2.4-2.6-3.4-5.6-3.4-9s1-6.4 3.4-9z',
  chevron:'M9.5 6l6 6-6 6',
  open:'M3 7.5A1.5 1.5 0 0 1 4.5 6H9l2 2h8.5A1.5 1.5 0 0 1 21 9.5v8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5zM12 11v5M9.5 13.5h5'
};

function button(text, click, style = 'secondary') {
  const b = document.createElement('button'); b.type = 'button'; b.className = style; b.textContent = text; b.onclick = click; return b;
}
function etaLabel(seconds, locale) {
  const sec = Math.max(1, Math.round(seconds)), m = Math.floor(sec / 60), h = Math.floor(m / 60);
  return locale === 'en' ? (h ? `${h} h ${m % 60} min` : m ? `${m} min` : `${sec} s`) : locale === 'ja' ? (h ? `${h} 時間 ${m % 60} 分` : m ? `${m} 分` : `${sec} 秒`) : (h ? `${h} 小时 ${m % 60} 分` : m ? `${m} 分钟` : `${sec} 秒`);
}
function sizeLabel(bytes, locale) {
  const n = (value, digits) => value.toLocaleString(locale, { maximumFractionDigits:digits });
  return bytes < 1024 ** 2 ? Math.ceil(bytes / 1024) + ' KiB' : bytes < 1024 ** 3 ? n(bytes / 1024 ** 2, 1) + ' MiB' : n(bytes / 1024 ** 3, 2) + ' GiB';
}
const dateLabel = (ms, locale) => new Date(ms).toLocaleDateString({ zh:'zh-CN', ja:'ja-JP', en:'en-US' }[locale] || locale, { year:'numeric', month:'2-digit', day:'2-digit' });
const ACTIVE = ['queued','checking','downloading','extracting'];

/* the one-time notice before the entries of the local lists are used; the download panel asks it too, before showing any entry result */
export function askSiteConsent({ api, locale }) {
  const t = labels[locale] || labels.zh, c = connectionWords(locale);
  return new Promise(resolve => {
    const box = document.createElement('dialog'), points = t.consentPoints.map(p => `<li>${p}</li>`).join('');
    let accepted = false;
    box.className = 'remote-connections-dialog rg-consent'; box.setAttribute('aria-label', t.consentTitle);
    box.innerHTML = `<header class="rc-head"><span class="rc-kicker">${t.consentKicker}</span><h2>${t.consentTitle}</h2></header>
      <div class="rc-body"><ul class="rg-consent-points">${points}</ul><p class="rg-consent-note">${t.consentNote}</p><div class="rc-result" role="status"><strong></strong><span></span></div>
      <div class="dialog-actions rc-actions"><button type="button" class="secondary" data-consent-cancel>${t.cancel}</button><button type="button" class="rg-cta" data-consent-accept>${t.accept}</button></div></div>`;
    box.querySelector('[data-consent-cancel]').onclick = () => box.close();
    box.querySelector('[data-consent-accept]').onclick = async event => {
      const control = event.currentTarget, result = box.querySelector('.rc-result');
      control.disabled = true;
      try { await api('remote_game_library', { operation:'sites_consent', accepted:true }); accepted = true; box.close(); }
      catch (e) { result.dataset.state = 'bad'; result.querySelector('strong').textContent = connectionError(e, c); control.disabled = false; }
    };
    box.addEventListener('close', () => { box.remove(); resolve(accepted); }, { once:true });
    document.body.append(box); box.showModal();
  });
}
export async function openRemoteGames({ api, invoke, locale, onOpenGame, aggregateQuery, route }) {
  const t = labels[locale] || labels.zh, c = connectionWords(locale), aw = aggregateWords(locale);
  const call = (operation, params = {}) => api('remote_game_library', { operation, ...params });
  const words = ({
    zh:['正版商店','移除','导入配置','已保存，重启后生效','只导入你信任的配置。它会替换现有站点和搜索服务，搜索词可能发送到新地址。继续吗？','配置文件无效，原配置已保留'],
    en:['Official stores','Remove','Import settings','Saved. Restart to apply.','Only import trusted settings. This replaces sites and search services. Queries may go to new addresses. Continue?','Invalid settings. Previous settings retained.'],
    ja:['公式ストア','削除','設定を読み込む','保存しました。再起動後に反映されます','信頼できる設定のみ読み込んでください。サイトと検索サービスが置き換わり、検索語が新しいアドレスに送られる場合があります。続けますか？','無効な設定です。以前の設定を保持しました']
  })[locale] || ['Official stores','Remove','Import settings','Restart to apply','Replace sources?','Invalid settings'];
  const d = document.createElement('dialog');
  const searchIcon = glyph('M10.5 4a6.5 6.5 0 1 0 0 13a6.5 6.5 0 1 0 0-13zM15.5 15.5 20 20', 16);
  d.className = 'remote-games-dialog'; d.setAttribute('aria-label',c.games);
  const kinds = Object.keys(protocols.games).map(p => `<li><button type="button" class="rg-kind" data-kind-start="${p}"><span class="rc-type-icon">${protocolIcon(p)}</span>
    <span><strong>${protocolName('games',p,locale)}</strong><small>${protocolBlurb(p,locale)}</small></span></button></li>`).join('');
  d.innerHTML = `<header class="rg-head"><h2>${c.games}</h2></header>
    <div class="rg-body"><aside class="rg-side"><span class="rg-label">${t.sources}</span><div class="rg-sources" data-sources></div>
      <button type="button" class="rg-add" data-add>${glyph(shapes.plus,16)}<span>${t.add}</span></button><button type="button" class="rg-add rg-sites-link" data-show-sites hidden>${glyph(shapes.globe,16)}<span>${t.sites}</span></button><button type="button" class="rg-add rg-sites-link" data-show-aggregate>${searchIcon}<span>${aw.entry}</span></button><button type="button" class="rg-manage" data-manage>${t.manage}</button></aside>
    <section class="rg-main">
      <div class="rg-pane rg-empty" data-pane="empty" hidden><span class="rg-empty-mark">${protocolIcon('alist')}</span><h3>${t.emptyTitle}</h3><p>${t.emptyText}</p><button type="button" class="ag-entry" data-show-aggregate>${searchIcon}<span><strong>${aw.entry}</strong><small>${aw.entryHelp}</small></span></button><div class="rg-sites-slot" data-sites-slot></div>
        <span class="rg-label">${t.supports}</span><ul class="rg-kinds">${kinds}</ul><button type="button" class="rg-cta" data-start>${t.add}</button></div>
      <div class="rg-pane rg-status" data-pane="loading" hidden><p>${t.loading}</p></div>
      <div class="rg-pane rg-status" data-pane="failed" hidden><div data-load-problem></div></div>
      <div class="rg-pane" data-pane="aggregate" hidden></div>
      <div class="rg-pane rg-sites-pane" data-pane="sites" hidden><div class="rg-sites-slot" data-sites-slot></div></div>
      <div class="rg-pane rg-adding" data-pane="add" hidden><h3>${t.add}</h3></div>
      <div class="rg-pane rg-manage-pane" data-pane="manage" hidden><header class="rg-manage-head"><h3>${c.existing}</h3>
        <button type="button" class="secondary rg-compact rg-quiet" data-manage-done>${t.manageDone}</button><button type="button" class="rg-cta rg-compact" data-manage-add>${glyph(shapes.plus,15)}<span>${c.addNew}</span></button></header>
        <div data-manage-list></div><div data-manage-notice></div></div>
      <div class="rg-pane rg-browse" data-pane="browse" hidden><div class="rg-bar"><nav class="rg-crumbs" data-path aria-label="${t.crumbs}"></nav>
        <form class="rg-search" role="search"><input class="form-input" type="search" placeholder="${t.query}" aria-label="${t.query}"><button class="secondary">${t.search}</button></form></div>
        <div class="rg-offer" data-folder-offer hidden>${glyph(shapes.program)}<span>${t.folderOffer}</span><button type="button" data-folder-download class="secondary rg-compact">${t.downloadFolder}</button></div>
        <div data-notice role="status"></div><ul class="remote-entries"></ul><button type="button" data-more class="secondary rg-more" hidden>${t.more}</button></div>
    </section></div>
    <section class="rg-jobs" hidden><header><strong>${t.jobs}</strong><small data-jobs-note aria-live="polite">${t.jobsHint}</small></header><div data-jobs></div></section>
    <footer class="rg-foot"><button type="button" class="rg-dest" data-change><span class="rg-dest-icon">${glyph(shapes.open,20)}</span>
      <span class="rg-dest-text"><small>${t.location}</small><strong data-destination>${t.loading}</strong></span><span class="rg-dest-action">${t.change}</span></button>
      <button type="button" data-close class="secondary">${t.close}</button></footer>`;
  const $ = selector => d.querySelector(selector), query = $('input[type=search]');
  const notice = $('[data-notice]'), rows = $('.remote-entries'), more = $('[data-more]'), sourceList = $('[data-sources]');
  let folder = '/', cursor = null, view = 0, timer, poll = 0, current = '', libraries = [], mode = '', siteState = null, aggregate = null;
  const health = new Map(), seen = new Map();
  const reason = e => {
    const code = String(e?.message || e).match(/HOSTED_([A-Z]+)/)?.[1];
    return ({ SPACE:t.space, CHANGED:t.changed, FORMAT:t.format, LIMIT:t.limit, DESTINATION:t.destination, MISSING:t.missing,
      PATH:t.path, SIZE:t.size, EXPIRED:t.expired, EMPTY:t.emptyGame, TRANSFER:t.error, ...t.browserErrors })[code] || connectionError(e,c);
  };
  function setMode(next, protocol) {
    mode = next; d.dataset.mode = next;
    for (const pane of d.querySelectorAll('[data-pane]')) pane.hidden = pane.dataset.pane !== next;
    /* combined search runs edge to edge: the connection column steps aside */
    const side = !!libraries.length && next !== 'aggregate';
    $('.rg-side').hidden = !side; $('.rg-body').toggleAttribute('data-no-side', !side);
    for (const entry of d.querySelectorAll('[data-show-aggregate]')) entry.setAttribute('aria-pressed', String(next === 'aggregate'));
    if (next === 'aggregate') { aggregate ??= mountAggregate($('[data-pane=aggregate]'), { api, locale, invoke, askConsent:() => siteState?.accepted || askConsent(),
      beforeSearch:() => siteState?.configured !== true || siteState.accepted || askConsent(),
      onBack:() => setMode(libraries.length ? 'browse' : 'empty'), onDownload:aggregateStarted, onSites:() => setMode(libraries.length ? 'sites' : 'empty'), onBrowse:browseSite }); aggregate.focus(); }
    $('[data-show-sites]').hidden = !siteState?.sites.length; $('[data-show-sites]').setAttribute('aria-pressed', String(next === 'sites'));
    $('[data-manage]').setAttribute('aria-pressed', String(next === 'manage'));
    if (next === 'manage') { $('[data-manage-notice]').replaceChildren(); manager.render(libraries); }
    const pane = $('[data-pane=add]');
    pane.querySelector('form')?.remove();
    if (next === 'add') {
      pane.append(connectionForm('games', { api, locale, protocol, cancelLabel:t.cancel, explain:siteHint, describe:siteName, onConsent:askConsent, listName:listLabel(siteState, 'title', locale, ''),
        onSites:() => setMode(libraries.length ? 'sites' : 'empty'),
        onCancel:() => setMode(libraries.length ? 'browse' : 'empty'), onSaved:saved => connectionChanged(saved,saved?.id) }));
      pane.querySelector('.rc-actions [type=submit]')?.classList.replace('primary', 'rg-cta');
      pane.querySelector('[name=address]').focus();
    }
    renderSources();
  }
  function renderSources() {
    sourceList.replaceChildren(...libraries.map(s => {
      const b = document.createElement('button'), state = health.get(s.id) || 'idle';
      b.type = 'button'; b.className = 'rg-source'; b.dataset.source = s.id; b.dataset.state = state;
      b.setAttribute('aria-pressed', String(mode === 'browse' && s.id === current));
      b.innerHTML = `<span class="rc-type-icon">${protocolIcon(s.protocol)}</span><span class="rg-source-text"><strong></strong><small><i class="rg-dot"></i></small></span>`;
      b.querySelector('strong').textContent = s.protocol === 'site-index' ? displaySiteName(siteOf('https://' + s.name + '/')) || s.name : s.name;
      b.querySelector('small').append(protocolName('games',s.protocol,locale) + (state === 'idle' ? '' : ' · ' + t[state]));
      b.onclick = () => { current = s.id; setMode('browse'); void go('/'); };
      return b;
    }));
  }
  function setHealth(id, state) { health.set(id, state); renderSources(); }
  async function offerConsent(target,libraryId,retry) {
    try {
      const { origin } = await call('http_origin',{ libraryId });
      if (!target.isConnected || !d.open) return;
      target.append(httpConsentButton(locale, origin, async approvedOrigin => {
        await call('allow_http',{ libraryId,origin:approvedOrigin }); await retry();
      }, e => { problem(e); }));
    } catch (e) { if (d.open) problem(e); }
  }
  function problem(e, retry, target = notice) {
    const box = document.createElement('div'), title = document.createElement('strong'), fix = document.createElement('p'), actions = document.createElement('div');
    box.className = 'rg-problem'; actions.className = 'rg-problem-actions';
    title.textContent = reason(e); fix.textContent = connectionFix(e,c); fix.hidden = !fix.textContent;
    if (retry) actions.append(button(t.retry, retry));
    box.append(title, fix, actions); target.replaceChildren(box);
    return actions;
  }
  const say = text => { notice.textContent = text; };
  let jobState = [];
  function renderJobs(state) {
    jobState = state.jobs || [];
    $('[data-destination]').textContent = state.destination || t.unset;
    $('.rg-jobs').hidden = !state.jobs.length;
    const jobs = state.jobs.map(j => {
      const active = ACTIVE.includes(j.status), finished = ['done','unrecognized'].includes(j.status);
      if (j.status === 'done' && seen.has(j.id) && seen.get(j.id) !== 'done') $('[data-jobs-note]').textContent = t.added + j.name;
      seen.set(j.id, j.status);
      const row = document.createElement('article'), mark = document.createElement('span'), body = document.createElement('div');
      const title = document.createElement('strong'), line = document.createElement('p');
      row.className = 'rg-job'; row.dataset.status = j.status; mark.className = 'rg-icon';
      mark.innerHTML = glyph(j.status === 'done' ? shapes.done : shapes.archive);
      title.textContent = j.name;
      line.textContent = (j.reason ? reason(j.reason) : t[j.status]) + (j.directory ? ' · ' + j.directory : '');
      const head = document.createElement('div'); head.className = 'rg-job-head'; head.append(title,line); body.append(head);
      if (j.total && !finished) {
        const bar = document.createElement('progress'), meta = document.createElement('small');
        bar.max = j.total; bar.value = j.received; bar.setAttribute('aria-label',j.name);
        meta.textContent = [sizeLabel(j.received,locale) + ' / ' + sizeLabel(j.total,locale), Math.floor(j.received / j.total * 100) + '%', j.speed ? sizeLabel(j.speed,locale) + '/s' : '', j.eta != null && j.speed ? t.left(etaLabel(j.eta,locale)) : ''].filter(Boolean).join(' · ');
        line.append(document.createTextNode(' · '), meta); body.append(bar);
      }
      const actions = document.createElement('div'); actions.className = 'rg-job-actions';
      if (j.reason === 'HOSTED_INSECURE') void offerConsent(actions,j.libraryId,async () => { await call('resume',{ id:j.id }); await updateJobs(); });
      /* extraction can be cancelled (unpack takes the abort signal) but not paused: resuming would extract from the start */
      const ops = j.status === 'extracting' ? ['cancel'] : active ? ['pause','cancel'] : ['paused','error'].includes(j.status) ? ['resume','cancel'] : j.status === 'importing' ? [] : ['remove'];
      /* 2026-12-12 G3 / G4: a finished game opens its page; an archive whose game program was not recognised lets the user pick it */
      if (j.status === 'done' && j.gameId && onOpenGame) actions.append(button(t.openWork, () => { d.close(); onOpenGame(j.gameId); }, 'rg-cta rg-compact'));
      if (j.status === 'unrecognized') actions.append(button(t.pickExe, async event => {
        const control = event.currentTarget; control.disabled = true;
        try { const exe = await invoke('pick_executable', { directory:j.directory || null }); if (exe) { await call('select_exe', { id:j.id, executable:exe }); await updateJobs(); } }
        catch (e) { say(reason(e)); } finally { control.disabled = false; }
      }, 'rg-cta rg-compact'));
      for (const op of ops) {
        actions.append(button(t[op], async event => {
          event.currentTarget.disabled = true;
          try {
            /* cancel = the existing pause, then dismiss (dismiss only takes a stopped job) */
            if (op === 'cancel' && active) await call('pause',{ id:j.id });
            await call(op === 'cancel' || op === 'remove' ? 'dismiss' : op,{ id:j.id }); await updateJobs();
          } catch (e) { say(reason(e)); }
        }, op === 'cancel' || op === 'remove' ? 'secondary rg-compact rg-quiet' : 'secondary rg-compact'));
      }
      row.append(mark, body, actions); return row;
    });
    $('[data-jobs]').replaceChildren(...jobs);
  }
  async function updateJobs() {
    const ticket = ++poll; clearTimeout(timer);
    const state = await call('state');
    if (!d.open || ticket !== poll) return;
    renderJobs(state);
    if (state.jobs.some(j => [...ACTIVE,'importing'].includes(j.status))) {
      timer = setTimeout(() => updateJobs().catch(e => { say(reason(e)); }),700);
    }
  }
  function crumbs() {
    const nav = $('[data-path]'), parts = folder.split('/').filter(Boolean), source = libraries.find(s => s.id === current);
    const items = [['/', source?.name || '/'], ...parts.map((name, i) => ['/' + parts.slice(0, i + 1).join('/'), name])];
    nav.replaceChildren(...items.flatMap(([path, name], i) => {
      const last = i === items.length - 1 && !query.value.trim(), node = document.createElement(last ? 'span' : 'button');
      node.className = 'rg-crumb'; node.textContent = name; node.dataset.crumb = path;
      if (last) node.setAttribute('aria-current', 'location'); else { node.type = 'button'; node.onclick = () => go(path); }
      if (!i) { node.insertAdjacentHTML('afterbegin', protocolIcon(source?.protocol)); }
      const sep = document.createElement('span'); sep.className = 'rg-sep'; sep.innerHTML = glyph(shapes.chevron, 14);
      return i ? [sep, node] : [node];
    }));
    if (query.value.trim()) {
      const sep = document.createElement('span'), tail = document.createElement('span');
      sep.className = 'rg-sep'; sep.innerHTML = glyph(shapes.chevron, 14); tail.className = 'rg-crumb'; tail.textContent = t.results;
      tail.setAttribute('aria-current', 'location'); nav.append(sep, tail);
    }
  }
  function go(path) { folder = path; query.value = ''; return list(); }
  /* what the entry itself says about a row (services/remote-games: the name of the section it is in, or the entry's language and type fields), as capsules.
     original and translated have their own colours; a tag the window has no words for is left out */
  function siteTags(list) {
    const pills = (Array.isArray(list) ? list : []).map(tag => {
      const text = tag.text || (tag.code ? t.tags[tag.group]?.[tag.code] : t.tags.kind[tag.kind]);
      if (!text) return null;
      const pill = document.createElement('span');
      pill.className = 'rg-tag'; pill.textContent = text;
      if (tag.kind) { pill.dataset.kind = tag.kind; pill.title = t.tags.kindTitle[tag.kind] || ''; }
      return pill;
    }).filter(Boolean);
    if (!pills.length) return null;
    const box = document.createElement('span');
    box.className = 'rg-tags'; box.setAttribute('role', 'group'); box.setAttribute('aria-label', t.tags.label); box.append(...pills);
    return box;
  }
  function entryRow(item) {
    const li = document.createElement('li'), mark = document.createElement('span'), desc = document.createElement('div'), meta = document.createElement('small');
    li.dataset.kind = item.kind; mark.className = 'rg-icon'; mark.innerHTML = glyph(shapes[item.kind === 'page' ? 'globe' : item.kind] || shapes.file); desc.className = 'rg-entry-text';
    if (item.dir) desc.append(button(item.name,() => go(item.path),'remote-folder'));
    else { const label = document.createElement('strong'); label.textContent = item.name; desc.append(label); }
    meta.textContent = [query.value.trim() ? item.path.slice(0, item.path.lastIndexOf('/')) || '/' : '', t[item.kind],
      item.size == null ? '' : sizeLabel(item.size,locale), item.modified ? dateLabel(item.modified,locale) : ''].filter(Boolean).join(' · ');
    const tags = siteTags(item.tags);
    if (tags) desc.append(tags);
    desc.append(meta); li.append(mark, desc);
    if (!item.dir && jobState.some(j => j.status === 'done' && j.libraryId === current && j.name === item.name)) { const tag = document.createElement('span'); tag.className = 'rg-had'; tag.textContent = t.downloaded; desc.querySelector('strong, .remote-folder')?.after(tag); }
    /* a folder opens; a whole folder is downloaded only from the offer above, when it holds a game program */
    if (!item.dir && item.kind !== 'file') {
      const get = button('', event => download(event.currentTarget,item.path), 'secondary rg-dl rg-compact');
      get.innerHTML = glyph(shapes.download, 16) + `<span>${t.download}</span>`; get.setAttribute('aria-label', t.download + ' · ' + item.name);
      li.append(get);
    }
    return li;
  }
  async function list(append = false) {
    const ticket = ++view, id = current;
    if (!append) { rows.replaceChildren(); cursor = null; $('[data-folder-offer]').hidden = true; }
    crumbs(); more.hidden = true;
    const source = libraries.find(s => s.id === id);
    const shortcut = ['website','aggregate'].includes(source?.protocol);
    $('form.rg-search').hidden = shortcut;
    if (!id) { say(t.noSource); return; }
    if (shortcut) {
      say('');
      const row = document.createElement('li');
      row.append(button(protocolBlurb(source.protocol,locale), async () => {
        if (source.protocol === 'aggregate') return setMode('aggregate');
        try {
          if (!siteState?.accepted && !await askConsent()) return;
          await call('open_website',{libraryId:id});
        } catch (e) { problem(e); }
      }));
      rows.replaceChildren(row);
      return;
    }
    say(t.loading);
    if (health.get(id) !== 'ok') setHealth(id, 'busy');
    try {
      const data = await call('browse',{ libraryId:id, path:folder, query:query.value.trim(), cursor });
      if (ticket !== view || !d.open) return;
      setHealth(id, 'ok');
      cursor = data.cursor; more.hidden = !cursor;
      /* a site file index downloads files and volumes, never a whole folder */
      if (folder !== '/' && !query.value.trim() && libraries.find(s => s.id === id)?.protocol !== 'site-index' && data.items.some(item => item.kind === 'program')) {
        $('[data-folder-offer]').hidden = false;
        $('[data-folder-download]').onclick = event => download(event.currentTarget,folder);
      }
      rows.append(...data.items.map(entryRow));
      say(rows.childElementCount || cursor ? '' : query.value.trim() ? t.noMatch : t.empty);
    } catch (e) {
      if (view !== ticket) return;
      const code = String(e?.message || e).match(/HOSTED_([A-Z]+)/)?.[1];
      if (['NETWORK','AUTH','ADDRESS','CERT','FORMAT','RESPONSE','ORIGIN','REDIRECT','INSECURE','VAULT'].includes(code)) setHealth(id, 'bad');
      const actions = problem(e, () => list());
      if (code === 'INSECURE') await offerConsent(actions,id,() => list());
    }
  }
  async function download(control,path) {
    control.disabled = true;
    try { await call('download',{ libraryId:current,path }); await updateJobs(); }
    catch (e) { problem(e); } finally { control.disabled = false; }
  }
  /* The site list offers the native catalog only where the registered adapter supports it. */
  const siteHint = (e, values) => {
    if (!/HOSTED_(FORMAT|SITEINDEX|WEBSITE)/.test(String(e?.message || e))) return '';
    let host = '';
    try { host = new URL(values.address).hostname.replace(/^www[.]/, ''); } catch { return ''; }
    const site = siteState?.sites.find(s => s.hosts.some(h => host === h || host.endsWith('.' + h)));
    return site ? t.siteHint.replaceAll('{site}', site.hosts[0]).replaceAll('{list}', listLabel(siteState, 'title', locale, t.sites)) : '';
  };
  const siteOf = address => {
    let host = '';
    try { host = new URL(address).hostname.replace(/^www[.]/, ''); } catch { return null; }
    return siteState?.sites.find(s => s.hosts.some(h => host === h || host.endsWith('.' + h))) || null;
  };
  const displaySiteName = site => typeof site?.name === 'string' ? site.name : site?.name?.[locale] || site?.name?.zh || site?.hosts[0];
  /* the mark after a recognised address: the list's own word for its entries when it gives one, in brackets */
  const entryMark = () => { const own = listLabel(siteState, 'entry', locale, ''); return own ? (locale === 'en' ? ' (' + own + ')' : '（' + own + '）') : t.preset; };
  const siteName = (result, values) => { const site = result.protocol === 'site-index' && siteOf(values.address); return site ? site.hosts[0] + entryMark() : ''; };
  /* 2026-12-14 (owner: 这个设计也要好好调整): what happened after a site button is a light notice that fades by itself */
  let statusTimer = 0;
  const siteStatus = text => {
    clearTimeout(statusTimer);
    for (const line of d.querySelectorAll('[data-sites-status]')) { line.textContent = text; line.toggleAttribute('data-show', !!text); }
    if (text) statusTimer = setTimeout(() => { for (const line of d.querySelectorAll('[data-sites-status]')) line.removeAttribute('data-show'); }, 3200);
  };
  /* 2026-12-14 (owner screenshot): an even grid of site cards. Each card: a monogram (no favicon: loading one would contact every
     site before the notice was accepted), the host, one line on what the button does; mirrors sit in the card's own menu, so they
     never push the grid apart */
  const siteHue = id => [...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
  let menus = 0;
  function siteBlock() {
    const box = document.createElement('section'), head = document.createElement('div'), title = document.createElement('span'), note = document.createElement('small');
    box.className = 'rg-sites'; box.dataset.accepted = String(siteState.accepted); head.className = 'rg-sites-head';
    title.className = 'rg-label'; title.textContent = siteState.storefronts ? words[0] : listLabel(siteState, 'title', locale, t.sites);
    note.textContent = listLabel(siteState, 'note', locale, t.sitesOn) + (siteState.accepted ? '' : ' · ' + t.confirmOnce);
    head.append(title, note); box.append(head);
    /* a local list the app left out (site-packs.cjs): which file and why, so its site does not just go missing; and the entries
       of the imported settings it skipped (source-config.cjs configProblems), the rest of which still apply */
    const packProblems = siteState.packProblems || [], configProblems = siteState.configProblems || [];
    if (packProblems.length || configProblems.length || siteState.configUnread) {
      /* a local signed component (site-code.cjs) reports 'SITE_CODE <reason>' */
      const codeWhy = reason => /^(UNSIGNED|UNKNOWN_KEY|REVOKED_KEY|BAD_SIGNATURE)$/.test(reason) ? t.packWhy.code.sign
        : /^(FILE_CHANGED|MISSING_FILE|UNLISTED_FILE|BAD_PATH|OUTSIDE)$/.test(reason) ? t.packWhy.code.changed : reason === 'API_VERSION' ? t.packWhy.code.api : t.packWhy.code.broken;
      const why = ({ error }) => error.startsWith('SITE_CODE ') ? codeWhy(error.slice(10)) : error === 'JSON' || error === 'LIMIT' ? t.packWhy[error] : error === 'FORMAT size' ? t.packWhy.size
        : error.startsWith('FORMAT ') ? t.packWhy.field(error.slice(7)) : t.packWhy.read;
      const sep = locale === 'en' ? '; ' : '；';
      const issue = document.createElement('small');
      issue.className = 'rg-sites-problems'; issue.setAttribute('role', 'status');
      issue.textContent = [
        packProblems.length && t.packsIgnored + packProblems.map(p => (p.file || 'data/site-packs') + (locale === 'en' ? ' (' + why(p) + ')' : '（' + why(p) + '）')).join(sep),
        siteState.configUnread ? t.configUnread : configProblems.length && t.configSkipped + configProblems.join(locale === 'en' ? ', ' : '、')
      ].filter(Boolean).join(locale === 'en' ? '. ' : '。');
      head.append(issue);
    }
    for (const group of ['galgame','otome']) {
      const list = siteState.sites.filter(s => s.group === group);
      if (!list.length) continue;
      const name = document.createElement('h4'), label = document.createElement('span'), count = document.createElement('small'), ul = document.createElement('ul');
      name.className = 'rg-sites-group'; label.textContent = t[group]; count.textContent = String(list.length); name.append(label, count); ul.className = 'rg-site-list';
      for (const s of list) {
        const li = document.createElement('li'), main = document.createElement('button'), line = document.createElement('small');
        li.className = 'rg-site-card'; li.dataset.connect = String(!!s.connect); li.style.setProperty('--site-hue', String(siteHue(s.id)));
        main.type = 'button'; main.className = 'rg-site'; main.dataset.site = s.id; main.dataset.initial = s.hosts[0].replace(/^www[.]/, '').charAt(0).toUpperCase();
        main.textContent = displaySiteName(s);
        line.className = 'rg-site-line'; line.textContent = s.hosts[0];
        li.append(main, line);
        if (s.hosts.length === 1) {
          const remove=button('×', async () => {
            try { await call('hide_site',{site:s.id}); await loadSites(); if (!siteState?.sites.length && mode==='sites') setMode(libraries.length?'browse':'empty'); }
            catch (e) { siteStatus(reason(e)); }
          },'rg-site-more');
          remove.title=words[1]; remove.setAttribute('aria-label',words[1]+' '+displaySiteName(s));
          li.append(remove);
        }
        if (s.hosts.length > 1) {
          const more = document.createElement('button'), menu = document.createElement('div'), id = 'rg-mirrors-' + (++menus);
          more.type = 'button'; more.className = 'rg-site-more'; more.setAttribute('popovertarget', id);
          more.setAttribute('aria-label', t.siteMore + ' · ' + s.hosts[0]); more.title = t.siteMirrors(s.hosts.length - 1);
          more.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><circle cx="5.5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18.5" cy="12" r="1.6"/></svg>';
          menu.id = id; menu.popover = 'auto'; menu.className = 'rg-mirror-menu rg-site-mirrors';
          const caption = document.createElement('small'); caption.textContent = t.mirrors; menu.append(caption);
          for (const host of s.hosts.slice(1)) {
            const b = document.createElement('button'); b.type = 'button'; b.dataset.site = s.id; b.dataset.host = host; b.textContent = host; menu.append(b);
          }
          menu.addEventListener('beforetoggle', event => {
            if (event.newState !== 'open') return;
            const r = more.getBoundingClientRect();
            menu.style.left = Math.max(8, Math.min(r.right - 220, innerWidth - 228)) + 'px'; menu.style.top = Math.min(r.bottom + 8, innerHeight - 160) + 'px';
          });
          menu.addEventListener('click', event => { if (event.target.closest('button[data-host]')) menu.hidePopover?.(); });
          li.append(more, menu);
        }
        ul.append(li);
      }
      box.append(name, ul);
    }
    const status = document.createElement('p'); status.className = 'rg-sites-status'; status.dataset.sitesStatus = ''; status.setAttribute('role', 'status');
    box.append(status);
    box.onclick = event => { const b = event.target.closest('button[data-site]'); if (b) void useSite(b.dataset.site, b.dataset.host, b); };
    return box;
  }
  function renderSites() {
    $('[data-show-sites] span').textContent=siteState?.storefronts ? words[0] : listLabel(siteState, 'title', locale, t.sites);
    for (const slot of d.querySelectorAll('[data-sites-slot]')) slot.replaceChildren(...(siteState?.sites.length ? [siteBlock()] : []));
    $('[data-show-sites]').hidden = !siteState?.sites.length;
  }
  async function askConsent() {
    const accepted = await askSiteConsent({ api, locale });
    if (accepted) { if (siteState) siteState.accepted = true; renderSites(); }
    return accepted;
  }
  async function useSite(id, host, control) {
    const site = siteState?.sites.find(s => s.id === id);
    if (!site) return;
    const address = host || site.hosts[0];
    const supported = Array.isArray(site.nativeHosts) ? site.nativeHosts.includes(address) : site.connect;
    if (!supported && !site.storefront) { siteStatus(t.siteUnavailable); return; }
    if (!siteState.accepted && !(await askConsent())) return;
    control.disabled = true;
    try {
      if (site.storefront) { await call('site_open',{site:id,host:address}); return; }
      const url = 'https://' + address + '/';
      const known = libraries.find(l => l.protocol === 'site-index' && l.name === address);
      const saved = known || await call('save', { protocol:'site-index', address:url, name:address, auth:'none', locale });
      await sources(saved?.id);
    } catch (e) { siteStatus(reason(e)); }
    finally { control.disabled = false; }
  }
  async function loadSites() {
    try { const state = await call('sites'); siteState = Array.isArray(state?.sites) ? state : null; } catch { siteState = null; }
    if (d.open) renderSites();
  }
  /* a combined search result on an entry read by rules: its connection (the one already there, else a new one), at the work */
  async function browseSite(route) {
    const known = libraries.find(l => l.protocol === 'site-index' && route.hosts.includes(l.name));
    const id = known?.id || (await call('save', { protocol:'site-index', address:route.address, name:route.name, auth:'none', locale }))?.id;
    await sources(id, route.path);
  }
  async function connectionChanged(entry, select) {
    if (entry?.protocol === 'aggregate') await loadSites();
    return sources(select);
  }
  async function sources(select, path = '/') {
    ({ libraries } = await call('list'));
    if (!d.open) return;
    if (select && libraries.some(s => s.id === select)) current = select;
    /* falling back to another connection: the old folder belongs to the removed one, start at its root */
    if (!libraries.some(s => s.id === current)) { current = libraries[0]?.id || ''; folder = '/'; }
    if (!libraries.length) { setMode(mode === 'add' && !select ? 'add' : 'empty'); return; }
    if (mode === 'manage' && !select) { setMode('manage'); return; }
    if (mode !== 'add' || select) { setMode('browse'); await go(select ? path : folder); }
    else renderSources();
  }
  $('form.rg-search').onsubmit = e => { e.preventDefault(); void list(); };
  more.onclick = () => list(true);
  const picker=document.createElement('input');
  picker.type='file'; picker.accept='.json'; picker.hidden=true;
  picker.onchange=async () => {
    const file=picker.files[0]; picker.value='';
    if (!file || !window.confirm(words[4])) return;
    try {
      if (file.size>128*1024) throw Error('HOSTED_FORMAT');
      await call('set_sources',{text:await file.text()});
      window.alert(words[3]);
    } catch { window.alert(words[5]); }
  };
  d.append(picker);
  for (const node of [$('[data-start]'),$('[data-manage-add]')]) node.after(button(words[2],()=>picker.click(),'secondary rg-compact'));
  $('[data-start]').onclick = () => setMode('add');
  $('[data-add]').onclick = () => setMode('add');
  for (const kind of d.querySelectorAll('[data-kind-start]')) kind.onclick = () => setMode('add', kind.dataset.kindStart);
  /* 2026-12-14 (owner: 弹窗叠弹窗): 管理连接 is a view of this window, not a second dialog on top of it */
  const manager = connectionList('games', { api, locale, describe:entry => entry.protocol === 'site-index' && siteOf('https://' + entry.name + '/') ? protocolName('games', entry.protocol, locale) + entryMark() : '',
    onRemoved:entry => connectionChanged(entry), onError:e => problem(e, null, $('[data-manage-notice]')) });
  $('[data-manage-list]').append(manager.list);
  $('[data-manage]').onclick = () => setMode('manage');
  $('[data-manage-add]').onclick = () => setMode('add');
  $('[data-manage-done]').onclick = async () => { setMode(libraries.length ? 'browse' : 'empty'); if (libraries.length) await go(folder); };
  $('[data-change]').onclick = async () => {
    try { const paths = await invoke('pick_directories',{ multiple:false }); if (paths?.[0]) { await call('destination',{ directory:paths[0] }); await updateJobs(); } }
    catch (e) { problem(e); }
  };
  $('[data-close]').onclick = () => d.close();
  const refreshJobs = () => updateJobs().catch(e => { if (d.open) say(reason(e)); });
  document.addEventListener('megulit:game-downloads-changed', refreshJobs);
  d.addEventListener('close',() => { document.removeEventListener('megulit:game-downloads-changed', refreshJobs); clearTimeout(timer); ++view; ++poll; aggregate?.close(); d.remove(); },{ once:true });
  $('[data-show-sites]').onclick = () => setMode('sites');
  for (const entry of d.querySelectorAll('[data-show-aggregate]')) entry.onclick = () => {
    if (siteState?.configured === false && !libraries.some(s => s.protocol === 'aggregate')) setMode('add','aggregate');
    else setMode('aggregate');
  };
  /* a combined search result the site file index downloads: its connection may be new, the job shows here and in the download panel */
  async function aggregateStarted() {
    ({ libraries } = await call('list')); renderSources(); await updateJobs();
    const { openDownloads } = await import('./downloads-panel.js');
    await openDownloads({ api, locale, invoke, onOpenGame:onOpenGame && (id => { d.close(); onOpenGame(id); }) });
  }
  document.body.append(d); d.showModal();
  /* 2026-12-12 (user screenshot): every pane used to be visible until the connection list came back, so a slow or failed list
     showed the guide, the add heading and the search box at once and the pane could not scroll */
  setMode('loading');
  const load = async () => {
    setMode('loading');
    try { await sources(); }
    catch (e) {
      if (!d.open) return;
      setMode('failed');
      const box = $('[data-load-problem]'), actions = problem(e, () => load(), box);
      box.firstElementChild?.querySelector('strong')?.prepend(t.loadFailed + ' · ');
      return actions;
    }
  };
  await Promise.all([load(), loadSites(), updateJobs().catch(() => { if (d.open && $('[data-destination]').textContent === t.loading) $('[data-destination]').textContent = t.unset; })]);
  /* the library's main search box: 「在聚合搜索里看全部」 opens straight on the same words */
  if (aggregateQuery && d.open) {
    if (siteState?.configured === false && !libraries.some(s => s.protocol === 'aggregate')) setMode('add','aggregate');
    else { setMode('aggregate'); aggregate.search(aggregateQuery); }
  }
  /* a search result that is a work on a site read by rules: that work's folder */
  if (route && d.open) await browseSite(route);
  return d;
}
/* 2026-12-07 settings: one entry row per kind of connection. 我的书库 sits on 来源与书库, 我的网盘 / NAS (games) on 游戏库 */
const rowHelp = {
  zh:{ books:'连上 OPDS、Komga、LANraragi 等自己的书库，书架里直接浏览和下载', games:'连上网页目录、NAS、网盘、共享文件夹或清单入口，浏览后一键下载进游戏库' },
  en:{ books:'Connect your own OPDS, Komga or LANraragi server and browse it from the bookshelf', games:'Connect web directories, a NAS, drive, shared folder or list entries, then download games into the library' },
  ja:{ books:'OPDS・Komga・LANraragi など自分の書庫をつなぎ、本棚から閲覧・ダウンロード', games:'Web ディレクトリ・NAS・ストレージ・共有フォルダー・リストの入口をつなぎ、ライブラリへダウンロード' }
};
export async function mountRemoteSettings(target, context, only) {
  const { api,locale } = context, t = connectionWords(locale), help = rowHelp[locale] || rowHelp.zh;
  const { navRow } = await import('./settings-compact.js');
  const { groups } = await api('remote_game_library',{ operation:'groups' });
  const shown = groups.filter(group => !only || only.includes(group));
  if (!shown.length) return;
  if (context.heading !== false) { const heading = document.createElement('h3'); heading.className = 'sc-title'; heading.textContent = only?.length === 1 ? t[shown[0]] : remoteSettingsTitle(locale); target.append(heading); }
  for (const group of shown) target.append(navRow({ label:t[group], help:help[group], icon:glyph(shapes[group === 'books' ? 'archive' : 'folder'], 18), onClick:() => openConnections(group,undefined,context) }));
  /* the list entries: once their notice was accepted, the same page can withdraw it */
  if (shown.includes('games')) {
    const words = labels[locale] || labels.zh, state = await api('remote_game_library',{ operation:'sites' }).catch(() => null);
    if (state?.accepted) {
      const row = navRow({ label:listLabel(state, 'title', locale, words.sites), help:words.sitesRowHelp, icon:glyph(shapes.globe, 18), onClick:async () => {
        row.disabled = true;
        try { await api('remote_game_library',{ operation:'sites_consent', accepted:false }); row.querySelector('small').textContent = words.sitesRevoked; row.title = words.sitesRevoked; row.dataset.withdrawn = ''; }
        catch { row.disabled = false; }
      } });
      row.dataset.listConsent = ''; target.append(row);
    }
  }
}
