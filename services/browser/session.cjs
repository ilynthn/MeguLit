// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* MeguLit 的内置浏览器会话：用户电脑上的 Edge / Chrome，带 MeguLit 自己的配置目录，经调试管道（CDP）驱动。书架的网站来源
   （services/novel/source/website-catalog.cjs）和游戏库的清单入口（services/browser/site-browser.cjs）都只经这里启动和
   操作它，不各自实现。默认在后台无窗口运行；visible 时是一个窗口，app 时窗口没有地址栏和标签栏，看起来是 MeguLit 的验证弹窗。
   错误码是 NOVEL_WEBSITE_BROWSER_*，书架界面按它们说明原因。 */

const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

/* Cloudflare's checks run in their own frames, which a per-page override does not reach: a hidden session that says
   HeadlessChrome anywhere is stopped (seen 2026-12-14). The browser's real User-Agent, read once per program, goes on its
   command line instead. */
const agents = new Map();
async function headlessAgent(binary, args) {
  if (!agents.has(binary)) {
    const probe = await startBrowser(binary, args, { visible: false, agent: 'probe' });
    try { agents.set(binary, probe.userAgent.replace('HeadlessChrome/', 'Chrome/')); } finally { await probe.close(); }
  }
  return agents.get(binary);
}

/* a fresh profile ignores --app=about:blank and opens an ordinary window on its new-tab page, address bar and all */
const APP = '--app=data:text/html,<title>MeguLit</title>';

/* Edge greets a profile's first start with a bar about restored browser defaults, which makes the window look like a browser.
   A fresh profile therefore starts once without a window, so the window is never its first start. */
async function warm(binary, args) {
  const profile = args.find(arg => arg.startsWith('--user-data-dir='))?.slice('--user-data-dir='.length);
  if (!profile || fs.existsSync(path.join(profile, 'Local State'))) return;
  await (await startBrowser(binary, args, { visible: false, agent: 'probe' })).close();
}

/* A session without a window still has one for Windows: Edge creates it at 10,10, 780x580, and the desktop draws its frame, a
   dark empty panel with the accent colour's border over the game, for as long as the session runs (12-25). It is placed far off
   the desktop. The page is told the ordinary position, so a site's checks read what they read before. A visible window started
   later from the same profile opens on the desktop: Chromium brings a saved position back onto a screen. */
const OFF_DESKTOP = '--window-position=-32000,-32000';
const ORDINARY_PLACE = { width: 0, height: 0, deviceScaleFactor: 0, mobile: false, screenWidth: 800, screenHeight: 600, positionX: 10, positionY: 10 };

