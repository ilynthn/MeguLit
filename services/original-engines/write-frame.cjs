// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs = require('node:fs');

module.exports = function writeFrame(fd, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32LE(data.length);
  fs.writeFileSync(fd, length);
  fs.writeFileSync(fd, data);
};
