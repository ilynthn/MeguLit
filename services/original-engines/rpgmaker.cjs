// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* E375 RPG Maker MV / MZ (NW.js). The game data is plain JSON in www/data (MV) or data (MZ):
     Map###.json      events[].pages[].list[]   event commands
     CommonEvents.json [].list[]
     Troops.json       [].pages[].list[]
   Message commands: 101 Show Text header (face, background, position; MZ: speaker name in parameters[4]) followed by
   one 401 per text row; 102 Show Choices (parameters[0] = the choices); 105 Scrolling Text header followed by 405 rows.
   Every line has a key (file, event, page, kind and its ordinal in that page), so a translated copy of the data folder
   pairs line by line even when the translators wrote more or fewer rows per message. A page whose message count differs
   in the translation keeps the Japanese text.
   Control codes (\C[n], \I[n], \V[n], \{ \} \. \| \! \> \< \^ \$ and plugin codes like \FS[n]) are dropped, \N[n] becomes
   the actor's name from Actors.json and \n (not \n[n]) is a line break. Encrypted data (rare) is not read.
   Hook side: MV/MZ draws through Chromium (NW.js); LunaHook has no reliable hook for its V8 strings, so the library marks
   it unverified (hook:null) and live text reaches MeguLit only if the hook layer gets some or through OCR. This adapter
   reads the script itself, so whatever text does arrive is matched to its Japanese line and the patch's Chinese. */
