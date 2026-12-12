// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* E570 System-NNN (Tinyan's engine: CYCLET, metalogiq, Black Cyc, Mio — 浅き夢見し, 魔法少女消耗戦線, 鏖殺ノ乙女 …).
   Format references (read, not copied): the engine source tinyan/SystemNNN (nnnLib/execscript.cpp LoadScript /
   GetMessagePtr / GetStringPtr) and devseed's GalgameReverse project/systemnnn/src/systemnnn_spt.py (command layout).
     spt/*.spt  loose story scripts. Every dword is XOR'd with 0xFFFFFFFF (the engine's m_xorCode; m_addXorCode and
                m_addIncCode are 0 in the released engine, a title can change them: the key is then recovered from the
                header command, whose id and code are known)
     header     dword 4 message count, 5 message table, 6 string count, 7 string table (dword indices); a message is the
                cp932 C string at byte 4 × table[index]
     commands   from dword 0: {op_params (length in dwords), op_id 0x6666000x, op_code, args...}. PRINT / LPRINT / APPEND
                (0x22220001-3) show message args[0]; SELECT (0x22220006) shows strings args[1..sel+mes], sel = args[0],
                mes = the command's last dword.
   Lines are the shown messages and choices in command order, so a patch that appends its own text section and repoints
   the tables (how translation tools rebuild an spt) still pairs line by line. Built on kit.cjs (E573). */
const kit=require('./kit.cjs');
const ID_DATA=0x66660001,CODE_HEADER=0x55550001,PRINT=new Set([0x22220001,0x22220002,0x22220003]),SELECT=0x22220006;
const isHeader=d=>d.length>=12&&d.readUInt32LE(4)===ID_DATA&&d.readUInt32LE(8)===CODE_HEADER;
/* the plain dwords, or null when this is not a System-NNN script */
function plain(buf){if(!buf||buf.length<40)return null;
 let d=kit.xorDword(buf,0xffffffff);if(isHeader(d))return d;
 /* another fixed key: id XOR 0x66660001 gives it, the code confirms it */
 d=kit.xorDword(buf,(buf.readUInt32LE(4)^ID_DATA)>>>0);if(isHeader(d))return d;
 /* already decoded */
 return isHeader(buf)?Buffer.from(buf.subarray(0,buf.length&~3)):null;}
