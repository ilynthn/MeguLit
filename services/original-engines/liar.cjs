// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* E571 codeX RScript — Liar-soft's engine (also raiL-soft, Studio Ubai, SUKARADOG …: 腐り姫, 赫炎のインガノック,
   誰ソ彼のシェイプシフター, 蛟の巫女). VNDB tags ~211 company releases, 91 since 2016.
   Format references (read, not copied): GARbro ArcFormats/Liar/ArcXFL.cs (morkt, MIT) for the archive and
   TesterTesterov/gscScriptCompAndDecompiler (GPL-3.0) for the script.
     *.xfl   "LB\x01\0", u32 index size, u32 count, count × {char name[32] cp932, u32 offset (from 12 + index size),
             u32 size}; an entry that is itself an .xfl with the signature is a folder
     *.gsc   i32 file size, i32 header size, i32 command section size, i32 string-offset section size, i32 string
             section size, … then the header's other fields; commands; i32 offsets (relative to the string section);
             the NUL-terminated cp932 strings. "^n" is a line break, other ^x codes are display codes.
   The default paired index retains string table order, including anchors. Only semanticScenes reads command order.
   The command table differs between titles. Reject unknown layouts instead of resuming inside an operand.
   Built on kit.cjs (E573): the XFL index is a kit table, the strings a kit string table. */
const kit=require('./kit.cjs');
const SIG='LB\x01\0';
/* the entries of an .xfl, folders flattened ("sub.xfl/0002.gsc"); offsets are absolute in the outer file */
function xflList(file){
 const dir=(base,prefix,depth)=>{const h=kit.readAt(file,base,12);if(h.length<12||h.toString('latin1',0,4)!==SIG)return null;
  const idx=h.readUInt32LE(4),count=h.readUInt32LE(8),t=kit.readAt(file,base+12,Math.min(idx,count*40));const data=base+12+idx,out=[];
  for(let i=0;i<count&&(i+1)*40<=t.length;i++){const z=t.indexOf(0,i*40),name=kit.SJIS.decode(t.subarray(i*40,z<0||z>i*40+32?i*40+32:z)),offset=data+t.readUInt32LE(i*40+32),len=t.readUInt32LE(i*40+36),full=prefix?prefix+'/'+name:name;
   if(/\.xfl$/i.test(name)&&depth<4&&kit.readAt(file,offset,4).toString('latin1')===SIG){const sub=dir(offset,full,depth+1);if(sub){out.push(...sub);continue;}}
   out.push({name:full,offset,size:len});}
  return out;};
 const out=dir(0,'',0),size=kit.size(file);return out&&out.every(e=>e.offset+e.size<=size)?out:null;}
/* the string table of a .gsc, in order, or null */
function gscStrings(b){if(b.length<20)return null;
 const head=b.readInt32LE(4),cmd=b.readInt32LE(8),decl=b.readInt32LE(12),def=b.readInt32LE(16);
 if(head<20||head>256||cmd<0||decl<0||def<0||decl%4||head+cmd+decl+def>b.length)return null;
 /* the file size field is the whole file (some files carry trailing zeros, never less) */
 if(b.readInt32LE(0)>b.length||b.readInt32LE(0)<head+cmd+decl+def)return null;
 const base=head+cmd+decl,list=kit.stringTable(b,{offsetsAt:head+cmd,count:decl/4,base,limit:base+def});
 return list.length===decl/4?list:null;}
const displayText=t=>t.replace(/\^n/g,'\n').replace(/\^[a-zA-Z]/g,'');
const clean=t=>kit.trimBoth(displayText(t));
function parse(buf){const list=gscStrings(buf);if(!list)return {lines:[],anchors:[]};const dec=kit.decoder(list),lines=[],anchors=[];
 for(const s of list){if(!s.length)continue;if(!s.some(c=>c>=0x80)){anchors.push(s.toString('latin1'));continue;}const t=clean(dec.decode(s));if(t)lines.push(t);}
 return {lines,anchors};}
