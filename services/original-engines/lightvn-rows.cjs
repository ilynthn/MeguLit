// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// Light.vn: Commands.xml, the official quickstart and the Japanese wiki
// (text, commands/text, commands/media, commands/var, beginnerGP).
const {add,addGroup}=require('./semantic-rows.cjs');
const {decodeText}=require('./kit.cjs');
const names=new Map(Object.entries({
 文字窓:'textbox',使用文字窓:'useTextbox',文字サイズ:'textSize',文字色:'textColour',
 文字整列:'textAlignment',文字太字:'textBold',文字斜体:'textItalic',文字自動待機:'textAutoWait',
 文字自動改行:'textAutoNewline',文章消去:'textClear',文章消去明記必須:'textExplicitClear',
 台詞情報種類:'textTableColumn',台詞情報登録:'textTableLoad',台詞情報新文章:'textTableLine',
 台詞情報追加文章:'textTableLineCont',textTableCont:'textTableLineCont',バックログ台詞登録:'backlogAddLines',
 自動ボイス登録:'setAutoVoice',自動ボイス:'autoVoice',ボイス:'voice',
 マクロ:'macro',スクリプト:'script',栞:'bookmark',待機:'wait',ボタン:'button',
 ボタン文字:'btnText',ボタングループ化:'setButtonGroup',ジャンプ:'jump',最終ジャンプ:'finaljump',
 ダイアログ:'dialog',システムダイアログ:'SystemDialog',システムメッセージ:'SystemMessage',
 タイトル追加文字列:'setTitleSuffix',
}));
const command=s=>names.get(s)||s;
const literal=s=>typeof s==='string'&&s.length>0&&!/[{}()$|"]/u.test(s);
const quoted=s=>/^"[^"]*"$/.test(s);
const value=s=>quoted(s)?s.slice(1,-1):s;
const number=s=>/^-?\d{1,8}$/.test(s);
const onOff=s=>s==='true'?true:s==='false'?false:undefined;

