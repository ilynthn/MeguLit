// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('node:assert/strict');
const { EventEmitter, once } = require('node:events');

async function openReaderFixture(browser, url, modulePath = null) {
  const { errorText } = await browser.send('Page.navigate', {url});
  if (errorText) throw new Error(errorText);
  // Wait for the fixture DOM and the module itself. Importing the script tag's
  // URL shares its evaluation promise and propagates module-load errors.
  // Module scripts (an inline one too) run before DOMContentLoaded, so a page
  // whose module is inline (modulePath null) has run it once that has fired.
  // readyState is already 'interactive' while those scripts still wait to run:
  // the navigation entry says whether DOMContentLoaded has really fired.
  await browser.evaluate(`(async () => {
    if (!(performance.getEntriesByType('navigation')[0]?.domContentLoadedEventEnd > 0)) {
      await new Promise(resolve => addEventListener('DOMContentLoaded', resolve, {once: true}));
    }
    ${modulePath ? `await import(${JSON.stringify(modulePath)});` : ''}
    return true;
  })()`);
}

// Observe and capture the value in the same frame, including when the action
// starts a short animation that could finish between CDP round trips.
function waitForReader(browser, expression, start = '') {
  return browser.evaluate(`new Promise((resolve, reject) => {
    let frame;
    const timeout = setTimeout(() => {
      cancelAnimationFrame(frame);
      reject(new Error(${JSON.stringify('Reader did not reach: ' + expression)}));
    }, 5000);
    function check() {
      try {
        const value = (${expression});
        if (!value) { frame = requestAnimationFrame(check); return; }
        clearTimeout(timeout);
        resolve(value);
      } catch (error) {
        clearTimeout(timeout);
        reject(error);
      }
    }
    ${start}
    check();
  })`);
}

async function assertReaderDetailsCollapse(browser, element) {
  const content = `getComputedStyle(${element}, '::details-content')`;
  // Capture the closing frame in the click's own renderer task. By the next CDP
  // call the discrete content-visibility transition may already have ended.
  const closing = await waitForReader(browser, `(() => {
    const details = ${element};
    const expanded = getComputedStyle(details, '::details-content');
    const painted = expanded.contentVisibility === 'visible' && expanded.opacity === '1' && parseFloat(expanded.blockSize) > 0;
    if (!details.open || !painted) return false;
    details.querySelector(':scope > summary').click();
    const style = getComputedStyle(details, '::details-content');
    return {open: details.open, visibility: style.contentVisibility, hasHeight: parseFloat(style.blockSize) > 0};
  })()`);
  assert.deepEqual(closing, {open: false, visibility: 'visible', hasHeight: true},
    'closed reader settings keep painting while retracting');
  await waitForReader(browser, `${content}.contentVisibility === 'hidden' && parseFloat(${content}.blockSize) === 0`);
}

// Only the final history replay uses virtual time. Edge delivers the reader's
// actual interval callbacks, performance.now() and Date.now() on one timeline.
function readerClock(browser) {
  const clock = new EventEmitter();
  browser.on('Emulation.virtualTimeBudgetExpired', () => clock.emit('elapsed'));
  return async budget => {
    const elapsed = once(clock, 'elapsed', {signal: AbortSignal.timeout(5000)});
    await Promise.all([elapsed, browser.send('Emulation.setVirtualTimePolicy', {
      policy: 'pauseIfNetworkFetchesPending', budget, maxVirtualTimeTaskStarvationCount: 100
    })]);
  };
}

module.exports = { assertReaderDetailsCollapse, openReaderFixture, readerClock, waitForReader };
