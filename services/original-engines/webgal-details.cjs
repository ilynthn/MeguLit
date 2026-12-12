// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// Optional WebGAL instruction projection. The main reader supplies the
// command/operand grammar. Nothing here evaluates a game expression or CSS.
const {add,addGroup}=require('./semantic-rows.cjs');

function *statements(source){
 const lines=source.replace(/\r/g,'').split('\n');
 for(let i=0;i<lines.length;i++){
  const pos=i;
  let raw=lines[i];
  while(i+1<lines.length){
   const next=lines[i+1],continued=raw.endsWith('\\');
   if(!continued&&(!/^ +[|-]/.test(next)||next.includes('-concat')))break;
   const tail=next.trim();
   if(continued)raw=raw.slice(0,-1);
   raw+=(tail.startsWith('-')?' ':'')+tail;
   i++;
  }
  // A semicolon starts an inline comment. Escaped CSS semicolons and
  // escaped choice delimiters belong to the corresponding operand.
  for(let j=0;j<raw.length;j++){
   if(raw[j]==='\\')j++;
   else if(raw[j]===';'){raw=raw.slice(0,j);break;}
  }
  if(raw.trim())yield {pos,raw:raw.trim()};
 }
}
function splitLines(source){
 const lines=[];
 let offset=0;
 for(let i=0;i<source.length;i++){
  if(source[i]==='\\')i++;
  else if(source[i]==='|'){lines.push(source.slice(offset,i));offset=i+1;}
 }
 return [...lines,source.slice(offset)];
}
function operand(source){
 let text='',pos=0;
 const refs=[];
 for(const m of source.matchAll(/\\([\\|:,.;{}n])|\{([^{}\n]+)\}/g)){
  text+=source.slice(pos,m.index);
  if(m[1])text+=m[1]==='n'?'\n':m[1];
  else refs.push({start:text.length,end:text.length,ref:m[2]});
  pos=m.index+m[0].length;
 }
 return {text:text+source.slice(pos),...(refs.length&&{refs})};
}
function destination(raw){
 const value=operand(raw.trim());
 if(value.refs)return {targetTemplate:value};
 return value.text?{target:value.text,targetKind:'label'}:{};
}
function speakerFields(name){
 if(!name)return {};
 const value=operand(name);
 if(!value.refs)return {speaker:value.text};
 if(!value.text&&value.refs.length===1)return {speakerRef:value.refs[0].ref};
 return {speakerTemplate:value};
}

