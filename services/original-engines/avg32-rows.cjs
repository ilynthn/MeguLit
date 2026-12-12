// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {add,addGroup}=require('./semantic-rows.cjs');
const cp932=new TextDecoder('shift_jis',{fatal:true});
// Opcode layout based on the AVG32 format documented by siglus_rs
// (scene/scenario/meswin/ini) and adieu (avg32/src/parser.rs).
// TPC32, separate from RealLive's SEEN index. Only the sequential
// scenario layout is supported here. Scenario-menu headers have their
// own data sections, which cannot be walked as ordinary commands.
function check(ok){if(!ok)throw Error('TPC32');}
function header(data){
 check(data.length>=99&&data.toString('latin1',0,5)==='TPC32');
 const labels=data.readUInt32LE(24),pad=80+4*labels;
 check(labels<=65536&&pad+19<=data.length&&!data.readUInt32LE(pad-36));
 const base=pad+19+(data.readUInt32LE(pad)===5?4:0);
 check(base<=data.length&&data.readUInt32LE(base-4)===data.length-base);
 return base;
}

// Counts of compact values following fixed subcommands. Entries not
// listed are not guessed. Dynamic strings and lists are handled below.
const widths={
  0x02:{1:0,2:0,3:0},
  0x04:{1:0,2:0,3:0,4:0,5:0},
  0x08:{0x10:1,0x11:1},
  0x10:{1:1,2:2,3:1},
  0x13:{1:1,2:2,3:3,4:4,0x10:1,0x11:3},
  0x16:{1:1,2:1},
  0x17:{1:1},
  0x18:{1:1},
  0x19:{1:1,2:2,3:0,4:1,5:2,6:1,0x10:0,0x11:0,0x12:0,0x13:0},
  0x20:{1:0,2:0,3:0,6:0},
  0x2c:{1:1},0x2d:{1:1,2:1,3:2,4:2},0x2e:{1:1,2:2},0x30:{1:0},0x31:{1:1,2:0},
  0x59:{2:2,3:3,4:2,5:2,6:3,7:1,8:2},
  0x5c:{1:3,2:3},0x5d:{1:3,2:3},0x5e:{1:1,2:1,3:1,4:1,0x10:1},
  0x61:{1:10,2:1,3:1,4:0,0x10:2,0x11:2,0x12:2,0x20:1,0x30:0,0x31:0},
  0x63:{1:5,2:3},
  0x64:{2:8,4:8,7:5,0x10:8,0x11:5,0x12:5,0x15:9,0x20:5,0x30:10},
  0x67:{0:6,3:11,5:8,8:9,0x20:15,0x21:16,0x22:18},
  0x68:{1:4,0x10:5},
  0x6c:{3:0,4:2,5:2,0x10:1,0x11:1,0x15:3,0x20:2},
  0x6d:{1:3,2:3,3:0,0x20:0,0x21:0},
  0x70:{1:4,2:4,3:1,4:1,5:1,6:1,0x10:1,0x11:1},
  0x74:{1:1,2:1,3:2,4:2},
  0x76:{1:1,2:1,3:0,4:0,5:0}
};
function decode(data,base,extended){
 const code=data.subarray(base),commands=[],starts=new Map(),targets=new Set();
 let p=0;
 function byte(){check(p<code.length);return code[p++];}
 function int(){const value=code.readUInt32LE(p);p+=4;return value;}
 function value(){
  const first=byte(),n=first>>4&7;
  check(n>0&&n<=5&&p+n-1<=code.length);
  const number=(first&15)+(n>1?code.readUIntLE(p,n-1)*16:0);
  p+=n-1;
  return first&128?null:number;
 }
 function values(n){
  check(Number.isInteger(n)&&n>=0&&n<128);
  return Array.from({length:n},value);
 }
 function literal(){
  const end=code.indexOf(0,p);
  check(end>=p&&end-p<=65535);
  const raw=code.subarray(p,end);
  p=end+1;
  return raw;
 }
 function string(){
  if(code[p]!==64)return literal();
  p++;
  return {variable:value()};
 }
 function condition(guard){
  const begin=p;
  check(byte()===0x28);
  let depth=1;
  while(depth){
   const token=byte();
   if(token===0x29)depth--;
   else if(token===0x28)depth++;
   else if(token===0x26||token===0x27)continue;
   else if(token>=0x36&&token<=0x55){
    const first=p===begin+2,pair=values(2);
    if(guard&&first&&token===0x3b&&code[p]===0x29)guard.equal=pair;
   }
   else if(token===0x58){
    const attr=byte();
    if(attr===0x20||attr===0x22)value();
   }else check(false);
  }
  return code.subarray(begin,p).toString('hex');
 }
 function formatted(){
  const parts=[];
  while(code[p]!==0){
   if(code[p]===0x28)parts.push({condition:condition()});
   else{
    const op=byte();
    if(op===0xfe||op===0xff)parts.push({op,raw:literal()});
    else if(op===0xfd)parts.push({op,variable:value()});
    else if(op===0x10){
     const sub=byte();
     const args=values(sub===0x11?1:widths[op][sub]);
     parts.push({op,sub,args});
    }else check(false);
   }
  }
  p++;
  return parts;
 }
 function target(){const to=int();targets.add(to);return to;}
 function instruction(c){
  const {op}=c;
  if(op===0xfe||op===0xff){
   if(extended)c.key=int();
   c.raw=string();
  }else if(op===1||op===3||op===6||op===0x1a||op>=0x22&&op<=0x29||op===0x65){
   // single byte
  }else if(op===5||op===0x56||op===0x7f)c.args=values(1);
  else if(op===0x15){c.condition=condition(c);c.target=target();}
  else if(op===0x1b||op===0x1c)c.target=target();
  else if(op===0x1d||op===0x1e){
   const count=byte();c.selector=value();
   c.destinations=Array.from({length:count},target);
  }else if(op===0x37||op===0x39||op>=0x3b&&op<=0x43||op>=0x49&&op<=0x51||op===0x57)c.args=values(op===0x57?3:2);
  else if(op===0x6f)c.args=values(4);
  else{
   const s=c.sub=byte();
   if(widths[op]?.[s]!==undefined)c.args=values(widths[op][s]);
   else if(op===0x0b){
    if([1,2,3,4,5,6,9,16,17,0x54].includes(s)){
     string();
     if(s!==17)values([2,4,6].includes(s)?15:1);
    }else if(s===0x22||s===0x24){
     const count=byte();
     if(s===0x22)string();else value();
     value();
     for(let j=0;j<count;j++){
      const blend=byte();string();
      values([null,0,1,6,7][blend]);
     }
    }else if([0x31,0x32,0x33,0x52].includes(s))value();
    else check([8,0x13,0x30,0x50].includes(s));
   }else if(op===0x0e){
    if(s>=1&&s<=3||s>=5&&s<=7||s>=0x30&&s<=0x35||s>=0x50&&s<=0x55){
     string();
     if(s>=5&&s<=7||s>=0x30&&s<=0x35&&(s&1))value();
     if(s>=0x50){if(s>=0x54)string();values(4);}
    }else if(s>=0x20&&s<=0x22)c.args=values(s===0x22?2:1);
    else if([16,0x37,0x39,0x40,0x44].includes(s))value();
    else check([0x11,0x12,0x16,0x36,0x38,0x60].includes(s));
   }else if(op===0x58){
    c.selector=value();
    if(s===4)return;
    check((s===1||s===2)&&byte()===0x22);
    if(!code[p])p++;
    c.options=[];
    while(code[p]!==0x23){check(c.options.length<256);c.options.push(formatted());}
    p++;
   }else if(op===0x59&&s===1){c.slot=value();c.literal=string();}
   else if(op===0x5b){
    value();
    while(code[p]!==0)value();
    p++;
   }else if(op===0x60){
    if(s===4)c.title=formatted();
    else values(({2:1,3:1,5:0,32:0,0x30:2,0x31:2,0x35:2,0x36:2,0x37:2})[s]);
   }else if(op===0x61&&s===0x21){value();string();values(9);}
   else if(op===0x61&&s===0x24){
    for(let i=byte();i>0;i--){value();formatted();}
   }else if(op===0x66){values(6);formatted();}
   else if(op===0x67&&[1,2,17,18].includes(s))values((s<16?8:2)+(extended?1:0));
   else if(op===0x69){byte();values(6);}
   else if(op===0x6a&&(s===3||s===4)){
    const count=byte();values(2);
    for(let i=0;i<count;i++){string();value();}
   }else if(op===0x6c&&s===2){string();string();}
   else if(op===0x72&&(s>=1&&s<=5||s>=0x11&&s<=0x15))c.args=values(2);
   else if(op===0x73){
    if(s===1||s===2||s===5||s===6||s===0x31)c.args=values(2);
    else{check(s>=0x10&&s<=0x34);c.args=values(1);}
   }else if(op===0x75)value();
   else check(false);
  }
 }
 while(p<code.length){
  const at=p,op=byte();
  starts.set(at,commands.length);
  check(commands.length<500000);
  if(!op){check(!code.subarray(p).some(Boolean));break;}
  const command={at,op};
  instruction(command);
  commands.push(command);
 }
 for(const dest of targets)check(starts.has(dest));
 return {commands,starts,targets,base};
}

