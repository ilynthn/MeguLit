// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {executable,extract,framed} = require('./rust-reader.cjs');
const {walk,files} = require('./kit.cjs');

// Ask only for already saved files. The live provider's scenes() can
// issue requests for further captures and is not an offline read.
function saved(dir) {
  return require('./scenes.cjs').ENGINES['kirikiri-dump'].sources(dir);
}

function semanticSources(dir, root, options) {
  if (options?.source==='kirikiri-lang') {
    const pair=require('./krkr-lang.cjs').archives(dir);
    return [executable(root),pair?.ja,pair?.zh].filter(Boolean);
  }
  if (options?.source==='kirikiri-ks') {
    const source=require('./scenes.cjs').ENGINES['kirikiri-ks'];
    return [executable(root),...new Set([...source.encryptedKs(dir).values()].map(entry=>entry.archive))];
  }
  if (options?.source==='kirikiri-dump') return [executable(root),...saved(dir)];
  const archives = files(dir,{name:/\.xp3$/i,subs:['','arc'],max:Infinity});
  const ks=options?.source==='kirikiri-cx'?[]:walk(dir,2,n=>/\.ks$/i.test(n)).sort();
  return [executable(root), ...archives.sort(), ...ks];
}

function semanticScenes(dir, root, options) {
  if (options?.source==='kirikiri-lang') {
    const lang=require('./krkr-lang.cjs'), pair=lang.archives(dir);
    if (!pair) return [];
    return framed(root,lang.translationTag(pair.zh)==='zh-Hant'?'kag-lang-hant':'kag-lang',lang.scenes(dir));
  }
  if (options?.source==='kirikiri-ks') {
    // The original Japanese KS files are on disk. Do not ask the packed
    // translation to run, write want.txt, or treat it as the original.
    const source=require('./scenes.cjs').ENGINES['kirikiri-ks'];
    function* scripts() {
      for (const member of source.encryptedKs(dir).values()) {
        const text=source.japaneseKs(member);
        if (text) yield {name:member.name,read:()=>Buffer.from('\ufeff'+text,'utf16le')};
      }
    }
    return framed(root,'kag',scripts());
  }
  if (options?.source==='kirikiri-dump') {
    const scenes=saved(dir).map(file=>({name:path.basename(file),read:()=>fs.readFileSync(file)}));
    const names=new Set();
    return framed(root,'scn-fields',scenes).filter(s=>{
      const key=s.name.toLowerCase();
      if (names.has(key)) return false;
      names.add(key);
      return true;
    });
  }
  const flags=options?.fields?[options.source==='kirikiri-cx'?'--scn-fields':'--fields']:[];
  return extract(root,(_work,output)=>['dump',dir,'--out',output,...flags]);
}

module.exports = {semanticSources,semanticScenes};