const fs=require('node:fs'),path=require('node:path');
const {stat}=require('./file-key.cjs');
const plugins=require('./rpgmaker-plugins.cjs');
const DATA_FILE=n=>/^(?:map\d+|commonevents|troops)\.json$/i.test(n);
// The data folder of a game folder: www/data (MV) or data (MZ), recognised by System.json and MapInfos.json.
function dataDir(dir){for(const rel of ['www/data','data','www/Data','Data']){const d=path.join(dir,rel);if(fs.existsSync(path.join(d,'System.json'))&&fs.existsSync(path.join(d,'MapInfos.json')))return d;}return '';}
const isDataDir=d=>fs.existsSync(path.join(d,'System.json'))&&fs.existsSync(path.join(d,'MapInfos.json'));
function readJson(buf){let t=Buffer.isBuffer(buf)?buf.toString('utf8'):String(buf);if(t.charCodeAt(0)===0xfeff)t=t.slice(1);return JSON.parse(t);}
function actorNames(d){try{return (readJson(fs.readFileSync(path.join(d,'Actors.json')))||[]).map(a=>a&&typeof a.name==='string'?a.name:'');}catch{return [];}}
/* Escape codes are case-insensitive in the engine (\n[3] is an actor name too). */
function clean(text,actors=[],fields,plugin){
 let t=String(text??'');
 t=t.replace(/\\\\/g,'\u0000');
 // The original index uses the database name. A running game may have
 // renamed the actor, so semantic records retain the same slot as the hook.
 if(!fields)t=t.replace(/\\N\[(\d+)\]/gi,(_,n)=>actors[+n]||'');
 t=t.replace(/\\n(?![\[<])/g,'\n');
 const marks=[];
 let removed=0;
 t=t.replace(/\\(?:[A-Za-z]+(?:\[[^\]]*\]|<[^>]*>)?|[{}.|!><^$])/g,(op,i)=>{
  const ruby=plugin?.ruby&&/^\\R\[([^,\]]+),([^\]]+)\]$/i.exec(op);
  const replacement=ruby?ruby[1]:'';
  if(fields)marks.push({op,offset:i-removed,ruby});
  removed+=op.length-replacement.length;
  return replacement;
 });
 const plain=t.replace(/\u0000/g,'\\').replace(/[ \t]+\n/g,'\n').trim();
 if(fields&&marks.length){
  const active=new Map();
  const left=t.length-t.trimStart().length;
  const gaps=[...t.matchAll(/[ \t]+(?=\n)/g)];
  let gap=0,skipped=0;
  for(const {op,offset,ruby} of marks){
   while(gap<gaps.length&&gaps[gap].index+gaps[gap][0].length<=offset){
    if(gaps[gap].index>=left)skipped+=gaps[gap][0].length;
    gap++;
   }
   const at=Math.max(0,Math.min(plain.length,offset-left-skipped));
   if(ruby){
    const [,base,reading]=ruby;
    if(plain.startsWith(base,at)){
     (fields.ruby??=[]).push([base,reading]);
     (fields.readings??=[]).push({start:at,end:at+base.length,reading});
    }
    continue;
   }
   if(/^\\[VNP]\[\d+\]$/i.test(op)){
    for(let i=(fields.controls?.length||0)-1;i>=0&&fields.controls[i].at===at;i--)fields.controls[i].beforeRef=true;
    const effects=Array.from(active.values(),({type,value})=>({type,value}));
    const ref=op.slice(1).toUpperCase();
    const initial=ref[0]==='N'&&actors[Number(ref.slice(2,-1))];
    (fields.refs??=[]).push({ref,start:at,end:at,...(initial&&{defaultValue:initial}),...(effects.length&&{effects})});
    continue;
   }
   const align=plugin?.alignment.get(op.toUpperCase());
   if(align){
    if(at===0)fields.align=align;
    else (fields.effects??=[]).push({type:'align',start:at,end:plain.indexOf('\n',at)<0?plain.length:plain.indexOf('\n',at),value:align});
    continue;
   }
   const vertical=plugin?.vertical.get(op.toUpperCase());
   if(vertical){
    if(at===0)fields.window={...fields.window,verticalAlign:vertical};
    else (fields.effects??=[]).push({type:'verticalAlign',start:at,end:plain.length,value:vertical});
    continue;
   }
   const shake=plugin?.popup&&fields.window?.type==='bubble'&&/^\\SH\[(\d+)\]$/i.exec(op);
   if(shake){
    (fields.controls??=[]).push({at,type:'windowShake',value:shake[1]});
    continue;
   }
   const font=/^\\(C|FS)\[(\d+)\]$/i.exec(op);
   if(font){
    // C is a Window.png palette index. Never guess an RGB value.
    const type=font[1].toUpperCase()==='C'?'palette':'size';
    if(active.has(type))active.get(type).end=at;
    const span={type,start:at,end:plain.length,value:font[2]};
    active.set(type,span);
    (fields.effects??=[]).push(span);
   }else{
    const type={'!':'wait','.':'shortPause','|':'longPause','^':'noWait','{':'larger','}':'smaller','>':'instant','<':'normal'}[op[1]];
    if(type)(fields.controls??=[]).push({at,type});
    else plugin?.format?.(op,at,active,fields,plain.length);
   }
  }
  if(fields.effects)fields.effects=fields.effects.filter(s=>s.end>s.start);
 }
 return plain;
}
// Both a native MZ name box and a message plugin may have a suffix
// around a player variable. Never show the suffix alone as the name.
function messageSpeaker(raw,actors,fields){
 if(typeof raw!=='string'||!raw)return '';
 if(!fields)return clean(raw,actors);
 const info={},text=clean(raw,actors,info);
 const actor=/^\\N\[(\d+)\]$/i.exec(raw);
 if(actor)fields.speakerId=actor[1];
 if(!info.refs?.length)return text;
 if(info.refs.length===1){
  const slot=info.refs[0];
  fields.speakerRef=slot.ref;
  if(!text&&slot.defaultValue)fields.speakerDefault=slot.defaultValue;
 }
 if(text||info.refs.length>1)fields.speakerTemplate={text,refs:info.refs};
 fields.kind='dialogue';
 return '';
}
// Each Show Choices owns 402 arms at the same indent up to its 404.
// A branch addresses a command in this page, not a matching label.
function branches(list,combine){
 const open=new Map(),targets=new Map(),menus=new Map();
 list.forEach((cmd,i)=>{
  if(!cmd)return;
  const depth=cmd.indent??0;
  if(cmd.code===102){
   const arms=new Map();
   const group=menus.get(i)||[i];
   if(!menus.has(i))menus.set(i,group);
   targets.set(i,arms);open.set(depth,{arms,group});
  }else if(cmd.code===402)open.get(depth)?.arms.set(cmd.parameters?.[0],cmd.sourceIndex??i);
  else if(cmd.code===404){
   const next=list[i+1],block=open.get(depth);
   if(combine&&block&&next?.code===102&&(next.indent??0)===depth){
    block.group.push(i+1);menus.set(i+1,block.group);
   }
   open.delete(depth);
  }
 });
 return {targets,menus};
}
// Every message of one command list: [{kind, text, speaker}] in order. 401/405 rows after their header form one message.
function messages(list,actors,scene,active,slot,retainOriginal){const out=[];if(!Array.isArray(list))return out;
 function emit(kind,raw,fields,speaker){
  const text=clean(raw,actors,fields,kind==='c'?undefined:plugin);
  if(text||kind==='c'){
   if(retainOriginal&&/\\N\[\d+\]/i.test(raw))retainOriginal(out.length,clean(raw));
   out.push(kind==='m'?{kind,text,speaker}:{kind,text});
  }
  return text;
 }
 const plugin=scene&&active?.size?plugins.page(active):null;
 const {targets,menus}=scene?branches(list,plugin?.menuLabel):{};
 for(let i=0;i<list.length;i++){const c=list[i];if(!c||typeof c!=='object')continue;const p=Array.isArray(c.parameters)?c.parameters:[];
  const pos=c.sourceIndex??i;
  plugin?.command(c.code,p);
  if(c.code===101||c.code===401&&(i===0||![101,401].includes(list[i-1]?.code))){
   const fields=scene?{}:undefined;
   let speaker=c.code===101?messageSpeaker(p[4],actors,fields):'';const rows=[];let j=i+1;if(c.code===401)j=i;
   while(j<list.length&&list[j]?.code===401){rows.push(String(list[j].parameters?.[0]??''));slot?.(list[j].parameters,0);j++;}
   if(scene&&c.code===101){
    fields.page=true;
    if([0,1,2].includes(p[3]))fields.window={position:['top','middle','bottom'][p[3]]};
    if(typeof p[0]==='string'&&p[0]&&Number.isInteger(p[1])&&p[1]>=0)fields.face={file:p[0],index:p[1]};
    plugin?.decorate(fields);
   }
   let raw=rows.join('\n');
   if(plugin?.nameBox&&c.code===101){
    const box=plugin.nameBox(raw,fields);
    raw=box.text;
    if(box.name&&!p[4])speaker=messageSpeaker(box.name,actors,fields);
   }
   i=j-1;const text=emit('m',raw,fields,speaker);
   if(!text&&fields?.refs)fields.kind='template';
   scene?.message(pos,text,speaker,null,fields);continue;}
  if(c.code===105){
   const rows=[];
   while(list[i+1]?.code===405){rows.push(String(list[++i].parameters?.[0]??''));slot?.(list[i].parameters,0);}
   const window={type:'scroll'};
   if(Number.isInteger(p[0]))window.speed=p[0];
   if(typeof p[1]==='boolean')window.noFast=p[1];
   const fields=scene?{window}:undefined;
   const text=emit('s',rows.join('\n'),fields);
   if(!text&&fields?.refs)fields.kind='template';
   scene?.message(pos,text,'',null,fields);continue;
  }
  if(c.code===102&&Array.isArray(p[0])){
   for(const [index,choice] of p[0].entries()){emit('c',choice);slot?.(p[0],index);}
   if(!scene)continue;
   const group=menus.get(i);
   if(group[0]!==i)continue;
   const options=[];
   for(const [part,index] of group.entries()){
    const choices=list[index].parameters?.[0];
    if(!Array.isArray(choices))continue;
    for(const [k,choice] of choices.entries()){
     const {text:label,...fields}=plugin?.menuLabel?plugin.menuLabel(String(choice)):{text:choice};
     if(plugin?.menuLabel)fields.selection=part*10+k;
     const text=clean(plugin?plugin.choice(label,fields):label,actors,fields,plugin);
     // Keep the indexed actor label as a reference. A bare variable with
     // no known label remains a branch so it cannot hide a sibling on load.
     const hasLabel=text||fields.refs?.every(slot=>slot.defaultValue);
     if(hasLabel||plugin?.menuLabel||fields.role==='branch'){
      options.push({text,...fields,...(!hasLabel&&{role:'branch'}),target:targets.get(index)?.get(k)});
     }
    }
   }
   scene.select(pos,options);
  }
 }
 return out;}
