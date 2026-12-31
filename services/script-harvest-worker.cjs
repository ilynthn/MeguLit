// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Reads one game's runtime dump into harvest.json (services/script-harvest.cjs refresh): a process of its own, so the reader never waits for it. */
try{require('./script-harvest.cjs').harvest(process.argv[2]);}catch{}
process.exit(0);
