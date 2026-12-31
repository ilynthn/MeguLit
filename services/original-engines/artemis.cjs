// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs = require('node:fs'), path = require('node:path');
const {executable,extract} = require('./rust-reader.cjs');
const {ENGINES,decode,artemisPlaceholderOnly,sceneLanguage,pfsList,pfsRead} = require('./scenes.cjs');
const kit = require('./kit.cjs');
const iet = require('./artemis-iet-rows.cjs');
const commands = require('./artemis-commands.cjs');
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
  const ast=scenes.filter(s=>/\.ast$/i.test(s.name));
  if (options?.live) return ast.length===scenes.length&&ast.length>0 ? readAst(root,ast) : [];
  let lib;
  const other=original(dir,scenes.filter(s=>!/\.ast$/i.test(s.name)),(name,b)=>{
    if (b.length>32<<20) return null;
    if (b.toString('latin1',0,5)==='ASB\0\0') return commands.scene(name,b);
    if (/\.asb$/i.test(name)) return null;
    const text=decode(b);
    if (/\.iet$/i.test(name)) {
      // A plain IET with the project's macro library has a separate grammar.
      const model=iet.scene(name,text,lib??=iet.library(dir));
      if (model.records.some(row=>row.kind!=='system')) return model;
      return commands.scene(name,text)??model;
    }
    return commands.scene(name,text);
  });
  if (!ast.length||!root||!fs.existsSync(executable(root))) return other;
  const models=new Map([...other,...readAst(root,ast,true)].map(model=>[model.name,model]));
  return scenes.map(file=>models.get(file.name)).filter(Boolean);
}

function readAst(root,scenes,fields=false) {
  const model = extract(root,(work,output)=>{
    const input = path.join(work,'scenes.jsonl');
    const fd = fs.openSync(input,'w');
    try {
      for (const scene of scenes) {
        const source = decode(scene.read());
        fs.writeFileSync(fd,JSON.stringify({name:scene.name,source})+'\n');
      }
    } finally { fs.closeSync(fd); }
    return ['parse',fields?'artemis-fields':'artemis',input,output];
  });
  // Strict matching covers the whole installation. A placeholder-only chapter
  // must keep the game's observed language available even next to Japanese chapters.
  const hasPlaceholders = model.some(scene=>artemisPlaceholderOnly(scene.records
    .filter(row=>row.kind==='dialogue'||row.kind==='narration').map(row=>row.text)));
  if (hasPlaceholders) return [];
  // A conflicting name table leaves the role of an emitted message
  // ambiguous, but the text instruction is still a verified body.
  if (fields) for (const scene of model) for (const row of scene.records) {
    if (row.kind==='unknown') row.role='body';
  }
  return model;
}
// The clips of one .pfs (or .pfs.NNN) archive, for the voice catalog (game-voice.cjs).
function audio(file) {
  if (!/\.pfs(?:\.\d+)?$/i.test(file)) return null;
  const pack=pfsList(file);
  return pack && pack.files.filter(e=>kit.AUDIO_FILE.test(e.name))
    .map(e=>({name:e.name,read:()=>pfsRead(file,e,pack.key)}));
}
module.exports = {semanticSources,semanticScenes,audio,semanticVersion:'artemis-commands-3'};
