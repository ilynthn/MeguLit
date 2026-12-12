// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs = require('node:fs'), path = require('node:path');
const {executable,extract} = require('./rust-reader.cjs');
const {ENGINES,decode,artemisPlaceholderOnly,sceneLanguage} = require('./scenes.cjs');
const iet = require('./artemis-iet-rows.cjs');
const windows = require('../../core/artemis-window.cjs');

function semanticSources(dir,root,options) {
  const files = [executable(root),__filename,...ENGINES.artemis.sources(dir).sort()];
  if (!options?.live) files.push(...windows.looseSources(dir,iet.files));
  return files;
}

// An installed patch may replace the entire command stream. Read a Japanese
// layer of the same scene, rather than pairing command offsets by line number.
function original(dir,scenes,read) {
  let layers;
  const result=[];
  for (const file of scenes) {
    let bytes;
    try { bytes=file.read(); } catch { continue; }
    const language=buf=>sceneLanguage(ENGINES.artemis.parse(buf,file.name).lines);
    let lang;
    try { lang=language(bytes); } catch { continue; }
    if (lang==='zh') {
      if (!layers) {
        layers=new Map();
        for (const f of fs.readdirSync(dir).filter(ENGINES.artemis.archiveName).sort().reverse()) {
          for (const entry of ENGINES.artemis.archiveEntries(path.join(dir,f))) {
            const key=entry.name.toLowerCase();
            if (!layers.has(key)) layers.set(key,[]);
            layers.get(key).push(entry);
          }
        }
      }
      let japanese;
      for (const candidate of layers.get(file.name.toLowerCase())||[]) {
        try {
          const other=candidate.read();
          if (language(other)==='ja') { japanese=other;break; }
        } catch {}
      }
      if (!japanese) continue;
      bytes=japanese;
    }
    const model=read(file.name,bytes);
    if (model?.records.length) result.push(model);
  }
  return result;
}

function semanticScenes(dir,root,options) {
  const scenes = ENGINES.artemis.scenes(dir);
  if (!options?.live && scenes.some(s=>/\.iet$/i.test(s.name))) {
    const lib=iet.library(dir);
    return original(dir,scenes.filter(s=>/\.iet$/i.test(s.name)),(name,b)=>iet.scene(name,decode(b),lib));
  }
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
module.exports = {semanticSources,semanticScenes,semanticVersion:'artemis-iet-1'};
