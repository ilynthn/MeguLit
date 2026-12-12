// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// NPS and early PAK scripts delimit text with control tags. N2System groups
// source lines into paragraphs inside PRE; surrounding code is not dialogue.
const {scenario}=require('./scenario-events.cjs');
const {clean}=require('./voice-ref.cjs');

function attrs(tag,bare=false){
 const out=Object.create(null);
 for(const m of tag.matchAll(/\b([A-Za-z]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g))out[m[1].toLowerCase()]=m[2]??m[3];
 if(bare)for(const m of tag.matchAll(/(?:^|\s)([A-Za-z]+)\s*=\s*([^\s"'<>]+)/g))out[m[1].toLowerCase()]??=m[2];
 return out;
}
function markupScene(name,blocks,{lineMode=false,n2Speaker}={}){
 const scene=scenario(name);
 let style,command;
 function append(value,reading){
  if(style)style.append(value,reading);
  text+=!style&&reading&&!reading.includes('"')?'<ruby="'+reading+'">'+value+'</ruby>':value;
 }
 let text='',who='',voice=null,owner='',window,controls=[],sequence=0;
 function endSpeaker(){who=owner='';voice=null;}
 function flush(wait=false){
  if(!text.trim()){text='';style?.finish();if(wait)endSpeaker();return;}
  // The N2 comment is the display label. Without that explicit label,
  // take the owner of the active VOICE and never the preceding owner.
  const speaker=who||(owner&&n2Speaker?n2Speaker(owner):owner);
  if(wait)controls.push({type:'wait'});
  scene.message(sequence++,text,speaker,voice,{
   ...style?.finish(),
   ...(command&&{command}),
   ...(window&&{window}),
   ...(voice&&owner&&{voiceOwner:owner}),
   ...(voice&&!speaker&&{kind:'unknown',role:'body'}),
   ...(controls.length&&{controls}),
  });
  text='';
  endSpeaker();
  controls=[];
 }
 for(const block of blocks){
  if(block.options){scene.select(sequence++,block.options);continue;}
  style=n2Speaker?require('./nss-rows.cjs').markup():null;
  command=undefined;
  window=block.window;
  endSpeaker();
  controls=[];
  for(const raw of block.source.split(/\r\n?|\n/)){
   const line=raw.trim().replace(/(>)\s*\/\/.*$/,'$1');
   if(n2Speaker){
    const label=/^\[([^\[\]]+)\]$/.exec(line);
    if(!line||label){flush();endSpeaker();if(label)command=label[1];continue;}
    const comment=/^\/\/\s*【([^】]+)】/.exec(line);
    if(comment){flush();endSpeaker();who=n2Speaker(comment[1]);continue;}
   }
   if(!line||line.startsWith('//'))continue;
   if(n2Speaker&&line.startsWith('/*'))continue;
   for(const m of line.matchAll(/<(R|RUBY)\s+([^>]*)>([^<]*)<\/\1>|<([^>]*)>|([^<]+)/gi)){
    if(m[1]){
     // Pass marked text to the shared renderer so offsets are measured
     // after trimming and removing markup, even for repeated words.
     append(m[3],attrs(m[2],!!n2Speaker).text);
    }else if(m[4]!==undefined){
     const tag=m[4].trim(),cmd=tag.split(/\s+/)[0].toLowerCase();
     if(n2Speaker&&cmd.startsWith('\0')){
      append(block.literals[Number(cmd.slice(1))]);
     }else if(n2Speaker&&cmd==='?'){
      controls.push({type:'noLinebreaks',at:text.length});
     }else if(cmd==='voice'){
      flush();
      const a=attrs(tag,!!n2Speaker);
      if(n2Speaker&&a.mode==='off'){
       const clip=clean(a.src);
       controls.push({type:'stopVoice',at:0,...(a.name&&{voiceOwner:a.name}),...(clip&&{voice:clip})});
       voice=null;owner='';continue;
      }
      voice=clean(a.src);
      owner=(a.name||'').trim();
     }else if(n2Speaker&&(cmd==='br'||cmd==='br/'))append('\n');
     else if(cmd==='k')flush(true);
     else if(cmd==='clear'||cmd==='page'){
      flush();
      endSpeaker();
      controls.push({type:cmd,at:0});
     }else if(cmd==='box'){
      flush();
      const type=attrs(tag).type;
      window=type?{type}:undefined;
     }else if(style)style.set(cmd,attrs(tag,true));
    }else{
     const plain=m[5];
     if(n2Speaker){
      const value=plain.split('//',1)[0].replace(/[&\\]([.,])/g,'$1');
      append(value);
      if(plain.includes('//'))break;
     }else append(plain);
    }
   }
   if(lineMode)flush();
  }
  flush();
 }
 const {model}=scene.result();
 for(const row of model.records){
  const last=row.controls?.at(-1);
  if(last?.type==='wait')last.at=row.text.length;
 }
 return model;
}
module.exports={markupScene};
