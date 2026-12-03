// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
globalThis.WebSocket = class extends WebSocket {
  send(message) {
    if (JSON.parse(message).method === 'Browser.close') {
      console.error('Simulating an unresponsive Browser.close');
      return;
    }
    super.send(message);
  }
};
