// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 悬浮框 is not offered for now (web/reader/modules/floating-box.js shown:false) and its code stays: its own tests run it as offered,
   here in the service and core, and with offered(page) in a reader page before it loads. */
require('../../web/reader/modules/floating-box.js').shown=true;
module.exports={offered:page=>page.addInitScript(()=>{let box;Object.defineProperty(window,'MeguLitFloatingBox',{configurable:true,get:()=>box,set:value=>{value.shown=true;box=value;}});})};
