// SPDX-License-Identifier: GPL-3.0-or-later
// Load with node --require for the slow-start regression. Delay the first reader
// bootstrap or the first home reload. MEGULIT_SLOW_PAGE_PATH selects a fixture URL path.
const http = require('node:http');
const createServer = http.createServer;
const slowPath = process.env.MEGULIT_SLOW_PAGE_PATH;
let homeLoads = 0, delayed = false;
http.createServer = function (...args) {
  const listener = args.pop();
  return createServer.call(this, ...args, function (req, res) {
    const pathname = req.url.split('?')[0];
    if (!delayed && (slowPath ? pathname === slowPath : pathname === '/reader/bootstrap.js' ||
        (pathname === '/app.js' && ++homeLoads === 2))) {
      delayed = true;
      setTimeout(() => listener.call(this, req, res), 45000);
    } else {
      listener.call(this, req, res);
    }
  });
};
