// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const path=require('node:path');
const {scriptFiles}=require('../../../services/original-engines/naninovel.cjs');
function matches(exe){return scriptFiles(path.dirname(exe)).length>0;}
module.exports={engine:'naninovel',matches,settings:{source:{scriptSemantics:true}}};