/* CommandsLibrary plus the CodeX TXT, voice and textbox layouts documented
   by LiarsoftTool and rscript2renpy. Read only declared instruction widths.
   Older 28-byte scripts use a packed expression for the voice operand. */
const widths=new Map([[3,4],[4,4],[5,4],[8,0],[0x0c,8],[0x0d,4],[0x0e,58],[0x0f,48],[0x10,4],[0x14,8],[0x1a,0],
 [0x1c,12],[0x1e,24],[0x2a,8],[0x42,16],[0x43,4],[0x45,0],[0x49,12],
 [0x51,28],[0x52,24],[0x53,4],[0x5a,12],[0x5b,20],[0x5c,8],[0x5d,8],[0x5e,4],
 [0x5f,8],[0x60,8],[0x61,8],[0x62,8],[0x63,12],[0x64,12],[0x66,4],[0x67,8],[0x68,16],
 [0x6a,20],[0x6b,12],[0x6c,16],
 [0x78,8],[0x79,8],[0xc8,44],[0xd2,8],[0xd3,16],[0xd4,4],[0xd5,12],[0xff,20]]);
function commands(b,start,end,shortMenu=false){
 const ops=new Map();
 for(let pos=start;pos<end;){
  if(pos+2>end)return null;
  const op=b.readUInt16LE(pos);
  // VM commands use two 16-bit operands for a transfer, three for a
  // binary operation. None of these words is a string-table pointer.
  const family=op>>>12;
  let len=family?(family===15?4:6):widths.get(op);
  if(start===28){
   if(op===0x0c||op===0x0f)len=4;
   if(op>=0xd2&&op<=0xd5)return null;
   if(op===0x49)len=8;
   if(op===0x0e&&shortMenu)len=46;
  }
  if(len===undefined||pos+2+len>end)return null;
  ops.set(pos,op);
  pos+=2+len;
 }
 return ops;
}
// Numeric texcolor uses the modern palette. The inline ^cg entry depends
// on the game, so keep that selector rather than assigning a default RGB.
const palette=['#000000','#ffffff','#79f1f2','#b73333','#ffde00','#f8b1ef','#7fdfa5','#c187f6','#faa25a'];
const swatches={k:0,w:1,s:2,r:3,y:4,p:5,v:7,o:8};
function gscText(source,box){
 const effects=[],controls=[],colors=[],readings=[],ruby=[],open=new Map();
 let text='',align;
 function set(type,value){
  const prev=open.get(type),end=text.length;
  if(prev&&end>prev.start){
   if(type==='color')colors.push({start:prev.start,end,color:prev.value});
   else effects.push({type,...prev,end});
  }
  if(value!=null)open.set(type,{value,start:end});
  else open.delete(type);
 }
 function color(id){
  const hex=id==='b'?'#2020ff':palette[swatches[id]??id];
  set('color',hex);set('palette',hex?null:String(id));
 }
 if(box?.color!=null)color(box.color);
 for(const type of ['fontIndex','lineSpacing','tracking']){
  if(box?.[type]!=null)set(type,String(box[type]));
 }
 const pattern=/\^(?:g[ \t]*-?\d+|a\d{3}|[cf][a-z]|[binm]|[dw]\d+|s\d|v-?\d+)|\|([^\[\]|\n]+)\[([^\[\]]+)\]|([^\[\]|{}\n])\[([^\[\]]+)\]|>|<$/giu;
 // Each TXT/TXA can independently request interaction. Parse pieces
 // separately so an operand cannot complete a ruby or escape in the next.
 for(const {raw,wait} of typeof source==='string'?[{raw:source}]:source){
  let at=0;
  for(const m of raw.matchAll(pattern)){
   text+=raw.slice(at,m.index);at=m.index+m[0].length;
   const token=m[0].toLowerCase(),code=token[1],value=token.slice(2);
   if(m[1]||m[3]){
    const base=m[1]||m[3],reading=m[2]||m[4],start=text.length;
    text+=base;ruby.push([base,reading]);readings.push({start,end:text.length,reading});
   }else if(token==='>'){set('speed',null);controls.push({type:'wait',at:text.length});}
   else if(token==='<'){set('speed',null);controls.push({type:'noWait',at:text.length});}
   else if(code==='n')text+='\n';
   else if(code==='m')align='center';
   else if(code==='c')color(value);
   else if(code==='b'||code==='i'){
    const type=code==='b'?'bold':'italic';
    set(type,open.has(type)?null:'true');
   }else if(code==='f'){set('fontIndex',null);set('font',value);}
   else if(code==='s')set('sizeDelta',value==='1'?null:String((Number(value)-1)*10));
   else if(code==='d')set('speed',value==='1'?null:value);
   else if(code==='w')controls.push({type:'pause',at:text.length,ms:Number(value)*100});
   else if(code==='v')text+=value.replace(/./g,c=>String.fromCharCode(c.charCodeAt(0)+0xfee0));
   else if(code==='g'||code==='a')controls.push({type:'image',at:text.length,value:token});
  }
  text+=raw.slice(at);
  if(wait&&!/[<>]$/.test(raw))controls.push({type:'wait',at:text.length});
 }
 for(const key of open.keys())set(key);
 for(const {start,end} of readings){
  for(const type of ['rubyFontIndex','rubySize','rubyOffset']){
   if(box?.[type]!=null)effects.push({type,value:String(box[type]),start,end});
  }
 }
 return {text,...(align&&{align}),...(effects.length&&{effects}),...(controls.length&&{controls}),
  ...(colors.length&&{colors}),...(ruby.length&&{ruby,readings})};
}
function gscScene(b,name){
 const strings=gscStrings(b);
 if(!strings)return null;
 const start=b.readInt32LE(4),end=start+b.readInt32LE(8);
 if(start!==28&&start!==36)return null;
 const ops=commands(b,start,end)||(start===28&&commands(b,start,end,true));
 if(!ops)return null;
 const base=end+b.readInt32LE(12),limit=base+b.readInt32LE(16);
 for(const bytes of strings){
  const offset=bytes.byteOffset-b.byteOffset,last=offset+bytes.length;
  if(offset<base||last>=limit||b[last]!==0)return null;
 }
 const {add}=require('./semantic-rows.cjs');
 const dec=kit.decoder(strings),model={name,records:[],choices:[]};
 function string(at){
  const index=b.readInt32LE(at),bytes=strings[index];
  return bytes?dec.decode(bytes):null;
 }
 // E contains a signed 16-bit literal only when the indirection depth is zero.
 const literal=at=>b.readUInt16LE(at+2)===0?b.readInt16LE(at):null;
 const clip=at=>{
  const id=start===28?literal(at):b.readInt32LE(at);
  return id>0?String(id):null;
 };
 const menus=require('./liar-gsc.cjs').menuReader(b,model,ops,start,string,literal,gscText);
 let pending=null,voice=null,active,after=-1;
 const boxes=new Map();
 function geometry(box,key){
  if(active==null)return;
  const window={id:active},rect=box?.[key];
  if(box?.origin){
   window.x=box.origin.x+(rect?.x??0);
   window.y=box.origin.y+(rect?.y??0);
  }
  if(rect){window.w=rect.w;window.h=rect.h;}
  return window;
 }
 function flush(clear=false,pause=null){
  if(!pending)return;
  const {pos,speaker,source,track}=pending,box=boxes.get(active);
  if(speaker.text)add(model,pos+'.name','speaker-name',speaker.text,{...speaker,window:geometry(box,'name')});
  const fields=gscText(source,box);
  if(clear)(fields.controls??=[]).push({type:'clear',at:fields.text.length});
  if(pause>0)(fields.controls??=[]).push({type:'pause',at:fields.text.length,ms:pause*100});
  if(fields.text){
   if(speaker.text)fields.speaker=speaker.text;
   else if(speaker.controls?.length===1&&speaker.controls[0].type==='image'){
    // An image in the explicit name slot identifies its resource only.
    // A ^g in the body or a caption can be ordinary inline artwork.
    fields.speakerRef=speaker.controls[0].value;
   }
   if(track)fields.voice=track;
   if(box?.size>0)fields.size=box.size;
   if(box?.origin&&box.wait){
    for(const cue of fields.controls||[])if(cue.type==='wait'){
     cue.x=box.origin.x+box.wait.x;
     cue.y=box.origin.y+box.wait.y;
    }
   }
   if(box?.align)fields.align??=box.align;
   if(active!=null)fields.window=geometry(box,'body');
   after=add(model,pos,speaker.text||fields.speakerRef?'dialogue':'narration','',fields).index;
  }
  pending=null;
 }
 for(const [pos,op] of ops){
  const arg=i=>literal(pos+2+i*4);
  if(op===0x52){
   const more=string(pos+18);
   if(!pending||more===null)return null;
   pending.source.push({raw:more,wait:start===36&&arg(5)});
   continue;
  }
  flush(op===0x53&&arg(0)!=null&&(active==null||active===arg(0)),op===0x0d?arg(0):null);
  if(op===0x51){
   // Index zero explicitly suppresses the name, even if string zero is a
   // resource. A nonliteral clip cannot inherit an earlier VOICE.
   const speaker=b.readUInt32LE(pos+18)===0?'':string(pos+18),source=string(pos+22);
   if(speaker===null||source===null)return null;
   const track=b.readUInt32LE(pos+6)===0?voice:clip(pos+6);
   const parts=[{raw:source,wait:start===36&&arg(6)}];
   pending={pos,speaker:gscText(speaker),source:parts,track};voice=null;
  }else if(op===0x0e){
   if(!menus.select(pos,after))return null;
   menus.reset();
   active=voice=null;boxes.clear();
  }else if(op>=0xd2&&op<=0xd5){
   if(!menus.command(pos,op,after,arg))return null;
   if(op===0xd5)voice=null;
  }else if(op===0x42)voice=arg(1)===999?null:clip(pos+2);
  else if(op===0x43||op===0x45||op===0x0d)voice=null;
  else if(op===0x2a)active=arg(0);
  else if([0x5a,0x5b,0x5f,0x60,0x61,0x62,0x64,0x6a,0x6b,0x6c].includes(op)){
   const id=arg(0);
   if(id==null){boxes.clear();continue;}
   const box=boxes.get(id)||{};
   if(op===0x5f)box.color=arg(1);
   else if(op===0x60)box.size=arg(1);
   else if(op===0x61)box.fontIndex=arg(1);
   else if(op===0x62){
    const mode=arg(1);
    box.align=mode==null?null:mode===1?'center':mode===2?'right':'left';
   }else if(op===0x6b){
    box.lineSpacing=arg(1);box.tracking=arg(2);
   }else if(op===0x6c){
    box.rubyFontIndex=arg(1);box.rubySize=arg(2);box.rubyOffset=arg(3);
   }else{
    const x=arg(1),y=arg(2),known=x!=null&&y!=null;
    if(op===0x5a||op===0x64)box[op===0x5a?'origin':'wait']=known?{x,y}:null;
    else{
     const w=arg(3),h=arg(4);
     box[op===0x5b?'body':'name']=known&&w>0&&h>0?{x,y,w,h}:null;
    }
   }
   boxes.set(id,box);
  }else if([3,4,5,8,0x0c,0x0f,0x10,0xc8].includes(op)){
   menus.reset();
   active=voice=null;boxes.clear();
  }
 }
 flush();
 return model;
}
const engine=kit.engine({id:'liar',hint:'scr.xfl（*.gsc）',
 archives:{name:/\.xfl$/i,magic:SIG,list:f=>{const l=xflList(f);return l&&l.some(e=>/\.gsc$/i.test(e.name))?l:null;},entry:/\.gsc$/i},
 loose:{name:/\.gsc$/i,subs:['','scr']},parse});
module.exports={...require('./scenario-events.cjs').semanticReader(engine,gscScene),engine,parse,xflList,gscStrings,SIG};
