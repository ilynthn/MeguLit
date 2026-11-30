// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const path=require('node:path');
const {semanticSources}=require('../../../services/original-engines/naninovel.cjs');
function matches(exe){return semanticSources(path.dirname(exe)).length>0;}
module.exports={engine:'naninovel',matches,settings:{source:{scriptSemantics:true}}};
