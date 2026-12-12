// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {integer,rgb}=require('./yuris-eris-syntax.cjs');

// TC and TS apply only to the current script line. Their resets restore
// user-configured defaults, not a hard-coded color or square pixel size.
function inline(source,config){
 const row={text:''},active=new Map();
 function change(type,value){
  const old=active.get(type),end=row.text.length;
  if(old&&old.start<end){
   if(type==='color')(row.colors??=[]).push({start:old.start,end,color:old.value});
   else (row.effects??=[]).push({...old,end});
  }
  if(value!=null)active.set(type,{start:end,type,value});
  else active.delete(type);
 }
 function style(key,body){
  const args=body.trim()?body.split(',').map(v=>v.trim()):[];
  if(args.length>2)return false;
  const values=args.map(key==='TC'?rgb:integer);
  if(values.some(n=>n==null))return false;
  if(key==='TC'){
   const [start,end=start]=values;
   change('color',start===end?start:null);
   change('gradient',start!==end?start+','+end:null);
  }else{
   const [x,y=x]=values;
   if(args.length&&!(x>0&&y>0))return false;
   change('size',x&&x===y?String(x):null);
   change('sizeX',x!==y?String(x):null);
   change('sizeY',x!==y?String(y):null);
  }
  return true;
 }
 function slot(ref){
  const at=row.text.length;
  for(let i=(row.controls?.length||0)-1;i>=0&&row.controls[i].at===at;i--)row.controls[i].beforeRef=true;
  const effects=Array.from(active.values(),({type,value})=>({type,value}));
  (row.refs??=[]).push({ref,start:at,end:at,...(effects.length&&{effects})});
 }
 const ruby=config.ruby;
 const command=/\\(?:(TXS[GL]\(\d+\))|(TC|TS)\(([^()]*)\)|([CRPcrp])(?![a-zA-Z.]))/y;
 for(let pos=0;pos<source.length;){
  const start=row.text.length;
  if(source[pos]==='\\'){
   command.lastIndex=pos;
   const match=command.exec(source);
   if(!match)return;
   if(match[1])slot(match[1]);
   else if(match[2]){if(!style(match[2],match[3]))return;}
   else{
    const code=config.controls.get(match[4]);
    if(!code)return;
    (row.controls??=[]).push({at:start,type:code});
    if(code==='page')row.controls.push({at:start,type:'clear'});
   }
   pos=command.lastIndex;
  }else if(ruby&&source[pos]===ruby.open){
   const end=source.indexOf(ruby.close,pos+1);
   if(end<0)return;
   const inner=source.slice(pos+1,end),separator=inner.indexOf(ruby.split);
   if(separator<=0||inner.includes(ruby.open)||inner.includes('\\'))return;
   const base=inner.slice(0,separator),reading=inner.slice(separator+1);
   row.text+=base;
   if(reading){
    (row.ruby??=[]).push([base,reading]);
    (row.readings??=[]).push({start,end:row.text.length,reading});
   }
   pos=end+1;
  }else if(ruby&&source[pos]===ruby.close)return;
  else row.text+=source[pos++];
 }
 for(const key of active.keys())change(key);
 if(!row.refs){
  const size=row.effects?.find(s=>s.type==='size'&&s.start===0&&s.end===row.text.length);
  if(size)row.size=Number(size.value);
 }
 return row;
}

module.exports={inline};
