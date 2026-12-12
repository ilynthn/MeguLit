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
function command(s) {
  const [,name,rest]=/^(\S+)\s*(.*)$/.exec(s)||[];
  const args=Object.create(null), unnamed=[];
  if (!name) return {op:'',args,value:''};
  for (const m of rest.matchAll(/(?:([a-z][\w-]*):)?(?:"((?:\\.|[^"\\])*)"|(\S+))/gi)) {
    const key=m[1]?.toLowerCase(), token=m[2]??m[3];
    const value=token.replace(/\\(["\\])/g,'$1');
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
      && /^(?:wait|waitInput|nowait|lock|show|default|hideOther|anchor|append|reset|lazy|loop|waitFade)$/i.test(value.replace('!','')))
      args[value.replace('!','').toLowerCase()]=value.endsWith('!');
    else unnamed.push(value);
  }
  return {op:name.toLowerCase(),args,value:unnamed.join(' ')};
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
}
function voice(path,author,group) {
  if (literal(path)) return {voice:path,...(literal(author)&&{voiceOwner:author}),...(literal(group)&&{group})};
}

function printParams(e,args) {
  if ('author' in args) e.speakerId=literal(args.author);
  if ('as' in args) {
    e.speaker=literal(args.as);
    e.speakerRef=/^\{([^{}]+)\}$/.exec(args.as)?.[1].trim();
  }
  else if ('author' in args) e.speaker=e.speakerId;
  if ('printer' in args) e.printer=literal(args.printer);
  for (const key of ['reset','append','default','waitinput']) {
    if (key in args) e[key==='waitinput'?'waitInput':key]=flag(args[key]);
  }
  if (flag(args.nowait)) e.waitInput=false;
}
function inlined(e,raw,commands=true) {
  const controls=[], effects=[], tracks=[];
  let text='', pos=0, start=0;
  // Expressions remain opaque. Never run a scenario function to learn its value.
  const tokens=/\\([\\\[\]{}":])|\[((?:\\.|[^\]\\\n])*)\]|\{((?:[^{}"\\]|\\.|"(?:\\.|[^"\\])*")*)\}/g;
  for (const m of raw.matchAll(tokens)) {
    if (m[1] || (!commands && m[2]!=null)) continue;
    const part=raw.slice(pos,m.index).replace(/\\([\\\[\]{}":])/g,'$1');
    const offset=()=>rendered(text+'\ufffc').text.length-1;
    if (part) start=text.length;
    text+=part;
    pos=m.index+m[0].length;
    if (m[3]!=null) {
      const ref=m[3].trim(), label=/^"((?:\\.|[^"\\])*)"$/.exec(ref);
      if (label) text+=label[1].replace(/\\(["\\])/g,'$1');
      else if (ref) {
        const at=offset();
        for (const c of [...controls,...tracks]) if (c.at===at) c.beforeRef=true;
        (e.refs??=[]).push({ref,start:at,end:at});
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
      const track=voice(args.path||value,args.authorid,args.group);
      if (track) tracks.push({...track,at:offset()});
    } else if (op==='<') {
      printParams(e,args);
      if (args.speed && Number.isFinite(+args.speed)) {
        const begin=rendered(text.slice(0,start)+'\ufffc').text.length-1, end=offset();
        if (end>begin) effects.push({type:'speed',value:args.speed,start:begin,end});
      }
    }
  }
  e.text=text+raw.slice(pos).replace(/\\([\\\[\]{}":])/g,'$1');
  if (controls.length) e.controls=controls;
  if (effects.length) e.effects=effects;
  if (tracks.length) e.tracks=tracks;
}

function instruction(e,s) {
  const {op,args,value}=command(s);
  e.op=op;
  e.condition=args.if || (args.unless&&'!('+args.unless+')');
  switch (op) {
    case 'choice':
      inlined(e,value,false);
      Object.assign(e,{kind:'choice',handler:literal(args.handler),target:literal(args.goto||args.gosub),
        lock:args.lock,position:position(args.pos,'local'),setExpression:args.set});
      break;
    case 'print': case 'printdebate':
      printParams(e,args);
      inlined(e,value,false);
      Object.assign(e,{kind:e.speakerId||e.speaker||e.speakerRef||op==='printdebate'?'dialogue':'narration',
        block:e.waitInput!==false,speed:args.speed});
      break;
    case 'voice':
      e.track=voice(args.path||value,args.authorid,args.group);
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
    case 'goto': case 'gosub':
      e.target=literal(value);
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

module.exports={instruction,inlined,flag,literal,position,voice,delay};
