// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {ENGINES}=require('./archive-scan.cjs');
const {semanticReader}=require('./scenario-events.cjs');
const {bcsScene}=require('./tanuki.cjs');

// Only scenario tables with an explicit text column are understood.
module.exports=semanticReader(ENGINES.glib2,bcsScene);
