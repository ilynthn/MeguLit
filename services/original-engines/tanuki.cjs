// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const kit=require('./kit.cjs'),{Blowfish}=require('./blowfish.cjs');
const {semanticReader}=require('./scenario-events.cjs');
const {add}=require('./semantic-rows.cjs');
const {ENGINES}=require('./archive-scan.cjs');

// BcsExtractor FileFormat.md: BCS/TSV is a table of rows and typed cells.
// In both compressed streams the low nibble of a reference is complemented.
// Normalize only those nibbles before using the shared LZSS decoder.
function expand(input,size){
 if(!size||size>(32<<20)||size>input.length*9)return null;
 const src=Buffer.from(input);
 let p=0,produced=0;
 while(p<src.length&&produced<size){
  const flags=src[p++];
  for(let bit=1;bit<256&&produced<size;bit*=2){
   if(flags&bit){p++;produced++;}
   else{
    if(p+2>src.length)return null;
    src[p+1]^=15;
    produced+=(src[p+1]&15)+3;
    p+=2;
   }
  }
 }
 if(p>src.length||produced<size)return null;
 return kit.lzss(src,size);
}

function bcsScene(b,name){
 const magic=b.toString('latin1',0,3);
 if(b.length<24||magic!=='TSV'&&magic!=='BCS')return null;
 const size=b.readUInt32LE(4),rows=b.readUInt32LE(8),cells=b.readUInt32LE(16);
 const base=8*(rows+cells),skip=magic==='TSV'?12:16;
 if(rows<2||!cells||base+skip>=size)return null;
 const table=expand(b.subarray(24),size);
 if(!table)return null;
 let pool=table.subarray(base+skip);
 if(magic==='TSV')new Blowfish('TLibDefKey').decryptBuffer(pool);
 else{
  pool=expand(pool,table.readUInt32LE(base+10));
  if(!pool)return null;
  pool=kit.not(pool);
 }

 const decoder=new TextDecoder('shift_jis',{fatal:true});
 function field(idx){
  const at=(rows+idx)*8;
  if((table.readUInt32LE(at)&3)!==3)return '';
  const start=table.readUInt32LE(at+4);
  if(start>=pool.length)return null;
  const s=pool.subarray(start,start+65536),end=s.indexOf(0);
  if(end<0)return null;
  try{return decoder.decode(s.subarray(0,end));}catch{return null;}
 }
 let column=-1,cursor=0;
 const names=[];
 const scene={name,records:[],choices:[]};
 for(let i=0;i<rows;i++){
  const count=table.readUInt32LE(8*i),first=table.readUInt32LE(8*i+4);
  if(first!==cursor||first+count>cells)return null;
  cursor+=count;
  if(!i){
   for(let j=0;j<count;j++){
    const heading=field(j);
    if(heading==='%name%'||heading==='%name')names.push(j);
    if(heading!=='%text%'&&heading!=='%text')continue;
    if(column>=0)return null;
    column=j;
   }
   if(column<0)return null;
  }else if(column<count){
   const raw=field(first+column);
   if(raw===null)return null;
   // BcsExtractor FormatFile documents literal backslash-n in this
   // column. The typed string has no established rich-text syntax.
   const text=raw.replace(/\\n/g,'\n').replace(/\r\n/g,'\n');
   // BCS chapter comments start with a black square. The name column is
   // optional. Blank, ambiguous or non-string cells give no speaker, and
   // the previous row cannot resolve them (VisualNoveltools bcs_extract).
   if(!text.trim()||text.trimStart().startsWith('■'))continue;
   const speaker=names.length===1&&names[0]<count?field(first+names[0]):null;
   if(speaker?.trim()){
    add(scene,i+'.name','speaker-name','',{text:speaker});
    add(scene,i,'dialogue','',{text,speaker});
   }else add(scene,i,'unknown','',{text,role:'body'});
  }
 }
 return cursor===cells?scene:null;
}

module.exports={...semanticReader(ENGINES.tanuki,bcsScene),bcsScene};
