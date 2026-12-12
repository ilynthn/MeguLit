// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const ser=require('./unity-serialized.cjs');
const {add,addGroup,rendered,unityRuby}=require('./semantic-rows.cjs');
const {richTextColors}=require('../../core/rich-text.cjs');

// Pixel Crushers Dialogue System 2.x. A Database often loses its Editor
// class name in builds. Require the node and link schema even with a name.
function accept(obj){
 if(obj.type!==114||!obj.tree?.some(n=>n.level===1&&n.name==='conversations'))return false;
 const names=new Set(obj.tree.map(n=>n.name));
 return ['actors','emphasisSettings','dialogueEntries','conversationID','isRoot','isGroup','fields',
  'conditionsString','outgoingLinks','originConversationID','originDialogueID','destinationConversationID',
  'destinationDialogueID'].every(key=>names.has(key));
}
function fields(entry){
 const map=new Map();
 if(Array.isArray(entry?.fields))for(const f of entry.fields){
  if(typeof f?.title==='string'&&typeof f.value==='string')map.set(f.title,map.has(f.title)?'':f.value.trim());
 }
 // Internal actor names, IDs and arbitrary custom fields are not localized.
 return key=>(key==='Dialogue Text'?map.get('ja'):
  /^(?:Display Name|Menu Text|Sequence)$/.test(key)&&map.get(key+' ja'))||map.get(key)||'';
}

function emphasize(setting,close){
 const tags=[];
 const c=setting?.color;
 if(c&&[c.r,c.g,c.b].every(v=>v>=0&&v<=1&&Number.isFinite(v))){
  const hex=[c.r,c.g,c.b].map(v=>Math.round(255*v).toString(16).padStart(2,'0')).join('');
  tags.push('color=#'+hex);
 }
 if(setting?.bold)tags.push('b');
 if(setting?.italic)tags.push('i');
 if(setting?.underline)tags.push('u');
 return close?tags.reverse().map(t=>'</'+t.split('=')[0]+'>').join(''):tags.map(t=>'<'+t+'>').join('');
}

// VnStoryManager's documented TMP extensions. The shared tokenizer supplies
// visible offsets, including line breaks. Alpha stays active until replaced.
function aleStyles(source,row){
 if(!/<\/?(?:alpha|rotate|s|sub|sup|mark|sprite)\b/i.test(source))return;
 const open=new Map();
 function end(type,at){
  const span=open.get(type)?.pop();
  if(span&&span.start<at)(row.effects??=[]).push({...span,end:at});
 }
 richTextColors(source.replace(/\\n/g,'\n').trim().replace(unityRuby,'$3'),(tag,at)=>{
  const sprite=/^<sprite(?:=(\d+)|\s+name="([^"]+)")\s*>$/i.exec(tag);
  if(sprite){
   (row.controls??=[]).push({at,type:'sprite',...(sprite[1]?{index:+sprite[1]}:{name:sprite[2]})});
   return;
  }
  const m=/^<(\/?)(alpha|rotate|mark|s|sub|sup)(?:=["']?([^"'>]+)["']?)?\s*>$/i.exec(tag);
  if(!m)return;
  const type=m[2].toLowerCase();
  if(m[1]||type==='alpha')end(type,at);
  if(m[1])return;
  if(!open.has(type))open.set(type,[]);
  open.get(type).push({type,start:at,value:m[3]||'true'});
 });
 for(const [type,spans] of open)while(spans.length)end(type,row.text.length);
}
function markup(source,settings,ale,option=false){
 const tags=[],meta={};
 // The Conversations panel's [position] is a response button index.
 // The subtitle [panel] is unrelated to a node's editor canvasRect.
 const marked=source.replaceAll('\0','').replace(/\[(\/?)em(\d+)\]/gi,(_,close,id)=>emphasize(settings?.[+id-1],close))
  .replace(/\[(?:var=\??[^\]\r\n]+|autocase=[^\]\r\n]+|lua\([^\r\n]*?\))\]|\[(?:f|auto|a|nosubtitle|pic[ac]?=\d+|position=\d+|panel=\d+)\]|\\[.,^]/gi,token=>{
   if(token.startsWith('\\')){
    if(!ale)return token;
    tags.push(token==='\\^'?{type:'instant'}:{type:'pause',value:token==='\\.'?'1s':'0.3s'});
    return '\0';
   }
   const tag=token.slice(1,-1);
   if(/^(?:var=|autocase=|lua\()/i.test(tag)){
    tags.push({ref:tag});
    return '\0';
   }
   const [key,value]=tag.toLowerCase().split('=');
   if(!option&&key==='panel')meta.window={id:value};
   if(!option&&key==='pic')meta.face=+value;
   if(option&&key==='position')meta.selection=+value;
   return '';
  });
 const plain=marked.replaceAll('\0',''),row={...rendered(plain),...meta};
 if(ale)aleStyles(plain,row);
 if(option&&/\[a\]/i.test(source)&&row.text)(row.effects??=[]).push({type:'italic',value:'true',start:0,end:row.text.length});
 if(!tags.length)return row;
 const visible=rendered(marked).text,clean=visible.replaceAll('\0','');
 let at=clean.trimStart().length-clean.length;
 for(const [i,part] of visible.split('\0').entries()){
  at+=part.length;
  const tag=tags[i];
  if(!tag)break;
  const pos=Math.min(row.text.length,Math.max(0,at));
  if(tag.ref){
   for(let j=(row.controls?.length||0)-1;j>=0&&row.controls[j].at===pos;j--)row.controls[j].beforeRef=true;
   (row.refs??=[]).push({...tag,start:pos,end:pos});
  }else (row.controls??=[]).push({...tag,at:pos});
 }
 return row;
}

