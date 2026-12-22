// SPDX-License-Identifier: GPL-3.0-or-later
/* One connection form for every remote source (books and games). The type is picked from cards and the authentication from a
   segmented row; both keep a hidden input named protocol / auth, so FormData and form.elements.protocol.value stay as before. */
const words = {
  zh: { pasteLabel:'网址或地址', pastePh:'粘贴网址、网盘分享链接或 NAS 地址', advanced:'高级：手动指定类型', advancedHide:'收起：让 MeguLit 自动识别', detected:'识别为：', preset:'（{list}）',
    helpLink:'不知道填什么？帮助与高级选项', helpBody:['游戏放在自己的 NAS 或另一台电脑上：填 NAS 管理页的网址（比如 http://192.168.1.10:5005），或共享文件夹的地址（比如 \\\\NAS\\Games）。','用本机清单里的入口：不用填，直接点「{list}」里的按钮。','朋友给了一个能看到一列文件的网址：直接粘贴进来。'],
    website:'这个网址是普通网页，没法直接列出文件', fixWebsite:'如果它在本机清单里，试试「{list}」里的按钮。', needLogin:'这个地址需要登录', fixNeedLogin:'请切到「用户名和密码」，填好后再试。', siteOnly:'这个站只能在浏览器里打开', fixSiteOnly:'请用「{list}」里的按钮打开它。',
    useLogin:'切到用户名和密码', showSites:'看{list}', retry:'重试', badAddress:'这个地址打不开', fixBadAddress:'检查网址是不是完整的，比如以 https:// 开头；共享文件夹以 \\\\ 开头。',
    books:'我的书库', games:'外部网站 / NAS / 网盘', kicker:'外部连接', name:'连接名称', namePh:'留空则使用类型名', protocol:'类型', address:'地址', example:'示例', auth:'认证', none:'无需认证', basic:'用户名和密码', key:'API 密钥', username:'用户名', secret:'密码', test:'测试连接', save:'添加连接', add:'添加连接', remove:'移除', close:'关闭', cancel:'取消', connected:'连接成功', failed:'连接失败，请检查地址或服务是否可用', invalid:'请检查地址和认证信息', vault:'无法打开密钥库', insecure:'此公网地址使用未加密的 HTTP，凭据可能被读取', confirm:'允许向此地址发送并继续', working:'正在连接…', index:'网页文件列表', forbidden:'服务器返回了其他站点的地址，请配置同源链接', siteIndexName:'网站文件索引', siteIndex:'这是清单里某个入口的网页，请改用网站文件索引', fixSiteIndex:'在「{list}」里点这个站的按钮，MeguLit 会按网站文件索引连接它。',
    existing:'已添加的连接', removeAsk:name => `移除「${name}」？`, removeNote:'已经下载的游戏不受影响', keep:'保留', addNew:'添加连接', smbNote:'使用这台电脑当前的 Windows 账户访问。共享需要密码时，先在资源管理器里打开一次这个共享并保存凭据。',
    network:'连不上服务器', auth_:'账号或密码不对', address_:'地址格式不对', cert:'服务器证书无法验证', format:'这个地址和选的类型对不上', origin:'服务器跳转到了其他站点', response:'服务器返回了错误', refused:'这个站拒绝了这次下载', busy:'这个站暂时繁忙',
    fixNetwork:'检查网址或网络，或者稍后重试。如果是自己的 NAS，确认它开着，并且和这台电脑在同一网络。', fixAuth:'重新输入用户名和密码。AList / OpenList 也可以改用 API 令牌。', fixAddress:'按示例填写完整地址，以 http:// 或 https:// 开头；Windows 共享以 \\\\ 开头。',
    fixCert:'证书是自签名的或已过期。给服务器换上有效证书，或在局域网内改用 http:// 地址。', fixFormat:'收起「高级」让 MeguLit 自动识别，或换一种类型再试。游戏入口请用「{list}」里的按钮。', fixOrigin:'填写浏览器里最终打开的那个地址。', fixResponse:'确认地址指向文件目录，并查看服务器日志。', fixRefused:'这不是账号或密码的问题：链接可能已失效，或站点改了下载方式。稍后重试，或到网站上直接下载。', fixBusy:'站点在限制请求次数，过一会儿再试。',
    alist:'你或朋友搭的网盘聚合站，网页左下角一般写着 AList', webdav:'群晖、威联通 NAS，或坚果云这类网盘给的 WebDAV 地址', smb:'局域网里另一台电脑或 NAS 的共享文件夹，地址像 \\\\192.168.1.5\\games', httpIndex:'打开后是一列文件名、能直接点下载的网页',
    opds:'Calibre-Web、Kavita 等书库通用的目录协议', komga:'Komga 漫画与轻小说服务器', lanraragi:'LANraragi 漫画档案服务器' },
  ja: { pasteLabel:'URL またはアドレス', pastePh:'URL、クラウドの共有リンク、NAS のアドレスを貼り付け', advanced:'詳細：種類を手動で指定', advancedHide:'閉じる：MeguLit に自動判別させる', detected:'判別結果：', preset:'（{list}）',
    helpLink:'何を入れればいい？ヘルプと詳細設定', helpBody:['ゲームが自分の NAS や別の PC にある：NAS の管理画面の URL（例 http://192.168.1.10:5005）か、共有フォルダーのアドレス（例 \\\\NAS\\Games）を入れます。','ローカルリストの入口：入力は不要です。「{list}」のボタンを押してください。','友だちからファイルの一覧が見える URL をもらった：そのまま貼り付けます。'],
    website:'普通のウェブページなので、ファイルを一覧できません', fixWebsite:'ローカルリストにあるサイトなら「{list}」のボタンを試してください。', needLogin:'このアドレスはログインが必要です', fixNeedLogin:'「ユーザー名とパスワード」に切り替えて入力し、もう一度試してください。', siteOnly:'このサイトはブラウザーでしか開けません', fixSiteOnly:'「{list}」のボタンから開いてください。',
    useLogin:'ユーザー名とパスワードに切り替え', showSites:'{list}を見る', retry:'再試行', badAddress:'このアドレスは開けません', fixBadAddress:'URL が最後まで入っているか確認してください（例 https:// から）。共有フォルダーは \\\\ から始めます。',
    books:'自分の書庫', games:'外部サイト / NAS / クラウド', kicker:'外部接続', name:'接続名', namePh:'空欄なら種類名を使います', protocol:'種類', address:'アドレス', example:'例', auth:'認証', none:'認証なし', basic:'ユーザー名とパスワード', key:'API キー', username:'ユーザー名', secret:'パスワード', test:'接続テスト', save:'接続を追加', add:'接続を追加', remove:'削除', close:'閉じる', cancel:'キャンセル', connected:'接続しました', failed:'接続できません。アドレスとサーバーを確認してください', invalid:'アドレスと認証情報を確認してください', vault:'キーストアを開けません', insecure:'この公開 HTTP アドレスへの通信は暗号化されず、認証情報を読み取られる可能性があります', confirm:'このアドレスへの送信を許可して続行', working:'接続中…', index:'Web のファイル一覧', forbidden:'サーバーが別のサイトを指定しました。同一オリジンのリンクを設定してください', siteIndexName:'サイトのファイル索引', siteIndex:'リストの入口のページです。サイトのファイル索引を使ってください', fixSiteIndex:'「{list}」でこのサイトのボタンを押すと、サイトのファイル索引として接続します。',
    existing:'追加済みの接続', removeAsk:name => `「${name}」を削除しますか？`, removeNote:'ダウンロード済みのゲームはそのまま残ります', keep:'残す', addNew:'接続を追加', smbNote:'この PC の現在の Windows アカウントで接続します。パスワードが必要な共有は、先にエクスプローラーで一度開いて資格情報を保存してください。',
    network:'サーバーに接続できません', auth_:'ユーザー名またはパスワードが違います', address_:'アドレスの形式が正しくありません', cert:'サーバー証明書を検証できません', format:'このアドレスは選んだ種類と合いません', origin:'サーバーが別のサイトへ転送しました', response:'サーバーがエラーを返しました', refused:'サイトに拒否されました', busy:'サイトが混み合っています',
    fixNetwork:'URL やネットワークを確認するか、しばらくしてから再試行してください。自分の NAS なら、電源が入っていてこの PC と同じネットワークにあるか確かめてください。', fixAuth:'ユーザー名とパスワードを入力し直してください。AList / OpenList は API トークンも使えます。', fixAddress:'例のとおり http:// または https:// から入力してください。Windows 共有は \\\\ から始めます。',
    fixCert:'自己署名または期限切れの証明書です。有効な証明書に替えるか、LAN 内では http:// のアドレスを使ってください。', fixFormat:'「詳細」を閉じて MeguLit に自動判別させるか、別の種類で試してください。ゲームの入口は「{list}」のボタンを使ってください。', fixOrigin:'ブラウザーで最終的に開くアドレスを入力してください。', fixResponse:'アドレスがファイル一覧を指しているか確認し、サーバーのログを見てください。', fixRefused:'ユーザー名やパスワードの問題ではありません。リンクの期限切れか、サイトのダウンロード方式が変わった可能性があります。しばらくして再試行するか、サイトで直接ダウンロードしてください。', fixBusy:'サイトがリクエスト数を制限しています。しばらくしてから再試行してください。',
    alist:'自分や友だちが立てたクラウドまとめサイト。ページ左下にたいてい AList と書いてあります', webdav:'Synology・QNAP の NAS や、WebDAV アドレスをくれるクラウドストレージ', smb:'同じネットワークの別 PC や NAS の共有フォルダー。アドレスは \\\\192.168.1.5\\games のような形', httpIndex:'開くとファイル名が並んでいて、クリックでそのままダウンロードできるページ',
    opds:'Calibre-Web や Kavita などで使える共通の書庫プロトコル', komga:'Komga 漫画・ライトノベルサーバー', lanraragi:'LANraragi 漫画アーカイブサーバー' },
  en: { pasteLabel:'Link or address', pastePh:'Paste a link, a cloud share link or a NAS address', advanced:'Advanced: choose the type yourself', advancedHide:'Hide: let MeguLit detect it', detected:'Detected: ', preset:' ({list})',
    helpLink:'Not sure what to enter? Help and advanced options', helpBody:['Games on your own NAS or another PC: enter the address of the NAS web page (e.g. http://192.168.1.10:5005) or of the shared folder (e.g. \\\\NAS\\Games).','Entries from your local lists: nothing to enter, click its button under {list}.','A friend gave you a link that shows a list of files: paste it here.'],
    website:'This link is an ordinary web page and cannot list files', fixWebsite:'If it is in one of your local lists, try its button under {list}.', needLogin:'This address needs a login', fixNeedLogin:'Switch to Username and password, fill them in and try again.', siteOnly:'This site only opens in the browser', fixSiteOnly:'Open it with its button under {list}.',
    useLogin:'Use username and password', showSites:'Show {list}', retry:'Retry', badAddress:'This address does not open', fixBadAddress:'Check that the link is complete, e.g. starts with https://. A shared folder starts with \\\\.',
    books:'My book servers', games:'Websites / NAS / Cloud drive', kicker:'Connections', name:'Connection name', namePh:'Leave empty to use the type name', protocol:'Type', address:'Address', example:'Example', auth:'Authentication', none:'No authentication', basic:'Username and password', key:'API key', username:'Username', secret:'Password', test:'Test connection', save:'Add connection', add:'Add connection', remove:'Remove', close:'Close', cancel:'Cancel', connected:'Connected', failed:'Connection failed. Check the address and server availability', invalid:'Check the address and credentials', vault:'Could not open the key vault', insecure:'This public HTTP address uses an unencrypted connection. Credentials may be intercepted', confirm:'Allow sending to this address and continue', working:'Connecting…', index:'Web file list', forbidden:'The server returned a different origin. Configure a same-origin link', siteIndexName:'Site file index', siteIndex:'This is a page of a list entry. Use a site file index instead', fixSiteIndex:'Click the button of this site under {list}; MeguLit connects to it as a site file index.',
    existing:'Your connections', removeAsk:name => `Remove ${name}?`, removeNote:'Games you already downloaded stay', keep:'Keep', addNew:'Add connection', smbNote:'Uses your current Windows account. If the share needs a password, open it once in File Explorer and save the credentials.',
    network:'Cannot reach the server', auth_:'Wrong username or password', address_:'The address is not valid', cert:'The server certificate cannot be verified', format:'This address does not match the chosen type', origin:'The server redirected to another site', response:'The server returned an error', refused:'The site refused the download', busy:'The site is busy',
    fixNetwork:'Check the link or your network, or try again later. For your own NAS, make sure it is on and on the same network as this PC.', fixAuth:'Enter the username and password again. AList / OpenList also accept an API token.', fixAddress:'Enter the full address as in the example, starting with http:// or https://. A Windows share starts with \\\\.',
    fixCert:'The certificate is self-signed or expired. Install a valid certificate, or use an http:// address on your local network.', fixFormat:'Hide Advanced to let MeguLit detect the type, or try another type. For a game entry use its button under {list}.', fixOrigin:'Enter the address the browser finally opens.', fixResponse:'Make sure the address points at a file listing, and check the server log.', fixRefused:'This is not a username or password problem: the link may have expired, or the site changed how downloads work. Try again later, or download it on the website.', fixBusy:'The site is limiting requests. Try again in a while.',
    alist:'A cloud drive hub you or a friend set up; its page usually says AList in the corner', webdav:'A Synology or QNAP NAS, or a cloud drive that gives you a WebDAV address', smb:'A shared folder on another PC or NAS at home, an address like \\\\192.168.1.5\\games', httpIndex:'A page that shows a list of file names you can click to download',
    opds:'The common catalog protocol of Calibre-Web, Kavita and others', komga:'Komga comic and light novel server', lanraragi:'LANraragi comic archive server' }
};
/* {list}: what the entries of the user's local lists are called, the list's own label when it carries one (remote-games.js listLabel) */
const listNames = { zh:'清单入口', en:'List entries', ja:'リストの入口' };
const fill = (value, list) => typeof value === 'string' ? value.replaceAll('{list}', list) : Array.isArray(value) ? value.map(v => fill(v, list)) : value;
export const connectionWords = (locale, list) => {
  const chosen = words[locale] || words.zh, name = list || listNames[locale] || listNames.zh;
  return Object.fromEntries(Object.entries(chosen).map(([key, value]) => [key, fill(value, name)]));
};
const actions = { books:'novel_hosted_library', games:'remote_game_library' };
export const protocols = { books:{ opds:'OPDS', komga:'Komga', lanraragi:'LANraragi' },
  games:{ alist:'AList / OpenList', webdav:'WebDAV', smb:'SMB', 'http-index':'HTTP', website:'Website', aggregate:'Combined search' } };
