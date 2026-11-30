// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const {createHash}=require('node:crypto');
const {executable}=require('./rust-reader.cjs');
const helper=executable(path.resolve(__dirname,'../..'));
const cache=new Map();

// The original-text projection needs push offsets, while strict sync consumes whole scripts.
// Both interfaces use the same native classifier.
function classify(script) {
 const key=createHash('sha256').update(script).digest('hex');
 if (cache.has(key)) return cache.get(key);
 const run=spawnSync(helper,['classify','cmvs'],{input:script,windowsHide:true,maxBuffer:16*1024*1024});
 if (run.status!==0) return null;
 const classified=JSON.parse(run.stdout);
 const result=classified && {anchors:new Set(classified.anchors),messages:new Map(
  Object.entries(classified.messages).map(([pc,message])=>[Number(pc),message]))};
 cache.set(key,result);
 if (cache.size>128) cache.delete(cache.keys().next().value);
 return result;
}
module.exports={classify};
