// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {add,addGroup}=require('./semantic-rows.cjs');
const sjis=new TextDecoder('shift_jis',{fatal:true});

// Seraph SCN bytecode profile. Operand sizes and block semantics from
// kenkyuuka/toto (SeraphScn.py and its test interpreter). Unknown
// instructions invalidate the script, including jumps into an operand.
// 1/2/4 are byte counts, x an expression, a an absolute local address,
// f a file, s a zero-terminated string, ? ends the operands on FF.
const forms=new Map();
function form(args,hex){
 for(const op of Buffer.from(hex.replace(/ /g,''),'hex'))forms.set(op,args);
}
form('', '0c 10 16 19 24 27 2a 2f 3b 42 4a 4d 50 51 53 54 55 57 58 59 5a 67 70 7d 7e 85 8e 90 91 95 97 9c 9d 9e 9f a4 a6 a8 b0 b1 b2 b6 b7 ba bc be c0 c3 cc d2 d4 ff');
form('1','14 15 18 25 26 29 2c 30 40 41 4e 5b 66 78 88 9b c1');
form('4','0f 11');
form('a','0a 0b 2b');
form('xa','01 03 04 06 12');
form('s','a5 ad');
form('f','32 63 79 86 bf d1 d3');
form('x','05 17 36 37 38 3a 3c 46 47 4f 7a 7c 80 8f 99 9a a0 a2 a7 a9 ab b3 b4 b5 bd c7 ce');
form('xx','22 23 31 39 3f 45 8c 92 93 ac b9 c5 c8 c9');
form('xxx','44 4c 68 69 74 a1 bb');
form('xxxxx','56 5f 62 8b');
form('xxxxxx','3d 7b 81 87 96');
form('?x','61 75 76 77 cd d6');
form('x?xxxx','49 5e 72 d5');
form('xx?xxxx','48 4b');
form('xxx?xxxx','82 83');
form('fxxxx?xx','5c 5d');
form('xxxxx111','6b 6f');
form('fx','6d 73');
form('xs','ca cb');
form('12','1f 20');
for(const [hex,args] of Object.entries({
 '13':'ax','1e':'12x','21':'4?x','28':'x?x?xxxx','2e':'xxxxxx?xx','33':'22x','34':'f22',
 '60':'x?xx','64':'xxxxx?xx','65':'xx1?xxxx','6a':'xxxxxx111','6c':'x?111','6e':'xx111',
 '71':'x?x','7f':'?xxxx','84':'1x','8a':'f?xx','8d':'xx?x','94':'xxxxxxxx','98':'xxxxxxx',
 'a3':'x?4','c4':'xxxxxx111111','c6':'xxxxx111111s','d0':'sx',
}))form(args,hex);

