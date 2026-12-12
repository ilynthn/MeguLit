// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {ENGINES}=require('./makers.cjs');
const {add}=require('./semantic-rows.cjs');
const kit=require('./kit.cjs');

// AGS Common/script/cc_script.cpp and cc_internal.h. SCOM code uses word
// offsets. An integer only addresses a string/import when its fixup says so.
// Read the trailer too, which the legacy pool index intentionally omits.
function moduleAt(file,at){
 const limit=Math.min(64<<20,kit.size(file)-at);
 let b=kit.readAt(file,at,20),p=4;
 function ensure(end){
  if(end>limit)throw Error('SCOM size');
  if(end>b.length)b=kit.readAt(file,at,Math.min(limit,Math.max(end+4096,b.length*2)));
  if(end>b.length)throw Error('SCOM truncated');
 }
 function word(){ensure(p+4);p+=4;return b.readUInt32LE(p-4);}
 function symbol(){
  const start=p;
  ensure(Math.min(limit,p+1024));
  const end=b.subarray(p,p+1024).indexOf(0);
  if(end<0)throw Error('SCOM symbol');
  p+=end+1;
  return b.toString('latin1',start,p-1);
 }
 const version=word(),globals=word(),count=word(),size=word();
 if(version<83||version>90||!count||count>4e6||!size||size>(16<<20))return;
 const codeAt=20+globals,poolAt=codeAt+4*count;
 p=poolAt+size;
 const n=word();
 if(n>1e6)return;
 ensure(p+n*5);
 const fix=new Uint8Array(count);
 for(let i=0;i<n;i++){
  const type=b[p+i],pos=b.readUInt32LE(p+n+4*i);
  if(type===5||type===0)continue; // DATADATA addresses globals, not code
  if(type>6||pos>=count||fix[pos])return;
  fix[pos]=type;
 }
 p+=n*5;
 const imports=[];
 for(let table=0;table<3;table++){ // imports, exports, source sections
  const length=word();
  if(length>1e5)return;
  for(let j=0;j<length;j++){
   const value=symbol();
   if(!table)imports.push(value);
   else word();
  }
 }
 if(word()!==0xbeefcafe)return;
 const pool=b.subarray(poolAt,poolAt+size);
 function literal(i){
  const pos=code(i);
  if(fix[i]===4)return {symbol:imports[pos]};
  if(fix[i]!==3)return fix[i]?null:{number:pos};
  if(pos<0||pos>=size||(pos&&pool[pos-1]!==0))return null;
  const z=pool.subarray(pos,pos+65536).indexOf(0);
  if(z<0)return null;
  return {text:kit.decodeText(pool.subarray(pos,pos+z))};
 }
 function code(i){return b.readInt32LE(codeAt+4*i);}
 return {code,literal,count,end:at+p};
}