// Pipes and comments split commands, never quoted command arguments.
function commands(line){
 const out=[];let tokens=[];
 const token=/\s+|"(?:[^"\\]|\\.)*"|\||[^\s"|]+/gy;
 while(token.lastIndex<line.length){
  const m=token.exec(line);
  if(!m)return [];
  const word=m[0];
  if(/^\s/.test(word))continue;
  if(word.startsWith('//'))break;
  if(word==='|'){
   if(tokens.length)out.push(tokens);
   tokens=[];
  }else tokens.push(word);
 }
 if(tokens.length)out.push(tokens);
 return out;
}
// Text sections stay active until a tilde. In particular, comment
// delimiters inside a text section are visible text, not source comments.
function* statements(source){
 let textMode=false,block=false;
 for(const [pos,line] of source.split(/\r?\n/).entries()){
  let t=line.trim();
  if(block){
   const end=t.indexOf('*/');if(end<0)continue;
   t=t.slice(end+2).trim();block=false;
  }
  if(t.startsWith('~')){
   textMode=false;
   yield {pos,switchMode:true};
   if(/^~(?:【.*】|〖.*〗)$/.test(t)){yield {pos,plate:t.slice(1)};continue;}
   t=t.slice(1).trim();
  }
  if(t.startsWith('"')||t.startsWith('-"'))textMode=true;
  if(textMode){yield {pos,text:t};continue;}
  if(t.startsWith('/*')){
   const end=t.indexOf('*/',2);
   if(end<0){block=true;continue;}
   t=t.slice(end+2).trim();
  }
  for(const [i,words] of commands(t).entries())yield {pos:i?pos+'.'+i:pos,words};
 }
}
function colour(args){
 if(args.length===1&&/^#(?:[\da-f]{3}|[\da-f]{6}|[\da-f]{8})$/i.test(args[0]))return args[0];
 if((args.length===3||args.length===4)&&args.every(v=>/^\d{1,3}$/.test(v)&&+v<=255))
  return '#'+args.map(v=>(+v).toString(16).padStart(2,'0')).join('');
}
function style(key,args){
 const [v]=args;
 if(key==='textColour')return {color:colour(args)};
 if(key==='textSize')return {size:args.length===1&&number(v)&&+v>0?+v:undefined};
 if(key==='textBold'||key==='textItalic')return {[key==='textBold'?'bold':'italic']:args.length===1?onOff(v):undefined};
}
function decoration(tag){
 const spec={};
 for(const piece of tag.split('|')){
  const [key,...args]=piece.trim().split(/\s+/);
  if(key==='ruby'&&args.length)spec.reading=args.join(' ');
  else if(['rubyAt','rubyFont','textFont','文字フォント','textShadow','文字陰'].includes(key))continue;
  else {
   const props=style(command(key),args);
   if(!props)return;
   Object.assign(spec,props);
  }
 }
 return spec;
}

// Keep UTF-16 coordinates in rendered text. Only Light.vn's paired
// <...>...</> form owns a span. Don't treat literal <b> as Unity markup.
function content(raw,base={},controls=[]){
 const refs=[],ruby=[],readings=[],colors=[],effects=[];
 const fields={};let text='',offset=0;
 function append(s,format){
  const start=text.length;
  text+=s;
  const end=text.length;
  if(start===end)return;
  if(format.color){
   const prior=colors.at(-1);
   if(prior?.color===format.color&&prior.end===start)prior.end=end;
   else colors.push({start,end,color:format.color});
  }
  for(const type of ['bold','italic','size']){
   if(!format[type]||type==='size'&&format.size===base.size)continue;
   const value=String(format[type]),last=fields[type];
   if(last?.value===value&&last.end===start)last.end=end;
   else effects.push(fields[type]={type,value,start,end});
  }
 }
 function fragment(s,format){
  let at=0;
  for(const m of s.matchAll(/\\[nw]|\{\{([^{}\r\n]+)\}\}/g)){
   append(s.slice(at,m.index),format);
   at=m.index+m[0].length;
   if(m[1])refs.push({start:text.length,end:text.length,ref:m[1]});
   else if(m[0]==='\\n')append('\n',format);
   else controls.push({type:'wait',at:text.length});
  }
  append(s.slice(at),format);
 }
 for(const m of raw.matchAll(/<([^<>\r\n]+)>([^<]*)<\/>/g)){
  const spec=decoration(m[1]);if(!spec)continue;
  fragment(raw.slice(offset,m.index),base);
  const start=text.length,n=refs.length;
  fragment(m[2],{...base,...spec});
  if(spec.reading&&refs.length===n&&text.length>start){
   readings.push({start,end:text.length,reading:spec.reading});
   ruby.push([text.slice(start),spec.reading]);
  }
  offset=m.index+m[0].length;
 }
 fragment(raw.slice(offset),base);
 return {text,...(base.size&&{size:base.size}),...(controls.length&&{controls}),...(refs.length&&{refs}),
  ...(ruby.length&&{ruby,readings}),...(colors.length&&{colors}),...(effects.length&&{effects})};
}

// A scenario table is a named column, not a list of dialogue candidates.
// The first data record is row zero. Repeated unique_ids are ambiguous.
function table(source,onBudget){
 if(!source)return;
 const field=/(?:"((?:[^"]|"")*)"|([^",\r\n]*))(,|\r?\n|$)/gy;
 const rows=[];let row=[],count=0;
 while(field.lastIndex<source.length){
  const m=field.exec(source);
  if(!m)return;
  if(++count>500000){onBudget();return;}
  row.push(m[1]==null?m[2]:m[1].replace(/""/g,'"'));
  if(m[3]!==','){rows.push(row);row=[];}
 }
 const columns=rows.shift();
 if(!columns||row.length||columns.length>512||new Set(columns).size!==columns.length)return;
 const id=columns.indexOf('unique_id'),ids=new Map();
 if(id>=0)for(const [i,r] of rows.entries())if(r[id])ids.set(r[id],ids.has(r[id])?null:i);
 return {index:key=>/^\d{1,8}$/.test(key)?+key:ids.get(key),
  identity:index=>ids.get(rows[index]?.[id])===index?rows[index][id]:index,
  read:(index,column)=>rows[index]?.length===columns.length?rows[index][columns.indexOf(column)]:undefined};
}
function tables(lookup){
 const cursor=new Map();
 let column;
 function read(cmd,args){
  if(cmd==='textTableColumn'){column=args.length===1?value(args[0]):null;return;}
  const toBox=cmd!=='textTableLoad'&&/\.csv$/i.test(value(args[1]));
  const [file,key]=args.slice(toBox?1:0).map(value);
  if(!column||!literal(file)||!/\.csv$/i.test(file)||args.length>(toBox?3:2))return;
  const data=lookup(file);if(!data)return;
  const index=key!=null?data.index(key):cursor.get(data);
  if(cmd==='textTableLoad'){cursor.set(data,key!=null?index:null);return;}
  const raw=data.read(index,column);
  if(raw==null){cursor.delete(data);return;}
  // A one-off explicit lookup does not prove where an implicit read
  // would continue. Only advance a registered sequential cursor.
  if(key==null)cursor.set(data,index+1);else cursor.delete(data);
  return {raw,box:toBox?value(args[0]):null,tableRef:[file.replace(/\\/g,'/').toLowerCase(),data.identity(index)]};
 }
 return {read,reset(){column=null;cursor.clear();}};
}

