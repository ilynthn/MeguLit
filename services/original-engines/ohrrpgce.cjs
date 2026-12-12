// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const path=require('node:path');
const kit=require('./kit.cjs');
const {ENGINES,lumps,sayBoxes}=require('./makers.cjs');
const {substitutions}=require('./scenario-events.cjs');
const {add,addGroup}=require('./semantic-rows.cjs');

// OHRRPGCE wiki: SAY, BINSIZE.BIN and Text Boxes. Box IDs index records,
// not consecutive steps of a playthrough. Conditional jumps are separate
// from the signed tag assignments made by the two choice buttons.
function boxes(name,say,sizes){
 if(sizes&&sizes.length%2)return null;
 const width=sizes?.length>=18?sizes.readUInt16LE(16):400;
 if(width<400||say.length%width||say.length/width>32768)return null;
 const records=[];
 for(let at=0;at<say.length;at+=width){
  const data=say.subarray(at,at+400);
  const [lines]=sayBoxes(data);
  const options=data[348]&1?[349,367].map(p=>{
   const label=data.subarray(p,p+15),z=label.indexOf(0);
   return {label:z<0?label:label.subarray(0,z),selection:data.readInt16LE(p+15)};
  }):[];
  records.push({data,lines,options});
 }
 const dec=kit.decoder(records.flatMap(r=>r.lines.concat(r.options.map(o=>o.label))));
 const decode=b=>dec.decode(b).trimEnd();
 const model={name,records:[],choices:[]};
 for(const [id,{data,lines,options}] of records.entries()){
  let after=-1;
  const raw=lines.map(decode).join('\n').trimEnd();
  if(raw){
   const body=substitutions(raw,/\$\{([CPHVS]\d+)\}/g);
   const window={y:4*data.readInt16LE(386)+4},shrink=data.readInt16LE(388),color=data.readInt16LE(390);
   if(shrink>=0&&shrink<22)window.h=88-4*shrink;
   const condition={};
   for(const [arm,p] of [['instead',305],['after',327]]){
    const tag=data.readInt16LE(p),dest=data.readInt16LE(p+2);
    if(!tag||!dest)continue;
    if(dest<0)condition[arm]={tag,trigger:-dest};
    else if(dest<records.length)condition[arm]={tag,target:dest,targetKind:'index'};
   }
   // SAY stores literal characters, not Unity rich-text tags.
   after=add(model,id,'unknown','',{role:'body',...body,window,
    ...(Object.keys(condition).length&&{condition}),
    ...(color>0&&{effects:[{start:0,end:body.text.length,type:'palette',value:String(color)}]}),
    controls:[{at:body.text.length,type:'wait'}]}).index;
  }
  const rows=[];
  for(const [i,{label,selection}] of options.entries()){
   const text=decode(label);
   if(text)rows.push(add(model,id+'.'+i,'choice','',{text,selection}));
  }
  addGroup(model,after,rows);
 }
 return model;
}

function sources(dir){
 const scenes=ENGINES.ohrrpgce.scenes(dir);
 const sizes=kit.walk(dir,1,n=>/^binsize\.bin$/i.test(n));
 return scenes.map(s=>({...s,sizeFile:/\.say$/i.test(s.name)&&sizes.find(f=>path.dirname(f)===path.dirname(s.file))}));
}
function semanticScenes(dir){
 const models=[];
 function append(name,say,sizes){
  const model=boxes(name,say,sizes);
  if(model?.records.length)models.push(model);
 }
 for(const {file,sizeFile,read} of sources(dir)){
  const name=path.relative(dir,file).replace(/\\/g,'/');
  if(kit.size(file)>(512<<20))continue;
  const buf=read();
  if(/\.say$/i.test(name))append(name,buf,sizeFile?kit.head(sizeFile,18):null);
  else{
   const entries=lumps(buf);
   if(!entries)continue;
   const part=e=>buf.subarray(e.at,e.at+e.size);
   const sizes=entries.find(e=>/^binsize\.bin$/i.test(e.name));
   for(const e of entries)if(/\.say$/i.test(e.name))append(name+'/'+e.name,part(e),sizes&&part(sizes));
  }
 }
 return models;
}
const semanticSources=dir=>[...new Set(sources(dir).flatMap(s=>s.sizeFile?[s.file,s.sizeFile]:[s.file]))];
module.exports={semanticSources,semanticScenes};
