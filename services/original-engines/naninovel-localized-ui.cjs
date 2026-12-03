// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs=require('node:fs'),path=require('node:path');
const unityfs=require('./unityfs.cjs'),serialized=require('./unity-serialized.cjs');
const {add}=require('./semantic-rows.cjs');
const {stripRichText}=require('../../core/rich-text.cjs');

function sources(bundleDir,table){
 if(!bundleDir)return [];
 return fs.readdirSync(bundleDir).filter(name=>
  /(?:^|-)managedtext_assets_.*\.bundle$/i.test(name)||
  /-localization-[a-z-]+-text_assets_.*\.bundle$/i.test(name)||name===table?.bundle
 ).sort().map(name=>path.join(bundleDir,name));
}

function fields(text){
 const entries=new Map();
 for(const line of text.split(/\r?\n/)){
  const match=/^([^;:\s][^:\r\n]*):[ \t]*(.*)$/.exec(line);
  if(match)entries.set(match[1].trim(),match[2].trim());
 }
 return entries;
}

function pair(scene,key,ja,zh){
 if(typeof ja!=='string'||typeof zh!=='string')return;
 const chinese=stripRichText(zh).trim();
 if(!stripRichText(ja).trim()||!chinese)return;
 add(scene,key,'ui',ja,{langs:{'zh-Hans':chinese},official:true});
}

// These bundles declare language by numeric enum inside each field. Both enum values and the
// bundle are supplied by the edition. The field stays tied to its owning object, ID and revision.
function localizedObject(scene,asset,table){
 for(const entry of asset._items||[]){
  if(entry?._id==null)continue;
  for(const [field,translations] of Object.entries(entry._item||entry)){
   if(!Array.isArray(translations))continue;
   const get=locale=>translations.find(item=>item?._locale===locale)?._text;
   const key=JSON.stringify([asset.m_Name,entry._id,entry._version??null,field]);
   pair(scene,key,get(table.japanese),get(table.chinese));
  }
 }
}

function scenes(files,table){
 const scene={name:'ManagedText',records:[],choices:[]},catalog={name:'LocalizedFields',records:[],choices:[]};
 const originals=new Map(),chinese=new Map();
 for(const file of files){
  const custom=path.basename(file)===table?.bundle;
  const localized=/-localization-/i.test(path.basename(file));
  let nodes;
  // Optional UI bundles can use a different Unity format. Keep the verified scripts and other documents.
  try{nodes=unityfs.read(file,{maxUnpacked:32<<20});}catch{continue;}
  for(const node of nodes){
   if(/\.(?:resS|resource)$/i.test(node.name))continue;
   let serializedFile;
   try{serializedFile=serialized.parse(node.data);}catch{continue;}
   if(!serializedFile?.little)continue;
   for(const obj of serializedFile.objects){
    if(custom){
     if(obj.type===114&&obj.tree?.some(n=>n.level===1&&n.name==='_items')){
      let asset;
      try{asset=serialized.readValue(node.data,obj,obj.offset,serializedFile.little);}catch{continue;}
      if(Array.isArray(asset?._items))localizedObject(catalog,asset,table);
     }
     continue;
    }
    if(obj.type!==49)continue;
    const doc=serialized.textAsset(node.data,obj);
    if(!doc)continue;
    const text=doc.text.toString('utf8').replace(/^\uFEFF/,'');
    if(!localized){originals.set(doc.name,fields(text));continue;}
    const header=/^;[^\r\n]*?<ja(?:-JP)?>\s+to\s+[^\r\n]*?<zh-(?:Hans|CN)>\s+localization document for ['\x60]([^'\x60]+)['\x60] managed text document/im.exec(text.split('\n',1)[0]);
    if(header)chinese.set(header[1],fields(text));
   }
  }
 }
 for(const [name,entries] of chinese){
  const source=originals.get(name);
  if(source)for(const [id,zh] of entries)pair(scene,name+'/'+id,source.get(id),zh);
 }
 return [scene,catalog].filter(s=>s.records.length);
}

module.exports={sources,scenes};
