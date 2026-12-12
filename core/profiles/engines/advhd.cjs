// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
module.exports={engine:'advhd',
 windowFiles:()=>['Script.arc'],
 messageWindow:dir=>require('../../../services/original-engines/advhd-window.cjs')(dir),
 settings:{source:{scriptSemantics:true}}};
