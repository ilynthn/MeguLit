// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {parseAsb}=require('./scenes.cjs');
const {add,addGroup}=require('./semantic-rows.cjs');
const {phrase}=require('./plaintext-markup.cjs');
const {clean}=require('./voice-ref.cjs');

const literal=Symbol('literal'),continuation=Symbol('continuation');
const variable=s=>typeof s==='string'&&/^\$[\w.\u3040-\u9fff]+$/u.test(s);
function valid(ok){if(!ok)throw Error('ARTEMIS_COMMAND');}

// SCP has positional arguments as well as key=value. Do not turn a comment
// marker or a closing bracket inside a quoted operand into a delimiter.
function tag(line,at){
 const op=/[^\s[\]"'=]+/y;
 let pos=at+1,slot=0,count=0;
 function spaces(){while(pos<line.length&&/\s/.test(line[pos]))pos++;}
 function word(){
  op.lastIndex=pos;
  const match=op.exec(line);
  valid(match);
  pos=op.lastIndex;
  return match[0];
 }
 function value(){
  const quote=line[pos];
  if(quote!=='"'&&quote!=="'")return word();
  pos++;
  let result='';
  while(pos<line.length){
   const c=line[pos++];
   if(c===quote)return result;
   if(c==='\\'&&(line[pos]===quote||line[pos]==='\\'))result+=line[pos++];
   else result+=c;
  }
  valid(false);
 }
 spaces();
 const name=word(),a=Object.create(null);
 for(;;){
  spaces();
  if(line[pos]===']')return {name,a,end:pos+1};
  let key=String(slot),v=value();
  spaces();
  if(line[pos]==='='){
   pos++;spaces();
   key=v;v=value();
  }else slot++;
  valid(key&&!Object.hasOwn(a,key)&&++count<=256);
  a[key]=v;
 }
}

function textProgram(raw,visit){
 let skip='',label=false,command=false,marked=false,previous=false;
 const lines=raw.replace(/^\ufeff/,'').split(/\r?\n/);
 valid(!raw.includes('\0')&&lines.length<=500000);
 for(let n=0;n<lines.length;n++){
  const line=lines[n].trim();
  valid(line.length<=65536);
  if(skip){
   if(line.startsWith('[/'+skip+']'))skip='';
   else valid(!line.startsWith('['+skip+']'));
   continue;
  }
  if(!line||line[0]==='*'||line[0]==='#'){
   if(line[0]==='*')label=true;
   visit(n,line?'label':null);
   previous=false;
   continue;
  }
  if(line.startsWith('//')||line.startsWith(';'))continue;
  let i=0,content=false;
  while(i<line.length){
   if(line.startsWith('//',i)||line[i]===';')break;
   const at=n+'.'+i;
   if(line[i]==='['){
    const {name,a,end}=tag(line,i);
    if(name==='lua'||name==='macro'){
     valid(!i);
     skip=name;
     previous=false;visit(at,null);
     break;
    }
    valid(name!=='/lua'&&name!=='/macro');
    command=true;
    if(['name','sel_text','print','RegisterTextToHistory','ルビ'].includes(name)||name.startsWith('&'))marked=true;
    if(['print','ルビ','ruby'].includes(name)){
     if(previous&&!content)visit(at,continuation);
     content=true;
    }
    visit(at,name,a);
    i=end;
   }else{
    const start=i;
    while(i<line.length&&line[i]!=='['&&line[i]!==';'&&!line.startsWith('//',i))i++;
    let data=line.slice(start,i);
    if(i<line.length&&line[i]!=='[')data=data.trimEnd();
    if(!data)continue;
    if(previous&&!content)visit(at,continuation);
    content=true;
    visit(at,literal,{data});
   }
  }
  previous=content;
 }
 valid(!skip&&command&&(label||marked));
}

function scene(name,input){
 const model={name,records:[],choices:[]};
 const binary=Buffer.isBuffer(input),branches=[];
 function event(at,kind,fields){
  const condition=branches.at(-1);
  return add(model,at,kind,'',condition?{conditional:true,condition,...fields}:fields);
 }
 let p=phrase(),person={},start,reading,track,after=-1,choices=[],newline=false;
 function group(){
  if(choices.length)addGroup(model,after,choices);
  choices=[];
 }
 function flush(){
  valid(!reading);
  const fields=p.done();
  if(fields.text.trim()||fields.refs){
   group();
   const kind=!fields.text.trim()?'template':person.uncertain?'unknown':
    person.speaker||person.speakerRef?'dialogue':'narration';
   if(kind==='unknown')fields.role='body';
   if(track){fields.voice=track.voice;fields.voiceTracks=[track];}
   const {uncertain,...names}=person;
   const row=event(start,kind,{...fields,...names});
   if(kind!=='template')after=row.index;
   person={};track=undefined;
  }
  p=phrase();reading=undefined;start=undefined;newline=false;
 }
 function append(at,text,ref=false){
  valid(typeof text==='string');
  start??=at;
  if(ref)p.variable(text);
  else p.append(text);
  newline=false;
 }
 function speaker(at,id,display,file){
  flush();group();
  person={};track=undefined;
  if(display){
   if(variable(display))person.speakerRef=display;
   else person.speaker=display;
   if(id&&!variable(id))person.speakerId=id;
   if(person.speaker)event(at+'.name','speaker-name',{text:display,...person});
  }
  if(file&&!variable(file)){
   const voice=clean(file);
   if(voice)track={voice,file};
  }
 }
 function visit(at,op,a={}){
  if(['if','loop','else','elseif','/if','/loop'].includes(op)){
   flush();group();person={};track=undefined;
   const next=op==='loop'||op==='if',prev=next?null:branches.pop();
   valid(next||prev&&((prev.arm==='loop')===(op==='/loop')));
   if(op[0]==='/')return;
   valid(branches.length<32);
   const expression=op==='else'?prev.expression:a.estimate;
   const outer=branches.at(-1);
   branches.push({at:prev?.at??at,arm:op==='if'?'then':op,...(expression&&{expression}),...(outer&&{outer})});
   return;
  }
  if(op===continuation||op==='r'){
   if(start!=null&&!newline){
    p.append('\n');newline=true; // scriptFields derives one break per newline.
   }
   return;
  }
  if(op==='print'||op===literal){
   append(at,a.data,op==='print'&&variable(a.data));return;
  }
  if(op==='ruby'){
   valid(!reading&&a.text);
   reading={at:p.text.length,value:a.text};
   return;
  }
  if(op==='/ruby'){
   valid(reading);
   if(!variable(reading.value))p.reading(reading.at,reading.value);
   reading=undefined;return;
  }
  if(op==='ルビ'&&a.rb){
   const pair=/^([^/]+)\/([^/]+)$/.exec(a.rb);
   if(pair){
    const offset=p.text.length;append(at,pair[1]);p.reading(offset,pair[2]);
   }
   return;
  }
  if(op==='name') {
   let last=0;
   while(Object.hasOwn(a,last+1))last++;
   if(binary&&start==null&&(person.speaker||person.speakerRef||person.uncertain)){
    person={uncertain:true};track=undefined;
    if(a[last]&&!variable(a[last]))event(at+'.name','speaker-name',{text:a[last]});
   }else speaker(at,last?a[0]:undefined,a[last]??a.name,a.voice);
   return;
  }
  if(!binary&&typeof op==='string'&&/[^\x00-\x7f]/.test(op)){
   const voiced=(a.voice||a.file)&&Object.keys(a).every(k=>['file','voice','name'].includes(k));
   if(a.name||voiced)speaker(at,op,a.name??op,a.voice||a.file);
   else if(!Object.keys(a).length){
    flush();group();person={uncertain:true};track=undefined;
   }
   return;
  }
  if(op==='p'&&start!=null)p.control('p'); // A boundary, without assuming an implicit click.
  flush();
  if(op==='sel_text'){
   if(a.text?.trim()){
    const fields=variable(a.text)?{text:'',refs:[{start:0,end:0,ref:a.text}]}:{text:a.text};
    choices.push(event(at,'choice',fields));
   }
  }else{
   group();
   if(op==='RegisterTextToHistory'&&a[1]){
    event(at,'system',{text:a[1],role:'history',backlog:true});
   }
   if(op==='dialog'&&(a.title||a.message))event(at,'system',{text:a.message||a.title,role:'dialog'});
   if (op==='label')after=-1;
   if(!op||op==='label'||op==='p'||op==='dialog'){person={};track=undefined;}
  }
 }
 try{
  if(binary)parseAsb(input,visit);
  else textProgram(input,visit);
  valid(!branches.length);
  flush();group();
  return model.records.length?model:null;
 }catch{return null;}
}
module.exports={scene};
