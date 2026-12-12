// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// NPS and early PAK scripts delimit text with control tags. N2System groups
// source lines into paragraphs inside PRE; surrounding code is not dialogue.
const {scenario}=require('./scenario-events.cjs');
const {clean}=require('./voice-ref.cjs');

function attrs(tag){
 const out=Object.create(null);
 for(const m of tag.matchAll(/\b([A-Za-z]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g))out[m[1].toLowerCase()]=m[2]??m[3];
 return out;
}
function markupScene(name,blocks,{lineMode=false,n2Speaker}={}){
 const scene=scenario(name);
 let text='',who='',voice=null,owner='',window,controls=[],sequence=0;
 function endSpeaker(){who=owner='';voice=null;}
 function flush(wait=false){
  if(!text.trim()){if(wait)endSpeaker();return;}
  // The N2 comment is the display label. Without that explicit label,
  // take the owner of the active VOICE and never the preceding owner.
  const speaker=who||(owner&&n2Speaker?n2Speaker(owner):owner);
  if(wait)controls.push({type:'wait'});
  scene.message(sequence++,text,speaker,voice,{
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
  window=block.window;
  endSpeaker();
  controls=[];
  for(const raw of block.source.split(/\r\n?|\n/)){
   const line=raw.trim().replace(/(>)\s*\/\/.*$/,'$1');
   if(n2Speaker){
    if(!line||/^\[[A-Za-z_]*\d+\]$/.test(line)){flush();endSpeaker();continue;}
    const comment=/^\/\/\s*【([^】]+)】/.exec(line);
    if(comment){flush();endSpeaker();who=n2Speaker(comment[1]);continue;}
   }
   if(!line||line.startsWith('//'))continue;
   for(const m of line.matchAll(/<(R|RUBY)\s+([^>]*)>([^<]*)<\/\1>|<([^>]*)>|([^<]+)/gi)){
    if(m[1]){
     // Pass marked text to the shared renderer so offsets are measured
     // after trimming and removing markup, even for repeated words.
     const reading=attrs(m[2]).text;
     text+=reading&&!reading.includes('"')?'<ruby="'+reading+'">'+m[3]+'</ruby>':m[3];
    }else if(m[4]!==undefined){
     const tag=m[4].trim(),cmd=tag.split(/\s+/)[0].toLowerCase();
     if(cmd==='voice'){
      flush();
      const a=attrs(tag);
      voice=clean(a.src);
      owner=(a.name||'').trim();
     }else if(cmd==='k')flush(true);
     else if(cmd==='clear'||cmd==='page'){
      flush();
      endSpeaker();
      controls.push({type:cmd,at:0});
     }else if(cmd==='box'){
      flush();
      const type=attrs(tag).type;
      window=type?{type}:undefined;
     }
    }else text+=m[5];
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