async function startBrowser(binary, args, { visible, app = false, agent }) {
  if (!visible && !agent) agent = await headlessAgent(binary, args);
  if (visible) await warm(binary, args).catch(() => {});
  // MeguLit usually runs elevated; Chromium otherwise relaunches de-elevated and the debugging pipe closes at once.
  // headless also says navigator.webdriver, which the same checks read as a robot
  const chrome = spawn(binary, [...args, ...(agent && agent !== 'probe' ? ['--user-agent=' + agent, '--disable-blink-features=AutomationControlled'] : []), '--do-not-de-elevate', '--remote-debugging-pipe', ...(visible ? [] : ['--headless=new', OFF_DESKTOP]),
    visible && app ? APP : 'about:blank'], {
    stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'], windowsHide: !visible
  });
  const pending = new Map();
  const listeners = new Map();
  const exits = [];
  let packet = '';
  let sequence = 0;
  let exited = false;
  const cancel = () => {
    if (exited) return;
    exited = true;
    for (const { finish } of pending.values()) finish(Error('NOVEL_WEBSITE_BROWSER_CLOSED'));
    for (const handler of exits.splice(0)) try { handler(); } catch { /* a listener must not stop the others */ }
  };
  chrome.once('error', cancel);
  chrome.once('exit', cancel);
  chrome.stdio[3].on('error', cancel);
  chrome.stdio[4].setEncoding('utf8');
  chrome.stdio[4].on('data', text => {
    packet += text;
    for (let index; (index = packet.indexOf('\0')) >= 0;) {
      const frame = packet.slice(0, index);
      packet = packet.slice(index + 1);
      const data = JSON.parse(frame);
      if (data.id == null) {
        for (const handler of listeners.get(data.method) || []) try { handler(data.params || {}); } catch { /* see above */ }
        continue;
      }
      pending.get(data.id)?.finish(data.error ? Error(data.error.message) : null, data.result);
    }
  });

  function send(method, params = {}, sessionId, wait = 8500) {
    if (exited) return Promise.reject(Error('NOVEL_WEBSITE_BROWSER_CLOSED'));
    const id = ++sequence;
    return new Promise((resolve, reject) => {
      const finish = (error, value) => {
        clearTimeout(timer);
        pending.delete(id);
        if (error) reject(error);
        else resolve(value);
      };
      const timer = setTimeout(() => finish(Error('NOVEL_WEBSITE_BROWSER_TIMEOUT')), wait);
      pending.set(id, { finish });
      chrome.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + '\0', error => {
        if (error) finish(error);
      });
    });
  }
  async function close() {
    if (exited) return;
    const stopped = new Promise(resolve => chrome.once('exit', resolve));
    await send('Browser.close').catch(() => {});
    if (!exited) await stopped;
  }
  try {
    // a new profile on a busy machine takes several seconds before the browser answers at all
    const { targetInfos } = await send('Target.getTargets', {}, undefined, 30000);
    const page = targetInfos.find(item => item.type === 'page');
    const { targetId } = page || await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const command = (method, params, wait) => send(method, params, sessionId, wait);
    let userAgent = '', titleScript = null;
    if (!visible) {
      // Sites tie verification to the User-Agent, so the hidden session presents the same one as the visible window.
      ({ userAgent } = await send('Browser.getVersion'));
      await command('Emulation.setUserAgentOverride', { userAgent: userAgent.replace('HeadlessChrome/', 'Chrome/') });
      await command('Emulation.setDeviceMetricsOverride', ORDINARY_PLACE);
    }
    // Page.navigate answers once the first response arrives, which a slow site keeps back for well over a command's time
    const navigate = url => command('Page.navigate', { url }, 30000);
    async function windowState(value) {
      const { windowId } = await send('Browser.getWindowForTarget', { targetId });
      await send('Browser.setWindowBounds', { windowId, bounds: { windowState: value } });
      if (value === 'normal') await send('Target.activateTarget', { targetId });
    }
    /* a page script may wait for the page to draw (site-rules.cjs waits up to 15 s), so it gets longer than a command */
    async function evaluate(expression, wait = 8500) {
      const result = await command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, wait);
      if (result.exceptionDetails) throw Error('NOVEL_WEBSITE_BROWSER_PAGE');
      return result.result?.value;
    }
    const cookieFields = ({ name, value, domain, path, secure, httpOnly, sameSite, priority, expires, session }) =>
      ({ name, value, domain, path, secure, httpOnly, sameSite, priority, ...(session || !(expires > 0) ? {} : { expires }) });
    return {
      visible, navigate, close, evaluate, userAgent, exited: () => exited,
      show: () => windowState('normal'), hide: () => windowState('minimized'),
      /* Chromium events (Browser.downloadWillBegin, Browser.downloadProgress …); the handler gets the event's params */
      on(method, handler) {
        if (!listeners.has(method)) listeners.set(method, []);
        listeners.get(method).push(handler);
      },
      onExit(handler) { if (exited) handler(); else exits.push(handler); },
      /* every download of this browser goes to folder, named by its guid; the events say when each begins, moves and ends */
      takeDownloads: folder => send('Browser.setDownloadBehavior', { behavior: 'allowAndName', downloadPath: folder, eventsEnabled: true }),
      cancelDownload: guid => send('Browser.cancelDownload', { guid }),
      /* the window's title stays this text on every page it loads (the app window shows only a title, no address bar). A later
         call replaces the text: one lock per page reads it, so two titles never take turns rewriting each other. */
      async title(text) {
        const source = `(() => { window.__megulitTitle = ${JSON.stringify(String(text))};
          if (!window.__megulitTitleLock) {
            const apply = window.__megulitTitleLock = () => { const text = window.__megulitTitle;
              for (const node of document.querySelectorAll('title')) if (node.textContent !== text) node.textContent = text;
              if (!document.querySelector('title') && document.head) document.head.append(Object.assign(document.createElement('title'), { textContent: text })); };
            try { Object.defineProperty(Document.prototype, 'title', { configurable: true, get: () => window.__megulitTitle, set: () => {} }); } catch {}
            new MutationObserver(apply).observe(document, { subtree: true, childList: true, characterData: true });
          }
          window.__megulitTitleLock(); })()`;
        await command('Page.enable');
        if (titleScript) await command('Page.removeScriptToEvaluateOnNewDocument', { identifier: titleScript }).catch(() => {});
        ({ identifier: titleScript } = await command('Page.addScriptToEvaluateOnNewDocument', { source }));
        await evaluate(source).catch(() => {});
      },
      async sessionCookies() {
        const { cookies } = await send('Storage.getCookies');
        return cookies.filter(cookie => cookie.session).map(cookieFields);
      },
      /* every cookie, persistent ones too: what a verification window hands to the hidden session */
      async cookies() {
        const { cookies } = await send('Storage.getCookies');
        return cookies.map(cookieFields);
      },
      restoreCookies: cookies => send('Storage.setCookies', { cookies }),
      async clear(origin) {
        await command('Storage.clearDataForOrigin', { origin, storageTypes: 'all' });
        await command('Network.clearBrowserCookies');
      },
    };
  } catch (error) {
    await close().catch(() => {});
    throw error;
  }
}

module.exports = { startBrowser };