// The stock name macro calls the "name" bookmark with capture 1.
// Recognize only this mapping, never run a regex from a project.
function nameMacro(macros,args){
 const [from,to]=args.map(value);
 if(!/^~(?:【\(\.\*\)】|〖\(\.\*\)〗)$/.test(from))return;
 const pair=from[1]+from.at(-1);
 if(/^~(?:スクリプト|script) (?:resources|system\/textbox)\.txt name \$1$/.test(to))macros.add(pair);
 else macros.delete(pair);
}
function voices(){
 const formats=new Map();
 function play(cmd,args){
  const [name,key,start]=args.map(value);
  if(!literal(name))return;
  if(cmd==='setAutoVoice'){
   formats.delete(name);
   const fmt=/^([^%]*)%(?:0([1-9]))?d([^%]+)$/.exec(key);
   if(fmt&&number(start)&&+start>=0&&literal(key))formats.set(name,{fmt,next:+start});
   return;
  }
  if(cmd==='voice')return literal(key)?key:null;
  const rec=formats.get(key);
  if(!rec)return;
  const [,before,width,after]=rec.fmt;
  return before+String(rec.next++).padStart(+width||0,'0')+after;
 }
 return {play,reset:()=>formats.clear()};
}

function destination(args){
 const [path,label]=args.map(value);
 if(!args.length||args.length>2||label!=null&&!/\.txt$/i.test(path))return {};
 if(!literal(path)||label!=null&&!literal(label)){
  const {text,refs}=content(args.map(value).join(' '));
  return refs?{targetTemplate:{text,refs}}:{};
 }
 return {target:label?path+' '+label:path,targetKind:'label'};
}
function menu(model){
 const buttons=new Map();
 let group;
 function register(cmd,args){
  const [id]=args;
  if(!literal(id))return;
  if(cmd==='setButtonGroup'){group=id;return;}
  if(cmd==='button'){
   buttons.delete(id);
   // Either use the current touch resources or three explicit images.
   const i=args.findIndex((v,i)=>i>=4&&['jump','finaljump','script'].includes(command(v)));
   let box=args.slice(1,i);
   if(['on_camera','カメラ付着'].includes(box.at(-1)))box.pop();
   if(box.length===6&&box.slice(0,3).every(v=>/\.(?:png|jpe?g|bmp|webp)$/i.test(value(v))))box=box.slice(3);
   if(i<0||box.length!==3||!box.every(number)||i===args.length-1)return;
   buttons.set(id,{...destination(args.slice(i+1)),window:{id,x:+box[0],y:+box[1]}});
  }else if(buttons.has(id)){
   const label=args.at(-1);
   if(!quoted(label)||!number(args[2])||+args[2]<=0||
      !(args.length===4||args.length===6&&args.slice(3,5).every(number)))return;
   Object.assign(buttons.get(id),content(value(label),{size:+args[2]}));
  }
 }
 function select(pos,prefix,after){
  const rows=[];
  if(literal(prefix))for(const [key,button] of buttons){
   if(key.startsWith(prefix)&&button.text)
    rows.push(add(model,pos+'.'+rows.length,'choice','',{command:'btnText',...button}));
  }
  addGroup(model,after,rows);
  reset();
 }
 function reset(){buttons.clear();group=null;}
 return {register,select,reset,prefix:()=>group};
}