const examples = { alist:'http://192.168.1.10:5244', webdav:'http://192.168.1.10:5005', smb:'\\\\NAS\\Games', 'http-index':'https://example.com/games/',
  opds:'https://books.example.com/opds', komga:'https://komga.example.com', lanraragi:'http://192.168.1.10:3000' };
const blurbs = { alist:'alist', webdav:'webdav', smb:'smb', 'http-index':'httpIndex', opds:'opds', komga:'komga', lanraragi:'lanraragi' };
const svg = d => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const shapes = {
  alist:'M7 18.5a4.5 4.5 0 0 1-.7-8.95A6 6 0 0 1 17.8 8.6a4.5 4.5 0 0 1-.3 9.9z',
  webdav:'M6.5 3h11A1.5 1.5 0 0 1 19 4.5v15a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19.5v-15A1.5 1.5 0 0 1 6.5 3zM8.5 7.5h7M8.5 11h7M11 17h2',
  smb:'M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2h8.5A1.5 1.5 0 0 1 21 8.5v6a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 14.5zM12 16v3.5M7 20.5h10',
  'http-index':'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM3.6 9h16.8M3.6 15h16.8M12 3c2.4 2.6 3.4 5.6 3.4 9s-1 6.4-3.4 9c-2.4-2.6-3.4-5.6-3.4-9s1-6.4 3.4-9z',
  opds:'M4 5.5A1.5 1.5 0 0 1 5.5 4H11v16H5.5A1.5 1.5 0 0 1 4 18.5zM13 4h5.5A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5H13z',
  komga:'M6 3.5h9l3 3v14H6zM15 3.5v3h3M9 11h6M9 14.5h6',
  lanraragi:'M4.5 5h15v14h-15zM4.5 15l4-4 4 4 3-3 4 4M15 8.5h.01'
};
export const protocolIcon = protocol => svg(shapes[['site-index','website','aggregate'].includes(protocol) ? 'http-index' : protocol] || shapes.webdav);
const siteLabels = {
  zh:['网站','在内置窗口打开自己填写的网址','聚合搜索','使用自己配置的聚合搜索服务搜索，搜索词会发送给该服务','已有聚合搜索连接，请在管理连接中移除后再更换','保存为网站','可以把这个地址保存为网站'],
  ja:['ウェブサイト','入力したページを内蔵ブラウザーで開く','横断検索','指定した横断検索サービスに検索語を送信します','接続の管理で既存の横断検索を削除してから追加してください','サイトとして保存','サイトとして保存できます'],
  en:['Website','Open a page in the built-in browser','Combined search','Send searches to your own combined search service','Remove your previous search service in Manage connections first','Save as website','You can save this address as a website']
};
const siteText = locale => siteLabels[locale] || siteLabels.zh;
export const protocolName = (group, protocol, locale) => protocol === 'website' ? siteText(locale)[0] : protocol === 'aggregate' ? siteText(locale)[2] : protocol === 'http-index' ? connectionWords(locale).index : protocol === 'site-index' ? connectionWords(locale).siteIndexName : protocols[group]?.[protocol] || protocol;
export const protocolBlurb = (protocol, locale) => protocol === 'website' ? siteText(locale)[1] : protocol === 'aggregate' ? siteText(locale)[3] : connectionWords(locale)[blurbs[protocol]] || '';

