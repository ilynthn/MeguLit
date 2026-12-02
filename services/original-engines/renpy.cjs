// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const kit = require('./kit.cjs');
const rpyc = require('./renpy-rpyc.cjs');
const bridge = require('./rust-reader.cjs');

const script = name => /\.rpyc?$/i.test(name);
const skip = /^(saves?|cache|\.megulit)/i;
function inputs(dir) {
  const game = path.join(dir,'game');
  return {
    game,
    archives:kit.walk(game,3,n=>/\.rpa$/i.test(n),[],skip).sort(),
    loose:kit.walk(game,8,script,[],skip).sort(),
  };
}
function semanticSources(dir,root) {
  const {archives,loose} = inputs(dir);
  return [bridge.executable(root),...archives,...loose];
}

// Project fields from the existing inert pickle reader. Copy only statement children,
// never next/back links or compiled Python code. Rust interprets the statements.
function ast(raw) {
  const decoded = rpyc.unpickle(rpyc.data(raw,{slot:2}) || rpyc.data(raw));
  const seen = new Set();
  function block(nodes) { return Array.isArray(nodes) ? nodes.map(project).filter(Boolean) : []; }
  function project(node) {
    if (!(node instanceof rpyc.PyObj) || !node.__class.startsWith('renpy.ast.') || seen.has(node)) return null;
    seen.add(node);
    const op = node.__class.slice(10);
    const out = {op,at:node.linenumber || 0};
    for (const field of ['what','who','identifier','language','varname','line','old','new','target']) {
      const v = node[field];
      if (typeof v==='string') out[field]=v;
      else if (Buffer.isBuffer(v)) out[field]=v.toString('utf8');
    }
    switch (op) {
      case 'Define':
        if (typeof node.code?.source==='string') out.source=node.code.source;
        break;
      case 'Label': case 'Init': case 'While': case 'Translate': case 'TranslateBlock':
        out.block=block(node.block);
        break;
      case 'If':
        out.branches=node.entries.map(e=>block(e[1]));
        break;
      case 'Menu':
        out.items=node.items.map(([caption,condition,body])=>({
          caption:String(caption),
          condition: typeof condition==='boolean' ? (condition?'True':'False') : typeof condition==='string' ? condition :
            typeof condition?.source==='string' ? condition.source : condition==null ? '' : '?',
          body:body==null ? null : block(body)
        }));
        break;
      case 'Jump':
        if (node.expression) delete out.target;
        break;
      case 'Say': case 'TranslateSay': case 'TranslateString': case 'UserStatement': case 'Call': case 'Return':
        break;
      default: return null;
    }
    return out;
  }
  return Buffer.from(JSON.stringify(block(decoded?.tuple ? decoded[1] : decoded)));
}
function semanticScenes(dir,root) {
  const {game,archives,loose} = inputs(dir);
  const files = new Map();
  function addLayer(entries) {
    // A loose replacement takes priority even if the archive had the other extension.
    // Within the same layer keep the editable source, including its comments.
    const layer = new Map();
    for (const [name,read] of entries) {
      const rel = name.replaceAll('\\','/');
      const key = rel.toLowerCase().replace(/\.rpyc$/,'.rpy');
      if (!layer.has(key) || /\.rpy$/i.test(rel)) layer.set(key,{name:rel,read});
    }
    for (const [key,entry] of layer) files.set(key,entry);
  }
  for (const file of archives) {
    const index = rpyc.rpaIndex(file);
    if (!index) return [];
    addLayer(Array.from(index).filter(([name])=>script(name)).map(([name,e])=>[name,()=>rpyc.rpaRead(file,e)]));
  }
  addLayer(loose.map(file=>[path.relative(game,file),()=>fs.readFileSync(file)]));
  function* frames() {
    for (const entry of files.values()) {
      if (/\.rpyc$/i.test(entry.name)) {
        let data;
        try { data=ast(entry.read()); } catch { continue; }
        yield {name:entry.name.replace(/\.rpyc$/i,'.rpyc'),read:()=>data};
      } else yield entry;
    }
  }
  return bridge.framed(root,'renpy',frames());
}
module.exports={semanticSources,semanticScenes};
