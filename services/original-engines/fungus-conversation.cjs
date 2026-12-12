// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

// Fungus ConversationManager first resolves characters in the scene and
// only then interprets the remaining arguments as portraits/stage positions.
// Never use an unrecognized argument as a display name.
function characterLookup(parsed,read){
 const aliases=new Map();
 for(const obj of parsed.objects){
  if(obj.type!==114||!obj.tree?.some(n=>n.level===1&&n.name==='portraits'))continue;
  const actor=read({m_FileID:0,m_PathID:obj.id});
  if(typeof actor?.nameText!=='string'||!Array.isArray(actor.portraits)||!actor.soundEffect||!actor.setSayDialog)continue;
  const owner=read(actor.m_GameObject,1);
  if(!owner||owner.m_IsActive===0)continue;
  for(const alias of [owner.m_Name,actor.nameText]){
   if(!alias||typeof alias!=='string')continue;
   const key=alias.toLowerCase();
   aliases.set(key,aliases.has(key)&&aliases.get(key)!==actor?null:actor);
  }
 }
 return args=>{
  for(const word of args)if(aliases.has(word))return aliases.get(word);
  // Partial character matches depend on the order of Unity's runtime
  // character cache. Do not carry a previous speaker over such a match.
  for(const word of args)for(const key of aliases.keys())if(key.startsWith(word))return null;
 };
}

function flag(value){
 if(value?.booleanRef?.m_PathID!==0)return;
 if(value.booleanVal===0||value.booleanVal===1)return !!value.booleanVal;
}

// This is the StringDataMulti literal used by the Conversation command.
// A referenced variable can supply an entirely different script at runtime.
function conversation(cmd,lookup,emit){
 const value=cmd.conversationText;
 if(value?.stringRef?.m_PathID!==0||typeof value.stringVal!=='string')return;
 let current;
 const time=cmd.waitForSeconds;
 const pause=time?.floatRef?.m_PathID===0&&Number.isFinite(time.floatVal)&&time.floatVal>0?String(time.floatVal):undefined;
 for(const [line,source] of value.stringVal.split(/\r\n?|\n/).entries()){
  const colon=source.indexOf(':');
  // ConversationTextBodyRegex includes the ASCII range from apostrophe
  // through underscore, including '?' in hidden character aliases.
  const header=colon>=0&&/^[\p{L}\p{Mn}\p{Nd}\p{Pc} "\x27-\x5f]*$/u.test(source.slice(0,colon));
  const text=(header?source.slice(colon+1):source).trim();
  if(text.startsWith('--'))continue;
  const args=header?(source.slice(0,colon).match(/"[^"]*"|\S+/g)||[]).map(s=>s.replace(/^"|"$/g,'').trim().toLowerCase()).filter(Boolean):[];
  const match=lookup(args);
  if(match!==undefined)current=match;
  if(!text)continue; // A portrait-only instruction can still change the speaker.
  let page=flag(cmd.clearPrevious),wait=flag(cmd.waitForInput);
  for(const arg of args){
   if(arg==='clear'||arg==='noclear')page=arg==='clear';
   if(arg==='wait'||arg==='nowait')wait=arg==='wait';
  }
  emit(line,text,current,{page,wait,pause});
 }
}
module.exports={conversation,characterLookup,flag};
