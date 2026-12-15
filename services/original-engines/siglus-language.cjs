// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// The engine owns Scene*.pck selection, declarations, message serials and the
// table codec. Only declared dialogue and choice slots participate in a switch.
const fs=require('node:fs'),path=require('node:path');
const codec=require('../../core/japanese-restore.cjs')._internal;
const tx=require('../../core/launch-script-transaction.cjs');
const {normalizeLanguage}=require('../launch-options.cjs');
const invalid=()=>{throw Error('LAUNCH_SCRIPT_CONFLICT');};
const code=name=>normalizeLanguage(({jp:'ja',ch:'zh',cn:'zh',tw:'zh-Hant',sp:'es',kr:'ko'})[name]||name);
const limits={maxOutputLength:32<<20,maxCells:800000,maxStringBytes:64<<20};
function backupFiles(dir,manifest,originals){
 const result=new Map();
 if(!manifest)return result;
 if(manifest.adapter!=='siglus-dbs'||manifest.version!==1||!manifest.files?.length||manifest.files.length>2048)invalid();
 for(const entry of manifest.files){
  const {file,originalSha256,patchedSha256}=codec.checkedEntry(entry);
  const bytes=tx.readLocal(dir,'.megulit-japanese/dat/'+file,32<<20);
  const live=originals.get(path.join(dir,'dat',file))||tx.readLocal(dir,'dat/'+file,32<<20);
  if(result.has(file)||tx.sha(bytes)!==originalSha256||tx.sha(live)!==patchedSha256)invalid();
  result.set(file,{bytes,patchedSha256});
 }
 return result;
}
function localTracks(rows,declared){
 const byDigest=new Map(),tracks=new Set();
 for(const lang of declared.keys()){
  const texts=rows.map(slot=>slot.values.get(lang));
  if(!texts.length||texts.some(text=>!text?.trim())||!texts.some(text=>/\p{L}/u.test(text)))continue;
  const hash=tx.sha(JSON.stringify(texts));
  if(!byDigest.has(hash))byDigest.set(hash,[]);
  byDigest.get(hash).push(lang);
 }
 // A copied column is not another language. If a shared track has no
 // distinguishing body evidence, do not assign a language to it.
 for(const group of byDigest.values()){
  if(group.length===1)tracks.add(group[0]);
  else if(group.includes('ja')&&rows.filter(r=>/[ぁ-ゖ]/u.test(r.values.get('ja'))).length>rows.length*.3)tracks.add('ja');
 }
 return tracks;
}
function safeText(text,source){
 if(typeof text!=='string'||!text.trim()||text.length>8192||!text.isWellFormed()||/[\x00-\x1f\x7f]/u.test(text))return false;
 const controls=t=>JSON.stringify(t.match(/\\(?:\w+(?:\[[^\]]*\])?|.)|《[^》]*》|<[^>]+>/gu)||[]);
 return controls(text)===controls(source);
}
function launchPlan(dir,{originals,active},manifest){
 const engine=require('./scenes.cjs').ENGINES.siglus,info=engine.scriptSlots(dir);
 if(!info?.slots.size||info.slots.size>500000)return null;
 const edition='siglus:'+info.digest,declared=new Map(),ids=new Set();
 for(const [name,id] of info.columns){
  const lang=code(name);
  if(!lang||!Number.isSafeInteger(id)||id===50||id===500||ids.has(id)||declared.has(lang))invalid();
  ids.add(id);declared.set(lang,id);
 }
 if(!declared.size)return null;
 const backup=backupFiles(dir,manifest,originals);
 const seen=new Set(),rows=[],tables=[],otherTables=new Map();
 let complete=true,unique=true,budget=192<<20;
 for(const name of fs.readdirSync(path.join(dir,'dat')).filter(n=>/^text\d+\.dbs$/i.test(n)).sort()){
  const file='dat/'+name,old=backup.get(name);
  const bytes=old?.bytes||originals.get(path.join(dir,'dat',name))||tx.readLocal(dir,file,32<<20);
  const {table,scope,rowIds}=engine.readDbs(bytes,name,{...limits,consume:n=>{if((budget-=n)<0)invalid();}});
  if(scope==='script'&&rowIds&&(!table.unicode||new Set(table.columns.map(c=>c.id)).size!==table.columns.length))invalid();
  // Some text*.dbs are menus or contain no referenced instruction. They
  // cannot provide a language, but a complete edition can include them.
  if(scope!=='script'||!rowIds||!rowIds.some(id=>info.slots.has(id))){
   otherTables.set(name.toLowerCase(),JSON.stringify([scope,table.rows,table.columns.map(c=>[c.id,c.type]),rowIds]));
   continue;
  }
  const cols=new Map(),speaker=table.columns.findIndex(c=>c.id===50&&c.type===0x53);
  for(const [lang,id] of declared){
   const index=table.columns.findIndex(c=>c.id===id&&c.type===0x53);
   if(index>=0)cols.set(lang,index);
  }
  const entries=[];
  for(const [index,serial] of rowIds.entries()){
   if(!info.slots.has(serial))continue;
   const slot=info.slots.get(serial),row=table.cells[index];
   if(!slot||seen.has(serial)||!slot.text||!['b','c'].includes(slot.role)){unique=false;complete=false;continue;}
   seen.add(serial);
   const values=new Map(Array.from(cols,([lang,col])=>[lang,row[col]]));
   if(![...values.values()].includes(slot.text))complete=false;
   const item={branch:name.toLowerCase(),id:String(serial),role:slot.role,source:slot.text,
    speaker:speaker<0?'':row[speaker],index,values};
   entries.push(item);rows.push(item);
  }
  if(entries.length)tables.push({file,entries,cols,bytes,table,rowIds,originalSha256:old?.patchedSha256||tx.sha(bytes)});
 }
 if(!rows.length)return null;
 complete=complete&&seen.size===info.slots.size;
 const tracks=localTracks(rows,declared),scriptLanguages=[...tracks].sort();
 const languages=complete&&tracks.size>1?scriptLanguages:[];
 const pack=code(path.basename(info.file,'.pck').slice(5).toLowerCase());
 const base=tracks.size===1?scriptLanguages[0]:!manifest&&tracks.has(pack)?pack:'';
 const current=active?.language||base;
 function binding(){
  if(!complete)return null;
  return {edition,lines:rows.map(({branch,id,role,source,speaker})=>({
   branch,id,role,sourceHash:tx.sha(source),speakerHash:speaker?tx.sha(speaker):''
  }))};
 }
 function verified(language,input){
  if(!complete||!language||input?.language!==language||input.edition!==edition||
     !Array.isArray(input.lines)||input.lines.length!==rows.length)return null;
  const lines=new Map();
  for(const line of input.lines){
   if(typeof line?.id!=='string'||lines.has(line.id))return null;
   lines.set(line.id,line);
  }
  for(const row of rows){
   const line=lines.get(row.id);
   if(line?.branch!==row.branch||!safeText(line.text,row.source))return null;
  }
  if(!rows.some(row=>row.role==='b'&&lineDiffers(row,lines.get(row.id).text)))return null;
  return lines;
 }
 function lineDiffers(row,text){return ![...row.values.values()].includes(text);}
 function build(language,installed){
  const external=installed&&verified(language,installed);
  if(!complete||!external&&!tracks.has(language))invalid();
  const writes=[];
  for(const t of tables){
   const next=t.table.cells.map(row=>row.slice());let changed=false;
   for(const entry of t.entries){
    const text=external?external.get(entry.id).text:entry.values.get(language);
    for(const col of t.cols.values()){
     const row=next[entry.index];
     if(!row[col]||row[col]===text)continue;
     row[col]=text;changed=true;
    }
   }
   const bytes=changed?codec.encodeTable(codec.decrypt(t.bytes,limits),t.table,next):t.bytes;
   writes.push({file:t.file,originalSha256:t.originalSha256,next:bytes});
  }
  return writes;
 }
 // A read-only companion can be checked against BOTH the Scene instruction
 // and the shipped cell when a publisher edited the latter. This never
 // relaxes the stricter binding/verified/build contract for a playable swap.
 function studySource(){
  if(!unique||seen.size!==info.slots.size||!base||!tracks.has(base))return null;
  const lines=rows.map(r=>({branch:r.branch,id:r.id,role:r.role,source:r.values.get(base),language:base,
   tracks:Object.fromEntries([...tracks].map(tag=>[tag,r.values.get(tag)])),
   sourceHash:tx.sha(r.source),speakerHash:r.speaker?tx.sha(r.speaker):'',cellHash:tx.sha(r.values.get(base))}));
  function extract(members,language,kind){
   const packName=path.basename(info.file);
   const packs=[...members.keys()].filter(name=>/^scene.*\.pck$/i.test(name));
   if(packs.length||kind==='edition'){
    if(packs.length!==1||packs[0].toLowerCase()!==packName.toLowerCase()||
      tx.sha(members.get(packs[0]))!==info.digest)invalid();
   }
   const column=declared.get(language==='zh-Hans'&&!declared.has(language)?'zh':language);
   if(column==null||column===declared.get(base))invalid();
   const files=[...members.keys()].filter(name=>/^text\d+\.dbs$/i.test(name));
   if(new Set(files.map(n=>n.toLowerCase())).size!==files.length)invalid();
   const {observe,tally}=require('./script-language.cjs'),dialogue=tally(),result=[];
   let left=192<<20;
   const read=name=>engine.readDbs(members.get(name),name,{...limits,consume:n=>{if((left-=n)<0)invalid();}});
   const core=new Set(tables.map(t=>path.basename(t.file).toLowerCase()));
   for(const name of files){
    if(core.has(name.toLowerCase()))continue;
    const shape=otherTables.get(name.toLowerCase());
    if(!shape)invalid();
    const {table,scope,rowIds}=read(name);
    if(shape!==JSON.stringify([scope,table.rows,table.columns.map(c=>[c.id,c.type]),rowIds]))invalid();
   }
   for(const local of tables){
    const name=files.find(n=>n.toLowerCase()===path.basename(local.file).toLowerCase());
    if(!name)invalid();
    const {table,scope,rowIds}=read(name);
    if(scope!=='script'||!table.unicode||!rowIds||rowIds.length!==local.rowIds.length||
       new Set(table.columns.map(c=>c.id)).size!==table.columns.length)invalid();
    const byId=new Map(rowIds.map((id,i)=>[id,table.cells[i]]));
    if(byId.size!==rowIds.length||local.rowIds.some(id=>!byId.has(id)))invalid();
    const col=id=>table.columns.findIndex(c=>c.id===id&&c.type===0x53);
    const from=col(declared.get(base)),to=col(column),speaker=col(50);
    if(from<0||to<0||speaker<0)invalid();
    for(const r of local.entries){
     const row=byId.get(Number(r.id)),text=row[to];
     if(row[from]!==r.values.get(base)||row[speaker]!==r.speaker||!safeText(text,r.values.get(base)))invalid();
     if(r.role==='b'&&lineDiffers(r,text)){
      const found=new Set();
      observe(text,found);
      dialogue.count(found);
     }
     result.push({id:r.id,branch:r.branch,text});
    }
   }
   // Column declarations identify slots. The changed dialogue must itself
   // confirm the requested language, independently of choices and menu text.
   if(dialogue.result().language!==language.split('-')[0])invalid();
   return result;
  }
  return {edition,lines,extract};
 }
 return {edition,languages,scriptLanguages,current,binding,verified,build,studySource,anchors:[{file:path.basename(info.file),sha256:info.digest}]};
}
module.exports={launchPlan};
