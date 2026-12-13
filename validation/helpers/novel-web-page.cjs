// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

// Both test modules set window.done after their imports and window.mount are ready.
// A slow module must not let the test proceed into a partially initialized page.
async function pageDone(ev, ms = 60000) {
  const end = Date.now() + ms;
  while (!(await ev('window.done === true'))) {
    if (Date.now() >= end) throw Error('novel web test page did not finish loading in ' + ms + ' ms (document ' + await ev('document.readyState') + ')');
    await new Promise(resolve => setTimeout(resolve, 25));
  }
}

module.exports = { pageDone };
