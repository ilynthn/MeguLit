// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// Validate or export locally by default. Publishing requires an explicit, nonempty source.
const fs=require('node:fs'),path=require('node:path');
const {validate}=require('../services/japanese-catalog.cjs');
const [src=path.join(__dirname,'../services/japanese-data.json'),output]=process.argv.slice(2);
const data=validate(JSON.parse(fs.readFileSync(src,'utf8')));
const encoded=JSON.stringify(data)+'\n';
if (Buffer.byteLength(encoded)>2*1024**2) throw Error('JP_CATALOG_LIMIT');
if (output==='--publish') {
  if (!data.packages.length) throw Error('JP_CATALOG_EMPTY');
  // Keep paths and catalog contents out of the shell command, including on Windows.
  require('node:child_process').execSync('npx wrangler r2 object put megulit-downloads/japanese-data.json --pipe --remote',{
    cwd:path.join(__dirname,'../site/mirror'),input:encoded,windowsHide:true,stdio:['pipe','inherit','inherit']
  });
  console.log('已上传 japanese-data.json');
} else if (output) fs.writeFileSync(output,encoded);
console.log('已校验 '+data.packages.length+' 个日文数据包');
