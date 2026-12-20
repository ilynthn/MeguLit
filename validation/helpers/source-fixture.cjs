// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// Isolated Node test worker, before loading any adapters.
const config = require('../../services/source-config.cjs');
config.current = config.parse(require('./reader-sources.json'));
config.current.indexes.find(site=>site.id==='otoame').archivePassword='test-only-archive';
