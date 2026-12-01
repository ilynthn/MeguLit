// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs = require('node:fs'), path = require('node:path');

function matches(exe) {
  const {dir, name} = path.parse(exe);
  return fs.existsSync(path.join(dir, name + '_Data', 'Managed', 'Utage.dll'));
}

module.exports = {engine:'utage', matches, settings:{source:{scriptSemantics:true}}};