// The command lists of one data file with their place: [{group, list}].
function lists(name,doc){const out=[],n=name.toLowerCase();
 if(/^map\d+\.json$/.test(n)){for(const e of doc?.events||[])if(e)(e.pages||[]).forEach((pg,p)=>out.push({group:'e'+e.id+'.p'+p,list:pg?.list}));}
 else if(n==='commonevents.json'){for(const e of doc||[])if(e)out.push({group:'c'+e.id,list:e.list});}
 else if(n==='troops.json'){for(const t of doc||[])if(t)(t.pages||[]).forEach((pg,p)=>out.push({group:'t'+t.id+'.p'+p,list:pg?.list}));}
 return out;}
/* parse(buf): buf is either one data file wrapped by scenes() ({rpgmaker:1,name,actors,data}) or a bare data file
   (named by its own shape). lines: message texts; keys: group:kind#ordinal; groups: message count per group. */
function parse(buf,{models,active}={}){
 let doc=readJson(buf),name='',actors=[];
 if(doc&&doc.rpgmaker===1){name=doc.name;actors=doc.actors||[];doc=doc.data;}
 else name=Array.isArray(doc)?(doc.some(e=>e&&Array.isArray(e.pages))?'Troops.json':'CommonEvents.json'):'Map000.json';
 const lines=[],keys=[],speakers=[],anchors=[],groups={};
 // Sparse, serializable overrides for actor slots. The display index keeps
 // its expanded names, even when the scene crosses a worker boundary.
 let unexpanded;
 function retainOriginal(i,text){
  (unexpanded??={})[lines.length+i]=text;
 }
 for(const {group,list} of lists(name,doc)){
  const scene=models&&require('./scenario-events.cjs').scenario(name+'/'+group,'index',{decoded:true});
  const seen={};const msgs=messages(list,actors,scene,active,null,actors.length&&!scene?retainOriginal:null);
  const model=scene?.result().model;
  if(model&&(msgs.length||model.records.length))models.push(model);
  if(!msgs.length)continue;anchors.push(group);groups[group]=msgs.length;
  for(const m of msgs){seen[m.kind]=(seen[m.kind]||0)+1;lines.push(m.text);keys.push(group+':'+m.kind+'#'+seen[m.kind]);speakers.push(m.speaker||'');}}
 return {lines,anchors,keys,speakers,groups,...(unexpanded&&{unexpanded})};}
