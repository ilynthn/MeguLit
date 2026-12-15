// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const kit = require('./kit.cjs');
const rpyc = require('./renpy-rpyc.cjs');
const bridge = require('./rust-reader.cjs');
const crypto = require('node:crypto');
const {stat} = require('./file-key.cjs');
const {sample,observe} = require('./script-language.cjs');
const locales=require('./renpy-languages.json');
// Data-only updates must invalidate both the reading model and inventory.
const dataHash=crypto.createHash('sha256').update(JSON.stringify([
  require('./japanese-kanji.json'),require('../vendor/franc-min/data.cjs').data,locales,
])).digest('hex');
const semanticVersion='renpy-languages-v4/'+dataHash;
const aliases=new Map();
for(const [code,names] of Object.entries(locales)){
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
// Keep the same sampling order around menus. For plain dialogue we need
// neither speaker rows nor a second copy of each line with reader indices.
function inventoryRows(script) {
  return script.choices?.length?bridge.sceneRecords(script):{records:script.lines,choices:[]};
}
function readScenes({game,archives,loose},root,options,inventoryOnly) {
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
  return bridge.framed(root,options?.fields?'renpy-fields':'renpy',frames(),inventoryOnly?inventoryRows:undefined);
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
const sourceOf=row=>row.lang==='und'?row.text:row.sourceText;

// Ren'Py's source is one undeclared track across all files. An unknown
// translation name also identifies one track, even across separate menus.
function tagProject(scenes,inventoryOnly) {
  const source=[], names=new Map(), unknown=new Map();
  function collect(name,text) {
    if(!name||!text||name==='und')return;
    if(!names.has(name)){
      const code=aliases.get(name.toLowerCase().replaceAll('_','-'));
      names.set(name,code);
      if(!code)unknown.set(name,[]);
    }
    unknown.get(name)?.push(text);
  }
  for(const scene of scenes)for(const row of scene.records){
    if(!spoken(row))continue;
    const text=sourceOf(row);
    if(text)source.push(text);
    collect(row.lang,row.text);
    if(row.langs)for(const [name,value] of Object.entries(row.langs))collect(name,value);
  }
  const cache=new Map(), evidence=new Map();
  const {language:dominant,languages}=sample(source,cache,evidence);
  for(const [name,lines] of unknown)names.set(name,sample(lines,cache).language);
  const available=new Set(languages);
  const scripts=languages.map(code=>[code,writingSystem(code)]);
  const dominantScript=dominant&&writingSystem(dominant);
  const found=new Set();
  function original(text) {
    if(!text||!languages.length)return '';
    const seen=evidence.get(text);
    if(seen===''||languages.includes(seen))return seen;
    // Sampling limits votes and expensive model comparisons, not which
    // originals are paired. Recheck glyphs and reuse normalized trigram hits.
    let match='';
    for(const [code,script] of scripts)if(script.test(text)){
      if(match){
        found.clear();
        observe(text,found,cache,true);
        if(found.size>1)return ''; // Same ambiguity as a sampled mixed row.
        if(found.size===1){
          const inferred=found.values().next().value;
          if(languages.includes(inferred))return inferred;
        }
        return dominantScript&&dominantScript.test(text)?dominant:'';
      }
      match=code;
    }
    return match||(dominant&&seen)||'';
  }
  function tag(row) {
    if(inventoryOnly&&!row.langs){
      const code=names.get(row.lang);
      if(code)available.add(code);
      return;
    }
    const lang=original(sourceOf(row));
    const primary=row.lang==='und'?lang:names.get(row.lang)||'';
    if(row.lang!=='und'&&primary)available.add(primary);
    row.lang=primary;
    const sourceText=row.sourceText;
    if(sourceText)delete row.sourceText;
    if(!row.langs){
      if(sourceText&&lang&&lang!==primary)row.langs={[lang]:sourceText};
      return;
    }
    const tracks=new Map();
    function add(code,value) {
      if(!code||code===primary||!value)return;
      if(tracks.has(code)&&tracks.get(code)!==value)tracks.set(code,null);
      else tracks.set(code,value);
    }
    for(const [name,value] of Object.entries(row.langs))add(names.get(name),value);
    add(lang,sourceText);
    delete row.langs;
    for(const [code,value] of tracks)if(value){
      (row.langs??={})[code]=value;
      if(code!==lang||!sourceText)available.add(code);
    }
  }
  for(const scene of scenes){
    for(const row of scene.records) {
      if(spoken(row))tag(row);
      else if(row.lang) {
        delete row.lang;
        delete row.sourceText;
      }
    }
    // The bridge copies physical choice buttons. Tag them without voting twice.
    for(const group of scene.choices)for(const option of group.options)tag(option);
  }
  for(const code of available)if(code.includes('-'))available.delete(code.split('-')[0]);
  return {scriptLanguages:[...available].sort(),current:''};
}

// The launcher starts a fresh worker for each query. Persist only the small
// inventory, keyed by reader version and the same files as the reading model.
function project(dir,root,options,inventoryOnly) {
  const files=inputs(dir);
  let file;
  if(options?.fields){
    const sources=[bridge.executable(root),...files.archives,...files.loose];
    const hash=crypto.createHash('sha256').update(semanticVersion).update(path.resolve(dir));
    for(const source of sources)hash.update(JSON.stringify([source,stat(source)]));
    file=path.join(root,'cache','script-model','renpy-'+hash.digest('hex')+'.json');
    if(inventoryOnly&&fs.existsSync(file)){
      try {
        const languages=JSON.parse(fs.readFileSync(file,'utf8'));
        if(Array.isArray(languages)&&languages.every(code=>typeof code==='string')){
          return {scriptLanguages:languages,current:''};
        }
      } catch { /* Rebuild an incomplete cache entry from the scripts. */ }
    }
  }
  const scenes=readScenes(files,root,options,inventoryOnly);
  const result=tagProject(scenes,inventoryOnly);
  if(file){
    fs.mkdirSync(path.dirname(file),{recursive:true});
    const temp=file+'.'+crypto.randomUUID()+'.tmp';
    try { fs.writeFileSync(temp,JSON.stringify(result.scriptLanguages)); fs.renameSync(temp,file); }
    finally { fs.rmSync(temp,{force:true}); }
  }
  return inventoryOnly?result:scenes;
}
function semanticScenes(dir,root,options) {
  return project(dir,root,options,false);
}
function inventory({root,exe}) {
  if(!root||!exe||!fs.existsSync(bridge.executable(root)))return {scriptLanguages:[],current:''};
  return project(path.dirname(exe),root,{fields:true},true);
}
module.exports={semanticVersion,semanticSources,semanticScenes,inventory};