// Retain every possible arm once. Branches use code-relative byte
// addresses, but positions on public rows include the TPC32 header.
function reachable({commands,starts}){
 const seen=new Set(),pending=[0];
 while(pending.length){
  let i=pending.pop();
  while(i<commands.length&&!seen.has(i)){
   seen.add(i);
   const c=commands[i++];
   if(c.op===0x20&&(c.sub===1||c.sub===2)||c.op===0x16&&c.sub===1||c.op===0x60&&c.sub===0x20)break;
   if(c.op===0x15)pending.push(starts.get(c.target));
   else if(c.op===0x1b||c.op===0x1c){
    if(c.op===0x1b)pending.push(i);
    i=starts.get(c.target);
   }else if(c.destinations){
    pending.push(i);
    for(let j=c.destinations.length-1;j>=0;j--)pending.push(starts.get(c.destinations[j]));
    break;
   }
  }
 }
 return seen;
}

function config(ini,names){
 const table=new Map(),settings={},defaults=new Map();
 for(const [k,bytes] of names){
  try{defaults.set(String.fromCharCode(0xff21+k),cp932.decode(bytes));}catch{}
 }
 const result={defaults,table,settings};
 for(const line of (ini?.toString('latin1')||'').split(/\r?\n/)){
  const m=/^\s*#(\w+(?:\.\d+)?)\s*=\s*(\d+(?:\s*,\s*\d+)*)\s*(?:;|$)/.exec(line);
  if(!m)continue;
  const values=m[2].split(',').map(Number),[a,b]=values;
  if(!values.every(n=>n>=0&&n<65536))continue;
  if(/^COLOR_TABLE\.\d+$/.test(m[1])&&values.length===3&&values.every(n=>n<=255)){
   table.set(Number(m[1].split('.')[1]),'#'+values.map(n=>n.toString(16).padStart(2,'0')).join(''));
  }
  if(m[1]==='MOJI_COLOR')settings.color=a;
  if(m[1]==='FONT_SIZE'&&a)result.size=a;
  if(m[1]==='WINDOW_MSG_POS'&&b!=null)settings.pos=[a,b];
  if(m[1]==='MESSAGE_SIZE'&&a&&b)settings.grid=[a,b];
  if(m[1]==='MSG_MOJI_SIZE'&&a&&b)settings.cell=[a,b];
  if(m[1]==='NVL_SYSTEM'&&a<=1)settings.mode=a;
 }
 const cell=settings.cell;
 if(cell&&result.size)result.size=Math.min(result.size,cell[0]*2,cell[1]);
 return result;
}

