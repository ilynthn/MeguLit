// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// Isolated Node test worker, before loading any adapters: the sources a neutral local pack provides.
const config = require('../../services/source-config.cjs');
config.current = config.compose({ packs:[require('../../services/site-packs.cjs').parse(require('./site-pack.json'))] });
