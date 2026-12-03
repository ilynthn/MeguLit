// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
require('../../services/macos/start-with-source.cjs').main(process.argv.slice(2)).catch(e => {
  console.error(e.message);
  process.exitCode = 1;
});