function cast(actors,settings){
 const people=new Map();
 for(const actor of actors){
  const id=actor?.id;
  if(!Number.isInteger(id)||id<=0)continue;
  if(people.has(id)){people.set(id,null);continue;}
  const get=fields(actor),name=get('Name'),ui=markup(get('Display Name')||name,settings,false);
  const speaker={speakerId:name||String(id)};
  if(ui.refs?.length){
   if(!ui.text&&ui.refs.length===1)speaker.speakerRef=ui.refs[0].ref;
   else speaker.speakerTemplate={text:ui.text,refs:ui.refs};
  }else if(ui.text)speaker.speaker=ui.text;
  people.set(id,{ui,speaker,player:/^true$/i.test(get('IsPlayer'))});
 }
 return people;
}

// Only a top-level semicolon begins another sequencer command. A Lua
// expression or a quoted argument can itself contain apparent commands.
function* sequenceParts(sequence){
 let start=0,depth=0,quote='';
 for(let i=0;i<sequence.length;i++){
  const c=sequence[i];
  if(quote){
   if(c==='\\')i++;
   else if(c===quote)quote='';
  }else if(c==='"'||c==="'")quote=c;
  else if(c==='(')depth++;
  else if(c===')'){if(!depth)return;depth--;}
  else if(!depth&&c===';'){yield sequence.slice(start,i);start=i+1;}
 }
 if(!quote&&!depth)yield sequence.slice(start);
}