// A literal opaque RGB colour is safe to project. Named CSS rules, custom
// properties, blending and alpha depend on the renderer.
function rgb(value){
 if(!value)return;
 const hex=/^#([\da-f]{6})(?:ff)?$/i.exec(value);
 if(hex)return '#'+hex[1].toLowerCase();
 if(/^#[\da-f]{3}$/i.test(value))return '#'+Array.from(value.slice(1),s=>s+s).join('').toLowerCase();
 const parts=/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(?:,\s*1(?:\.0*)?\s*)?\)$/i.exec(value);
 if(parts&&parts.slice(1).every(n=>+n<=255))return '#'+parts.slice(1).map(n=>(+n).toString(16).padStart(2,'0')).join('');
}
function enhanced(raw){
 if(!/(?:^|\s)(?:style|style-alltext|ruby|tips)=/.test(raw))return {ruby:raw};
 const attrs=new Map(),css=new Map(),effects=[];
 const keys=Array.from(raw.matchAll(/(?:^|\s)([\w-]+)=/g));
 for(const [i,m] of keys.entries()){
  const value=raw.slice(m.index+m[0].length,keys[i+1]?.index).trim().replace(/~/g,':');
  attrs.set(m[1],value);
 }
 for(const key of ['style','style-alltext']){
  for(const decl of (attrs.get(key)||'').replace(/\\;/g,';').split(';')){
   const at=decl.indexOf(':');
   if(at>0)css.set(decl.slice(0,at).trim().toLowerCase(),decl.slice(at+1).trim());
  }
 }
 const style=css.get('font-style'),weight=css.get('font-weight'),size=css.get('font-size');
 if(style==='italic')effects.push({type:'italic',value:'true'});
 if(weight==='bold')effects.push({type:'bold',value:'true'});
 else if(/^[1-9]00$/.test(weight))effects.push({type:'weight',value:weight});
 if(/^\d+(?:\.\d+)?(?:px|%|em|rem)$/.test(size))effects.push({type:'size',value:size});
 if(css.get('text-decoration')==='underline')effects.push({type:'underline',value:'true'});
 if(css.get('text-decoration')==='line-through')effects.push({type:'strike',value:'true'});
 return {ruby:attrs.get('ruby'),color:rgb(css.get('color')),effects};
}
function dialogue(source){
 const out={text:''};
 function append(raw,style){
  const slot=operand(raw),start=out.text.length;
  out.text+=slot.text;
  const end=out.text.length;
  for(const ref of slot.refs||[]){
   (out.refs??=[]).push({...ref,start:start+ref.start,end:start+ref.end,
    ...(style?.color&&{color:style.color}),...(style?.effects?.length&&{effects:style.effects})});
  }
  if(!style||start===end)return;
  if(style.ruby&&!slot.refs){
   const reading=operand(style.ruby);
   if(!reading.refs&&reading.text){
    (out.readings??=[]).push({start,end,reading:reading.text});
    (out.ruby??=[]).push([slot.text,reading.text]);
   }
  }
  if(style.color)(out.colors??=[]).push({start,end,color:style.color});
  for(const effect of style.effects||[])(out.effects??=[]).push({start,end,...effect});
 }
 for(const [i,line] of splitLines(source).entries()){
  if(i)out.text+='\n';
  let pos=0;
  for(const m of line.matchAll(/\[([^\[\]]+)\]\(([^)]+)\)/g)){
   append(line.slice(pos,m.index));
   append(m[1],enhanced(m[2]));
   pos=m.index+m[0].length;
  }
  append(line.slice(pos));
 }
 return out;
}
function concat(previous,part){
 const row={text:previous.text+part.text},offset=previous.text.length;
 for(const key of ['refs','readings','colors','effects']){
  if(!previous[key]&&!part[key])continue;
  row[key]=[...(previous[key]||[]),...(part[key]||[]).map(r=>({...r,start:r.start+offset,end:r.end+offset}))];
 }
 if(previous.ruby||part.ruby)row.ruby=[...(previous.ruby||[]),...(part.ruby||[])];
 return row;
}