function setting(c){
 if(c.op===0x18||c.op===0x73&&c.sub===0x11)return ['color',c.args[0]];
 if(c.op===0x76&&c.sub===1)return ['mode',c.args[0]];
 if(c.op===0x72&&c.sub===0x11)return ['pos',c.args];
 if(c.op===0x73&&c.sub===2)return ['grid',c.args];
 if(c.op===0x73&&c.sub===6)return ['cell',c.args];
 if(c.op===5)return ['scale',c.args[0]];
}
function windowInfo(state){
 const info={};
 if(state.mode===1||state.mode===0)info.type=state.mode?'nvl':'adv';
 const {pos,grid,cell}=state;
 if(pos&&pos.every(Number.isInteger)&&(pos[0]||pos[1]))[info.x,info.y]=pos;
 if(grid&&grid.every(v=>v>0))[info.columns,info.rows]=grid;
 // Grid and cell counts are not a drawable pixel rectangle.
 if(cell&&cell.every(v=>v>0))[info.cellWidth,info.cellHeight]=cell;
 if(Object.keys(info).length)return {window:info};
}

// A string slot, numeric flag, player name or external glyph can change
// at runtime. Keep its insertion point without guessing the current text.
function reference(fields,ref,defaultValue){
 const start=fields.text.length;
 (fields.refs??=[]).push({start,end:start,ref,...(defaultValue!=null&&{defaultValue})});
}
function append(fields,part,config,formatted){
 const {op,sub,raw,args}=part;
 if(Buffer.isBuffer(raw)){
  let s=cp932.decode(raw);
  if(formatted){fields.text+=s;return;}
  if(!fields.text&&!fields.refs&&!fields.speaker&&!fields.speakerRef&&!fields.speakerTemplate){
   const name=/^【([^【】]+)】/.exec(s);
   if(name){
    const speaker={text:''};
    insert(speaker,name[1],config.defaults);
    if(!speaker.refs)fields.speaker=speaker.text;
    else if(!speaker.text&&speaker.refs.length===1){
     fields.speakerRef=speaker.refs[0].ref;
     if(speaker.refs[0].defaultValue!=null)fields.speakerDefault=speaker.refs[0].defaultValue;
    }else fields.speakerTemplate=speaker;
    s=s.slice(name[0].length);
   }
  }
  s=s.replace(/】　*|【/g,'');
  if(op===0xff)insert(fields,s,config.defaults);
  else fields.text+=s;
 }else if(op===0xfd||op===0xfe||op===0xff)reference(fields,'string:'+(raw?.variable??part.variable??'?'));
 else if(op===0x10&&sub!==0x11){
  const [index,width]=args;
  if(sub===3)reference(fields,'string:'+(index??'?'));
  else if(!formatted||index==null||sub===2&&width==null)reference(fields,'number:'+(index??'?')+(sub===2?':'+(width??'?'):''));
  else fields.text+=String(index).padStart(Math.min(width||0,32),'0').replace(/\d/g,d=>String.fromCharCode(0xff10+Number(d)));
 }
}
function insert(fields,source,defaults){
 let p=0;
 for(const m of source.matchAll(/＊([Ａ-Ｚ]|[０-９]{2})/g)){
  fields.text+=source.slice(p,m.index);
  reference(fields,m[0],defaults.get(m[1]));
  p=m.index+m[0].length;
 }
 fields.text+=source.slice(p);
}
function formatted(parts,config){
 const fields={text:''};
 for(const part of parts){
  if(part.condition){
   fields.conditional=true;
   if(!fields.condition)fields.condition={expression:part.condition};
   else (fields.condition.additional??=[]).push(part.condition);
  }else append(fields,part,config,true);
 }
 return fields;
}

