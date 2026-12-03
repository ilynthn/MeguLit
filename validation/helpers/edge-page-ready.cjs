// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {randomUUID} = require('node:crypto');

// Runs before the app scripts, alongside the test's fake desktop transport.
function observeBoot(kind, binding) {
  if (window !== window.top) return;
  // Standalone component fixtures set __ready at the end of their setup script.
  // DOMContentLoaded follows deferred module evaluation, even on a slow load.
  if (kind === 'fixture') {
    window.addEventListener('DOMContentLoaded', () => {
      window[binding](window.__ready === true ? '' : 'Fixture setup did not complete');
    }, {once:true});
    return;
  }
  let settled = false;
  function track(invoke) {
    return function (command, args) {
      const request = args?.request;
      if (!settled) {
        let result;
        if (kind === 'home' && command === 'window_action' && args.action === 'ready') {
          result = document.querySelector('#startup-retry')?.parentElement.textContent || '';
        } else if (kind === 'reader' && command === 'service' && request?.action === 'reader_health' &&
                   (request.phase === 'ready' || (request.error && document.querySelector('#reader-status')?.textContent))) {
          // Bootstrap writes the visible failure before reporting it. Earlier
          // resource diagnostics can precede the final module-specific error.
          result = request.error || '';
        }
        if (result !== undefined) {
          settled = true;
          window[binding](result);
        }
      }
      return invoke.call(this, command, args);
    };
  }
  // Some fixtures install their host in a preload script, others in the page.
  function observe(name, decorate) {
    let host = window[name];
    if (host) host = decorate(host);
    Object.defineProperty(window, name, {configurable:true, get:() => host,
      set(value) { host = value && decorate(value); }});
  }
  observe('__MEGULIT_TEST_TRANSPORT__', track);
  observe('__TAURI_INTERNALS__', host => {
    if (host.invoke) host.invoke = track(host.invoke);
    return host;
  });
}

// Cardinal, Playwright and the raw Edge driver all deliver CDP binding events.
// Share one listener per connection, including when a test reloads the same URL.
const pendingBySession = new WeakMap();
function notifications(session) {
  if (!pendingBySession.has(session)) {
    const pending = new Map();
    session.on('Runtime.bindingCalled', ({name, payload}) => pending.get(name)?.(payload));
    pendingBySession.set(session, pending);
  }
  return pendingBySession.get(session);
}

async function openAppPage(browser, kind, url) {
  const session = browser.context ? await browser.context().newCDPSession(browser) : browser.c || browser;
  const binding = 'megulitPageReady' + randomUUID().replaceAll('-', '');
  const source = '(' + observeBoot.toString() + ')(' + JSON.stringify(kind) + ',' + JSON.stringify(binding) + ')';
  const ready = Promise.withResolvers();
  const pending = notifications(session);
  pending.set(binding, ready.resolve);
  let script, timer;
  try {
    if (browser.context) {
      await session.send('Page.enable');
      await session.send('Runtime.enable');
    }
    await session.send('Runtime.addBinding', {name:binding});
    script = await session.send('Page.addScriptToEvaluateOnNewDocument', {source});
    const bootMs = 120000;
    timer = setTimeout(() => ready.reject(new Error('Missing ' + kind + ' ready notification')), bootMs);
    const method = url === undefined ? 'Page.reload' : 'Page.navigate';
    const params = url === undefined ? {} : {url};
    // Page.navigate can hold its reply until the server sends response headers.
    // Cardinal normally gives a command 15 s. Here the new document's startup
    // binding owns completion; navigation can report an error before it fires.
    const move = browser.c === session ? session.send(method, params, bootMs) : session.send(method, params);
    move.then(reply => { if (reply.errorText) ready.reject(new Error(reply.errorText)); }, ready.reject);
    const error = await ready.promise;
    if (error) throw new Error(kind + ' startup: ' + error);
  } finally {
    clearTimeout(timer);
    pending.delete(binding);
    if (script) {
      try {
        await session.send('Page.removeScriptToEvaluateOnNewDocument', script);
      } catch (error) {
        // A missing registration is already removed. Keep the navigation's result.
        if (!/(?:^|Protocol error \(Page\.removeScriptToEvaluateOnNewDocument\): )Script not found$/.test(error.message)) throw error;
      }
    }
    await session.send('Runtime.removeBinding', {name:binding});
    if (browser.context) await session.detach();
  }
}

module.exports = {openAppPage};
