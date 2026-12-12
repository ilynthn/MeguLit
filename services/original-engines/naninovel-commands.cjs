// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// Naninovel, Scenario Scripting / Commands. Generic lines are split at
// inline commands. A quoted @print argument is a command parameter instead.
const {rendered}=require('./semantic-rows.cjs');

function flag(value) {
  if (value===true || value===1 || /^(?:true|1)$/i.test(value)) return true;
  if (value===false || value===0 || /^(?:false|0)$/i.test(value)) return false;
}
const literal=s=>typeof s==='string' && !/[{}]/.test(s) ? s : undefined;

// Parse quoted strings, flags (!wait / wait!), and the final if/unless
// expression without letting words in the expression become option text.
function command(s,live=false) {
  const [,name,rest]=/^(\S+)\s*(.*)$/.exec(s)||[];
  const args=Object.create(null), unnamed=[];
  if (!name) return {op:'',args,value:''};
  const tokens=live ? /(?:([^\s:"]+):)?(?:"((?:\\.|[^"\\])*)"|(\S+))/g
    : /(?:([a-z][\w-]*):)?(?:"((?:\\.|[^"\\])*)"|(\S+))/gi;
  for (const m of rest.matchAll(tokens)) {
    const key=m[1]?.toLowerCase(), token=m[2]??m[3];
    const value=token.replace(/\\(["\\])/g,'$1');
    if (live) {
      if (key) args[key]=value;
      else unnamed.push(value);
      continue;
    }
    if (!key && m[2]===undefined && /^(?:if|unless):$/i.test(value)) {
      args[value.slice(0,-1).toLowerCase()]=rest.slice(m.index+m[0].length).trim();
      break;
    }
    if ((key==='if'||key==='unless') && m[2]===undefined) {
      args[key]=rest.slice(m.index+key.length+1).trim();
      break;
    }
    if (key) args[key]=value;
    else if (m[2]===undefined && /^(?:![a-z]\w*|[a-z]\w*!)$/i.test(value)
      && /^(?:wait|waitInput|nowait|lock|show|hide|default|hideOther|anchor|append|reset|lazy|loop|waitFade)$/i.test(value.replace('!','')))
      args[value.replace('!','').toLowerCase()]=value.endsWith('!');
    else unnamed.push(value);
  }
  return {op:live?name:name.toLowerCase(),args,value:unnamed.join(' ')};
}

function position(values,unit) {
  if (typeof values==='string') values=values.split(',');
  if (!Array.isArray(values)) return;
  const coords={};
  for (const [i,key] of ['x','y'].entries()) {
    const v=values[i];
    if (typeof v==='number'||typeof v==='string'&&v.trim()) {
      if (Number.isFinite(+v)) coords[key]=+v;
    }
  }
  if (Object.keys(coords).length) return {...coords,unit};
}

function delay(mode,at=0) {
  if (mode==='i') return {at,type:'wait'};
  const m=/^(i)?(\d+(?:\.\d+)?)$/.exec(mode);
  if (m) return {type:'pause',at,value:m[2]+'s',...(m[1]&&{skippable:true})};
  const valueTemplate=expressionTemplate(mode);
  if (valueTemplate) return {at,type:'waitMode',valueTemplate};
}
function number(value) {
  if (typeof value==='number' && Number.isFinite(value)) return value;
  if (typeof value==='string' && /^-?(?:\d+(?:\.\d+)?|\.\d+)$/.test(value)) return +value;
}
function voice(path,author,group,options) {
  if (!literal(path)) return;
  const track={voice:path,...(literal(author)&&{voiceOwner:author}),...(literal(group)&&{group})};
  const loop=flag(options?.loop), volume=number(options?.volume), pitch=number(options?.pitch);
  if (loop!==undefined) track.loop=loop;
  if (volume>=0 && volume<=1) track.volume=volume;
  if (pitch>=-3 && pitch<=3) track.pitch=pitch;
  return track;
}

function clearChoice(e,handler,id,hide) {
  e.clearChoices=true;
  e.handler=literal(handler);
  e.selection=literal(id);
  const value=flag(hide);
  e.controls=[{at:0,type:'clearChoice',...(value!==undefined&&{hide:value})}];
}
function printerVisibility(e,show,id,seconds) {
  e.printer=literal(id);
  e.defaultPrinter=!id;
  const t=number(seconds);
  e.controls=[{at:0,type:show?'showWindow':'hideWindow',...(t>=0&&{fade:t+'s'})}];
}

// A slot at either end makes adjacent spaces interior to the displayed
// line. Render the whole marked string once, then remove just the slots
// and rebase spans in visible UTF-16 units (including slots inside ruby).
function formattedSlots(text,slots) {
  let mark='\ufffc';
  while (text.includes(mark)) mark+='\uffff';
  let raw='',pos=0;
  for (const {start} of slots) {
    raw+=text.slice(pos,start)+mark;
    pos=start;
  }
  const out=rendered(raw+text.slice(pos)), parts=out.text.split(mark);
  // A marker swallowed by a tag attribute is not a visible text slot.
  if (parts.length!==slots.length+1) return rendered(text);
  out.text=parts.join('');
  const positions=[];
  let at=0;
  out.refs=slots.map(({ref},i)=>{
    at+=parts[i].length;
    positions.push(at+i*mark.length);
    return {start:at,end:at,ref};
  });
  function visible(index) {
    let lo=0,hi=positions.length;
    while (lo<hi) {
      const mid=(lo+hi)>>>1;
      if (positions[mid]<index) lo=mid+1; else hi=mid;
    }
    return index-lo*mark.length;
  }
  for (const key of ['colors','effects','readings']) if (out[key]) {
    out[key]=out[key].map(r=>({...r,start:visible(r.start),end:visible(r.end)})).filter(r=>r.end>r.start);
    if (!out[key].length) delete out[key];
  }
  for (const c of out.controls||[]) {
    if (positions.includes(c.at)) c.beforeRef=true;
    c.at=visible(c.at);
  }
  if (out.readings) out.ruby=out.readings.map(r=>[out.text.slice(r.start,r.end),r.reading]);
  else delete out.ruby;
  return out;
}

// Command arguments can contain the same expression slots as generic lines.
// A path or a wait mode is opaque until the runtime supplies every value.
function expressionTemplate(value) {
  if (typeof value!=='string'||!value.includes('{')) return;
  const parsed={};
  inlined(parsed,value,false);
  if (parsed.refs) return {text:parsed.display.text,refs:parsed.refs};
}
function setNameplate(e,template) {
  e.speaker=e.speakerRef=e.speakerTemplate=undefined;
  if (!template.text && template.refs.length===1) e.speakerRef=template.refs[0].ref;
  else e.speakerTemplate=template;
}

function printParams(e,args) {
  if ('author' in args) {
    e.speakerId=literal(args.author);
    e.dynamicAuthor=!!args.author && !e.speakerId;
  }
  if ('as' in args) {
    const label={};
    inlined(label,args.as,false);
    if (label.refs) setNameplate(e,{text:label.display.text,refs:label.refs});
    else {
      e.speaker=label.text;
      e.speakerRef=e.speakerTemplate=undefined;
    }
  }
  else if ('author' in args) {
    e.speaker=e.speakerId;
    e.speakerRef=e.speakerTemplate=undefined;
  }
  if ('printer' in args) {
    e.printer=literal(args.printer);
    e.dynamicPrinter=!!args.printer&&!e.printer;
  }
  for (const key of ['reset','append','default','waitinput']) {
    if (key in args) e[key==='waitinput'?'waitInput':key]=flag(args[key]);
  }
  if (flag(args.nowait)) e.waitInput=false;
}
function inlined(e,raw,commands=true) {
  const controls=[], effects=[], tracks=[],slots=[];
  let text='', pos=0, start=0;
  function offset(end=text.length) {
    const prefix=text.slice(0,end)+'\ufffc';
    const refs=slots.filter(slot=>slot.start<=end);
    return (refs.length?formattedSlots(prefix,refs):rendered(prefix)).text.length-1;
  }
  // Expressions remain opaque. Never run a scenario function to learn its value.
  const tokens=/\\([\\\[\]{}":])|\[((?:\\.|[^\]\\\n])*)\]|\{((?:[^{}"\\]|\\.|"(?:\\.|[^"\\])*")*)\}/g;
  for (const m of raw.matchAll(tokens)) {
    if (m[1] || (!commands && m[2]!=null)) continue;
    const part=raw.slice(pos,m.index).replace(/\\([\\\[\]{}":])/g,'$1');
    if (part) start=text.length;
    text+=part;
    pos=m.index+m[0].length;
    if (m[3]!=null) {
      const ref=m[3].trim(), label=/^"((?:\\.|[^"\\])*)"$/.exec(ref);
      if (label) text+=label[1].replace(/\\(["\\])/g,'$1');
      else if (ref) {
        if (controls.length||tracks.length) {
          const at=offset();
          for (const c of [...controls,...tracks]) if (c.at===at) c.beforeRef=true;
        }
        slots.push({ref,start:text.length});
      }
      continue;
    }
    const {op,args,value}=command(m[2].trim());
    if (op==='br') text+='\n';
    else if (op==='>') e.waitInput=false;
    else if (op==='-' || op==='wait' || op==='waitinput') {
      const control=delay(op==='wait'?value:'i',offset());
      if (control) controls.push(control);
    } else if (op==='resettext') controls.push({type:'clear',at:offset()});
    else if (op==='voice' && !args.if && !args.unless) {
      const track=voice(args.path||value,args.authorid,args.group,args);
      if (track) tracks.push({...track,at:offset()});
    } else if ((op==='stopvoice'||op==='clearbacklog') && !args.if && !args.unless) {
      controls.push({type:op==='stopvoice'?'stopVoice':'clearBacklog',at:offset()});
    } else if (op==='<') {
      printParams(e,args);
      if (args.speed && Number.isFinite(+args.speed)) {
        const begin=offset(start), end=offset();
        if (end>begin) effects.push({type:'speed',value:args.speed,start:begin,end});
      }
    }
  }
  e.text=text+raw.slice(pos).replace(/\\([\\\[\]{}":])/g,'$1');
  if (slots.length) {
    e.display=formattedSlots(e.text,slots);
    e.refs=e.display.refs;
  }
  if (controls.length) e.controls=controls;
  if (effects.length) e.effects=effects;
  if (tracks.length) e.tracks=tracks;
}

function instruction(e,s,live=false) {
  const {op,args,value}=command(s,live);
  e.op=op;
  // The installed source reader only binds this subset. In particular,
  // interpreting flags or replacing an author changes its lookup keys.
  if (live) {
    switch (op.toLowerCase()) {
      case 'choice': Object.assign(e,{kind:'choice',text:value,handler:args.handler,target:args.goto||args.gosub});break;
      case 'print': case 'printdebate':
        Object.assign(e,{kind:args.author?'dialogue':'narration',speaker:args.author,text:value,
          block:args.waitinput!=='false'&&args.waitinput!=='0'});break;
      case 'showui': case 'hideui': e.kind='ui';e.text=value;break;
      case 'goto': if (!args.if) e.jump=value;break;
      default: e.block=['stop','stopforchoice','wait','waitinput'].includes(op.toLowerCase())||args.wait==='true';
    }
    return;
  }
  e.condition=args.if || (args.unless&&'!('+args.unless+')');
  switch (op) {
    case 'choice': case 'addchoice':
      inlined(e,value,false);
      Object.assign(e,{kind:'choice',handler:literal(args.handler),target:literal(args.goto||args.gosub),
        targetTemplate:expressionTemplate(args.goto||args.gosub),lock:args.lock,
        position:position(args.pos,'local'),setExpression:args.set,selection:literal(args.id)});
      break;
    case 'clearchoice':
      clearChoice(e,args.handlerid||value,args.id,args.hide);
      break;
    case 'print': case 'printdebate':
      printParams(e,args);
      inlined(e,value,false);
      Object.assign(e,{kind:e.speakerId||e.speaker||e.speakerRef||e.speakerTemplate||e.dynamicAuthor||op==='printdebate'?'dialogue':'narration',
        block:e.waitInput!==false,speed:args.speed});
      break;
    case 'voice':
      e.track=voice(args.path||value,args.authorid,args.group,args);
      e.block=flag(args.wait)===true;
      break;
    case 'stopvoice': case 'clearbacklog':
      e.controls=[{type:op==='stopvoice'?'stopVoice':'clearBacklog',at:0}];
      break;
    case 'showprinter': case 'hideprinter':
      printerVisibility(e,op==='showprinter',args.printerid||value,args.time);
      e.block=flag(args.wait)===true;
      break;
    case 'printer':
      e.modify=true;
      e.printer=literal(args.id||value.split('.')[0]);
      e.default=flag(args.default);
      e.autoPosition=flag(args.anchor);
      e.position=position(args.pos,'%')||position(args.wpos,'world');
      break;
    case 'resettext':
      e.printer=literal(args.printerid||value);
      e.reset=true;
      break;
    case 'showui': case 'hideui':
      e.kind='ui'; e.text=value; break;
    case 'if': case 'elseif': case 'unless': {
      const expression=s.slice(op.length).trim();
      if (expression) e.condition=op==='unless'?'!('+expression+')':expression;
      break;
    }
    case 'goto': case 'gosub':
      e.target=literal(value);
      e.targetTemplate=expressionTemplate(value);
      if (!e.condition) e.jump=e.target;
      break;
    case 'wait': case 'waitinput': {
      const control=delay(op==='waitinput'?'i':value);
      if (control) e.controls=[control];
      e.block=true;
      break;
    }
    default:
      e.block=op==='stop'||op==='stopforchoice'||flag(args.wait)===true;
  }
}

module.exports={instruction,inlined,flag,literal,position,voice,delay,clearChoice,printerVisibility,setNameplate,formattedSlots};