// The menu VM can dispatch in a subroutine after changing the cursor,
// graphics or skip settings. Only follow a single deterministic entry.
// A guard on a different register is transparent if its true arm contains
// only assignments to other, statically known registers and both arms
// rejoin at the same instruction. Never step over an unknown write.
function selectionEntry({commands,starts},i,selector){
 const seen=new Set();
 while(i<commands.length&&!seen.has(i)){
  seen.add(i);
  const c=commands[i],{op,sub}=c;
  if(op===0x73&&sub===0x1d||op===0x74&&sub===2||op===0x19&&sub===0x10||
      op===0x6d&&sub===0x20||op===0x0b&&sub===5){i++;continue;}
  if(op===0x1b||op===0x1c){i=starts.get(c.target);continue;}
  if(c.equal?.[0]!=null&&c.equal[0]!==selector){
   const join=starts.get(c.target);
   if(join<=i+1||join>commands.length)return;
   let p=i+1;
   for(;p<join;p++){
    const arm=commands[p];
    if(p===join-1&&arm.op===0x1c&&arm.target===c.target)break;
    if(arm.op!==0x3b||arm.args[0]==null||arm.args[0]===selector)return;
   }
   i=join;
   continue;
  }
  return i;
 }
}

// A selection writes a 1-based result, including the slots of options
// that are initially hidden. A numerical result is not itself a jump.
// Only follow a table on that register or a chain of simple comparisons
// whose taken and non-taken boundaries were checked by the decoder.
function dispatch(program,index,menu){
 if(menu.selector==null)return [];
 const {commands,starts,base}=program,count=menu.options.length,targets=[];
 let i=selectionEntry(program,index+1,menu.selector);
 if(i==null)return [];
 const head=commands[i];
 if(head?.destinations&&head.selector===menu.selector){
  return head.destinations.map(at=>starts.get(at)<commands.length?base+at:null);
 }
 let matched=0;
 while(i<commands.length&&matched<count){
  const c=commands[i];
  if(c.equal?.[0]!==menu.selector)break;
  const n=c.equal[1];
  if(!n||n>count||targets[n-1]!=null||!commands[i+1])return [];
  targets[n-1]=base+commands[i+1].at;
  i=starts.get(c.target);
  matched++;
 }
 if(matched>0&&matched===count-1&&commands[i]&&commands[i].op!==0x15){
  for(let j=0;j<count;j++)targets[j]??=base+commands[i].at;
 }
 return targets;
}

