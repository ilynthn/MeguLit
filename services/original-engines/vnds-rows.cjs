// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {add,addGroup}=require('./semantic-rows.cjs');
const {phrase}=require('./plaintext-markup.cjs');

// VNDS uses the foreground index followed by brightness, in that order.
// Its output palette is RGB555, including two special gray levels.
function color(code,bright){
 if(code<30||code>37)return null;
 const index=code-30,gray=bright&&index===0;
 const level=gray?15:bright?31:index===7?24:15;
 const channel=Math.round(255*level/31).toString(16).padStart(2,'0');
 return '#'+[1,2,4].map(bit=>gray||index&bit?channel:'00').join('');
}
function inline(raw,wait){
 const p=phrase();
 let end=0;
 for(const m of raw.matchAll(/\\x1[bB]\[(0|3[0-79])(?:;([01]))?m|\{\$([^}\s]+)\}|\$\$|\$([^\s]+)/g)){
  p.append(raw.slice(end,m.index));
  end=m.index+m[0].length;
  if(m[1])p.set('color',color(+m[1],m[2]==='1'));
  else if(m[0]==='$$')p.append('$');
  else p.variable(m[3]||m[4]);
 }
 p.append(raw.slice(end));
 if(wait)p.control('wait');
 return p.done();
}
function destinations(lines,i){
 const targets=new Map();
 while(i<lines.length){
  const m=/^if\s+selected\s*==\s*(\d+)$/.exec(lines[i].s);
  if(!m)break;
  const body=lines[++i]?.s;
  if(lines[++i]?.s!=='fi')break;
  const jump=/^(?:goto\s+(\S+)|jump\s+(\S+\.scr(?:\s+\S+)?))$/i.exec(body);
  if(jump&&!body.includes('$'))targets.set(+m[1],jump[1]||jump[2]);
  i++;
 }
 return targets;
}
function parse(source,name){
 const model={name,records:[],choices:[]};
 const lines=source.split(/\r?\n/).map((s,pos)=>({s:s.trim(),pos})).filter(({s})=>s&&!s.startsWith('#'));
 let after=-1;
 const conditions=[];
 for(const [i,{s,pos}] of lines.entries()){
  if(s.startsWith('if ')){conditions.push(s.slice(3));continue;}
  if(s==='fi'){conditions.pop();continue;}
  if(/^(?:label|goto|jump)\s/.test(s)){after=-1;continue;}
  const flags=conditions.length?{conditional:true,...(conditions.length===1&&{condition:conditions[0]})}:{};
  if(s==='cleartext'||s==='cleartext !'||/^text\s+[!~]/.test(s)){
   const previous=model.records[after];
   if(!previous)continue;
   const at=previous.text.length,controls=previous.controls??=[];
   if(s.startsWith('cleartext'))controls.push({at,type:'clear',...(s.endsWith('!')&&{history:true})});
   else{
    controls.push({at,type:'break'});
    if(s.endsWith('!'))controls.push({at,type:'wait'});
   }
   continue;
  }
  const text=/^text\s+(@?)(.+)$/.exec(s);
  if(text){
   const fields=inline(text[2],!text[1]);
   if(fields.text)after=add(model,pos,'unknown','',{role:'body',...fields,...flags}).index;
   else if(fields.refs)add(model,pos,'template','',{...fields,...flags});
   continue;
  }
  if(!s.startsWith('choice '))continue;
  const targets=destinations(lines,i+1),rows=[];
  for(const [j,label] of s.slice(7).split('|').entries()){
   const selection=j+1,target=targets.get(selection),fields=inline(label.trim(),false);
   if(fields.text)rows.push(add(model,pos+'.'+j,'choice','',{...fields,selection,...flags,...(target&&{target})}));
  }
  addGroup(model,after,rows);
 }
 return model;
}
module.exports={parse};