const wrap=(name,file,actors)=>()=>Buffer.from(JSON.stringify({rpgmaker:1,name,actors,data:readJson(fs.readFileSync(file))}));
function sceneFiles(d){try{return fs.readdirSync(d).filter(DATA_FILE).sort();}catch{return [];}}
const memo=new Map();
function parsedFile(file){const k=file+'|'+stat(file);if(memo.has(k))return memo.get(k);let v=null;
 try{const d=path.dirname(file);v=parse(Buffer.from(JSON.stringify({rpgmaker:1,name:path.basename(file),actors:actorNames(d),data:readJson(fs.readFileSync(file))})));}catch{}
 memo.set(k,v);if(memo.size>2000)memo.delete(memo.keys().next().value);return v;}
/* The translated copy of one running file: the same file name in any data folder the patch offers. A copy whose lines
   are all the same as the running ones is the running game (or an untranslated copy) and is passed over; among the
   rest the one that changes the most lines wins. */
function pairScene(scene,dirs){let best=null,bestChanged=0;
 for(const d of dirs){const file=path.join(d,scene.name);if(!fs.existsSync(file))continue;const p=parsedFile(file);if(!p)continue;
  const byKey=new Map(p.keys.map((k,i)=>[k,i])),unexpanded={...scene.unexpanded};
  let changed=0;
  const lines=scene.lines.map((t,i)=>{
   const k=scene.keys?.[i],g=k&&k.slice(0,k.indexOf(':')),j=byKey.get(k);
   if(!k||p.groups[g]!==scene.groups?.[g]||j===undefined)return t;
   if(p.unexpanded?.[j]!==undefined)unexpanded[i]=p.unexpanded[j];
   else delete unexpanded[i];
   if(p.lines[j]!==t)changed++;
   return p.lines[j];
  });
  if(changed>bestChanged){best={lines,unexpanded};bestChanged=changed;}}
 return best;}
