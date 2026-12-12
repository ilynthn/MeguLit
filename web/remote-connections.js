// SPDX-License-Identifier: GPL-3.0-or-later
/* One connection form for every remote source (books and games). The type is picked from cards and the authentication from a
   segmented row; both keep a hidden input named protocol / auth, so FormData and form.elements.protocol.value stay as before. */
const words = {
  zh: { books:'我的书库', games:'外部网站 / NAS / 网盘', kicker:'外部连接', name:'连接名称', namePh:'留空则使用类型名', protocol:'类型', address:'地址', example:'示例', auth:'认证', none:'无需认证', basic:'用户名和密码', key:'API 密钥', username:'用户名', secret:'密码', test:'测试连接', save:'添加连接', add:'添加连接', remove:'移除', close:'关闭', cancel:'取消', connected:'连接成功', failed:'连接失败，请检查地址或服务是否可用', invalid:'请检查地址和认证信息', vault:'无法打开密钥库', insecure:'此公网地址使用未加密的 HTTP，凭据可能被读取', confirm:'允许向此地址发送并继续', working:'正在连接…', index:'HTTP 目录列表', forbidden:'服务器返回了其他站点的地址，请配置同源链接', siteIndexName:'网站文件索引', siteIndex:'这是下载站的网页，请改用网站文件索引', fixSiteIndex:'在「常用下载站」里点这个站的按钮，MeguLit 会按网站文件索引连接它。',
    existing:'已添加的连接', smbNote:'使用这台电脑当前的 Windows 账户访问。共享需要密码时，先在资源管理器里打开一次这个共享并保存凭据。',
    network:'连不上服务器', auth_:'账号或密码不对', address_:'地址格式不对', cert:'服务器证书无法验证', format:'服务器和所选类型不符', origin:'服务器跳转到了其他站点', response:'服务器返回了错误',
    fixNetwork:'检查地址和端口；确认 NAS 或服务器已开机，并且和这台电脑在同一网络。', fixAuth:'重新输入用户名和密码。AList / OpenList 也可以改用 API 令牌。', fixAddress:'按示例填写完整地址，以 http:// 或 https:// 开头；Windows 共享以 \\\\ 开头。',
    fixCert:'证书是自签名的或已过期。给服务器换上有效证书，或在局域网内改用 http:// 地址。', fixFormat:'确认类型选对了：AList / OpenList 填首页地址，WebDAV 地址通常以 /dav 结尾，HTTP 目录列表要填 nginx / Caddy 这类服务器自动生成的文件目录页。游戏下载站的网页不是文件目录，请改用游戏库「外部网站 / NAS / 网盘」里「常用下载站」的对应按钮。', fixOrigin:'填写浏览器里最终打开的那个地址。', fixResponse:'确认地址指向文件目录，并查看服务器日志。',
    alist:'自建网盘程序，可挂载各家云盘，支持搜索', webdav:'群晖、威联通、Nextcloud 等 NAS 自带的文件服务', smb:'Windows 共享文件夹或 NAS 的 SMB 共享', httpIndex:'nginx、Caddy 等服务器的文件目录页面',
    opds:'Calibre-Web、Kavita 等书库通用的目录协议', komga:'Komga 漫画与轻小说服务器', lanraragi:'LANraragi 漫画档案服务器' },
  ja: { books:'自分の書庫', games:'外部サイト / NAS / クラウド', kicker:'外部接続', name:'接続名', namePh:'空欄なら種類名を使います', protocol:'種類', address:'アドレス', example:'例', auth:'認証', none:'認証なし', basic:'ユーザー名とパスワード', key:'API キー', username:'ユーザー名', secret:'パスワード', test:'接続テスト', save:'接続を追加', add:'接続を追加', remove:'削除', close:'閉じる', cancel:'キャンセル', connected:'接続しました', failed:'接続できません。アドレスとサーバーを確認してください', invalid:'アドレスと認証情報を確認してください', vault:'キーストアを開けません', insecure:'この公開 HTTP アドレスへの通信は暗号化されず、認証情報を読み取られる可能性があります', confirm:'このアドレスへの送信を許可して続行', working:'接続中…', index:'HTTP ディレクトリ一覧', forbidden:'サーバーが別のサイトを指定しました。同一オリジンのリンクを設定してください', siteIndexName:'サイトのファイル索引', siteIndex:'ダウンロードサイトのページです。サイトのファイル索引を使ってください', fixSiteIndex:'「よく使うダウンロードサイト」でこのサイトのボタンを押すと、サイトのファイル索引として接続します。',
    existing:'追加済みの接続', smbNote:'この PC の現在の Windows アカウントで接続します。パスワードが必要な共有は、先にエクスプローラーで一度開いて資格情報を保存してください。',
    network:'サーバーに接続できません', auth_:'ユーザー名またはパスワードが違います', address_:'アドレスの形式が正しくありません', cert:'サーバー証明書を検証できません', format:'サーバーが選んだ種類と一致しません', origin:'サーバーが別のサイトへ転送しました', response:'サーバーがエラーを返しました',
    fixNetwork:'アドレスとポートを確認し、NAS やサーバーが起動していて、この PC と同じネットワークにあるか確かめてください。', fixAuth:'ユーザー名とパスワードを入力し直してください。AList / OpenList は API トークンも使えます。', fixAddress:'例のとおり http:// または https:// から入力してください。Windows 共有は \\\\ から始めます。',
    fixCert:'自己署名または期限切れの証明書です。有効な証明書に替えるか、LAN 内では http:// のアドレスを使ってください。', fixFormat:'種類を確認してください。AList / OpenList はトップページ、WebDAV は多くの場合 /dav で終わるアドレスです。HTTP ディレクトリ一覧は nginx / Caddy などが自動生成するファイル一覧ページを入力してください。ゲームのダウンロードサイトのページはファイル一覧ではないので、ライブラリの「外部サイト / NAS / クラウド」にある「よく使うダウンロードサイト」のボタンを使ってください。', fixOrigin:'ブラウザーで最終的に開くアドレスを入力してください。', fixResponse:'アドレスがファイル一覧を指しているか確認し、サーバーのログを見てください。',
    alist:'各種クラウドをまとめられる自前ストレージ。検索に対応', webdav:'Synology、QNAP、Nextcloud などの NAS 標準のファイル共有', smb:'Windows の共有フォルダーや NAS の SMB 共有', httpIndex:'nginx や Caddy などのファイル一覧ページ',
    opds:'Calibre-Web や Kavita などで使える共通の書庫プロトコル', komga:'Komga 漫画・ライトノベルサーバー', lanraragi:'LANraragi 漫画アーカイブサーバー' },
  en: { books:'My book servers', games:'Websites / NAS / Cloud drive', kicker:'Connections', name:'Connection name', namePh:'Leave empty to use the type name', protocol:'Type', address:'Address', example:'Example', auth:'Authentication', none:'No authentication', basic:'Username and password', key:'API key', username:'Username', secret:'Password', test:'Test connection', save:'Add connection', add:'Add connection', remove:'Remove', close:'Close', cancel:'Cancel', connected:'Connected', failed:'Connection failed. Check the address and server availability', invalid:'Check the address and credentials', vault:'Could not open the key vault', insecure:'This public HTTP address uses an unencrypted connection. Credentials may be intercepted', confirm:'Allow sending to this address and continue', working:'Connecting…', index:'HTTP directory listing', forbidden:'The server returned a different origin. Configure a same-origin link', siteIndexName:'Site file index', siteIndex:'This is a download site page. Use a site file index instead', fixSiteIndex:'Click the button of this site under Download sites; MeguLit connects to it as a site file index.',
    existing:'Your connections', smbNote:'Uses your current Windows account. If the share needs a password, open it once in File Explorer and save the credentials.',
    network:'Cannot reach the server', auth_:'Wrong username or password', address_:'The address is not valid', cert:'The server certificate cannot be verified', format:'The server does not match the chosen type', origin:'The server redirected to another site', response:'The server returned an error',
    fixNetwork:'Check the address and port, and make sure the NAS or server is on and on the same network as this PC.', fixAuth:'Enter the username and password again. AList / OpenList also accept an API token.', fixAddress:'Enter the full address as in the example, starting with http:// or https://. A Windows share starts with \\\\.',
    fixCert:'The certificate is self-signed or expired. Install a valid certificate, or use an http:// address on your local network.', fixFormat:'Check the type: AList / OpenList takes its home page, and a WebDAV address usually ends in /dav. An HTTP listing needs the file index page a server like nginx or Caddy generates. Pages of a game download site are not a file listing: use the site button under Download sites in the Websites / NAS / Cloud drive window of the library.', fixOrigin:'Enter the address the browser finally opens.', fixResponse:'Make sure the address points at a file listing, and check the server log.',
    alist:'Self-hosted drive that can mount cloud storage, with search', webdav:'The file service built into Synology, QNAP, Nextcloud and other NAS', smb:'A Windows shared folder or the SMB share of a NAS', httpIndex:'A file listing page from nginx, Caddy and similar servers',
    opds:'The common catalog protocol of Calibre-Web, Kavita and others', komga:'Komga comic and light novel server', lanraragi:'LANraragi comic archive server' }
};
export const connectionWords = locale => words[locale] || words.zh;
const actions = { books:'novel_hosted_library', games:'remote_game_library' };
export const protocols = { books:{ opds:'OPDS', komga:'Komga', lanraragi:'LANraragi' },
  games:{ alist:'AList / OpenList', webdav:'WebDAV', smb:'SMB', 'http-index':'HTTP' } };