function project(program,name,config,display){
 const {commands,targets,base}=program,scene={name,records:[],choices:[]};
 let last=null,after=-1,state={},inline=false,previous=-1;
 function reset(){last=null;state={};inline=false;}
 function control(type){
  if(last)(last.controls??=[]).push({type,at:last.text.length});
 }
 for(const i of reachable(program)){
  const c=commands[i],{op,sub}=c,pos=base+c.at;
  if(targets.has(c.at)||previous+1!==i)reset();
  previous=i;
  const change=setting(c);
  if(change){
   const [key,value]=change;
   state={...state,[key]:value};
   if(key!=='scale'&&key!=='color')inline=false;
   continue;
  }
  if(op===0xfe||op===0xff||op===0x10){
   const fields={text:''};
   append(fields,c,config,false);
   if(!fields.text.trim()&&!fields.refs&&!fields.speaker&&!fields.speakerRef&&!fields.speakerTemplate){
    if(inline&&last)last.text+=fields.text;
    else last=null;
    continue;
   }
   const hasName=fields.speaker||fields.speakerRef||fields.speakerTemplate;
   if(!inline||!last||hasName){
    const prev=commands[i-1];
    if(op!==0x10&&!targets.has(c.at)&&prev?.op===0x0e&&prev.sub>=0x20&&prev.sub<=0x22&&prev.args[0]!=null)fields.voice='koe:'+prev.args[0];
    if(fields.speaker)add(scene,pos+'.name','speaker-name','',{text:fields.speaker});
    if(!hasName)fields.role='body';
    last=add(scene,pos,hasName?'dialogue':'unknown','',{...fields,command:op});
    after=last.index;
    display.push({row:last,state,start:0,end:last.text.length});
   }else{
    const start=last.text.length;
    last.text+=fields.text;
    for(const r of fields.refs||[])(last.refs??=[]).push({...r,start:start+r.start,end:start+r.end});
    display.push({row:last,state,start,end:last.text.length});
   }
   inline=true;
   continue;
  }
  if(op===2){control('break');continue;}
  inline=false;
  if(op===1||op===3){
   control('wait');
   if(op===1)control('break');
  }else if(op===4){
   if(sub===4){control('wait');control('page');}
   control('clear');
   last=null;
   state={...state,scale:1};
  }else if(c.title){
   const fields=formatted(c.title,config);
   if(fields.text||fields.refs)add(scene,pos,'title','',{...fields,command:op});
   last=null;
  }else if(c.options){
   const dest=dispatch(program,i,c),rows=[];
   for(const [n,parts] of c.options.entries()){
    const fields=formatted(parts,config);
    if(!fields.text.trim()&&!fields.refs)continue;
    if(dest[n]!=null){fields.target=dest[n];fields.targetKind='byte';}
    rows.push(add(scene,pos+'.'+n,'choice','',{...fields,command:op,selection:n+1}));
   }
   addGroup(scene,after,rows);
   last=null;
   state={...state,scale:1};
  }else if(op===0x15||op===0x16||op>=0x1b&&op<=0x20||op===0x60&&sub===0x20)reset();
 }
 return scene;
}

