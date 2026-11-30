// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs=require('node:fs'),path=require('node:path');
function matches(exe){
 const {dir,name}=path.parse(exe),assets=path.join(dir,name+'_Data','StreamingAssets');
 return /^(?:HigurashiEp\d+|HigurashiWhenTheyCryHou.*)$/i.test(name) &&
   ['Scripts','CompiledScripts','Update','CompiledChineseScripts'].some(folder=>fs.existsSync(path.join(assets,folder)));
}
module.exports={engine:'higurashi',matches,settings:{source:{scriptSemantics:true}}};