function argumentsOf(args){
 const options=new Map();
 for(const item of args){
  const at=item.indexOf('='),key=at<0?item:item.slice(0,at);
  if(!options.has(key))options.set(key,at<0?'true':item.slice(at+1).trim());
 }
 return options;
}
function guard(when,show){
 if(!when&&!show)return {};
 return {conditional:true,condition:when&&show?{when,show}:when||show};
}
function choices(source,when,colon){
 const rows=[];
 for(const [i,item] of splitLines(source).entries()){
  let part=item.trim(),show,enabled;
  const arrow=part.indexOf('->');
  if(arrow>0){
   const conditions=/^(?:\((.+)\))?(?:\[(.+)\])?$/.exec(part.slice(0,arrow).trim());
   if(conditions){
    [,show,enabled]=conditions;
    part=part.slice(arrow+2);
   }
  }
  const at=colon(part),label=operand((at<0?part:part.slice(0,at)).trim());
  if(!label.text&&!label.refs)continue;
  const target=at<0?{}:destination(part.slice(at+1));
  rows.push({slot:i,...label,...target,...guard(when,show),
   ...(enabled&&{enabledWhen:enabled}),command:'choose'});
 }
 return rows;
}
function speechAudio(fields,audio,args,at){
 // The vocal performer uses only the first vocal argument. Its figure
 // selector drives lip sync, not an actor identity or a text window.
 if(!audio||operand(audio).refs)return;
 fields.voice=audio;
 const track={voice:audio,at},v=args.get('volume');
 if(/^-?\d+(?:\.\d+)?$/.test(v))track.volumePercent=Math.max(0,Math.min(100,+v));
 const key=args.get('figureId');
 if(key&&!operand(key).refs)track.figureId=key;
 const positions=['center','left','right','left13','right13','left14','right14'].filter(k=>args.get(k)==='true');
 if(!key&&positions.length===1)track.figurePosition=positions[0];
 if(at||track.volumePercent!=null||track.figureId||track.figurePosition){
  if(fields.refs?.some(r=>r.start===at))track.beforeRef=true;
  fields.voiceTracks=[track];
 }
}
function intro(scene,pos,source,args,when){
 const label=operand(splitLines(source).join('\n'));
 const fields={...label,role:'intro',command:'intro',window:{type:'fullscreen'},...guard(when)};
 const color=rgb(args.get('fontColor')),size=args.get('fontSize');
 if(color)fields.color=color;
 if(['small','medium','large'].includes(size))fields.size=size;
 const step=args.get('userForward')==='true',delay=args.get('delayTime');
 for(const m of label.text.matchAll(/\n/g)){
  const at=m.index+1,pre=label.refs?.some(r=>r.start===at)?{beforeRef:true}:{};
  if(step)(fields.controls??=[]).push({at,...pre,type:'wait'});
  else if(/^\d+$/.test(delay))(fields.controls??=[]).push({at,...pre,type:'pause',value:delay+'ms'});
 }
 if(step||args.get('hold')==='true')(fields.controls??=[]).push({at:label.text.length,type:'wait'});
 add(scene,pos,'system','',fields);
}

const transfers=new Map([['jumplabel','jumpLabel'],['callscene','callScene'],['changescene','changeScene'],
 ['return','return'],['end','end']]);
