// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs=require('node:fs');
const unityfs=require('./unityfs.cjs'),serialized=require('./unity-serialized.cjs');
const {add,rendered}=require('./semantic-rows.cjs');

// VGPrompter instructions look up text by (label, line ID). Language
// tables have those IDs but no opcode, actor, branch, or playback order.
// Keep their rows as resources, outside the reader's dialogue stream.
function language(file,code,{decrypt,table}){
  if(!file)return [];
  const limit=128*1024*1024;
  try{
    const stat=fs.lstatSync(file);
    if(!stat.isFile()||stat.size>limit)return [];
    const groups=[],name='Lines_'+code;
    for(const {data} of unityfs.read(decrypt(fs.readFileSync(file)),{maxUnpacked:limit})){
      const parsed=serialized.parse(data);
      if(!parsed?.little)continue;
      for(const obj of parsed.objects){
        if(obj.type!==114||obj.size<32+name.length)continue;
        // Unity 2019 MonoBehaviour: GameObject, enabled + padding, script,
        // then the length-prefixed m_Name. Never search unrelated payloads.
        const bytes=data.subarray(obj.offset,obj.offset+obj.size);
        if(bytes.readUInt32LE(28)!==name.length||bytes.toString('latin1',32,32+name.length)!==name)continue;
        try{groups.push(...table(bytes,(32+name.length+3)&~3));}catch{continue;}
      }
    }
    return groups;
  }catch{return [];}
}

const slot=/(?<!\[)\[(\w+)\]/g;
function content(raw){
  const visible=rendered(raw);
  if(!visible.text.includes('['))return visible;
  let text='',last=0;
  const refs=[],removed=new Uint32Array(visible.text.length+1);
  for(const m of visible.text.matchAll(slot)){
    text+=visible.text.slice(last,m.index);
    refs.push({start:text.length,end:text.length,ref:m[1]});
    last=m.index+m[0].length;
    removed.fill(1,m.index+1,last+1);
  }
  if(!refs.length)return visible;
  // Project TMP spans and page cues once, independent of slot count.
  for(let i=1;i<removed.length;i++)removed[i]+=removed[i-1];
  // Readings are only valid for a fully literal base. Keep the pair
  // and the span in lockstep when a substitution occurs inside the base.
  if(visible.readings){
    const pairs=[];
    visible.readings=visible.readings.filter((r,i)=>{
      if(removed[r.end]!==removed[r.start])return false;
      pairs.push(visible.ruby[i]);
      return true;
    });
    if(pairs.length)visible.ruby=pairs;
    else delete visible.ruby;
  }
  for(const key of ['effects','readings','colors']){
    if(!visible[key])continue;
    visible[key]=visible[key].filter(r=>{
      r.start-=removed[r.start];r.end-=removed[r.end];
      return r.start<r.end;
    });
    if(!visible[key].length)delete visible[key];
  }
  for(const c of visible.controls||[])c.at-=removed[c.at];
  return {...visible,text:text+visible.text.slice(last),refs};
}

function byLabel(groups){
  const translations=new Map();
  for(const {name,hashes,lines} of groups){
    if(!translations.has(name))translations.set(name,new Map());
    const lookup=translations.get(name);
    hashes.forEach((id,i)=>{
      const value=lines[i];
      lookup.set(id,lookup.has(id)&&lookup.get(id)!==value?null:value);
    });
  }
  return translations;
}

module.exports=(engine,langFile)=>{
  function semanticScenes(dir){
    const tables=language(langFile(dir,['ja']),'ja',engine._internal);
    if(!tables.length)return [];
    const other=langFile(dir,['zh-cn','zh-tw']), simplified=/langzh-cn\.cy$/i.test(other);
    const translations=byLabel(language(other,simplified?'zh-cn':'zh-tw',engine._internal));
    const lang=simplified?'zh-Hans':'zh-Hant';
    const scenes=[];
    for(const [name,lines] of byLabel(tables)){
      const scene={name,records:[],choices:[]},lookup=translations.get(name);
      for(const [id,line] of lines){
        if(!line)continue;
        const fields=content(line);
        if(!fields.text&&!fields.refs)continue;
        const value=lookup?.get(id),translated=value&&content(value);
        add(scene,id,'unknown','',{...fields,lineId:id,role:'resource',
          ...(translated?.text&&!translated.refs&&{langs:{[lang]:translated.text},official:true})});
      }
      if(scene.records.length)scenes.push(scene);
    }
    return scenes;
  }
  return {semanticVersion:'vgprompter-lines-v1',semanticSources:engine.sources,semanticScenes};
};