// Sequence Voice() plays an audio clip with an animation. Its fourth
// parameter names an animation subject and does not prove voice ownership.
// Audio() and AudioWait() can play arbitrary sounds.
function speech(get,ale){
 const fields={},tracks=[];
 const sequence=get('Sequence');
 let unresolved=false;
 for(const part of sequenceParts(sequence)){
  if(!/^\s*Voice\s*\(/i.test(part))continue;
  const m=/^\s*Voice\s*\(([^()'"{}\[\]]+)\)\s*$/i.exec(part);
  const args=m?.[1].split(',').map(s=>s.trim());
  if(!args?.[0]||!args[1]||args.length>6||/^entrytag$/i.test(args[0])){unresolved=true;continue;}
  tracks.push({voice:args[0],...(args[3]&&{subject:args[3]})});
 }
 // Ale VN Framework 1.8.2 VnStoryManager allows three simultaneous
 // voice channels. Their keys never identify an actor or a primary track.
 if(ale)for(let channel=1;channel<=3;channel++){
  const raw=get('AudioVoice'+channel);
  if(!raw)continue;
  const [voice,...params]=raw.split('|').map(s=>s.trim());
  if(!voice||/[\[\]{}]/.test(voice)||params.length>3){unresolved=true;continue;}
  const track={voice,channel};
  for(const [i,value] of params.entries()){
   if(value&&Number.isFinite(+value))track[['volume','pitch','delay'][i]]=+value;
  }
  tracks.push(track);
 }
 if(tracks.length)fields.voiceTracks=tracks;
 if(!unresolved&&tracks.length===1)fields.voice=tracks[0].voice;
 return fields;
}

const label=(cid,id)=>cid+':'+id;
const condition=node=>node.condition?{conditional:true,condition:node.condition}:{};
function emit(scene,node,settings,ale,after){
 const {entry,key,body,get,actor}=node,event={command:'DialogueEntry',...condition(node)};
 const row=markup(body,settings,ale);
 if(entry.isGroup||!row.text&&!row.refs||/\[nosubtitle\]/i.test(body)){
  add(scene,key,'system','',{...event,...(!entry.isGroup&&speech(get,ale))});
  return after;
 }
 const speed=get('DialogueTypewriterSpeed');
 if(ale&&speed&&Number.isFinite(+speed)&&row.text){
  (row.effects??=[]).push({type:'speed',value:speed,unit:'multiplier',start:0,end:row.text.length});
 }
 const speaker=actor?.speaker;
 if(speaker?.speaker)add(scene,key+'#name','speaker-name','',{...actor.ui,...speaker});
 const known=speaker?.speaker||speaker?.speakerRef||speaker?.speakerTemplate;
 const line=add(scene,key,!row.text?'template':known?'dialogue':'unknown','',{...row,...event,...speaker,...speech(get,ale),
  ...(!known&&row.text&&{role:'body'})});
 return line.text?line.index:after;
}
function story(db,name){
 if(!Array.isArray(db?.actors)||!Array.isArray(db.conversations))return [];
 if(db.m_EditorClassIdentifier&&!/(?:^|::)PixelCrushers\.DialogueSystem\.(?:Wrappers\.)?DialogueDatabase$/.test(db.m_EditorClassIdentifier))return [];
 const settings=db.emphasisSettings,people=cast(db.actors,settings),all=new Map(),roots=new Map();
 let hasSpeed=false,hasVoice=false;
 for(const conversation of db.conversations){
  const cid=conversation?.id;
  if(!Number.isInteger(cid)||!Array.isArray(conversation.dialogueEntries))continue;
  if(roots.has(cid)){roots.set(cid,null);continue;}
  const starts=[];
  for(const entry of conversation.dialogueEntries){
   if(entry?.conversationID!==cid||!Number.isInteger(entry.id)||!Array.isArray(entry.outgoingLinks)||!Array.isArray(entry.fields))continue;
   const key=label(cid,entry.id);
   if(entry.isRoot)starts.push(key);
   if(all.has(key)){all.set(key,null);continue;}
   const get=fields(entry),body=get('Dialogue Text'),menu=get('Menu Text');
   hasSpeed||=entry.fields.some(f=>f?.title==='DialogueTypewriterSpeed');
   hasVoice||=entry.fields.some(f=>/^AudioVoice[123]$/.test(f?.title));
   const actor=get('Actor');
   all.set(key,{key,entry,get,actor:/^\d+$/.test(actor)&&people.get(+actor),body:body||menu,menu:menu||body,
    condition:entry.conditionsString?.trim()});
  }
  roots.set(cid,starts.length===1?starts[0]:null);
 }
 const ale=hasSpeed&&hasVoice,scenes=new Map(),seen=new Set(),stack=[];
 for(const [cid,root] of roots){
  if(!all.get(root))continue;
  scenes.set(cid,{name:name+'#'+cid,records:[],choices:[]});
  stack.push({node:all.get(root),after:-1});
 }
 stack.reverse();
 while(stack.length){
   let {node,after}=stack.pop();
   if(!node||seen.has(node.key))continue;
   seen.add(node.key);
   const {entry,key}=node,cid=entry.conversationID,scene=scenes.get(cid);
   after=emit(scene,node,settings,ale,after);
   const links=entry.outgoingLinks,next=[],targets=new Set();
   for(const link of links){
    if(link?.originConversationID!==cid||link.originDialogueID!==entry.id||!scenes.has(link.destinationConversationID)||
       !Number.isInteger(link.destinationDialogueID))continue;
    const dest=all.get(label(link.destinationConversationID,link.destinationDialogueID));
    if(!dest||targets.has(dest.key))continue;
    targets.add(dest.key);next.push(dest);
   }
   // Menus contain player responses at a common priority. NPC links,
   // conditional routing and priority fallbacks are not player choices.
   const menu=next.length&&next.length===links.length&&links.every(l=>l.priority===links[0].priority)&&
    next.every(n=>n.actor?.player&&!n.entry.isRoot&&!n.entry.isGroup&&n.menu&&!/\[auto\]/i.test(n.menu+n.body))&&
    (next.length>1||/\[f\]/i.test(next[0].menu+next[0].body));
   const options=[];
   for(const dest of next){
    const target={target:dest.key,targetKind:'label',...condition(dest)};
    if(menu){
     const fields=markup(dest.menu,settings,ale,true);
     if(fields.text||fields.refs)options.push(add(scene,key+'>'+dest.key,'choice','',{...fields,...target,command:'Menu Text'}));
    }else if(links.length>1||dest.condition||dest.entry.conversationID!==cid||seen.has(dest.key)){
     add(scene,key+'>'+dest.key,'system','',{command:'Link',...target});
    }
   }
   addGroup(scene,after,options);
   // A link may enter another conversation in the middle. Its prior line
   // index belongs to the old scene, not the destination's record array.
   for(let i=next.length-1;i>=0;i--)stack.push({node:next[i],after:next[i].entry.conversationID===cid?after:-1});
 }
 return [...scenes.values()].filter(s=>s.records.some(r=>r.kind==='choice'||r.kind==='dialogue'||r.kind==='template'||r.role==='body'));
}
function blocks(buf,parsed,name){
 const scenes=[];
 for(const obj of parsed.objects){
  if(!accept(obj)||obj.offset<0||obj.offset+obj.size>buf.length)continue;
  try{scenes.push(...story(ser.readValue(buf,obj,obj.offset,parsed.little),name+'#'+obj.id));}catch{}
 }
 return scenes;
}
module.exports={accept,blocks};