function parse(source,name,lookup){
 const model={name,records:[],choices:[]},windows=new Map(),macros=new Set();
 const table=tables(lookup),audio=voices(),buttons=menu(model);
 let active={},backlog,explicit,autoWait,autoNewline,clear=false;
 let after=-1,last,audible,pending,shown;
 function control(row,type,fields){
  if(row)(row.controls??=[]).push({type,at:row.text.length,...fields});
 }
 function barrier(){
  last=audible=null;after=-1;pending=shown=undefined;
  clear=false;
  buttons.reset();table.reset();audio.reset();
  active={};windows.clear();
  explicit=backlog=autoWait=autoNewline=undefined;
 }
 function say(pos,raw,fresh,cmd,box,wait,tableRef){
  const current=box?windows.get(box)||{}:active;
  const controls=[];
  if(fresh&&!explicit)controls.push({at:0,type:'page'},{at:0,type:'clear'});
  else if(clear)controls.push({at:0,type:'clear'});
  clear=false;
  const body={...content(raw,current,controls),command:cmd};
  if(tableRef)body.tableRef=tableRef;
  if(current.window)body.window=current.window;
  if(current.align)body.align=current.align;
  if(!fresh||explicit)body.mode='append';
  if(backlog!=null)body.backlog=backlog;
  const speaker=pending!==undefined?pending:!fresh?shown:undefined;
  pending=undefined;shown=speaker;
  if(!body.text&&!body.refs){last=audible=null;return;}
  if(speaker){
   const actor=content(speaker);
   if(actor.refs){
    if(actor.refs.length===1&&!actor.text)body.speakerRef=actor.refs[0].ref;
    else body.speakerTemplate=actor;
   }else if(actor.text){
    body.speaker=actor.text;
    add(model,pos+'.name','speaker-name','',actor);
   }
  }
  // Explicitly clearing the stock name plate identifies narration.
  // Unmarked text can also be a line spoken via a custom macro.
  const kind=!body.text?'template':speaker?'dialogue':speaker===''?'narration':'unknown';
  if(kind==='unknown')body.role='body';
  last=add(model,pos,kind,'',body);
  if(body.text)after=last.index;
  if(wait&&!controls.some(c=>c.type==='wait'&&c.at===body.text.length))control(last,'wait');
  audible=controls.some(c=>c.type==='wait'&&c.at===body.text.length)?null:last;
 }
 function play(pos,cmd,args){
  const voice=audio.play(cmd,args);
  if(!voice)return;
  // Light.vn's backlog links playback to its latest text, not the next
  // sentence. The audio object name is not a character identifier.
  if(!audible||backlog===false||args.some(v=>['noBacklogAddition','バックログ登録禁止'].includes(v))){
   add(model,pos,'unknown','',{command:cmd,role:'voice',voice});
   return;
  }
  (audible.voiceTracks??=[]).push({voice});
  if(audible.voiceTracks.length===1)audible.voice=voice;
  else delete audible.voice;
 }
 function run(pos,words){
  const [op,...args]=words,cmd=command(op),[first,v]=args.map(value);
  if(cmd==='setAutoVoice'||cmd==='voice'||cmd==='autoVoice'){play(pos,cmd,args);return;}
  if(cmd==='wait'){
   if(['buttonSelect','ボタン選択'].includes(first))buttons.select(pos,v,after);
   else if(['preventContinueRead','続行禁止'].includes(first))buttons.select(pos,buttons.prefix(),after);
   else if(!args.length)control(last,'wait');
   else if(number(first))control(last,'pause',{ms:+first});
   audible=null;
   return;
  }
  audible=null;
  if(cmd==='textbox'){
   if(literal(first)&&args.length>=8&&args.slice(1,6).every(number)&&number(args[7])&&+args[7]>0){
    const [,x,y,,w,h]=args.map(Number);
    if(w>0&&h>0)windows.set(first,{window:{id:first,x,y,w,h},size:+args[7]});
   }
  }else if(cmd==='useTextbox'){
   active=windows.get(first)||{};
   last=null;shown=undefined;
  }else if(cmd==='textAlignment'){
   active.align=new Map([['left','left'],['左','left'],['right','right'],['右','right'],
    ['middle','center'],['中央','center']]).get(first);
  }else if(cmd==='backlogAddLines')backlog=onOff(first);
  else if(cmd==='textExplicitClear')explicit=onOff(first);
  else if(cmd==='textAutoWait')autoWait=/^[012]$/.test(first)?+first:undefined;
  else if(cmd==='textAutoNewline')autoNewline=onOff(first);
  else if(cmd==='textClear'){
   if(!first||first===active.window?.id){
    if(last)control(last,'clear');else clear=true;
    last=null;
   }
  }else if(['textTableColumn','textTableLoad','textTableLine','textTableLineCont'].includes(cmd)){
   const cell=table.read(cmd,args);
   if(cell)say(pos,cell.raw,cmd==='textTableLine',cmd,cell.box,false,cell.tableRef);
   else if(cmd!=='textTableColumn'&&cmd!=='textTableLoad'){last=null;pending=shown=undefined;}
  }else if(cmd==='macro'){
   nameMacro(macros,args);
  }else if(cmd==='script'&&first==='system/macros.txt'){
   for(const pair of lookup(first)||[])macros.add(pair);
  }else if(cmd==='script'&&first==='system/textbox.txt'&&v==='name'&&args.length===3){
   pending=value(args[2]);
  }else if(['button','btnText','setButtonGroup'].includes(cmd))buttons.register(cmd,args);
  else if(['setTitleSuffix','dialog','SystemMessage','SystemDialog'].includes(cmd)){
   if(quoted(args[0]))add(model,pos,cmd==='setTitleSuffix'?'title':'system','',{...content(first),command:cmd});
   last=null;
  }else if(['jump','finaljump','script','bookmark','if','もし','script_fin','スクリプト終了'].includes(cmd)){
   if(cmd==='jump'||cmd==='finaljump')add(model,pos,'unknown','',{role:'branch',command:cmd,...destination(args)});
   barrier();
  }else{
   // The optional target form changes already displayed text. Only
   // the non-target form supplies style for the next scenario line.
   const props=style(cmd,args);
   if(props)Object.assign(active,props);
  }
 }

 let line,blank=false;
 function flush(wait=false){
  if(!line)return;
  say(line.pos,line.raw,line.fresh,line.cmd,null,wait&&!line.cancel);
  line=null;
 }
 for(const step of statements(source)){
  if(model.records.length>200000)throw Error('LIGHTVN_SCRIPT_BUDGET');
  if(step.switchMode){flush();blank=false;continue;}
  if(step.plate){
   const s=step.plate;
   pending=macros.has(s[0]+s.at(-1))?s.slice(1,-1):undefined;
   audible=null;continue;
  }
  if(step.words){run(step.pos,step.words);continue;}
  let t=step.text;
  const fresh=t.startsWith('"'),append=t.startsWith('-"');
  if(fresh||append){
   flush();
   line={pos:step.pos,raw:'',fresh,cmd:fresh?'"':'-"'};
   t=t.slice(fresh?1:2).replace(/"$/,'');
  }
  if(!t&&!fresh&&!append){
   if(autoWait===2&&!blank)flush(true);
   blank=true;continue;
  }
  blank=false;
  const continuation=!fresh&&!append;
  if(!line)line={pos:step.pos,raw:'',fresh:false,cmd:'continue'};
  const dots=continuation?/^\.+/.exec(t)?.[0].length||0:0;
  if(continuation&&autoNewline)line.raw+='\n';
  line.cancel=t.endsWith('\\c');
  line.raw+='\n'.repeat(dots)+t.slice(dots,line.cancel?-2:undefined);
  if(t.endsWith('\\w')||autoWait===1&&!line.cancel)flush(autoWait===1);
 }
 flush();
 return model;
}

function sceneReader(resources,onBudget=()=>{}){
 const cache=new Map();
 function lookup(file){
  if(!literal(file)||/(^|[\\/])\.\.?([\\/]|$)/.test(file))return;
  const key='scripts/'+file.replace(/\\/g,'/').toLowerCase();
  if(cache.has(key))return cache.get(key);
  let result;
  try{
   const data=resources.get(key)?.();
   if(data&&key==='scripts/system/macros.txt'){
    result=new Set();
    for(const {words} of statements(data))if(words&&command(words[0])==='macro')nameMacro(result,words.slice(1));
   }else if(data&&key.endsWith('.csv'))result=table(data,onBudget);
  }catch{}
  cache.set(key,result);
  return result;
 }
 return s=>{
  try{return parse(decodeText(s.read()),s.name,lookup);}
  catch(error){
   if(error.message!=='LIGHTVN_SCRIPT_BUDGET')throw error;
   onBudget();
   return {name:s.name,records:[],choices:[]};
  }
 };
}
function models(scenes,resources){
 return scenes.map(sceneReader(resources)).filter(m=>m.records.length);
}
module.exports={models,sceneReader};
