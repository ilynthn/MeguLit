// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs = require('node:fs'), path = require('node:path');
const {executable,extract} = require('./rust-reader.cjs');
const {ENGINES,decode} = require('./scenes.cjs');

function semanticSources(dir,root) {
  return [executable(root),...ENGINES.artemis.sources(dir).sort()];
}

function semanticScenes(dir,root) {
  const scenes = ENGINES.artemis.scenes(dir);
  // ASB and plain-text scenarios have different instruction grammars.
  if (!scenes.length || scenes.some(scene=>!scene.name.toLowerCase().endsWith('.ast'))) return [];
  return extract(root,(work,output)=>{
    const input = path.join(work,'scenes.jsonl');
    const fd = fs.openSync(input,'w');
    try {
      for (const scene of scenes) {
        const source = decode(scene.read());
        fs.writeFileSync(fd,JSON.stringify({name:scene.name,source})+'\n');
      }
    } finally { fs.closeSync(fd); }
    return ['parse','artemis',input,output];
  });
}
module.exports = {semanticSources,semanticScenes};
