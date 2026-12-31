// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-14 引擎百科: the engine cards of game detail → 技术资料 → 游戏引擎 and of Tools → 引擎百科.
   The engine facts are core/engine-wiki.json (Galgame-Engine-Collect, CC BY-NC-SA 4.0, built by tools/gen-engine-wiki.cjs).
   What MeguLit does with an engine comes only from MeguLit's own data, never from the wiki:
   - detected: the library recognises its games (services/original-engines/registry.cjs ENGINES)
   - reader:   an offline scenario reader for it (registry READERS)
   - layer:    an engine layer core/profiles/engines/<id>.cjs
   - seeds:    games of The Seed filed under it, and how many of them are verified (status verified / owner-ok)
   Engine names are resolved by core/profiles/index.cjs engineId (the one owner of that), plus the framework in brackets
   of a library label such as "Unity (Utage)". A wiki entry without a MeguLit engine id gets no support at all. */
const fs=require('node:fs'),path=require('node:path');
const DATA=path.join(__dirname,'..','core','engine-wiki.json');
let cached=null;
const data=()=>cached||(cached=JSON.parse(fs.readFileSync(DATA,'utf8')));

/* the MeguLit engine ids a label can mean: the framework in brackets first ("Unity (Utage)" → utage), then engineId */
function engineIds(label){
 const {engineId}=require('../core/profiles/index.cjs');const out=[];
 const framework=/\(([^)]+)\)\s*$/.exec(String(label||''));if(framework){const id=framework[1].toLowerCase().replace(/[^a-z0-9]/g,'');if(id)out.push(id);}
 const id=engineId(label);if(id&&!out.includes(id))out.push(id);
 return out;
}

function supportTable({seeds}={}){
 const {ENGINES,READERS}=require('./original-engines/registry.cjs'),{ENGINE_DIR}=require('../core/profiles/index.cjs');
 const detected=new Set(),reader=new Set(),count=new Map();
 for(const e of ENGINES)for(const id of engineIds(e.name)){detected.add(id);if(READERS[e.name]?.length)reader.add(id);}
 const games=(seeds||require('../core/profiles/seed.cjs').seeds()).games||[];
 for(const g of games){const id=engineIds(g.engine)[0];if(!id)continue;const c=count.get(id)||{games:0,verified:0};c.games++;if(g.status==='verified'||g.status==='owner-ok')c.verified++;count.set(id,c);}
 return id=>({engine:id,detected:detected.has(id),reader:reader.has(id),layer:fs.existsSync(path.join(ENGINE_DIR,id+'.cjs')),seeds:count.get(id)||{games:0,verified:0}});
}

/* the whole encyclopedia, each entry with its MeguLit support (null when the entry is not matched to a MeguLit engine) */
function list(options={}){
 const d=data(),support=supportTable(options);
 return {source:d.source,tools:d.tools,engines:d.engines.map(e=>({...e,support:e.engine?support(e.engine):null}))};
}

/* the card of a game's engine (its library label): the wiki entry of that engine if there is one, and MeguLit's support */
function forEngine(label,options={}){
 const ids=engineIds(label),d=data(),support=supportTable(options);
 const entry=ids.map(id=>d.engines.find(e=>e.engine===id)).find(Boolean)||null;
 const id=entry?.engine||ids.at(-1)||'';
 return {source:d.source,label:String(label||''),entry,support:id?support(id):null};
}

/* every address the data holds; only these are opened */
function addresses(){
 const d=data(),out=new Set([d.source.url,d.source.licenseUrl]);
 const walk=v=>{if(Array.isArray(v))v.forEach(walk);else if(v&&typeof v==='object'){if(typeof v.u==='string')out.add(v.u);Object.values(v).forEach(walk);}};
 walk(d.engines);walk(d.tools);return out;
}
async function open(url,start){
 const href=String(url||'');let u;try{u=new URL(href);}catch{throw Error('INVALID_SOURCE_URL');}
 if(!/^https?:$/.test(u.protocol)||u.username||u.password||!addresses().has(href))throw Error('INVALID_SOURCE_URL');
 await require('../core/explorer.cjs').browse(href,start);return {opened:true};
}

module.exports={list,forEngine,engineIds,open,addresses,DATA};