function parse(bytes,name){
 if(!bytes.length||bytes.length>0x64000)return null;
 let p=0;
 const code=new Map(),roots=new Set([0]);
 let branches;
 function check(ok){if(!ok)throw Error('SCN_FORMAT');}
 function take(n=1){
  const value=bytes.readUIntLE(p,n);
  p+=n;
  return value;
 }
 function string(){
  const start=p;
  p=bytes.indexOf(0,p)+1;
  check(p);
  return bytes.subarray(start,p-1);
 }
 function literal(){
  const raw=string();
  check(!(raw.length%2));
  for(let j=0;j<raw.length;j+=2){
   const a=raw[j],b=raw[j+1];
   check((a>=0x81&&a<=0x9f||a>=0xe0&&a<=0xfc)&&b>=0x40&&b<=0xfc&&b!==0x7f);
  }
  return sjis.decode(raw);
 }
 function operands(spec,depth=0){
  check(spec!==undefined);
  for(const type of spec){
   if(type==='x')expression(depth+1);
   else if(type==='s')string();
   else if(type==='a')branches.push(take(4));
   else if(type==='f'){if(take()!==0xfe)take(2);}
   else if(type==='?'){if(take()===0xff)break;}
   else take(Number(type));
  }
 }
 function variable(op,depth){
  if(op===1)operands(take()?'x':'21',depth);
  else operands(({0:'1',2:'2',3:'22x',4:'22x2x',6:'22x122'})[op],depth);
 }
 function expression(depth){
  check(depth<=32);
  const start=p;
  for(let op=take();op!==0xff;op=take()){
   if(op===5||op===7||op===0x19)take(4);
   else if(op<8)variable(op,depth);
   else check(op<=0x18);
  }
  check(p>start+1);
 }

 function textBlock(){
  const pages=[];
  let row;
  function start(){row={at:p,text:'',controls:[],tracks:[]};}
  function finish(){if(row.text)pages.push(row);}
  start();
  for(;;){
   const op=take(),at=row.text.length;
   if(op===0xff){finish();return pages;}
   if(!op){row.text+=literal();continue;}
   if(op===0x18){row.tracks.push({at,voice:String(take(4))});continue;}
   if(op===0x05||op===0x08){
    row.controls.push({at,type:op===5?'cellWidth':'speed',value:take()});
    continue;
   }
   if(op===0x14||op===0x15||op===0x17){
    row.controls.push({at,type:op===0x14?'break':op===0x15?'wait':'page'});
    if(op===0x17){finish();start();}
    continue;
   }
   if(op===1)expression(1);
   else if(op>=2&&op<=11||op===14||op===15||op===16||op===17)take();
   else check(op===12||op===13||op===18||op===19||op===22||op===25);
  }
 }

 function menu(){
  operands('xxxxx');
  const target=take(4),options=[];
  for(;;){
   const start=p,first=take();
   if(first===0xff)return {target,options};
   let condition;
   if(first!==0xfe){
    while(take()!==0xff)check(p-start<=4096);
    condition={expression:bytes.toString('hex',start,p-1)};
   }
   const n=take(),end=take(4);
   for(let j=0;j<n;j++){
    const at=p,text=literal();
    check(text);
    options.push({at,text,...(condition&&{conditional:true,condition})});
   }
   // end bounds this string vector, not the destination of any option.
   check(end===p);
  }
 }
 function decode(){
  const at=p,op=take(),ins={op};
  branches=[];
  switch(op){
   case 0:{
    variable(take(),0);
    check(take()===0xff);
    const mode=take();
    operands(mode<8?'x':mode<10?'':mode<12?'s':mode===12?'12':undefined);
    break;
   }
   case 0x0a:ins.target=take(4);break;
   case 0x0d:case 0x0e:
    expression(1);
    for(let k=take(2);k;k--)branches.push(take(4));
    break;
   case 0x1a:operands(take()===0xff?'x1':'211');break;
   case 0x1b:case 0x1c:
    while(take()!==0xff){string();if(take()===0)take(2);}
    break;
   case 0x1d:while(take()!==0xff)take(3);break;
   case 0x2d:case 0x89:operands(take()===0xff?'xxx':'f');break;
   case 0x35:case 0x3e:expression(1);if(take()===0)expression(1);break;
   case 0x43:ins.pages=textBlock();break;
   case 0x52:Object.assign(ins,menu());break;
   case 0xae:case 0xaf:operands('f');if(take()===2)take(4);break;
   default:operands(forms.get(op));
  }
  if(branches.length)ins.branches=branches;
  ins.next=p;
  code.set(at,ins);
 }

 try{
  while(p<bytes.length)decode();
  for(const ins of code.values()){
   if(ins.target!==undefined)check(code.has(ins.target));
   if(ins.branches)for(const at of ins.branches)check(code.has(at));
  }
 }catch{return null;}

 const model={name,records:[],choices:[]};
 const seen=new Set();
 // The original can jump to a replacement block appended after FF.
 // Visit a direct successor first. Keep the other statically addressed
 // entries in reference order without guessing which flag was active.
 for(const start of roots){
  let after=-1;
  for(let at=start;code.has(at)&&!seen.has(at);){
   seen.add(at);
   const ins=code.get(at);
   if(ins.op===0xff)break;
   if(ins.branches)for(const branch of ins.branches)roots.add(branch);
   if(ins.pages){
    for(const page of ins.pages){
     const {text,controls,tracks}=page;
     // Name plates are pictures displayed by a game-specific library.
     // Neither punctuation nor a voice number proves a speaker.
     const fields={text,role:'body'};
     if(controls.length)fields.controls=controls;
     if(tracks.length)fields.voiceTracks=tracks;
     if(tracks.length===1)fields.voice=tracks[0].voice;
     after=add(model,page.at,'unknown','',fields).index;
    }
   }else if(ins.options){
    addGroup(model,after,ins.options.map(({at,...item})=>add(model,at,'choice','',item)));
   }
   at=ins.target??ins.next;
  }
 }
 return model;
}
module.exports={parse};