const reasons = { NETWORK:['network','fixNetwork'], AUTH:['auth_','fixAuth'], ADDRESS:['address_','fixAddress'], CERT:['cert','fixCert'], FORMAT:['format','fixFormat'],
  SITEINDEX:['siteOnly','fixSiteOnly'], WEBSITE:['website','fixWebsite'], ORIGIN:['origin','fixOrigin'], REDIRECT:['origin','fixOrigin'], RESPONSE:['response','fixResponse'], REFUSED:['refused','fixRefused'], BUSY:['busy','fixBusy'], INSECURE:['insecure',''], VAULT:['vault',''] };
const code = reason => String(reason?.message || reason).match(/HOSTED_([A-Z]+)/)?.[1];
export function connectionError(reason, t) {
  const known = reasons[code(reason)];
  return known ? t[known[0]] : t.failed;
}
export const connectionFix = (reason, t) => t[reasons[code(reason)]?.[1]] || '';
export function httpConsentButton(locale, origin, onApprove, onError) {
  const button = document.createElement('button');
  button.type = 'button'; button.className = 'secondary';
  button.textContent = connectionWords(locale).confirm + ' · ' + origin;
  button.onclick = async () => {
    button.disabled = true;
    try { await onApprove(origin); } catch (e) { onError(e); }
    finally { button.disabled = false; }
  };
  return button;
}
function desktopCall(action, params) {
  const invoke = window.__MEGULIT_TEST_TRANSPORT__ || window.__TAURI_INTERNALS__?.invoke;
  return invoke('service', { request:{ action, ...params } });
}
function choices(name, label, options) {
  const box = document.createElement('div'), field = document.createElement('input'), group = document.createElement('div');
  box.className = 'rc-field'; field.type = 'hidden'; field.name = name;
  group.setAttribute('role', 'radiogroup'); group.setAttribute('aria-label', label);
  const select = value => {
    field.value = value;
    for (const b of group.children) b.setAttribute('aria-checked', String(b.dataset.value === value));
  };
  group.onclick = event => {
    const b = event.target.closest('button[data-value]');
    if (b && field.value !== b.dataset.value) { select(b.dataset.value); field.dispatchEvent(new Event('change')); field.form?.dispatchEvent(new Event('input')); }
  };
  group.onkeydown = event => {
    const items = [...group.children], at = items.findIndex(b => b.dataset.value === field.value);
    const step = { ArrowRight:1, ArrowDown:1, ArrowLeft:-1, ArrowUp:-1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const next = items[(at + step + items.length) % items.length];
    next.focus(); next.click();
  };
  const set = list => {
    group.replaceChildren(...list.map(options));
    select(list.includes(field.value) ? field.value : list[0]);
  };
  return { box, field, group, select, set };
}
/* The form itself, shared by the connection dialog and the storage browser. */
/* explain(error, values) may name a better fix for this address (the storage browser points a list entry's page at its button).
   2026-12-12 (user: 说明要更清楚 好多人都不知道http是啥甚至): for games the form opens on one box to paste a link into and the service
   detects the type (protocol 'auto'); the type cards sit under 高级. describe(result, values) names what was detected, onConsent()
   asks for the local list notice when the service answers HOSTED_CONSENT, onSites() shows the list entry buttons; listName is what
   those entries are called. */
export function connectionForm(group, { api = desktopCall, locale = 'zh', protocol, onSaved, onCancel, cancelLabel, explain, describe, onConsent, onSites, listName } = {}) {
  const t = connectionWords(locale, listName), call = values => api(actions[group], values), auto = group === 'games';
  const form = document.createElement('form');
  form.className = 'rc-form'; form.autocomplete = 'off'; form.dataset.auto = String(auto);
  let advanced = !auto || !!protocol, loginShown = false;
  const types = choices('protocol', t.protocol, value => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'rc-type'; b.dataset.value = value; b.dataset.protocol = value; b.setAttribute('role', 'radio');
    b.innerHTML = `<span class="rc-type-icon">${protocolIcon(value)}</span><span class="rc-type-text"><strong></strong><small></small></span>`;
    b.querySelector('strong').textContent = protocolName(group, value, locale);
    b.querySelector('small').textContent = protocolBlurb(value, locale);
    return b;
  });
  types.group.className = 'rc-types';
  types.box.innerHTML = `<span class="rc-label">${t.protocol}</span>`; types.box.append(types.field, types.group);
  const auths = choices('auth', t.auth, value => {
    const b = document.createElement('button');
    b.type = 'button'; b.dataset.value = value; b.setAttribute('role', 'radio'); b.textContent = t[value];
    return b;
  });
  auths.group.className = 'rc-seg';
  auths.box.dataset.authRow = ''; auths.box.innerHTML = `<span class="rc-label">${t.auth}</span>`; auths.box.append(auths.field, auths.group);
  if (auto) form.insertAdjacentHTML('beforeend', `<button type="button" class="rc-advanced" data-advanced aria-expanded="false"></button>`);
  form.append(types.box);
  /* 2026-12-14 (owner screenshot): help and 高级 are one disclosure under the address; the name field waits for an address */
  form.insertAdjacentHTML('beforeend', `<label class="rc-field"><span data-address-label>${t.address}</span><input class="form-input" required name="address" spellcheck="false">
    <small class="rc-hint"><span data-example-line>${t.example} <code data-example></code></span></small></label>
    ${auto ? `<p class="rc-detected" data-detected hidden></p><button type="button" class="rc-help-link" data-help aria-expanded="false"><span>${t.helpLink}</span><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button>
      <div class="rc-help" data-help-body hidden>${t.helpBody.map(line => `<p>${line}</p>`).join('')}</div>` : ''}
    <p class="rc-note" data-smb-note hidden>${t.smbNote}</p>
    <label class="rc-field" data-name-field>${t.name}<input class="form-input" name="name" maxlength="100" placeholder="${t.namePh}"></label>`);
  /* the paste box comes first; 高级 sits in the help disclosure, its type cards right under it */
  if (auto) { form.querySelector('[data-help-body]').append(form.querySelector('[data-advanced]')); form.querySelector('[data-smb-note]').before(types.box); }
  form.append(auths.box);
  form.insertAdjacentHTML('beforeend', `<div class="rc-pair"><label class="rc-field">${t.username}<input class="form-input" name="username" autocomplete="off"></label>
    <label class="rc-field"><span data-secret-label></span><input class="form-input" name="secret" type="password" autocomplete="new-password"></label></div>
    <div class="rc-result" role="status" aria-live="polite"><strong></strong><span></span><div class="rc-result-actions"></div></div><button type="button" class="secondary" data-consent hidden>${t.confirm}</button>
    <div class="dialog-actions rc-actions"><button type="button" class="secondary rc-quiet" data-cancel>${cancelLabel || t.close}</button>
    <span class="rc-actions-gap"></span><button type="button" class="secondary" data-test>${t.test}</button><button type="submit" class="primary">${t.save}</button></div>`);
  const f = form.elements, result = form.querySelector('.rc-result'), consent = form.querySelector('[data-consent]');
  let pending = '', approved = false, busy = false;
  const nameField = () => { form.querySelector('[data-name-field]').hidden = auto && !advanced && !f.address.value.trim(); };
  const show = (state, title = '', fix = '', buttons = []) => {
    result.dataset.state = state;
    result.querySelector('strong').textContent = title; result.querySelector('span').textContent = fix;
    result.querySelector('.rc-result-actions').replaceChildren(...buttons.map(([label, run]) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'secondary rc-next'; b.textContent = label; b.onclick = run; return b;
    }));
    /* 2026-12-12 G12: the result sits just above the sticky button row; an error is scrolled fully into view, never left under it */
    if (state === 'bad') requestAnimationFrame(() => result.scrollIntoView?.({ block:'nearest', behavior:matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }));
  };
  const detected = text => { const line = form.querySelector('[data-detected]'); if (line) { line.textContent = text ? t.detected + text : ''; line.hidden = !text; } };
  function authFields() {
    const mode = f.auth.value;
    auths.select(mode);
    f.username.closest('label').hidden = mode !== 'basic';
    f.secret.closest('label').hidden = mode === 'none';
    f.username.required = mode === 'basic'; f.secret.required = mode !== 'none';
    form.querySelector('[data-secret-label]').textContent = mode === 'key' ? t.key : t.secret;
    form.querySelector('.rc-pair').hidden = mode === 'none';
  }
  function protocolFields() {
    if (!advanced) f.protocol.value = 'auto';
    else if (!protocols[group][f.protocol.value]) f.protocol.value = Object.keys(protocols[group])[0];
    const p = f.protocol.value;
    if (p === 'auto') for (const b of types.group.children) b.setAttribute('aria-checked','false'); else types.select(p);
    types.box.hidden = !advanced;
    const toggle = form.querySelector('[data-advanced]');
    if (toggle) { toggle.textContent = advanced ? t.advancedHide : t.advanced; toggle.setAttribute('aria-expanded', String(advanced)); }
    const site = p === 'website' || p === 'aggregate';
    auths.set(site || p === 'smb' ? ['none'] : ['auto','webdav','http-index'].includes(p) ? ['none','basic'] : ['none','basic','key']);
    auths.box.hidden = site || p === 'smb' || (p === 'auto' && !loginShown);
    form.querySelector('[data-smb-note]').hidden = p !== 'smb';
    form.querySelector('[data-address-label]').textContent = p === 'auto' ? t.pasteLabel : t.address;
    f.address.placeholder = p === 'auto' ? t.pastePh : examples[p] || 'https://…';
    form.querySelector('[data-example-line]').hidden = site || p === 'auto';
    form.querySelector('[data-test]').hidden = site;
    form.querySelector('[data-example]').textContent = examples[p] || '';
    authFields();
    nameField();
  }
  types.set(Object.keys(protocols[group]));
  if (protocol && protocols[group][protocol]) types.select(protocol);
  form.querySelector('[data-advanced]')?.addEventListener('click', () => { advanced = !advanced; protocolFields(); form.dispatchEvent(new Event('input')); });
  form.querySelector('[data-help]')?.addEventListener('click', event => {
    const body = form.querySelector('[data-help-body]'); body.hidden = !body.hidden; event.currentTarget.setAttribute('aria-expanded', String(!body.hidden));
  });
  protocolFields();
  types.field.addEventListener('change', protocolFields); auths.field.addEventListener('change', authFields);
  form.oninput = () => { pending = ''; approved = false; consent.hidden = true; show(''); detected(''); nameField(); };
  async function submit(operation) {
    if (busy || !form.reportValidity()) return;
    const values = Object.fromEntries(new FormData(form));
    if (['website','aggregate'].includes(values.protocol)) Object.assign(values,{auth:'none',username:'',secret:''});
    busy = true; consent.hidden = true; show('busy', t.working);
    for (const control of form.elements) control.disabled = true;
    try {
      const saved = await call({ ...values, operation, allowHttp:approved, locale });
      if (!form.isConnected) return;
      show('ok', t.connected);
      const kind = saved?.protocol && (describe?.(saved, values) || protocolName(group, saved.protocol, locale));
      if (kind) detected(kind);
      if (operation === 'save') {
        form.reset(); protocolFields(); approved = false; await onSaved?.(saved);
      }
    } catch (e) {
      const why = code(e), retry = [t.retry, () => submit(operation)];
      if (why === 'CONSENT' && onConsent) {
        show('');
        busy = false; for (const control of form.elements) control.disabled = false;
        if (await onConsent()) return await submit(operation);
        return;
      }
      if (why === 'DUPLICATE') { show('bad', siteText(locale)[4]); return; }
      if (why === 'WEBSITE' && auto && !explain?.(e, values) && values.auth === 'none' && !values.secret && !values.username) {
        show('bad', t.website, siteText(locale)[6], [[siteText(locale)[5], () => {
          advanced=true; types.select('website'); protocolFields(); submit('save');
        }]]);
        return;
      }
      const login = why === 'AUTH' && f.auth.value === 'none';
      const buttons = login ? [[t.useLogin, () => { loginShown = true; protocolFields(); auths.select('basic'); f.auth.value = 'basic'; authFields(); f.username.focus(); }]]
        : ['WEBSITE','SITEINDEX'].includes(why) && onSites ? [[t.showSites, onSites]]
        : why === 'NETWORK' ? [retry] : [];
      show('bad', login ? t.needLogin : why === 'ADDRESS' && auto ? t.badAddress : connectionError(e, t),
        explain?.(e, values) || (login ? t.fixNeedLogin : why === 'ADDRESS' && auto ? t.fixBadAddress : connectionFix(e, t)), buttons);
      if (String(e?.message || e).includes('HOSTED_INSECURE')) { pending = operation; consent.hidden = false; }
    } finally { busy = false; for (const control of form.elements) control.disabled = false; }
  }
  consent.onclick = () => { if (pending) { approved = true; void submit(pending); } };
  form.onsubmit = event => { event.preventDefault(); void submit('save'); };
  form.querySelector('[data-test]').onclick = () => submit('test');
  form.querySelector('[data-cancel]').onclick = () => onCancel?.();
  return form;
}
/* 2026-12-14 (owner screenshot): the connections as a compact list. Removing is a quiet icon on the row that asks on the row
   itself (移除 / 保留), never a big button per row. Used by the storage window's 管理连接 view and by the settings dialog. */