const examples = { alist:'http://192.168.1.10:5244', webdav:'https://nas.local:5006/dav', smb:'\\\\NAS\\Games', 'http-index':'https://files.example.com/games/',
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
export const protocolIcon = protocol => svg(shapes[protocol === 'site-index' ? 'http-index' : protocol] || shapes.webdav);
export const protocolName = (group, protocol, locale) => protocol === 'http-index' ? connectionWords(locale).index : protocol === 'site-index' ? connectionWords(locale).siteIndexName : protocols[group]?.[protocol] || protocol;
export const protocolBlurb = (protocol, locale) => connectionWords(locale)[blurbs[protocol]] || '';

const reasons = { NETWORK:['network','fixNetwork'], AUTH:['auth_','fixAuth'], ADDRESS:['address_','fixAddress'], CERT:['cert','fixCert'], FORMAT:['format','fixFormat'],
  SITEINDEX:['siteIndex','fixSiteIndex'], ORIGIN:['origin','fixOrigin'], REDIRECT:['origin','fixOrigin'], RESPONSE:['response','fixResponse'], INSECURE:['insecure',''], VAULT:['vault',''] };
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
/* explain(error, values) may name a better fix for this address (the storage browser points a download site's page at its button) */
export function connectionForm(group, { api = desktopCall, locale = 'zh', protocol, onSaved, onCancel, cancelLabel, explain } = {}) {
  const t = connectionWords(locale), call = values => api(actions[group], values);
  const form = document.createElement('form');
  form.className = 'rc-form'; form.autocomplete = 'off';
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
  form.append(types.box);
  form.insertAdjacentHTML('beforeend', `<label class="rc-field">${t.address}<input class="form-input" required name="address" spellcheck="false">
    <small class="rc-hint">${t.example} <code data-example></code></small></label>
    <p class="rc-note" data-smb-note hidden>${t.smbNote}</p>
    <label class="rc-field">${t.name}<input class="form-input" name="name" maxlength="100" placeholder="${t.namePh}"></label>`);
  form.append(auths.box);
  form.insertAdjacentHTML('beforeend', `<div class="rc-pair"><label class="rc-field">${t.username}<input class="form-input" name="username" autocomplete="off"></label>
    <label class="rc-field"><span data-secret-label></span><input class="form-input" name="secret" type="password" autocomplete="new-password"></label></div>
    <div class="rc-result" role="status" aria-live="polite"><strong></strong><span></span></div><button type="button" class="secondary" data-consent hidden>${t.confirm}</button>
    <div class="dialog-actions rc-actions"><button type="button" class="secondary" data-cancel>${cancelLabel || t.close}</button>
    <button type="button" class="secondary" data-test>${t.test}</button><button type="submit" class="primary">${t.save}</button></div>`);
  const f = form.elements, result = form.querySelector('.rc-result'), consent = form.querySelector('[data-consent]');
  let pending = '', approved = false, busy = false;
  const show = (state, title = '', fix = '') => {
    result.dataset.state = state;
    result.querySelector('strong').textContent = title; result.querySelector('span').textContent = fix;
  };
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
    if (!protocols[group][f.protocol.value]) f.protocol.value = Object.keys(protocols[group])[0];
    const p = f.protocol.value;
    types.select(p);
    auths.set(p === 'smb' ? ['none'] : ['webdav','http-index'].includes(p) ? ['none','basic'] : ['none','basic','key']);
    auths.box.hidden = p === 'smb';
    form.querySelector('[data-smb-note]').hidden = p !== 'smb';
    f.address.placeholder = examples[p] || 'https://…';
    form.querySelector('[data-example]').textContent = examples[p] || '';
    authFields();
  }
  types.set(Object.keys(protocols[group]));
  if (protocol && protocols[group][protocol]) types.select(protocol);
  protocolFields();
  types.field.addEventListener('change', protocolFields); auths.field.addEventListener('change', authFields);
  form.oninput = () => { pending = ''; approved = false; consent.hidden = true; show(''); };
  async function submit(operation) {
    if (busy || !form.reportValidity()) return;
    const values = Object.fromEntries(new FormData(form));
    busy = true; consent.hidden = true; show('busy', t.working);
    for (const control of form.elements) control.disabled = true;
    try {
      const saved = await call({ ...values, operation, allowHttp:approved });
      if (!form.isConnected) return;
      show('ok', t.connected);
      if (operation === 'save') {
        form.reset(); protocolFields(); approved = false; await onSaved?.(saved);
      }
    } catch (e) {
      show('bad', connectionError(e, t), explain?.(e, values) || connectionFix(e, t));
      if (String(e?.message || e).includes('HOSTED_INSECURE')) { pending = operation; consent.hidden = false; }
    } finally { busy = false; for (const control of form.elements) control.disabled = false; }
  }
  consent.onclick = () => { if (pending) { approved = true; void submit(pending); } };
  form.onsubmit = event => { event.preventDefault(); void submit('save'); };
  form.querySelector('[data-test]').onclick = () => submit('test');
  form.querySelector('[data-cancel]').onclick = () => onCancel?.();
  return form;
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
  async function refresh() {
    const { libraries } = await call({ operation:'list' });
    if (!dialog.open) return;
    list.replaceChildren();
    dialog.querySelector('.rc-existing').hidden = !libraries.length;
    for (const entry of libraries) {
      const row = document.createElement('p'), remove = document.createElement('button'), text = document.createElement('span');
      row.className = 'rc-row';
      remove.type = 'button'; remove.className = 'secondary'; remove.textContent = t.remove;
      remove.onclick = async () => {
        remove.disabled = true;
        try { await call({ operation:'remove', libraryId:entry.id }); await refresh(); await onChange?.(); }
        catch (e) { failed(e); remove.disabled = false; }
      };
      text.innerHTML = `<span class="rc-type-icon">${protocolIcon(entry.protocol)}</span><span><strong></strong><small></small></span>`;
      text.querySelector('strong').textContent = entry.name; text.querySelector('small').textContent = protocolName(group, entry.protocol, locale);
      row.append(text, remove);
      list.append(row);
    }
  }
  dialog.addEventListener('close', () => dialog.remove(), { once:true });
  document.body.append(dialog); dialog.showModal();
  await refresh().catch(failed);
  return dialog;
}
