// SPDX-License-Identifier: GPL-3.0-or-later
/* What a connection is called, what its icon looks like and how a failure reads, shared by every window that shows one.
   Adding, changing and removing them is the 添加资源 window (resources.js). */
const words = {
  zh: {
    website:'这个网址是普通网页，没法直接列出文件', fixWebsite:'如果它在本机清单里，试试「{list}」里的按钮。', siteOnly:'这个站只能在浏览器里打开', fixSiteOnly:'请用「{list}」里的按钮打开它。',
    books:'我的书库', games:'外部网站 / NAS / 网盘', name:'连接名称', close:'关闭', failed:'连接失败，请检查地址或服务是否可用', vault:'无法打开密钥库', insecure:'此公网地址使用未加密的 HTTP，凭据可能被读取', confirm:'允许向此地址发送并继续', index:'网页文件列表', siteIndexName:'网站文件索引',
    network:'连不上服务器', auth_:'账号或密码不对', address_:'地址格式不对', cert:'服务器证书无法验证', format:'这个地址和选的类型对不上', origin:'服务器跳转到了其他站点', response:'服务器返回了错误', refused:'这个站拒绝了这次下载', busy:'这个站暂时繁忙',
    fixNetwork:'检查网址或网络，或者稍后重试。如果是自己的 NAS，确认它开着，并且和这台电脑在同一网络。', fixAuth:'重新输入用户名和密码。AList / OpenList 也可以改用 API 令牌。', fixAddress:'按示例填写完整地址，以 http:// 或 https:// 开头；Windows 共享以 \\\\ 开头。',
    fixCert:'证书是自签名的或已过期。给服务器换上有效证书，或在局域网内改用 http:// 地址。', fixFormat:'到「添加资源」里换一种连接方式再试。游戏入口请用「{list}」里的按钮。', fixOrigin:'填写浏览器里最终打开的那个地址。', fixResponse:'确认地址指向文件目录，并查看服务器日志。', fixRefused:'这不是账号或密码的问题：链接可能已失效，或站点改了下载方式。稍后重试，或到网站上直接下载。', fixBusy:'站点在限制请求次数，过一会儿再试。',
    alist:'你或朋友搭的网盘聚合站，网页左下角一般写着 AList', webdav:'群晖、威联通 NAS，或坚果云这类网盘给的 WebDAV 地址', smb:'局域网里另一台电脑或 NAS 的共享文件夹，地址像 \\\\192.168.1.5\\games', httpIndex:'打开后是一列文件名、能直接点下载的网页',
    opds:'Calibre-Web、Kavita 等书库通用的目录协议', komga:'Komga 漫画与轻小说服务器', lanraragi:'LANraragi 漫画档案服务器' },
  ja: {
    website:'普通のウェブページなので、ファイルを一覧できません', fixWebsite:'ローカルリストにあるサイトなら「{list}」のボタンを試してください。', siteOnly:'このサイトはブラウザーでしか開けません', fixSiteOnly:'「{list}」のボタンから開いてください。',
    books:'自分の書庫', games:'外部サイト / NAS / クラウド', name:'接続名', close:'閉じる', failed:'接続できません。アドレスとサーバーを確認してください', vault:'キーストアを開けません', insecure:'この公開 HTTP アドレスへの通信は暗号化されず、認証情報を読み取られる可能性があります', confirm:'このアドレスへの送信を許可して続行', index:'Web のファイル一覧', siteIndexName:'サイトのファイル索引',
    network:'サーバーに接続できません', auth_:'ユーザー名またはパスワードが違います', address_:'アドレスの形式が正しくありません', cert:'サーバー証明書を検証できません', format:'このアドレスは選んだ種類と合いません', origin:'サーバーが別のサイトへ転送しました', response:'サーバーがエラーを返しました', refused:'サイトに拒否されました', busy:'サイトが混み合っています',
    fixNetwork:'URL やネットワークを確認するか、しばらくしてから再試行してください。自分の NAS なら、電源が入っていてこの PC と同じネットワークにあるか確かめてください。', fixAuth:'ユーザー名とパスワードを入力し直してください。AList / OpenList は API トークンも使えます。', fixAddress:'例のとおり http:// または https:// から入力してください。Windows 共有は \\\\ から始めます。',
    fixCert:'自己署名または期限切れの証明書です。有効な証明書に替えるか、LAN 内では http:// のアドレスを使ってください。', fixFormat:'「リソースを追加」で別の接続方法を試してください。ゲームの入口は「{list}」のボタンを使ってください。', fixOrigin:'ブラウザーで最終的に開くアドレスを入力してください。', fixResponse:'アドレスがファイル一覧を指しているか確認し、サーバーのログを見てください。', fixRefused:'ユーザー名やパスワードの問題ではありません。リンクの期限切れか、サイトのダウンロード方式が変わった可能性があります。しばらくして再試行するか、サイトで直接ダウンロードしてください。', fixBusy:'サイトがリクエスト数を制限しています。しばらくしてから再試行してください。',
    alist:'自分や友だちが立てたクラウドまとめサイト。ページ左下にたいてい AList と書いてあります', webdav:'Synology・QNAP の NAS や、WebDAV アドレスをくれるクラウドストレージ', smb:'同じネットワークの別 PC や NAS の共有フォルダー。アドレスは \\\\192.168.1.5\\games のような形', httpIndex:'開くとファイル名が並んでいて、クリックでそのままダウンロードできるページ',
    opds:'Calibre-Web や Kavita などで使える共通の書庫プロトコル', komga:'Komga 漫画・ライトノベルサーバー', lanraragi:'LANraragi 漫画アーカイブサーバー' },
  en: {
    website:'This link is an ordinary web page and cannot list files', fixWebsite:'If it is in one of your local lists, try its button under {list}.', siteOnly:'This site only opens in the browser', fixSiteOnly:'Open it with its button under {list}.',
    books:'My book servers', games:'Websites / NAS / Cloud drive', name:'Connection name', close:'Close', failed:'Connection failed. Check the address and server availability', vault:'Could not open the key vault', insecure:'This public HTTP address uses an unencrypted connection. Credentials may be intercepted', confirm:'Allow sending to this address and continue', index:'Web file list', siteIndexName:'Site file index',
    network:'Cannot reach the server', auth_:'Wrong username or password', address_:'The address is not valid', cert:'The server certificate cannot be verified', format:'This address does not match the chosen type', origin:'The server redirected to another site', response:'The server returned an error', refused:'The site refused the download', busy:'The site is busy',
    fixNetwork:'Check the link or your network, or try again later. For your own NAS, make sure it is on and on the same network as this PC.', fixAuth:'Enter the username and password again. AList / OpenList also accept an API token.', fixAddress:'Enter the full address as in the example, starting with http:// or https://. A Windows share starts with \\\\.',
    fixCert:'The certificate is self-signed or expired. Install a valid certificate, or use an http:// address on your local network.', fixFormat:'Try another connection type in Add a resource. For a game entry use its button under {list}.', fixOrigin:'Enter the address the browser finally opens.', fixResponse:'Make sure the address points at a file listing, and check the server log.', fixRefused:'This is not a username or password problem: the link may have expired, or the site changed how downloads work. Try again later, or download it on the website.', fixBusy:'The site is limiting requests. Try again in a while.',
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
export const protocols = { books:{ opds:'OPDS', komga:'Komga', lanraragi:'LANraragi' },
  games:{ alist:'AList / OpenList', webdav:'WebDAV', smb:'SMB', 'http-index':'HTTP', website:'Website', aggregate:'Combined search' } };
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