function span(list,entry,key){
 const prev=list.at(-1);
 if(prev&&prev.end===entry.start&&prev[key]===entry[key])prev.end=entry.end;
 else list.push(entry);
}
function style({row,state,start,end},config){
 const settings={...config.settings,...state};
 if(!start)Object.assign(row,windowInfo(settings));
 if(end<=start)return;
 const color=config.table.get(settings.color);
 if(color)span(row.colors??=[],{start,end,color},'color');
 if(settings.scale===1||settings.scale===2){
  const size=config.size&&config.size*settings.scale;
  if(size||settings.scale===2)span(row.effects??=[],{start,end,type:'size',value:size?String(size):'200%'},'value');
  if(size&&row.effects.length===1&&!row.effects[0].start&&end===row.text.length)row.size=size;
 }
}

function models(entries,ini,names){
 const configData=config(ini,names),scenes=[],display=[];
 configData.settings.scale=1;
 for(const entry of entries){
  if(!/^SEEN\d+\.TXT$/i.test(entry.name))continue;
  const from=display.length;
  try{
   const data=entry.read(),base=header(data),count=data.readUInt32LE(24);
   let program;
   if(count)program=decode(data,base,true);
   else{
    // A script without messages has no key table even on the later VM,
    // whose 0x67 takes an additional operand. A keyed packet found in
    // this path will fail the count check below.
    try{program=decode(data,base,false);}
    catch{program=decode(data,base,true);}
   }
   let next=0;
   for(const c of program.commands){
    if(c.key!=null)check(c.key===next++);
    const change=setting(c);
    // An INI start value is not a known value on entry from another
    // scene if the program ever writes this setting.
    if(change)delete configData.settings[change[0]];
   }
   check(next===count);
   const scene=project(program,entry.name,configData,display);
   if(scene.records.length)scenes.push(scene);
  }catch{
   display.length=from;
   configData.settings={};
  }
 }
 for(const slot of display)style(slot,configData);
 return scenes;
}
module.exports={models};