// Only API functions with a literal final text argument. Formatted calls
// with runtime substitutions cannot be projected as the literal format.
function message(model,pc,symbol,receiver,args){
 const match=/^(Character::Say|Character::SayAt|Character::SayBackground|Character::Think|Display|DisplayAt|DisplayAtY|DisplaySpeech|DisplaySpeechAt|DisplaySpeechBackground|DisplayThought)(?:\^(\d+))?$/.exec(symbol);
 if(!match)return;
 const [,fn,arity]=match,member=fn.startsWith('Character::'),at=fn.endsWith('At');
 const thought=fn==='Character::Think'||fn==='DisplayThought';
 const speech=member||thought||fn.startsWith('DisplaySpeech');
 const background=fn.endsWith('Background');
 const n=1+(at?3:fn==='DisplayAtY'?1:0)+Number(speech&&!member);
 let text=args.at(-1)?.text;
 if(args.length!==n||!text||member!==(receiver!==undefined))return;
 if(arity!=null&&Number(arity)!==n&&Number(arity)!==n+100)return;
 if(speech&&!background&&/^\.+$/.test(text))return; // AGS speech pause
 if(/%(?:[-+#0 ]*\d*(?:\.\d+)?)?[a-zA-Z%]/.test(text))return;
 const fields={};
 if(speech){
  const id=member?receiver:args[n-2]?.number;
  if((typeof id==='string'&&/^[a-zA-Z_]\w*$/.test(id))||(Number.isInteger(id)&&id>=0))fields.speakerId=String(id);
 }else fields.role='body'; // OPT_ALWAYSSPCH can route Display to the player
 if(!background&&text.startsWith('&')){
  const voice=/^&(\d+) /.exec(text);
  if(!voice||Number(voice[1])<=0||Number(voice[1])>0x7fffffff)return;
  fields.voice=String(Number(voice[1]));
  if(fields.speakerId)fields.voiceOwner=fields.speakerId;
  text=text.slice(voice[0].length);
 }
 if(at||fn==='DisplayAtY'){
  const window={};
  if(at&&args[0]?.number>=0)window.x=args[0].number;
  const y=args[at?1:0]?.number;
  if(y>=0)window.y=y;
  if(at&&args[2]?.number>0)window.w=args[2].number;
  if(Object.keys(window).length)fields.window=window;
 }
 // Common/font/fonts.cpp: an unescaped '[' starts a new line.
 fields.text=text.replace(/\\\[|\[/g,s=>s==='['?'\n':'[');
 if(fields.text.trim())add(model,pc,thought?'monologue':speech?'dialogue':'unknown','',fields);
}

// Compiler/script/cs_parser.cpp pushes imported arguments right-to-left,
// then selects the object, arity and function. Track straight-line constants
// only. Forget the frame across branches, joins and unsupported operations.
function operands(op){
 if(op<1||op>73)return -1;
 if(op===5||op===49||op===52||op===68||op===69)return 0;
 if(op===72)return 3;
 if(op<=4||op===6||op>=9&&op<=22||op===32||op===40||op===41||op===43||op===44||
    op===46||op>=53&&op<=62||op===65||op===66||op===73)return 2;
 return 1;
}
function readModule({code,literal,count},name){
 const model={name,records:[],choices:[]};
 const joins=new Uint8Array(count);
 for(let pc=0;pc<count;){
  const op=code(pc),n=operands(op);
  if(n<0||pc+n>=count)return;
  if(op===28||op===31||op===70){
   const jump=pc+2+code(pc+1);
   if(jump<0||jump>=count)return;
   joins[jump]=1;
  }
  pc+=n+1;
 }
 const regs=[],stack=[];
 let receiver,argc;
 function reset(){regs.length=stack.length=0;receiver=argc=undefined;}
 for(let pc=0;pc<count;){
  const op=code(pc),n=operands(op),x=n?code(pc+1):null;
  if(joins[pc])reset();
  for(let i=pc+1;i<=pc+n;i++)if(joins[i])return;
  if((op===3||op===6||op===33||op===34||op===45)&&(x<1||x>7))return;
  if(op===6)regs[x]=literal(pc+2); // LITTOREG
  else if(op===3&&code(pc+2)>=1&&code(pc+2)<=7)regs[code(pc+2)]=regs[x];
  else if(op===34&&stack.length<32)stack.push(regs[x]); // PUSHREAL
  else if(op===45)receiver=regs[x]?.symbol??null; // CALLOBJ
  else if(op===39)argc=x; // NUMFUNCARGS
  else if(op===33){ // CALLEXT
   if(argc===stack.length&&argc>0&&regs[x]?.symbol)
    message(model,pc,regs[x].symbol,receiver,stack.reverse());
   reset();
  }else if(op!==36&&op!==52&&op!==64&&op!==67)reset();
  pc+=n+1;
 }
 if(model.records.length)return model;
}

function semanticScenes(dir){
 const list=[];
 for(const {name,file} of ENGINES.ags.scenes(dir)){
  const from=kit.peOverlay(file)?.at||0;
  let end=from;
  for(const at of kit.scan(file,'SCOM',{from,max:4096})){
   if(at<end)continue;
   try{
    const script=moduleAt(file,at);
    if(!script)continue;
    end=script.end;
    const model=readModule(script,name+'@'+at);
    if(model)list.push(model);
   }catch{} // malformed module cannot donate strings to a later one
  }
 }
 return list;
}
module.exports={semanticSources:ENGINES.ags.sources,semanticScenes};
