// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* The voice on a card: the piece of it the user chose (web/reader/modules/voice-cut.js), and the recording with its music taken out. */
const path=require('node:path');
const trim=require('../core/voice-trim.cjs');
const HOLD=30*60000,LONGEST=60;

/* The line's own voice for the lookup card, before a card is made: the whole recording, and the part MeguLit would take from it (peek:
   only whether there is one). It is
   held here, so the piece that comes back can only belong to this line's voice, and to the same take the picture shows. */
async function open(reader,args,line){
 const config=reader.runtime.config();
 if(config.ankiGameMedia===false||args.dictionary)return {};
 const voice=require('./line-voice.cjs'),shot=typeof args.screenshotId==='string'?reader.cardScreenshots?.get(args.screenshotId):null;
 const event=voice.capture(reader.root,reader,args.text,line||args.studyLine,shot?.event||null);
 const take=await voice.resolve(reader.root,event,reader).catch(()=>null);
 if(!take?.clip?.data)return {};
 if(args.peek)return {voiced:true};
 const {data,whole,from,to}=take.clip,shown=whole||data;
 const id=require('node:crypto').randomUUID(),held=reader.cardVoices??=new Map();
 for(const [key,value] of held)if(value.expires<=Date.now())held.delete(key);
 while(held.size>=4)held.delete(held.keys().next().value);
 held.set(id,{event,take,expires:Date.now()+HOLD});
 return {id,data:shown.toString('base64'),mime:require('./game-voice.cjs').kind(shown)?.mime||'audio/wav',...(whole&&{from,to})};
}
/* the take the card is made with: the held one with the user's piece in place of the clip */
function chosen(reader,args,event){
 const held=args.voiceCut&&reader.cardVoices?.get(String(args.voiceCut.id||''));
 if(!held)return null;
 if(held.expires<=Date.now()||held.event.text!==event.text||held.event.gameId!==event.gameId)return null;
 const data=Buffer.from(String(args.voiceCut.data||''),'base64'),wav=trim.parse(data);
 const seconds=wav?wav.samples.length/wav.rate:0;
 if(!(seconds>=0.05&&seconds<=LONGEST))return null;
 return {...held.take,clip:{...held.take.clip,data,byHand:true}};
}
/* E455 a recorded clip on the card is replaced by its voice alone once separated (same media file name, so the card keeps pointing at
   it); the card is not held up while the model runs. Answers 'pending' / 'preparing', or '' when there is nothing to separate. */
function isolate({root,runtime,config,extra,text='',studyLanguage='',locale='zh'}){
 const data=extra.recorded&&config.ankiVoiceIsolate!==false&&extra.sentenceAudio?.data;
 if(!data)return '';
 const {Anki,sentenceDigest}=require('../core/anki.cjs'),cache=require('../core/anki-media-cache.cjs'),separator=require('./vocal-sep.cjs'),dir=cache.dirFor(root);
 const filename='megulit_g_'+sentenceDigest(data,extra.studyLanguage)+(extra.sentenceAudio.ext||'.wav');
 const spoken=async()=>{
  if(studyLanguage)return (runtime.studySpeech??=new(require('./study-speech.cjs').StudySpeech)()).synthesize(text,studyLanguage,config,locale);
  await runtime.services().ensureSpeech(config.aivisUrl,config.aivisGpu);
  return runtime.speech().synthesize({surface:text,reading:'',pitch:[]},config);
 };
 separator.isolate(root,data,{commitFree:()=>runtime?.reader?.gal?.commitFree?.()}).then(async clean=>{
  if(!clean)return;
  let out=clean.toString('base64');
  /* (user 2026-11-12) no voice left once the music is gone: the line is unvoiced, so the card speaks it. A piece the user cut stays as it is. */
  if(trim.quiet(clean)){
   if(extra.byHand||!runtime)return;
   try{const said=await spoken();if(said?.data){out=said.data;cache.markSynth(dir,filename);/* plays on the synthesized-sentence channel */}}catch{}
  }
  await new Anki(fetch,{mediaDir:dir}).call(config,'storeMediaFile',{filename,data:out});
  require('../core/log-sink.cjs').append(path.join(root,'logs','reader-host.log'),JSON.stringify({at:new Date().toISOString(),type:'ankiVoiceIsolated',file:filename})+'\n');
 }).catch(()=>{});
 return separator.ready(root)?'pending':'preparing';
}
module.exports={open,chosen,isolate};
