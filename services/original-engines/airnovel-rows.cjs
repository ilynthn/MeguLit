// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {add,addGroup}=require('./semantic-rows.cjs');
const {phrase}=require('./plaintext-markup.cjs');

function attributes(s){
 const args=Object.create(null);
 for(const m of s.matchAll(/(\w+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s]+))/g))
  args[m[1]]=m[2]??m[3]??m[4];
 return args;
}
function style(p,layout){
 const attrs=attributes(layout||'');
 const rgb=/^(?:0x|#)([\da-f]{6})$/i.exec(attrs.color)?.[1];
 p.set('color',rgb&&'#'+rgb.toLowerCase());
 p.set('size',attrs.fontSize);
 p.set('align',attrs.textAlign);
 p.set('bold',attrs.fontWeight==='bold'?'true':null);
 p.set('italic',attrs.fontStyle==='italic'?'true':null);
}
function inline(p,s){
 let end=0;
 const pattern=/｜([^｜《》]+)《([^《》]+)》|([\p{Script=Han}々ヶ]+)《([^《》]+)》|&([^&\n]+)&/gu;
 for(const m of s.matchAll(pattern)){
  p.append(s.slice(end,m.index));end=m.index+m[0].length;
  if(m[5]){if(/^[a-zA-Z_][\w.:]*$/.test(m[5]))p.variable(m[5]);continue;}
  const start=p.text.length;
  p.append(m[1]||m[3]);
  const reading=(m[2]||m[4]).split('｜').at(-1);
  if(reading!=='*')p.reading(start,reading);
 }
 p.append(s.slice(end));
}
function parse(source,name){
 const model={name,records:[],choices:[]};
 const layers=new Map(),chars=new Map([['@','l'],['\\','p']]);
 let current,skip,link,rows=[],after=-1,p,first,record;
 function content(pos){
  if(!p){
   first=pos;p=phrase();
   if(layers.has(current))style(p,layers.get(current));
  }
  return p;
 }
 function choices(){addGroup(model,after,rows);rows=[];}
 function flush(){
  if(!p)return;
  const fields=p.done();
  p=null;
  if(current)fields.window={id:current};
  if(record!=null)fields.backlog=record;
  record=undefined;
  if(!fields.text.trim()&&!fields.refs)return;
  if(link){
   if(fields.text.trim())rows.push(add(model,first,'choice','',{...fields,...link}));
  }else{
   choices();
   if(fields.text.trim())after=add(model,first,'unknown','',{role:'body',...fields}).index;
   else add(model,first,'template','',fields);
  }
 }
 function control(op,args){
  if(!p&&after>=0&&!link&&['r','er','clear_text'].includes(op)){
   const row=model.records[after];
   (row.controls??=[]).push({type:op==='r'?'break':'clear',at:row.text.length});
   return;
  }
  if(op==='r'){p?.append('\n');return;}
  if(op==='wait'){if(/^\d+$/.test(args.time))p?.control('pause',{value:args.time+'ms'});return;}
  if(!['p','l','waitclick','er','clear_text'].includes(op))return;
  if(['p','l','waitclick'].includes(op))p?.control('wait');
  if(op==='p')p?.control('page');
  if(op==='er'||op==='clear_text'||args.er==='true')p?.control('clear');
  flush();
 }
 let pos=0;
 for(const raw of source.split(/\r?\n/)){
  const line=raw.trim();
  if(!line||line.startsWith(';'))continue;
  if(line.startsWith('*')&&!skip){flush();choices();after=-1;continue;}
  if(/^&[^&]*=/.test(line))continue;
  for(const m of line.matchAll(/\[((?:[^\]"']|"[^"]*"|'[^']*')*)\]|([^\[@\\]+)|([@\\])/g)){
   pos++;
   if(m[1]==null){
    if(skip)continue;
    if(m[3])control(chars.get(m[3]),{});
    else inline(content(pos),m[2]);
    continue;
   }
   const op=/^\s*(\w+)/.exec(m[1])?.[1]?.toLowerCase();
   if(skip){if(op===skip)skip=null;continue;}
   if(op==='macro'||op==='iscript'){skip=op==='macro'?'endmacro':'endscript';continue;}
   const a=attributes(m[1]);
   if(op==='char2macro'&&a.char&&a.name)chars.set(a.char,a.name);
   else if(op==='current'){flush();current=a.layer;}
   else if(op==='lay'&&a.layer&&a.layout)layers.set(a.layer,a.layout);
   else if(op==='span')style(content(pos),a.layout);
   else if(op==='ch'&&a.text!=null){
    if(a.record!=null&&p&&record!==(a.record==='true'))flush();
    if(a.record==='false'||a.record==='true')record=a.record==='true';
    inline(content(pos),a.text.replace(/\[r\]/g,'\n'));
   }else if(op==='title'&&a.text){flush();add(model,pos,'title','',{text:a.text});}
   else if(op==='rec_ch'&&a.text){flush();add(model,pos,'ui','',{text:a.text,role:'history',backlog:true});}
   else if(op==='link'){
    flush();
    const label=a.label||a.target||'',target=(a.fn||'')+label;
    link={...(target&&!target.includes('&')&&{target})};
   }else if(op==='endlink'){if(link)flush();link=null;}
   else if(op==='s'){flush();choices();}
   else control(op,a);
  }
 }
 if(!link)flush();
 choices();
 return model;
}
module.exports={parse};