// Every folder the patch offers that holds data files (a patch that only replaces the maps has no System.json).
function patchDirs(found){const out=new Set();
 for(const d of found.dirs){let names=[];try{names=fs.readdirSync(d);}catch{}if(names.some(DATA_FILE))out.add(d);}
 return [...out];}
// Only the display text slots visited by the normal event reader can differ.
// Preserve control sequences, choice order, branch indices and all game logic.
function eventShape(name,doc){
 function mask(values,index){
  const text=values[index];
  if(typeof text!=='string'||/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(text))throw Error('RPG_TEXT_INVALID');
  values[index]=[!!text.trim(),text.match(/\\(?:\w+(?:\[[^\]]*\]|<[^>]*>)?|.)|<[^>]*>/gu)||[]];
 }
 for(const {list} of lists(name,doc)){
  if(!Array.isArray(list))throw Error('RPG_EVENT_INVALID');
  const choices=new Map();
  // The editor repeats each choice label on its corresponding branch. Only
  // mask a repeat that agrees with its own menu and branch definition.
  for(const cmd of list){
   const p=cmd.parameters;
   if(cmd.code===102)choices.set(cmd.indent,p[0]);
   if(cmd.code===404)choices.delete(cmd.indent);
   if(cmd.code===402&&p.length>1){
    if(!Number.isSafeInteger(p[0])||choices.get(cmd.indent)?.[p[0]]!==p[1])throw Error('RPG_BRANCH_INVALID');
    mask(p,1);
   }
  }
  messages(list,[],null,null,mask);
 }
 return JSON.stringify(doc);
}
function editions(dir,base){
 const found=new Set(),{protectedPath}=require('../../core/save-path.cjs');
 function visit(folder,depth){
  for(const item of fs.readdirSync(folder,{withFileTypes:true})){
   if(!item.isDirectory()||item.isSymbolicLink()||item.name.startsWith('.')||protectedPath(item.name))continue;
   const child=path.join(folder,item.name);
   if(depth===0&&/^(?:languages?|locali[sz]ation|translations?|patches|data|www)$/i.test(item.name))visit(child,depth+1);
   const d=isDataDir(child)?child:dataDir(child);
   if(d&&d!==base)found.add(d);
   if(found.size>16)throw Error('RPG_EDITION_LIMIT');
  }
 }
 visit(dir,0);return found;
}
function launchPlan(dir,{originals,active}){
 const base=dataDir(dir);if(!base)return null;
 const tx=require('../../core/launch-script-transaction.cjs'),{evidence}=require('./rpgmaker-language.cjs');
 const rel=file=>path.relative(dir,file).split(path.sep).join('/');
 const names=sceneFiles(base);
 if(!names.length||names.length>2048)return null;
 const sources=new Map(),ambiguous=new Set();
 let budget=256<<20;
 function load(d,name){
  const file=path.join(d,name),bytes=originals.get(file)||tx.readLocal(dir,rel(file),Math.min(32<<20,budget));
  if((budget-=bytes.length)<0)throw Error('RPG_EDITION_LIMIT');
  return bytes;
 }
 function readEdition(d,read=load,listed=sceneFiles(d)){
  if(JSON.stringify(listed)!==JSON.stringify(names))return null;
  const scenes=[],shapes=[],files=new Map();
  for(const name of ['System.json','MapInfos.json']){
   const bytes=read(d,name);if(!readJson(bytes))return null;
   shapes.push([name,tx.sha(bytes)]);
  }
  for(const name of names){
   const bytes=read(d,name),scene=parse(bytes);
   scenes.push({name,...scene});files.set(name,tx.sha(bytes));
   shapes.push([name,tx.sha(eventShape(name,readJson(bytes))),scene.keys]);
  }
  return {...evidence({dir:d,scenes}),files,d,edition:'rpgmaker:'+tx.sha(JSON.stringify(shapes)),
   anchors:shapes.slice(0,2).map(([name,sha256])=>({file:rel(path.join(d,name)),sha256}))};
 }
 const first=readEdition(base);if(!first)return null;
 const {edition}=first,script=new Set(first.languages);
 // A short sample can identify the current language without establishing
 // a whole track. Only offer a switch between independently proven tracks.
 const confirmed=pack=>pack.languages.includes(pack.language);
 if(first.language)sources.set(first.language,first);
 for(const other of editions(dir,base)){
  let pack;try{pack=readEdition(other);}catch{continue;}
  if(!pack||pack.edition!==edition)continue;
  for(const code of pack.languages)script.add(code);
  if(!confirmed(pack))continue;
  const prev=sources.get(pack.language);
  if(prev&&names.some(name=>pack.files.get(name)!==prev.files.get(name)))ambiguous.add(pack.language);
  else sources.set(pack.language,pack);
 }
 for(const code of ambiguous)sources.delete(code);
 const languages=confirmed(first)&&sources.has(first.language)&&sources.size>1?[...sources.keys()].sort():[];
 function build(language){
  if(!languages.includes(language))throw Error('LAUNCH_LANGUAGE_UNAVAILABLE');
  const selected=sources.get(language),writes=[];
  for(const name of names){
   const originalSha256=first.files.get(name);
   if(selected.files.get(name)===originalSha256)continue;
   const next=tx.readLocal(dir,rel(path.join(selected.d,name)),32<<20);
   if(tx.sha(next)!==selected.files.get(name))throw Error('LAUNCH_SCRIPT_CONFLICT');
   writes.push({file:rel(path.join(base,name)),originalSha256,next});
  }
  return writes;
 }
 // A learning launch reads the original edition and its proven counterparts
 // without running the write plan. Recheck the file bytes before projecting.
 function modelReader(){
  const actors=actorNames(base),pluginsInUse=plugins.enabled(base);
  return function models(pack,read=(d,name)=>tx.readLocal(dir,rel(path.join(d,name)),32<<20)){
   const models=[];
   for(const name of names){
    const bytes=read(pack.d,name);
    if(tx.sha(bytes)!==pack.files.get(name))throw Error('LAUNCH_SCRIPT_CONFLICT');
    parse(Buffer.from(JSON.stringify({rpgmaker:1,name,actors,data:readJson(bytes)})),{models,active:pluginsInUse});
   }
   return models;
  };
 }
 function studyModels(){
  const models=modelReader();
  const scenes=models(first);
  const rows=scriptRows(scenes);
  if(!rows||!first.language)return scenes;
  for(const row of rows.values())row.lang=first.language;
  for(const [lang,pack] of sources){
   if(pack===first)continue;
   const translated=scriptRows(models(pack));
   if(!translated||translated.size!==rows.size||[...rows.keys()].some(id=>!translated.has(id)))continue;
   for(const [id,row] of rows){
    const other=translated.get(id);
    if(!other.text||other.text===row.text||row.refs?.length||other.refs?.length)continue;
    (row.langs??={})[lang]=other.text;
   }
  }
  // The hook locates a screen through group.options, independently of the
  // dialogue cursor. Keep its button labels and the event records in sync.
  for(const scene of scenes){
   const groups=new Map();
   for(const row of scene.records)if(row.kind==='choice'){
    if(!groups.has(row.choiceGroup))groups.set(row.choiceGroup,[]);
    groups.get(row.choiceGroup).push(row);
   }
   for(const group of scene.choices||[])for(const option of group.options){
    const hits=groups.get(group.id)?.filter(r=>r.text===option.text&&r.target===option.target);
    if(hits?.length===1&&hits[0].langs)option.langs=hits[0].langs;
   }
  }
  return scenes;
 }
 function studySource(){
  if(!first.language)return null;
  const models=modelReader(),rows=scriptRows(models(first));
  if(!rows?.size||rows.size>500000)return null;
  const lines=[];
  for(const row of rows.values()){
   if(!row.text||row.refs?.length)return null;
   const branch=JSON.stringify([row.kind,row.choiceGroup,row.targetKind,row.target]);
   const sourceHash=tx.sha(row.text);
   lines.push({branch,id:row.id,role:row.kind==='choice'?'c':'b',source:row.text,language:first.language,
    sourceHash,cellHash:sourceHash,speakerHash:row.speaker?tx.sha(row.speaker):''});
  }
  function extract(members,language){
   const files=[...members.keys()].filter(DATA_FILE).sort();
   const read=(_,name)=>members.get(name);
   const other=readEdition(base,read,files);
   if(!other||other.edition!==edition||!confirmed(other)||other.language===first.language||
      other.language!==language&&!(language==='zh-Hans'&&other.language==='zh'))throw Error('LAUNCH_SCRIPT_CONFLICT');
   const projected=scriptRows(models(other,read));
   if(!projected||projected.size!==rows.size)throw Error('LAUNCH_SCRIPT_CONFLICT');
   const result=[];
   for(const [key,row] of rows){
    const target=projected.get(key);
    if(!target?.text||target.refs?.length||target.speaker!==row.speaker)throw Error('LAUNCH_SCRIPT_CONFLICT');
    const {id,branch}=lines[result.length];
    result.push({id,branch,text:target.text});
   }
   return result;
  }
  return {edition,lines,extract};
 }
 return {edition,languages,scriptLanguages:[...script].sort(),current:active?.language||first.language,build,anchors:first.anchors,studyModels,studySource};
}
function scriptRows(scenes){
 const {isBody}=require('../../core/script-line-sync.cjs'),rows=new Map();
 for(const scene of scenes)for(const row of scene.records){
  if(!isBody(row)&&row.kind!=='choice')continue;
  const key=JSON.stringify([row.id,row.kind,row.choiceGroup,row.targetKind,row.target]);
  if(!row.id||rows.has(key))return null;
  rows.set(key,row);
 }
 return rows;
}
const rpgmaker={
 id:'rpgmaker',hint:'www\\data（或 data）文件夹',
 scenes(dir){const d=dataDir(dir);if(!d)return [];const actors=actorNames(d);return sceneFiles(d).map(f=>({name:f,read:wrap(f,path.join(d,f),actors)}));},
 archives:()=>[],
 sources:dir=>{const d=dataDir(dir);return d?[...sceneFiles(d),'Actors.json'].map(f=>path.join(d,f)):[];},
 parse,test:DATA_FILE,
 patchLines(base,found){const dirs=patchDirs(found);let any=false;
  const list=base.map(scene=>{const pair=pairScene(scene,dirs);if(!pair)return scene;any=true;
   return {...scene,patched:true,...pair};});
  return any?list:null;},
 dataDir,clean,messages,launchPlan,
};
function eventModels(files,active){
 const models=[];
 for(const file of files){
  try{parse(file.read(),{models,active});}catch{/* A damaged map cannot invalidate other maps. */}
 }
 return models;
}
module.exports=Object.assign(rpgmaker,{eventModels,semanticVersion:'rpg-plugins-4',
 semanticSources:dir=>[...rpgmaker.sources(dir),plugins.config(dataDir(dir))].filter(Boolean),
 semanticScenes(dir,root,options){
  if(options?.studyEdition){
   const plan=launchPlan(dir,{originals:new Map()});
   if(plan?.edition===options.studyEdition)return plan.studyModels();
  }
  return eventModels(rpgmaker.scenes(dir),plugins.enabled(dataDir(dir)));
 }});
