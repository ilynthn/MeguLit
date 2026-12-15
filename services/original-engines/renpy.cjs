// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const kit = require('./kit.cjs');
const rpyc = require('./renpy-rpyc.cjs');
const bridge = require('./rust-reader.cjs');
const {observe,tally} = require('./script-language.cjs');
const aliases=new Map();
for(const [code,names] of Object.entries(require('./renpy-languages.json'))){
  for(const name of [code,...names])aliases.set(name.toLowerCase(),code);
}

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
function ast(raw,fields) {
  const decoded = rpyc.unpickle(rpyc.data(raw,{slot:2}) || rpyc.data(raw));
  const seen = new Set();
  function expression(value) {
    if(value instanceof rpyc.PyObj && ['renpy.ast.PyExpr','renpy.astsupport.PyExpr'].includes(value.__class)){
      value=value.__args?.[0];
    }
    return Buffer.isBuffer(value)?value.toString('utf8'):typeof value==='string'?value:undefined;
  }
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
        else if(fields) out.source=expression(node.code?.source);
        break;
      case 'Label': case 'Init': case 'While': case 'Translate': case 'TranslateBlock':
        out.block=block(node.block);
        break;
      case 'If':
        out.branches=node.entries.map(e=>block(e[1]));
        break;
      case 'Menu':
        if (fields && node.set!=null) out.set=expression(node.set)??'?';
        out.items=node.items.map(([caption,condition,body])=>({
          caption:String(caption),
          condition: typeof condition==='boolean' ? (condition?'True':'False') : typeof condition==='string' ? condition :
            typeof condition?.source==='string' ? condition.source : condition==null ? '' :
              fields ? expression(condition)??'?' : '?',
          body:body==null ? null : block(body)
        }));
        break;
      case 'Jump':
        if (node.expression) delete out.target;
        break;
      case 'Say': case 'TranslateSay': {
        // ArgumentInfo.arguments consists of (keyword, source) pairs.
        // An expression is only data. Never deserialize Python code.
        if (!fields) break;
        if (node.who!=null && out.who===undefined) out.who=expression(node.who)??'?';
        const pairs=node.arguments?.arguments;
        if(Array.isArray(pairs) && pairs.every(p=>Array.isArray(p) && p.length===2)){
          const args=pairs.map(([key,value])=>[expression(key),expression(value)]);
          if (args.every(([k,v])=>k && /^[a-z_][a-z_0-9]*$/.test(k) && typeof v==='string')) {
            out.args=Object.fromEntries(args);
          }
        }
        break;
      }
      case 'TranslateString': case 'UserStatement': case 'Call': case 'Return':
        break;
      // Skipping the first action of a menu arm could make a later jump
      // appear unconditional. Leave a barrier in the offline data.
      default: return fields?{op:op==='Python'?'Python':'Barrier'}:null;
    }
    return out;
  }
  return Buffer.from(JSON.stringify(block(decoded?.tuple ? decoded[1] : decoded)));
}
function semanticScenes(dir,root,options) {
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
        try { data=ast(entry.read(),options?.fields); } catch { continue; }
        yield {name:entry.name.replace(/\.rpyc$/i,'.rpyc'),read:()=>data};
      } else yield entry;
    }
  }
  return bridge.framed(root,options?.fields?'renpy-fields':'renpy',frames()).map(tagScene);
}

// A translation statement carries its language. Ren'Py's source statements
// are undeclared ("und"). Establish their language from the actual dialogue
// and menu text of this script, never from an alias, a folder or a voice.
function language(tag,text) {
  if(!tag||!text)return '';
  const code=aliases.get(tag.toLowerCase().replaceAll('_','-'));
  if(code)return code;
  const found=new Set();
  observe(text,found);
  return found.size===1?[...found][0]:'';
}
// A short response can belong to the established source track only when
// its writing system also fits. Punctuation alone is never language evidence.
function writingSystem(tag) {
  if(tag==='ja')return /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u;
  if(tag==='zh')return /\p{Script=Han}/u;
  if(tag==='ko')return /\p{Script=Hangul}/u;
  return new RegExp('\\p{Script='+new Intl.Locale(tag).maximize().script+'}','u');
}
const spoken = row => ['dialogue','narration','choice'].includes(row.kind);
function tagScene(scene) {
  const evidence=new Map(), sourceRows=tally();
  for(const row of scene.records) {
    if(!spoken(row))continue;
    const source=row.lang==='und'?row.text:row.sourceText;
    if(!source)continue;
    if(!evidence.has(source)){
      const found=new Set();
      observe(source,found);
      evidence.set(source,found);
    }
    sourceRows.count(evidence.get(source));
  }
  const {language:dominant,languages}=sourceRows.result();
  const script=dominant && writingSystem(dominant);
  function tag(row) {
    const source=row.lang==='und'?row.text:row.sourceText;
    const found=evidence.get(source);
    let original=found?.size===1?[...found][0]:'';
    // A weak guess in the same writing system must not split an established
    // source track. Never apply this to explicit translations or mixed rows.
    if(found?.size<=1&&script&&script.test(source)&&!languages.includes(original))original=dominant;
    const primary=row.lang==='und'?original:language(row.lang,row.text);
    const tracks=new Map();
    function add(code,value) {
      if(!code||code===primary||!value)return;
      if(tracks.has(code)&&tracks.get(code)!==value)tracks.set(code,null);
      else tracks.set(code,value);
    }
    for(const [name,value] of Object.entries(row.langs||{}))add(language(name,value),value);
    if(row.sourceText)add(original,row.sourceText);
    row.lang=primary;
    delete row.sourceText;
    const langs=Object.fromEntries([...tracks].filter(([,text])=>text));
    if(Object.keys(langs).length)row.langs=langs;
    else delete row.langs;
  }
  for(const row of scene.records) {
    if(spoken(row))tag(row);
    else if(row.lang) {
      delete row.lang;
      delete row.sourceText;
    }
  }
  // The bridge keeps a separate copy for matching physical choice buttons.
  for(const group of scene.choices)for(const option of group.options)tag(option);
  return scene;
}

function inventory({root,exe}) {
  const languages=new Set();
  if(root&&exe&&fs.existsSync(bridge.executable(root))) {
    const scenes=semanticScenes(path.dirname(exe),root,{fields:true});
    for(const {records} of scenes)for(const row of records) {
      if(!spoken(row))continue;
      if(row.lang)languages.add(row.lang);
      for(const lang of Object.keys(row.langs||{}))languages.add(lang);
    }
  }
  // Keep authored variants distinct without advertising a second, generic
  // edition for a language already represented by a more precise tag.
  for(const code of languages)if(code.includes('-'))languages.delete(code.split('-')[0]);
  // Static assets do not say which translation the player currently uses.
  return {scriptLanguages:[...languages].sort(),current:''};
}
module.exports={semanticVersion:'renpy-languages-v2',semanticSources,semanticScenes,inventory};
