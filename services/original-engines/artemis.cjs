// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs = require('node:fs'), path = require('node:path');
const {executable,extract} = require('./rust-reader.cjs');
const {ENGINES,decode,artemisPlaceholderOnly} = require('./scenes.cjs');

function semanticSources(dir,root) {
  return [executable(root),__filename,...ENGINES.artemis.sources(dir).sort()];
}

function semanticScenes(dir,root) {
  const scenes = ENGINES.artemis.scenes(dir);
  // ASB and plain-text scenarios have different instruction grammars.
  if (!scenes.length || scenes.some(scene=>!scene.name.toLowerCase().endsWith('.ast'))) return [];
  const model = extract(root,(work,output)=>{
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
  // Strict matching covers the whole installation. A placeholder-only chapter
  // must keep the game's observed language available even next to Japanese chapters.
  const hasPlaceholders = model.some(scene=>artemisPlaceholderOnly(scene.records
    .filter(row=>row.kind==='dialogue'||row.kind==='narration').map(row=>row.text)));
  return hasPlaceholders ? [] : model;
}
module.exports = {semanticSources,semanticScenes};
