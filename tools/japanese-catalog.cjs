// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// Validate the maintained catalog and emit the exact R2 object. No upload or deployment.
const fs=require('node:fs'),path=require('node:path');
const {validate}=require('../services/japanese-catalog.cjs');
const [src=path.join(__dirname,'../services/japanese-data.json'),output]=process.argv.slice(2);
const data=validate(JSON.parse(fs.readFileSync(src,'utf8')));
const encoded=JSON.stringify(data)+'\n';
if (Buffer.byteLength(encoded)>2*1024**2) throw Error('JP_CATALOG_LIMIT');
if (output) fs.writeFileSync(output,encoded);
console.log('已校验 '+data.packages.length+' 个日文数据包');