// Each command's length includes its three-word header. Keep the paired
// index's historical SELECT layout separate from the typed command stream.
function* commands(d){
 const n=d.length>>>2;
 for(let i=0,guard=0;i+2<n&&guard<1e6;guard++){
  const pos=4*i,len=d.readUInt32LE(pos),id=d.readUInt32LE(pos+4),code=d.readUInt32LE(pos+8);
  if(len<3||len>n-i||(id>>>4)!==0x6666000)break;
  yield {id,code,len,pos,arg:k=>d.readUInt32LE(pos+12+4*k)};
  i+=len;
 }
}
function tables(d){
 return {
  message:kit.pointerTable(d,d.readUInt32LE(20),d.readUInt32LE(16)),
  string:kit.pointerTable(d,d.readUInt32LE(28),d.readUInt32LE(24)),
 };
}
function shown(d){
 const {message,string}=tables(d),out=[];
 for(const {code,len,pos,arg} of commands(d)){
  if(PRINT.has(code)&&len>=4){const b=message(arg(0));if(b)out.push({pos,code,kind:'message',bytes:b});}
  else if(code===SELECT&&len>=5){
   const total=arg(0)+arg(len-4);
   if(total<64&&total<=len-5)for(let k=0;k<total;k++){
    const b=string(arg(1+k));if(b)out.push({pos,code,kind:'choice',bytes:b});
   }
  }
 }
 return out;
}
/* #［...］ notes and #X colour / glyph codes (#心 #赤 …) are display codes; \r\n is a line break */
const clean=t=>kit.trimBoth(t.replace(/#［[^］]*］/g,'').replace(/#[名心桃足猫黄赤青緑白黒]/g,'').replace(/\r\n|\r/g,'\n'));
function parse(buf){const d=plain(buf);if(!d)return {lines:[],anchors:[]};
 const list=shown(d),dec=kit.decoder(list.map(x=>x.bytes)),lines=[],anchors=[];
 for(const x of list){const t=clean(dec.decode(x.bytes));if(!t)continue;if(kit.ascii(t))anchors.push(t);else lines.push(t);}
 return {lines,anchors};}
const engine=kit.engine({id:'systemnnn',hint:'spt\\*.spt',loose:{name:/\.spt$/i,subs:['','spt','override/spt']},parse});
// FinalExitRoutine supplies a one-based selection to GetCase. Only
// immediate CASE arms are candidates. A brace's displacement is in
// dwords relative to the opening command, not an absolute destination.
function selectionTargets(data,starts,pc,count){
 const CASE=0x55560008,OPEN=0xa000007b,CLOSE=0xa000007d,targets=new Map();
 const control=code=>starts.has(pc)&&data.readUInt32LE(pc+4)===0x66660002&&data.readUInt32LE(pc+8)===code;
 const length=()=>data.readUInt32LE(pc);
 if(control(OPEN))pc+=4*length();
 while(control(CASE)&&length()>=4){
  const n=data.readUInt32LE(pc+12)&0xffff;
  pc+=4*length();
  if(!starts.has(pc)||control(CASE)||control(CLOSE))break;
  if(n&&n<=count&&!targets.has(n))targets.set(n,pc);
  if(targets.size===count)break;
  if(control(OPEN)){
   if(length()<4)break;
   const skip=data.readUInt32LE(pc+12);
   if(skip<length())break;
   pc+=4*skip;
   if(control(CLOSE))pc+=4*length();
  }else pc+=4*length();
 }
 return targets;
}
// The callback receives system functions and commands in different
// namespaces. VOICE names a string-table entry, PRINT a message-table
// entry. A channel is not a character id. A loop is not a line voice.
function events(data){
 const {message,string}=tables(data),out=[],pending=new Map();
 let window,starts;
 for(const {id,code,len,pos,arg} of commands(data)){
  if(id===0x66660007&&code===0x33330008&&len>=5){
   const count=arg(0);
   if(count<1||count>len-4){pending.clear();continue;}
   const channel=count>1?arg(2):null;
   // An omitted channel does not prove different tracks can overlap.
   if(channel==null||pending.has(null))pending.clear();
   if(channel>0x7fffffff){pending.clear();continue;}
   pending.delete(channel);
   if(arg(1)===0xffffffff||count>=4&&arg(4)||len>4+count&&arg(count+1))continue;
   const bytes=string(arg(1));
   const voice=bytes&&require('./voice-ref.cjs').clean(kit.SJIS.decode(bytes));
   if(voice)pending.set(channel,{voice,...(channel!=null&&{channel})});
   continue;
  }
  if(id===0x66660007&&code===0x33330054&&len>=5){
   if(!arg(0)||arg(0)>len-4){window=undefined;pending.clear();continue;}
   const n=arg(1);window=n<=0x7fffffff?{id:n}:undefined;
   continue;
  }
  if(id===0x66660007&&code===0x33330051&&len>=5){
   const bytes=string(arg(1));
   if(bytes)out.push({pos,kind:'title',bytes});
  }else if(id===0x66660006&&PRINT.has(code)&&len>=5){
   const bytes=message(arg(0));
   if(bytes)out.push({pos,kind:'message',code,bytes,window,tracks:[...pending.values()]});
  }else if(id===0x66660006&&code===SELECT&&len>=5){
   const count=arg(0),prompts=len===count+5?0:arg(len-4);
   // Select's optional leading message strings have a one-byte prefix.
   // Timer, default-selection and serial fields do not encode destinations.
   if(count&&count+prompts<=len-5&&count+prompts<64){
    if(!starts){
     starts=new Set();
     for(const row of commands(data))starts.add(row.pos);
    }
    const targets=selectionTargets(data,starts,pos+4*len,count);
    for(let i=0;i<count+prompts;i++){
     const bytes=string(arg(i+1));
     if(!bytes)continue;
     if(i<prompts)out.push({pos:pos+'.prompt'+i,kind:'ui',bytes:bytes.subarray(1)});
     else {
      const selection=i-prompts+1,target=targets.get(selection);
      out.push({pos,kind:'choice',bytes,selection,...(target!=null&&{target})});
     }
    }
   }
  }else window=undefined;
  // PRINT consumes its queued voices. SELECT, control flow and unknown
  // commands also end the association, even when they produce no text.
  pending.clear();
 }
 return out;
}
// CMyMessage's two-byte inline codes. Ruby and emphasis follow their
// base. The full-width digit is the preceding character count.
const colorsByCode=new Map(Object.entries({
 赤:'#ff0000',緑:'#00ff00',青:'#0000ff',黒:'#000000',白:'#ffffff',
 黄:'#ffff00',水:'#00ffff',紫:'#ff00ff',橙:'#ff8000',桃:'#f68a93',
}));
function inline(value){
 const colors=[],ruby=[],readings=[],effects=[],refs=[];
 let text='',color,start=0,at=0;
 function close(){
  if(color&&text.length>start)colors.push({start,end:text.length,color});
  start=text.length;
 }
 for(const m of value.matchAll(/\n|#(?:［([^］\r\n]*)］|強([^］\r\n]*)］|([姓名花改心汗怒足猫息薔赤緑青黒白黄水紫橙桃]))/g)){
  text+=value.slice(at,m.index);
  at=m.index+m[0].length;
  const [token,furigana,emphasis,code]=m,end=text.length;
  if(furigana!==undefined||emphasis!==undefined){
   if(furigana!==undefined&&!/^[1-9１-９]/.test(furigana))continue;
   const count=emphasis?.length??Number(furigana[0]?.normalize('NFKC'));
   if(!count||count>end||text.slice(end-count).includes('\n')||refs.at(-1)?.start>end-count)continue;
   if(emphasis)effects.push({start:end-count,end,type:'emphasis',value:emphasis});
   else if(furigana?.length>1){
    const reading=furigana.slice(1);
    readings.push({start:end-count,end,reading});ruby.push([text.slice(end-count),reading]);
   }
  }else if(token==='\n'||code==='改'){close();color=null;text+='\n';}
  else if(colorsByCode.has(code)){close();color=colorsByCode.get(code);}
  else if('姓名花'.includes(code))refs.push({start:end,end,ref:token});
 }
 text+=value.slice(at);close();
 return {text,...(colors.length&&{colors}),...(ruby.length&&{ruby,readings}),
  ...(effects.length&&{effects}),...(refs.length&&{refs})};
}
function semanticScript(buf,name,characters){
 const data=plain(buf);
 if(!data)return null;
 const rows=events(data),dec=kit.decoder(rows.map(x=>x.bytes));
 const scene=require('./scenario-events.cjs').scenario(name,'byte');
 for(let i=0;i<rows.length;){
  const {pos,kind,code,window,tracks}=rows[i],options=[];
  do{
   const row=rows[i++];
   let value=dec.decode(row.bytes).replace(/\r\n?|\n/g,'\n').trim();
   // A first line is a name only when the PRINT name table confirms it.
   let speaker='';
   const split=value.indexOf('\n');
   if(code===0x22220001&&split>0&&characters?.has(value.slice(0,split))){
    speaker=value.slice(0,split);value=value.slice(split+1).trim();
   }
   const {text,...fields}=inline(value);
   if(!text.trim())continue;
   if(kind==='choice')options.push({text,...fields,selection:row.selection,...(row.target!=null&&{target:row.target})});
   else if(kind==='message'){
    scene.message(pos,text,speaker,tracks.length===1?tracks[0].voice:null,{
     command:code,...(!speaker&&{kind:'unknown',role:'body'}),...fields,
     ...(window&&{window}),...((tracks.length>1||tracks[0]?.channel!=null)&&{voiceTracks:tracks}),
    });
   }else require('./semantic-rows.cjs').add(scene.result().model,pos,kind,text,{...fields,...(kind==='ui'&&{role:'prompt'})});
  }while(rows[i]?.pos===pos);
  scene.select(pos,options);
 }
 return scene.result().model;
}
const nameFiles=dir=>kit.files(dir,{name:/^namecol\.xtx$/i,subs:['spt']});
function semanticScenes(dir){
 const characters=new Set();
 // The default namecol.xtx contains name, red, green, blue token groups.
 for(const file of nameFiles(dir)){
  if(kit.size(file)>4<<20)continue;
  const parts=kit.SJIS.decode(require('node:fs').readFileSync(file)).split(/[,\t\r\n ]+/).filter(Boolean);
  for(let i=0;i+3<parts.length;i+=4){
   if(parts.slice(i+1,i+4).every(t=>/^\d{1,3}$/.test(t)&&Number(t)<=255))characters.add(parts[i]);
  }
 }
 return engine.scenes(dir).map(s=>semanticScript(s.read(),s.name,characters)).filter(s=>s?.records.length);
}
const semanticSources=dir=>[...engine.sources(dir),...nameFiles(dir)];
module.exports={semanticSources,semanticScenes,semanticScript,engine,parse,plain,shown,clean};
