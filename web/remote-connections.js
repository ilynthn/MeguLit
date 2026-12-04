// SPDX-License-Identifier: GPL-3.0-or-later
const words = {
  zh: { books:'我的书库', games:'我的网盘 / NAS', name:'连接名称', protocol:'协议', address:'地址', auth:'认证', none:'无需认证', basic:'用户名和密码', key:'API 密钥', username:'用户名', secret:'密码', test:'测试连接', save:'添加连接', remove:'移除', close:'关闭', connected:'连接成功', failed:'连接失败，请检查地址或服务是否可用', invalid:'请检查地址和认证信息', vault:'无法打开密钥库', insecure:'此公网地址使用未加密的 HTTP，凭据可能被读取', confirm:'允许向此地址发送并继续', working:'正在连接…', index:'HTTP 目录列表', forbidden:'服务器返回了其他站点的地址，请配置同源链接' },
  ja: { books:'自分の書庫', games:'自分のストレージ / NAS', name:'接続名', protocol:'プロトコル', address:'アドレス', auth:'認証', none:'認証なし', basic:'ユーザー名とパスワード', key:'API キー', username:'ユーザー名', secret:'パスワード', test:'接続テスト', save:'接続を追加', remove:'削除', close:'閉じる', connected:'接続しました', failed:'接続できません。アドレスとサーバーを確認してください', invalid:'アドレスと認証情報を確認してください', vault:'キーストアを開けません', insecure:'この公開 HTTP アドレスへの通信は暗号化されず、認証情報を読み取られる可能性があります', confirm:'このアドレスへの送信を許可して続行', working:'接続中…', index:'HTTP ディレクトリ一覧', forbidden:'サーバーが別のサイトを指定しました。同一オリジンのリンクを設定してください' },
  en: { books:'My book servers', games:'My storage / NAS', name:'Connection name', protocol:'Protocol', address:'Address', auth:'Authentication', none:'No authentication', basic:'Username and password', key:'API key', username:'Username', secret:'Password', test:'Test connection', save:'Add connection', remove:'Remove', close:'Close', connected:'Connected', failed:'Connection failed. Check the address and server availability', invalid:'Check the address and credentials', vault:'Could not open the key vault', insecure:'This public HTTP address uses an unencrypted connection. Credentials may be intercepted', confirm:'Allow sending to this address and continue', working:'Connecting…', index:'HTTP directory listing', forbidden:'The server returned a different origin. Configure a same-origin link' }
};
export const connectionWords = locale => words[locale] || words.zh;
const actions = { books:'novel_hosted_library', games:'remote_game_library' };
const protocols = { books:{ opds:'OPDS', komga:'Komga', lanraragi:'LANraragi' },
  games:{ alist:'AList / OpenList', webdav:'WebDAV', smb:'SMB', 'http-index':'HTTP' } };