// Propagate only literal nameplate state through local edges. Each input
// can move from unseen to one name, then to unknown. Loops thus converge
// without selecting a route or executing an expression.
function nameplates(program){
 const labels=new Map(),incoming=[],todo=[];
 function merge(index,name){
  if(index>=program.length||incoming[index]===name||incoming[index]===null)return;
  incoming[index]=incoming[index]===undefined?name:null;
  todo.push(index);
 }
 for(const [i,line] of program.entries())if(line.command==='label')labels.set(line.value,i);
 // The same file can be entered from another scene with a live name.
 merge(0,null);
 let unknownJump=false;
 for(let cursor=0;cursor<todo.length;cursor++){
  const i=todo[cursor],line=program[i],before=incoming[i];
  if(line.when)merge(i+1,before);
  if(line.command==='jumplabel'||line.choices){
   for(const option of line.choices||[destination(line.value)]){
    if(option.targetTemplate){
     if(!unknownJump)for(const to of labels.values())merge(to,null);
     unknownJump=true;
     merge(i+1,null);
    }else if(!line.choices||!option.target?.includes('.')){
     merge(labels.get(option.target)??i+1,before);
    }
   }
  }else if(line.command==='callscene'||line.command==='showvars')merge(i+1,null);
  else if((line.command==='setvar'||line.command==='getuserinput')&&before&&operand(before).refs){
   // The previous name was expanded at its own instruction. Reusing its
   // reference after a write would bind the old nameplate to a new value.
   merge(i+1,null);
  }else if(!transfers.has(line.command))merge(i+1,line.assign===undefined?before:line.assign);
 }
 return incoming;
}
function model(source,name,parse,colon){
 const scene={name,records:[],choices:[]};
 const program=Array.from(statements(source),({raw,pos})=>{
  const {command,system,value:rawValue,speaker,audio,args:tokens}=parse(raw,true);
  const args=argumentsOf(tokens),when=args.get('when');
  const value=rawValue.trim()==='none'?'':rawValue.trim();
  const options=command==='choose'?choices(value,when,colon):null;
  let assign;
  if(!system&&!options&&command!=='intro'){
   const clear=args.get('clear');
   assign=clear==='true'?'':clear&&clear!=='false'?null:speaker;
  }
  return {pos,command,system,value,audio,args,when,assign,choices:options};
 });
 const incoming=nameplates(program);
 let after=-1,previous,hidden,film;
 // The local graph tracks names only. Window and concat state never cross
 // a transfer or label, where another state could reach this instruction.
 function reset(){previous=hidden=film=undefined;after=-1;}
 for(const [i,line] of program.entries()){
  const {pos,command,system,value,args,when}=line;
  if(line.choices){
   addGroup(scene,after,line.choices.map(({slot,...fields})=>add(scene,pos+'.'+slot,'choice','',fields)));
   reset();continue;
  }
  if(command==='intro'){
   intro(scene,pos,value,args,when);continue;
  }
  if(system){
   const emit=(cmd,fields)=>add(scene,pos,'system','',{...guard(when),command:cmd,...fields});
   if(transfers.has(command)){
    const target=command==='return'||command==='end'?{}:destination(value);
    emit(transfers.get(command),{role:'branch',...target});
    reset();
   }else if(command==='label')reset();
   else if(command==='setvar')emit('setVar',{setExpression:value});
   else if(command==='showvars'){previous=undefined;after=-1;}
   else if(command==='getuserinput'){
    // Only authored labels are certain. An initial value can be edited,
    // and neither the validation regex nor the player's input is needed.
    for(const [key,role] of [['title','prompt'],['buttonText','button']]){
     const text=args.get(key);
     if(text)add(scene,pos+'.'+key,'ui','',{command:'getUserInput',role,...guard(when),...operand(text)});
    }
   }else if(command==='wait'){
    const delay=operand(value);
    const pause=delay.refs?{valueTemplate:delay}:/^\d+(?:\.\d+)?$/.test(value)?{value:value+'ms'}:null;
    if(pause)emit('wait',{controls:[{type:'pause',at:0,...pause,...(args.get('nobreak')==='true'&&{nobreak:true})}]});
   }else if(command==='settextbox'){
    hidden=when||operand(value).refs?undefined:value==='hide';
   }else if(command==='filmmode'){
    film=when||operand(value).refs?undefined:!!value;
   }
   continue;
  }
  const author=line.assign===undefined?incoming[i]??null:line.assign;
  const identity=speakerFields(author);
  const appended=args.get('concat')==='true',notend=args.get('notend')==='true';
  const at=appended&&previous?previous.text.length:0;
  const part=dialogue(value);
  const content=appended&&previous?concat(previous,part):part;
  const fields={...content,...identity,...guard(when),command:'say'};
  if(!args.has('notend')||notend||args.get('notend')==='false')fields.backlog=!notend;
  if(hidden!=null||film)fields.window={...(hidden!=null&&{hidden}),...(film&&{type:'film'})};
  const size=args.get('fontSize');
  if(['small','medium','large'].includes(size))fields.size=size;
  if(appended)fields.pageControl='concat';
  if(notend)(fields.controls??=[]).push({at:content.text.length,type:'noWait'});
  if(args.get('next')==='true')(fields.controls??=[]).push({at:0,type:'next'});
  speechAudio(fields,line.audio,args,at);
  if(!content.text&&!content.refs){
   if(!appended)(fields.controls??=[]).push({at:0,type:'clear'});
   add(scene,pos,'system','',fields);
  }else{
   if(identity.speaker)add(scene,pos+'.name','speaker-name','',{text:identity.speaker,...guard(when)});
   const kind=!content.text?'template':author===null?'unknown':author?'dialogue':'narration';
   if(kind==='unknown')fields.role='body';
   const row=add(scene,pos,kind,'',fields);
   if(content.text)after=row.index;
  }
  previous=when||args.has('concat')&&!appended&&args.get('concat')!=='false'?undefined:content;
 }
 return scene;
}
module.exports={model};
