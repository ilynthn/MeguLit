// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

// Visual Novel Maker projects have an editor, a database and scene objects in
// one directory. Follow SUMMARIES and the declared object types. Never scan
// the editor scripts or execute an exported GS.dataCache assignment.
const {add,addGroup}=require('./semantic-rows.cjs');
const uidPattern=/^[a-z0-9_-]+$/i;
const keyOf=value=>typeof value==='string'&&uidPattern.test(value)?value:null;
function documentOf(file,uid) {
  try {
    let raw=file.read().toString('utf8').trim();
    if (/\.js$/i.test(file.name)) {
      const head=/^GS\.dataCache\[\s*(["'])([\w-]+)\1\s*\]\s*=\s*/.exec(raw);
      if (!head||head[2]!==uid) return;
      raw=raw.slice(head[0].length).replace(/;$/,'');
    }
    const doc=JSON.parse(raw);
    if (doc?.uid===uid && doc.items && typeof doc.items==='object') return doc.items;
  } catch {}
}

function projects(entries) {
  const byName=new Map(entries.map(e=>[e.name,e])),list=[];
  for (const file of entries) {
    const m=/^((?:.*\/)?data\/)SUMMARIES(\.json(?:\.js)?)$/i.exec(file.name);
    if (!m) continue;
    const summary=documentOf(file,'SUMMARIES');
    if (!summary) continue;
    const records=new Map(),scenes=[];
    for (const [uid,link] of Object.entries(summary)) {
      const type=link?.items?.type;
      if (!keyOf(uid)||!['vn.scene','data_record'].includes(type)) continue;
      const entry=byName.get(m[1]+uid+m[2]);
      if (!entry) continue;
      if (type==='vn.scene') scenes.push({uid,entry});
      else records.set(uid,entry);
    }
    if (scenes.length) list.push({file,scenes,records});
  }
  return list;
}

function sources(list) {
  return [...new Set(list.flatMap(({file,scenes,records})=>
    [file,...scenes.map(s=>s.entry),...records.values()].map(e=>e.from||e.name)))];
}

function localized(doc,link) {
  if (typeof link==='string') return link;
  const table=doc.localizableStrings, key=link?.lcId;
  const value=table&&key&&Object.hasOwn(table,key)?table[key]?.t:undefined;
  if (typeof value==='string') return value;
  return typeof link?.defaultText==='string'?link.defaultText:'';
}
function rgb(color) {
  if (!color) return;
  const parts=[color.red,color.green,color.blue];
  if (color.alpha!=null&&color.alpha!==255) parts.push(color.alpha);
  if (parts.every(v=>Number.isInteger(v)&&v>=0&&v<=255))
    return '#'+parts.map(v=>v.toString(16).padStart(2,'0')).join('');
}
function area(box) {
  const x=box?.x,y=box?.y,w=box?.size?.width,h=box?.size?.height;
  return [x,y,w,h].every(Number.isFinite)&&w>0&&h>0?{x,y,w,h}:{};
}
const styles=new Map([['B','bold'],['I','italic'],['U','underline'],['S','strikeThrough'],['C','smallCaps']]);
const parameters=['backlog','waitAtEnd','autoErase','color','useCharacterColor','size','font','outline','shadow',...styles.values()];
function update(settings,p) {
  for (const k of parameters) {
    // CommandFieldFlags.LOCKED keeps the previous value, even when the
    // serialized editor control still contains a color, size, or switch.
    if (Object.hasOwn(p,k)&&!(p.fieldFlags?.[k]&1)) settings[k]=p[k];
  }
}

const inlineCommands=new Map([['M','macro'],['S','speed'],['E','expression'],['A','animation'],['SP','sound']]);
function formatted(raw,settings={},character,partial) {
  const fields={},active=new Map();
  let text='',endWait=partial===0?settings.waitAtEnd:undefined;
  function span(type,value) {
    const old=active.get(type);
    if (old&&old.start<text.length) {
      if (type==='color') (fields.colors??=[]).push({start:old.start,end:text.length,color:old.value});
      else (fields.effects??=[]).push({...old,end:text.length});
    }
    if (value==null) active.delete(type);
    else active.set(type,{type,value,start:text.length});
  }
  function cue(type,value) {
    (fields.controls??=[]).push({at:text.length,type,...(value!==undefined&&{value})});
  }
  if (settings.backlog===1||settings.backlog===0) fields.backlog=!!settings.backlog;
  if (settings.autoErase===1||settings.autoErase===0) fields.pageControl=settings.autoErase?'replace':'append';
  if (Number.isFinite(settings.size)&&settings.size>0) fields.size=settings.size;
  const color=rgb(settings.useCharacterColor===1&&character?character.textColor:settings.color);
  if (color) span('color',color);
  if (settings.font&&typeof settings.font==='string') span('font',settings.font);
  for (const k of [...styles.values(),'outline','shadow']) if (settings[k]===1) span(k,'true');

  let last=0;
  for (const token of raw.matchAll(/\{([A-Z]+):([^{}\r\n]*)\}/g)) {
    text+=raw.slice(last,token.index);
    last=token.index+token[0].length;
    const [,op,v]=token,at=text.length,number=/^\d+$/.test(v);
    const rt=op==='RT'&&/^([^/]+)\/([^/]+)(?:\/\d+)?$/.exec(v);
    if (rt) {
      text+=rt[1];
      (fields.ruby??=[]).push([rt[1],rt[2]]);
      (fields.readings??=[]).push({start:at,end:text.length,reading:rt[2]});
    } else if ((/^[GPL][NTS]$/.test(op)&&number)||(/^[GPL]L$/.test(op)&&/^\d+,\d+$/.test(v))) {
      for (let i=(fields.controls?.length||0)-1;i>=0&&fields.controls[i].at===at;i--) fields.controls[i].beforeRef=true;
      const effects=Array.from(active.values(),({type,value})=>({type,value}));
      (fields.refs??=[]).push({ref:op+':'+v,start:at,end:at,...(effects.length&&{effects})});
    } else if (op==='C'&&number) {
      span('color',null);
      span('palette',v);
    } else if (op==='SZ'&&number) span('size',v);
    else if (op==='Y'&&styles.has(v)) span(styles.get(v),'true');
    else if (op==='Y'&&v==='N') { for (const k of styles.values()) span(k,null); }
    else if (op==='W'&&v==='A') cue('wait');
    else if (op==='W'&&number&&Number.isSafeInteger(Number(v))) (fields.controls??=[]).push({at,type:'pause',ms:Number(v)});
    else if (op==='WE'&&(v==='Y'||v==='N')) endWait=Number(v==='Y');
    else if (op==='DI'&&(v==='Y'||v==='N')) cue(v==='Y'?'instant':'normal');
    else if (['LK','SLK'].includes(op)) span('link',v==='E'?null:v);
    else if (inlineCommands.has(op)) cue(inlineCommands.get(op),v);
    else text+=token[0];
  }
  text+=raw.slice(last);
  if (endWait===1||endWait===0) cue(endWait?'wait':'noWait');
  for (const k of active.keys()) span(k,null);
  return {text,...fields};
}

// The editor can save all four destinations at once. Only the action selected
// by type executes. A switch write, a disabled button and a missing label are
// three different facts. None identifies a new scene.
function choice(p,labels,common) {
  const fields={},a=p.action;
  let target;
  if (a?.type===0&&labels.get(a.label)===1) target=a.label;
  if (a?.type===1) {
    target=keyOf(a.commonEventId);
    if (target) common.add(target);
  }
  if (a?.type===2&&Number.isInteger(a.switch?.scope)&&Number.isInteger(a.switch.index))
    fields.setExpression=JSON.stringify({switch:{scope:a.switch.scope,index:a.switch.index},value:true});
  if (a?.type===3) target=keyOf(a.scene?.uid);
  if (target) fields.target=target;
  if (p.enabled===0||p.enabled===1) fields.enabledWhen=!!p.enabled;
  else if (Number.isInteger(p.enabled?.scope)&&Number.isInteger(p.enabled.index))
    fields.enabledWhen={scope:p.enabled.scope,index:p.enabled.index};
  if (p.positionType===1) fields.window={type:'custom',...area(p.box)};
  return fields;
}

const barriers=new Set(['gs.Label','gs.JumpToLabel','gs.CallCommonEvent','gs.Script','gs.ConditionElse',
  'vn.CallScene','vn.ChangeScene','vn.ReturnToPreviousScene']);
function commandsOf(name,doc,commands,characterOf,common) {
  const model={name,records:[],choices:[]},labels=new Map();
  for (const c of commands) if (c?.id==='gs.Label'&&typeof c.params?.name==='string'&&c.params.name) {
    const k=c.params.name;
    labels.set(k,(labels.get(k)||0)+1);
  }
  const boxes=new Map(),settings=new Map(),last=new Map();
  let pending=[],after=-1,depth=0,window={type:'adv'},key='adv';
  function close(slot,type) {
    const row=last.get(slot);
    if (row) (row.controls??=[]).push({type,at:row.text.length});
    last.delete(slot);
  }
  function reset() {
    boxes.clear();
    settings.clear();
    last.clear();
    window={type:'adv'};
    key='adv';
  }
  for (const [pos,c] of commands.entries()) {
    const id=c?.id,p=c?.params;
    if (!p||typeof p!=='object') continue;
    const indent=Number.isInteger(c.indent)?c.indent:0;
    if (indent<depth||barriers.has(id)) reset();
    depth=indent;
    if (barriers.has(id)) {
      if (id==='gs.CallCommonEvent'&&keyOf(p.commonEventId)) common.add(p.commonEventId);
      if (id!=='gs.CallCommonEvent'&&id!=='gs.Script') {
        pending=[];
        after=-1;
      }
      continue;
    }
    const areaId=Number.isInteger(p.number)&&p.number>=0
      ? JSON.stringify([p.numberDomain??null,p.number]):null;
    if (id==='gs.CreateMessageArea'||id==='gs.SetMessageArea') {
      if (areaId) boxes.set(areaId,area(p.box));
    } else if (id==='gs.EraseMessageArea'&&areaId) {
      boxes.delete(areaId);
      settings.delete(areaId);
      close(areaId,'clear');
      if (key===areaId) { window={type:'adv'}; key='adv'; }
    } else if (id==='gs.SetTargetMessage') {
      if (p.type===0&&typeof p.id==='string'&&p.id) {
        window={type:'adv',id:p.id};
        key='layout:'+p.id;
      } else if (p.type===1&&areaId) {
        window={type:'custom',id:p.number};
        key=areaId;
      } else { reset(); continue; }
      if (p.clear===1) close(key,'clear');
    } else if (id==='gs.MessageSettings') {
      if (!settings.has(key)) settings.set(key,{});
      update(settings.get(key),p);
    } else if (id==='gs.ClearMessage') close(key,'clear');
    else if (id==='vn.ClosePageNVL') close('nvl','page');
    else if (id==='vn.Choice') {
      const fields=formatted(localized(doc,p.text));
      if (fields.text||fields.refs) pending.push({pos,fields:{...fields,...choice(p,labels,common),command:id,
        ...(depth>0&&{conditional:true})}});
    } else if (id==='vn.ShowChoices') {
      addGroup(model,after,pending.map(o=>add(model,o.pos,'choice','',o.fields)));
      pending=[];
      reset();
    } else if (id==='gs.ShowText') {
      const fields=formatted(localized(doc,p.text));
      if (fields.text||fields.refs) add(model,pos,'ui','',{command:id,...fields});
    } else if (id==='gs.ShowMessage'||id==='vn.ShowMessageNVL') {
      const nvl=id==='vn.ShowMessageNVL',speakerId=keyOf(p.characterId);
      const actor=speakerId&&characterOf(speakerId);
      const speaker=actor&&localized(actor,actor.data.name);
      const style=nvl?settings.get('layout:gameMessageNVL_message'):settings.get(key);
      const fields=formatted(localized(doc,p.message),style,actor?.data,p.partial);
      if (!fields.text&&!fields.refs) continue;
      const kind=speakerId?'dialogue':p.characterId===0?'narration':'unknown';
      if (kind==='unknown') fields.role='body';
      if (speakerId) fields.speakerId=speakerId;
      if (speaker) fields.speaker=speaker;
      if (typeof p.voice?.name==='string'&&p.voice.name) {
        fields.voice=p.voice.name;
        if (speakerId) fields.voiceOwner=speakerId;
      }
      fields.window=nvl?{type:'nvl'}:{...window,...boxes.get(key)};
      const row=add(model,pos,kind,'',{command:id,...fields,...(depth>0&&{conditional:true})});
      after=row.index;
      last.set(nvl?'nvl':key,row);
    }
  }
  return model;
}

function models(list) {
  const result=[];
  for (const {scenes,records} of list) {
    const cache=new Map(),common=new Set();
    function record(uid,category) {
      const entry=records.get(uid);
      if (!entry) return;
      if (!cache.has(uid)) cache.set(uid,documentOf(entry,uid));
      const d=cache.get(uid);
      if (d?.type==='data_record'&&d.category===category&&!d.isFolder&&d.data&&d.id===uid) return d;
    }
    function read(entry,doc,commands) {
      if (!Array.isArray(commands)) return;
      const scene=commandsOf(entry.name,doc,commands,uid=>record(uid,'characters'),common);
      if (scene.records.length) result.push(scene);
    }
    for (const {uid,entry} of scenes) {
      const doc=documentOf(entry,uid);
      if (doc?.type==='vn.scene') read(entry,doc,doc.commands);
    }
    // Follow each named event once, even in a recursive call graph.
    for (const uid of common) {
      const event=record(uid,'commonEvents');
      if (event) read(records.get(uid),event,event.data.commands);
    }
  }
  return result;
}

module.exports={projects,sources,models};