export function connectionError(reason, t) {
  const code = String(reason?.message || reason).match(/HOSTED_([A-Z]+)/)?.[1];
  return ({ INSECURE:t.insecure, AUTH:t.invalid, ADDRESS:t.invalid, VAULT:t.vault, ORIGIN:t.forbidden })[code] || t.failed;
}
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
export async function openConnections(group, onChange, { api = desktopCall, locale = document.documentElement.lang.split('-')[0] } = {}) {
  const t = connectionWords(locale), call = values => api(actions[group], values);
  const dialog = document.createElement('dialog');
  dialog.className = 'remote-connections-dialog';
  dialog.innerHTML = `<h2>${t[group]}</h2><div data-connections></div><form autocomplete="off">
    <label>${t.protocol}<select name="protocol"></select></label>
    <label>${t.name}<input name="name" maxlength="100"></label>
    <label>${t.address}<input required name="address" spellcheck="false"></label>
    <label>${t.auth}<select name="auth"></select></label>
    <label>${t.username}<input name="username" autocomplete="off"></label>
    <label><span data-secret-label></span><input name="secret" type="password" autocomplete="new-password"></label>
    <p role="status"></p><button type="button" class="secondary" data-consent hidden>${t.confirm}</button>
    <div class="dialog-actions"><button type="button" class="secondary" data-close>${t.close}</button>
    <button type="button" class="secondary" data-test>${t.test}</button><button type="submit" class="primary">${t.save}</button></div></form>`;
  dialog.setAttribute('aria-label', t[group]);
  const form = dialog.querySelector('form'), f = form.elements, status = form.querySelector('[role=status]');
  const consent = form.querySelector('[data-consent]');
  let pending = '', approved = false, busy = false;
  const list = dialog.querySelector('[data-connections]');
  async function refresh() {
    const { libraries } = await call({ operation:'list' });
    if (!dialog.open) return;
    list.replaceChildren();
    for (const entry of libraries) {
      const row = document.createElement('p'), remove = document.createElement('button');
      remove.type = 'button'; remove.className = 'secondary'; remove.textContent = t.remove;
      remove.onclick = async () => {
        remove.disabled = true;
        try { await call({ operation:'remove', libraryId:entry.id }); await refresh(); await onChange?.(); }
        catch (e) { status.textContent = connectionError(e, t); remove.disabled = false; }
      };
      row.append(document.createTextNode(entry.name + ' · ' + protocols[group][entry.protocol] + ' '), remove);
      list.append(row);
    }
  }
  function authFields() {
    const mode = f.auth.value;
    f.username.closest('label').hidden = mode !== 'basic';
    f.secret.closest('label').hidden = mode === 'none';
    f.username.required = mode === 'basic'; f.secret.required = mode !== 'none';
    form.querySelector('[data-secret-label]').textContent = mode === 'key' ? t.key : t.secret;
  }
  function protocolFields() {
    const p = f.protocol.value;
    const modes = p === 'smb' ? ['none'] : ['webdav','http-index'].includes(p) ? ['none','basic'] : ['none','basic','key'];
    f.auth.replaceChildren(...modes.map(k => new Option(t[k], k)));
    f.auth.closest('label').hidden = p === 'smb';
    f.address.placeholder = p === 'smb' ? '\\\\server\\share' : 'https://…';
    authFields();
  }
  for (const [value, label] of Object.entries(protocols[group])) f.protocol.add(new Option(value === 'http-index' ? t.index : label, value));
  protocolFields();
  f.protocol.onchange = protocolFields; f.auth.onchange = authFields;
  form.oninput = () => { pending = ''; approved = false; consent.hidden = true; status.textContent = ''; };
  async function submit(operation) {
    if (busy || !form.reportValidity()) return;
    const values = Object.fromEntries(new FormData(form));
    busy = true; consent.hidden = true; status.textContent = t.working;
    for (const control of form.elements) control.disabled = true;
    try {
      await call({ ...values, operation, allowHttp:approved });
      if (!dialog.open) return;
      status.textContent = t.connected;
      if (operation === 'save') {
        form.reset(); protocolFields(); approved = false; await refresh(); await onChange?.();
      }
    } catch (e) {
      status.textContent = connectionError(e, t);
      if (String(e?.message || e).includes('HOSTED_INSECURE')) { pending = operation; consent.hidden = false; }
    } finally { busy = false; for (const control of form.elements) control.disabled = false; }
  }
  consent.onclick = () => { if (pending) { approved = true; void submit(pending); } };
  form.onsubmit = event => { event.preventDefault(); void submit('save'); };
  form.querySelector('[data-test]').onclick = () => submit('test');
  form.querySelector('[data-close]').onclick = () => dialog.close();
  dialog.addEventListener('close', () => dialog.remove(), { once:true });
  document.body.append(dialog); dialog.showModal();
  await refresh().catch(e => { status.textContent = connectionError(e, t); });
  return dialog;
}

