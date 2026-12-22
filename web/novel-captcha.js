// SPDX-License-Identifier: GPL-3.0-or-later
/* 网文配对来源的验证码后备：对方回了验证页（WEBNOVEL_CHALLENGE）时，桌面端在隐藏 WebView 里打开那一页
   （desktop/src/source_verify.rs），这里只弹一个毛玻璃小窗：验证码图片 + 输入框 + 换一张 + 确定。
   验证码由用户本人看图填写，MeguLit 只替他提交，不做识别。通过后把会话交给本地服务（novel_web_config session），
   调用方接着原来的配对或下载。外框和按钮同「导入书架」弹窗（web/novel-import-dialog.js）。 */
import { importDialog } from './novel-import-dialog.js';

export const isChallenge = result => result?.error === 'WEBNOVEL_CHALLENGE' && /^https:\/\/[\w.-]+\//.test(result.url || '');

/* 后台是走代理碰到验证页的，隐藏窗口也走同一个代理（代理地址读书架设置，和设置页同一个接口） */
async function proxyFor(api, failure) {
  if (!(failure.attempts || []).some(attempt => attempt.route === 'proxy' && attempt.reason === 'challenge')) return '';
  return (await api('novel_source_config', { operation: 'get' })).proxy || '';
}

const CODE = /^[A-Za-z0-9]{1,8}$/;

/* failure：本地服务给的 WEBNOVEL_CHALLENGE（带验证页地址和每条线路的结果）。
   返回 true：验证过了，可以重试；false：用户取消或站点要的不是图片验证码 */
/* 配对来源的 id（由本机签名组件定，服务端 novel_web_config 的中文那一项）；没有配对来源时为空 */
export async function pairedSource(api) {
  const config = await api('novel_web_config', { operation: 'get' }).catch(() => null);
  return config?.sources?.find(source => source.lang === 'zh')?.id || '';
}

export async function solveChallenge({ api, invoke, esc, w, failure }) {
  const t = w.captcha;
  const dialog = importDialog({ esc, kicker: t.kicker, title: t.title });
  const verify = (operation, extra) => invoke('source_verify', { operation, ...extra });
  let settled;
  const done = new Promise(resolve => { settled = resolve; });
  dialog.closed.then(() => { settled(false); void verify('close').catch(() => {}); });
  /* 最近一张验证码图片：输入格式不对时只提示，图片留着 */
  let image = '';

  function show(state) {
    if (state.state === 'passed') {
      dialog.busy(t.saving);
      pairedSource(api).then(source => api('novel_web_config', { operation: 'session', source, cookie: state.cookie || '' }))
        .then(() => { settled(true); dialog.close(); }, error => fail(error));
      return;
    }
    if (state.state !== 'captcha' && state.state !== 'captcha-invalid') { fail(null, t.blocked); return; }
    image = state.image || image;
    const note = state.state === 'captcha-invalid' ? t.invalid : state.message || (state.retry ? t.wrong : '');
    const body = dialog.body(`<p class="rc-hint">${esc(t.hint)}</p>
      <form class="nv-captcha" data-captcha-form>
        ${image ? `<img class="nv-captcha-image" src="${esc(image)}" alt="${esc(t.image)}" data-captcha-image>` : ''}
        <input class="nv-captcha-input" name="code" maxlength="8" autocomplete="off" autocapitalize="off" spellcheck="false" inputmode="latin" aria-label="${esc(t.input)}" placeholder="${esc(t.input)}" required>
        <button type="button" class="nw-link" data-captcha-refresh>${esc(t.refresh)}</button>
      </form>
      ${note ? `<p class="rc-result" data-state="bad">${esc(note)}</p>` : ''}`);
    const form = body.querySelector('[data-captcha-form]');
    const submit = async () => {
      const code = form.elements.code.value.trim();
      if (!code) { form.elements.code.focus(); return; }
      if (!CODE.test(code)) { show({ state: 'captcha-invalid' }); return; }
      dialog.busy(t.checking);
      next(verify('submit', { code }), true);
    };
    form.onsubmit = event => { event.preventDefault(); void submit(); };
    body.querySelector('[data-captcha-refresh]').onclick = () => { dialog.busy(t.loading); next(verify('refresh'), false); };
    dialog.actions([{ label: t.cancel, dismiss: true }, { id: 'confirm', label: t.confirm, primary: true, run: submit }]);
    form.elements.code.focus();
  }

  function fail(error, message) {
    dialog.body(`<p class="rc-result" data-state="bad">${esc(message || t.failed + String(error?.message || error || ''))}</p>`);
    dialog.actions([{ label: t.close, dismiss: true }]);
  }

  function next(request, submitted) {
    request.then(state => { if (dialog.open) show({ ...state, retry: submitted && state.state === 'captcha' }); },
      error => { if (dialog.open) fail(error); });
  }

  dialog.actions([{ label: t.cancel, dismiss: true }]);
  dialog.busy(t.loading);
  next(proxyFor(api, failure).then(proxy => verify('open', { url: failure.url, proxy })), false);
  return done;
}
