// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs=require('node:fs'),path=require('node:path'),root=path.resolve(__dirname,'..');
// The retired snapshot importer rewrote maintained modules with obsolete names.
if(process.argv.includes('--import-legacy'))throw Error('Legacy snapshot import was retired. Use the maintained reader modules.');
const target=path.join(root,'web/reader/modules');
const modules=JSON.parse(fs.readFileSync(path.join(root,'web/reader/modules.json'),'utf8'));
const optional=new Set(['local-font']);
const missing=modules.filter(name=>!optional.has(name)&&!fs.existsSync(path.join(target,name+'.js')));
if(missing.length){console.error('Reader modules missing from web/reader/modules: '+missing.join(', '));process.exit(1);}
const fontFile=path.join(target,'local-font.js');
if(!fs.existsSync(fontFile)){const localFont=require('../core/local-font.cjs').localFontScript();fs.writeFileSync(fontFile,localFont||'// No optional local font asset was found\n');}
console.log(JSON.stringify({source:'committed',hostModules:modules.length}));