const trash = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 7h15M10 11v6M14 11v6M6.5 7l1 12.5h9l1-12.5M9.5 7V4.5h5V7"/></svg>';
export function connectionList(group, { api = desktopCall, locale = 'zh', onRemoved, onError, describe } = {}) {
  const t = connectionWords(locale), call = values => api(actions[group], values), list = document.createElement('ul');
  list.className = 'rc-list';
  function render(libraries) {
    list.replaceChildren(...libraries.map(entry => {
      const row = document.createElement('li'), text = document.createElement('span'), remove = document.createElement('button');
      row.className = 'rc-row'; row.dataset.connection = entry.id;
      text.className = 'rc-row-text';
      text.innerHTML = `<span class="rc-type-icon">${protocolIcon(entry.protocol)}</span><span><strong></strong><small></small></span>`;
      text.querySelector('strong').textContent = entry.name; text.querySelector('small').textContent = describe?.(entry) || protocolName(group, entry.protocol, locale);
      remove.type = 'button'; remove.className = 'rc-row-remove'; remove.innerHTML = trash; remove.dataset.remove = '';
      remove.setAttribute('aria-label', t.remove + ' · ' + entry.name); remove.title = t.remove;
      remove.onclick = () => {
        const ask = document.createElement('span'), yes = document.createElement('button'), no = document.createElement('button');
        ask.className = 'rc-row-ask'; ask.innerHTML = '<span><strong></strong><small></small></span>';
        ask.querySelector('strong').textContent = t.removeAsk(entry.name); ask.querySelector('small').textContent = t.removeNote;
        yes.type = 'button'; yes.className = 'rc-row-confirm'; yes.dataset.confirmRemove = ''; yes.textContent = t.remove;
        no.type = 'button'; no.className = 'rc-row-keep'; no.textContent = t.keep;
        ask.append(yes, no); row.dataset.asking = ''; row.append(ask); yes.focus();
        no.onclick = () => { ask.remove(); delete row.dataset.asking; remove.focus(); };
        yes.onclick = async () => {
          yes.disabled = no.disabled = true;
          try { await call({ operation:'remove', libraryId:entry.id }); await onRemoved?.(entry); }
          catch (e) { yes.disabled = no.disabled = false; onError?.(e); }
        };
      };
      row.append(text, remove);
      return row;
    }));
  }
  return { list, render };
}
export async function openConnections(group, onChange, { api = desktopCall, locale = document.documentElement.lang.split('-')[0] } = {}) {
  const t = connectionWords(locale), call = values => api(actions[group], values);
  const dialog = document.createElement('dialog');
  dialog.className = 'remote-connections-dialog';
  dialog.innerHTML = `<header class="rc-head"><span class="rc-kicker">${t.kicker}</span><h2>${t[group]}</h2></header>
    <div class="rc-body"><section class="rc-existing" hidden><span class="rc-label">${t.existing}</span><div data-connections></div></section></div>`;
  dialog.setAttribute('aria-label', t[group]);
  const form = connectionForm(group, { api, locale, onCancel:() => dialog.close(), onSaved:async () => { await refresh(); await onChange?.(); } });
  dialog.querySelector('.rc-body').append(form);
  const list = dialog.querySelector('[data-connections]'), result = form.querySelector('.rc-result');
  /* .rc-result is hidden until it has a state, so an error shown here must set one too */
  const failed = e => {
    result.dataset.state = 'bad';
    result.querySelector('strong').textContent = connectionError(e, t); result.querySelector('span').textContent = connectionFix(e, t);
  };
  const rows = connectionList(group, { api, locale, onError:failed, onRemoved:async () => { await refresh(); await onChange?.(); } });
  list.append(rows.list);
  async function refresh() {
    const { libraries } = await call({ operation:'list' });
    if (!dialog.open) return;
    dialog.querySelector('.rc-existing').hidden = !libraries.length;
    rows.render(libraries);
  }
  dialog.addEventListener('close', () => dialog.remove(), { once:true });
  document.body.append(dialog); dialog.showModal();
  await refresh().catch(failed);
  return dialog;
}
