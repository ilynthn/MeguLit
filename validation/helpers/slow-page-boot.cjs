// SPDX-License-Identifier: GPL-3.0-or-later
// Load with node --require for the slow-start regression. Delay the first reader
// bootstrap or the first home reload before the app's own service timers start.
const http = require('node:http');
const createServer = http.createServer;
let homeLoads = 0, delayed = false;
http.createServer = function (...args) {
  const listener = args.pop();
  return createServer.call(this, ...args, function (req, res) {
    const pathname = req.url.split('?')[0];
    if (!delayed && (pathname === '/reader/bootstrap.js' ||
        (pathname === '/app.js' && ++homeLoads === 2))) {
      delayed = true;
      setTimeout(() => listener.call(this, req, res), 45000);
    } else {
      listener.call(this, req, res);
    }
  });
};
