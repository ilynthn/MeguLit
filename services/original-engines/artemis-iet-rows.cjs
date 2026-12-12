// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const path=require('node:path');
const windows=require('../../core/artemis-window.cjs');
const {add,addGroup}=require('./semantic-rows.cjs');
const {parseIet}=require('./scenes.cjs');

const files={'system/DF_macro.iet':'common','system/setting.lua':'settings'};
const tag=/^\[(\/?\w+)(?:[ \t]+(?:[^\]"\r\n]|"(?:\\.|[^"\\])*")*)?\]/;
function attrs(line){
 const out=Object.create(null);
 for(const m of line.matchAll(/(?:^|\s)(\w+)\s*=\s*"((?:\\.|[^"\\])*)"/g))
  out[m[1]]=m[2].replace(/\\(["\\])/g,'$1');
 return out;
}
// A second instruction on the same source line can be guarded by the
// first. Do not split a name slot, quoted label or script comment.
function* commands(text){
 for(const raw of text.split(/\r?\n/)){
  let line=raw.trimStart();
  if(line.startsWith('*')){yield line;continue;}
  while(line.startsWith('[')){
   const match=tag.exec(line);
   if(!match)break;
   yield match[0];
   line=line.slice(match[0].length).trimStart();
  }
 }
}

function definitions(text){
 const macros=new Map();
 let block;
 for(const line of commands(text||'')){
  if(line[0]==='*'){
   const label=/^\*(\w+)\s*$/.exec(line)?.[1];
   if(!label||macros.has(label)){block=null;if(label)macros.set(label,[]);continue;}
   block=[];macros.set(label,block);
  }else if(block)block.push({...attrs(line),op:tag.exec(line)[1]});
 }
 return macros;
}
// Recognize the two-arm name/voice selector by its definition, never by
// positional assumptions about text1, text2 etc. No Lua or expressions run.
function selector(block){
 let i=0;
 function take(op){if(block[i]?.op===op)return block[i++];}
 const flag=take('flag_number');
 if(!flag?.name||!/^\w+$/.test(flag.i)||take('if')?.estimate?.replace(/\s/g,'')!=='$'+flag.i+'==1')return;
 const arms=[];
 for(const arm of ['then','else']){
  if(arm==='else'&&!take('else'))return;
  const voice=/^\$(\w+)!=0$/.exec(take('if')?.estimate?.replace(/\s/g,''))?.[1];
  if(!voice||take('voice_play')?.no!=='$'+voice||!take('/if'))return;
  const keys=[];
  while(block[i]?.op==='maintxt_print2'||block[i]?.op==='maintxt_print'){
   const key=/^\$(\w+)$/.exec(block[i++].text)?.[1];
   if(!key)return;
   keys.push(key);
  }
  if(!keys.length)return;
  arms.push({arm,voice,keys});
 }
 if(take('/if')&&take('return')&&i===block.length)return {expression:flag.name+'==1',arms};
}
// A nonzero flag controls whether this command inserts an option at all.
// This must not be treated as a disabled, but still visible, button.
function flagMenu(ops=[]){
 const steps=ops.filter(c=>c.op!=='var');
 const [read,guard,menu,end,ret]=steps;
 return steps.length===5&&read.op==='flag_number'&&read.name==='$flag'&&/^\w+$/.test(read.i)&&
  guard.op==='if'&&guard.estimate?.replace(/\s/g,'')==='$'+read.i+'!=0'&&menu.op==='menutxt_set'&&
  menu.text==='$text'&&menu.id==='$nId'&&menu.file==='$file'&&menu.sure==='$sure'&&end.op==='/if'&&ret.op==='return';
}
function fontSettings(lua='',settings=''){
 function body(name){
  const re=new RegExp('^\\s*function\\s+'+name+'\\s*\\([^)]*\\)([\\s\\S]*?)^end\\b','m');
  return (re.exec(lua)?.[1]||'').replace(/--[^\n]*/g,'');
 }
 const size=Number(/^\s*ADV_TALK_MSG_FONT_SIZE\s*=\s*(\d+)\s*(?:--.*)?$/m.exec(settings)?.[1]);
 function font(name){
  const init=body(name).match(/\btag\s*\{\s*"font"\s*,([^{}]*)\}/)?.[1]||'';
  const color=/\bcolor\s*=\s*"([0-9a-fA-F]{6})"/.exec(init)?.[1];
  return {...(size>0&&size<=4096&&/\bsize\s*=\s*ADV_TALK_MSG_FONT_SIZE\b/.test(init)&&{size}),
   ...(color&&{color:'#'+color.toLowerCase()})};
 }
 const palette=new Map();
 const colors=/\bcolor_table\s*=\s*\{((?:[^{}]|\{[^{}]*\})*)\}/.exec(body('AD_AdvTextColorReplace'))?.[1]||'';
 for(const m of colors.matchAll(/\[(\d+)\]\s*=\s*\{\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\}/g)){
  const rgb=m.slice(2).map(Number);
  if(rgb.every(n=>n<=255))palette.set(m[1],'#'+rgb.map(n=>n.toString(16).padStart(2,'0')).join(''));
 }
 return {palette,adv:font('AD_AdvMainWinFontInit'),nvl:font('AD_AdvNovelWinFontInit')};
}
function library(dir){
 const raw=windows.resources(dir,{...windows.sources,...files})||{};
 const common=definitions(raw.common), macros=definitions(raw.macros);
 const modes=new Map(),selectors=new Map();
 for(const [label,mode] of [['novel_st','nvl'],['novel_end','adv']]){
  const ops=common.get(label)||[];
  if(!ops.some(c=>c.op==='txtwin_type'&&c.type===(mode==='nvl'?'WINTYPE_NOVEL':'WINTYPE_NORMAL')))continue;
  const restricted=ops.find(c=>c.op==='set_restrict'&&c.bit==='ADV_RESTRICT_MEMORY_BACKLOG')?.num;
  modes.set(label,{type:mode,...(restricted==='1'&&{backlog:false})});
 }
 for(const [name,ops] of macros){
  if(/^default_txt_print[\d_]+$/.test(name)){
   const value=selector(ops);
   if(value)selectors.set(name,value);
  }
  if(/^novel_(?:sepia_)?(?:st|ed)\d+$/.test(name)){
   const calls=ops.filter(op=>modes.has(op.op));
   if(calls.length===1)modes.set(name,modes.get(calls[0].op));
  }
 }
 const page=common.get('novel_next_page')||[];
 const nextPage=page.some(c=>c.op==='rp')&&page.some(c=>c.op==='var'&&c.name==='S_Mode.txtwin.novel_text'&&c.data==='');
 return {model:windows.model(raw),modes,selectors,nextPage,flagMenu:flagMenu(macros.get('menutxt_set_flag')),
  fonts:fontSettings(raw.talkLua,raw.settings)};
}

// The installed ADV library processes colour, scale, ruby and finally
// replaceable names. Offsets always refer to the resulting UTF-16 text.
function inline(source,font,palette){
 const colors=[],effects=[],readings=[],ruby=[],refs=[];
 let text='',at=0,color,scale;
 function end(span,items){if(span&&span.start<text.length)items.push({...span,end:text.length});}
 for(const m of source.matchAll(/#(Name|Color|Scale|Ruby)\[([^\]\n]+)\]/g)){
  text+=source.slice(at,m.index);
  const [,op,arg]=m, start=text.length;
  if(op==='Name'&&/^\d+$/.test(arg))refs.push({start,end:start,ref:'Name['+arg+']'});
  else if(op==='Color'&&/^\d+$/.test(arg)){
   end(color,color?.color?colors:effects);
   color=palette.has(arg)?{start,color:palette.get(arg)}:{type:'palette',value:arg,start};
  }else if(op==='Scale'&&/^\d+(?:\.\d+)?$/.test(arg)&&Number.isFinite(+arg*(font?.size||1))){
   end(scale,effects);
   scale=font?.size?{type:'size',value:String(Math.floor(font.size*Number(arg))),start}:{type:'scale',value:arg,start};
  }else if(op==='Ruby'&&arg.lastIndexOf('/')>0&&arg.at(-1)!=='/'){
   const index=arg.lastIndexOf('/'),base=arg.slice(0,index),reading=arg.slice(index+1);
   text+=base;
   ruby.push([base,reading]);readings.push({start,end:text.length,reading});
  }else text+=m[0];
  at=m.index+m[0].length;
 }
 text+=source.slice(at);
 end(color,color?.color?colors:effects);end(scale,effects);
 return {text,...font,...(colors.length&&{colors}),...(effects.length&&{effects}),
  ...(refs.length&&{refs}),...(ruby.length&&{readings,ruby})};
}
function clip(no){return /^\d+$/.test(no)&&/[1-9]/.test(no)?{voice:no}:null;}
const destination=(file,sure)=>/^[\w.-]+$/.test(file||'')&&/^\w+$/.test(sure||'')
 ? {target:file+'#'+sure,targetKind:'label'}:{};

function scene(name,source,lib){
 const base=path.basename(name,path.extname(name));
 const model={name,records:[],choices:[]},stack=[],scopes=[];
 let after=-1,speakerId,mode,position,page=false,tracks=[],pending=[],overflow=0;
 function finish(){addGroup(model,after,pending);pending=[];}
 function batch(){finish();speakerId=undefined;tracks=[];}
 function context(){
  if(overflow)return {conditional:true};
  if(!stack.length)return {};
  const condition=stack.at(-1);
  return {conditional:true,condition};
 }
 function message(id,raw,speaker,layout,extra={},audio=tracks){
  finish();
  const type=mode?.type??(!mode?.id&&layout?'adv':undefined);
  const content=inline(raw,lib.fonts[type],lib.fonts.palette);
  if(!content.text&&!content.refs)return;
  const fields={...content,...context(),...extra};
  if(mode?.backlog===false)fields.backlog=false;
  if(type==='adv'&&layout){
   fields.layout=layout;
   const {x,y,w,h}=layout;
   fields.window={type,x,y,w,h};
  }else if(type||mode?.id||position)fields.window={...(type&&{type}),...(mode?.id&&{id:mode.id}),...position};
  if(speakerId)fields.speakerId=speakerId;
  if(speaker){
   const ref=/^#(Name\[\d+\])$/.exec(speaker)?.[1];
   if(ref)fields.speakerRef=ref;
   else if(/#Name\[\d+\]/.test(speaker)&&!speaker.includes('$')){
    const {text,refs}=inline(speaker,null,lib.fonts.palette);
    if(refs&&!text.includes('#Name['))fields.speakerTemplate={text,refs};
   }else if(!/#Name\[|\$/.test(speaker)){
    fields.speaker=speaker;
    add(model,id+'.name','speaker-name','',{text:speaker,...context(),...extra});
   }
  }
  if(audio.length){
   fields.voiceTracks=audio;
   if(audio.length===1)fields.voice=audio[0].voice;
  }
  if(page)fields.controls=[{type:'page',at:0},{type:'clear',at:0}];
  const kind=!content.text?'template':speaker||speakerId?'dialogue':audio.length?'unknown':'narration';
  if(kind==='unknown')fields.role='body';
  const row=add(model,id,kind,'',fields);
  if(kind!=='template')after=row.index;
 }
 function choice(id,op,line,raw){
  const a=attrs(line),option=inline(raw,null,lib.fonts.palette);
  if(!option.text&&!option.refs)return;
  const selection=a.id??a.nId;
  const show=context(),guarded=op==='menutxt_set_flag';
  if(guarded){
   show.conditional=true;
   if(lib.flagMenu&&a.flag)show.condition={at:id,arm:'then',expression:a.flag+'!=0',...(show.condition&&{outer:show.condition})};
  }
  pending.push(add(model,id,'choice','',{...option,...show,command:op,
   ...(!guarded||lib.flagMenu?{...(selection!=null&&{selection}),...destination(a.file,a.sure)}:{})}));
 }
 function command(id,op,line,speaker,layout,branch){
  if(op==='if'||op==='elseif'||op==='else'||op==='/if'){
   if(overflow){
    if(op==='if')overflow++;
    else if(op==='/if')overflow--;
   }else if(op==='if'&&stack.length>=64)overflow++;
   else if(op==='if'||stack.length){
    if(op==='if'){
     const restore=branch(),saved={speakerId,mode,position,page,tracks};
     scopes.push(()=>{restore();({speakerId,mode,position,page,tracks}=saved);tracks=tracks.slice();});
     tracks=tracks.slice();
    }else{
     scopes.at(-1)();
     if(op==='/if'){stack.pop();scopes.pop();return;}
    }
    const previous=op==='if'?null:stack.pop(),outer=stack.at(-1);
    const expression=op==='else'?previous.expression:attrs(line).estimate;
    stack.push({at:previous?.at??id,arm:op==='if'?'then':op,...(expression&&{expression}),...(outer&&{outer})});
   }
   return;
  }
  if(op==='voice_play'){
   const track=clip(attrs(line).no);
   if(track)tracks.push(track);
   return;
  }
  if(lib.selectors.has(op)){
   const {expression,arms}=lib.selectors.get(op),a=attrs(line);
   for(const arm of arms){
    if(!arm.keys.every(k=>Object.hasOwn(a,k)))continue;
    const content=arm.keys.map(k=>a[k]).filter(Boolean).join('\n');
    const voice=clip(a[arm.voice]);
    const condition={at:id,expression,arm:arm.arm,...(stack.length&&{outer:stack.at(-1)})};
    message(id+'.'+arm.arm,content,speaker,layout(),{command:op,conditional:true,condition},
     voice?[...tracks,voice]:tracks.slice());
   }
   page=false;tracks=[];return;
  }
  if(lib.modes.has(op)){mode=lib.modes.get(op);position=undefined;return;}
  if(op==='novel_next_page'&&lib.nextPage){page=true;return;}
  if(op==='txtwin_type'){
   const t=attrs(line).type;
   mode=t==='WINTYPE_NOVEL'?{type:'nvl'}:t==='WINTYPE_NORMAL'?{type:'adv'}:
    /^(?:WIN(?:TYPE)?_\w+|\d+)$/.test(t||'')?{id:t}:undefined;
   position=undefined;return;
  }
  if(op==='txtwin_pos'){
   const {x,y}=attrs(line);
   const coordinate=v=>/^-?\d+$/.test(v)&&Number.isSafeInteger(+v);
   position=coordinate(x)&&coordinate(y)?{x:+x,y:+y}:undefined;
   return;
  }
  if(op==='save_name'||op==='txtwaitset'||op==='txtwin_proc'||op==='thread_change'){
   const a=attrs(line),fields={command:op,...context()};
   if(op==='txtwaitset'&&a.count)fields.controls=[{at:0,type:'pause',value:a.count}];
   if(op==='txtwin_proc'&&a.proc)fields.controls=[{at:0,type:'window',value:a.proc}];
   if(op==='thread_change')Object.assign(fields,destination(base,a.label));
   if(op==='save_name'&&a.name)fields.text=a.name;
   add(model,id,op==='save_name'?'title':'system','',fields);
  }
  if(op==='return'||op==='thread_change')batch();
 }
 parseIet(source,lib.model,{
  commands,batch,choice,command,attr:(line,key)=>attrs(line)[key]||'',
  boundary:op=>lib.selectors.has(op)||lib.modes.has(op)||/^(?:return|thread_change|save_name|voice_play|if|else|elseif|\/if|novel_next_page|txtwin_type|txtwin_pos|txtwin_proc|txtwaitset)$/.test(op),
  label(id,label){
   batch();stack.length=0;scopes.length=0;overflow=0;mode=undefined;position=undefined;page=false;
   if(/^\w+$/.test(label))add(model,id,'system','',{command:'label',label:base+'#'+label});
  },
  speaker(line){const def=attrs(line).chrdef;speakerId=def&&!def.includes('$')?def:undefined;},
  message(id,text,speaker,layout){
   message(id,text,speaker,layout);
   tracks=[];page=false;
  },
 });
 finish();
 return model;
}
module.exports={files,library,scene};
