// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const gv=require('./game-voice.cjs');

// Freeze primitive values at lookup/save time, before a dictionary request,
// screenshot or recording can complete on a different page or in another game.
// Page data can identify a server event, never supply a clip or executable.
function capture(root,reader,text,studyLine,snapshot,scope){
 const state=reader?.gal?.hooks?.state,study=reader?.studyLine;
 const sequence=state?.hookSequence;
 const visible=study?.text||state?.hookSource;
 const display=String(text??visible??'').trim();
 const same=(event)=>!studyLine||studyLine.text===event.text&&
  studyLine.original===event.original&&studyLine.hookSequence===event.hookSequence;
 if(snapshot&&snapshot.text===display&&same(snapshot))return snapshot;
 const gameId=reader?.gameId,game=scope??gv.readerScope(root,reader);
 const upper=!!study&&display===study.text;
 const original=upper?study.original:display;
 const event={gameId,game,text:display,original,hookSequence:sequence};
 const staleStudy=upper&&(!Number.isSafeInteger(sequence)||study.hookSequence!==sequence||study.original!==state.hookSource);
 if(snapshot||!same(event)||studyLine&&!upper||staleStudy||
    state?.hookSource!=null&&state.hookSource.trim()!==original)return {...event,cue:null};
 return {...event,cue:gv.lookup(root,original,reader,game)};
}

function active(reader,event){
 const s=reader?.gal?.hooks?.state;
 return reader?.gameId===event.gameId&&s?.hookSequence===event.hookSequence&&
  (!s?.hookSource||s.hookSource.trim()===event.original);
}

function record(cue){
 if(cue===null)return {kind:'none',bound:true};
 if(!cue||cue.ref==='runtime')return null;
 return {kind:'scan',g:cue.game,ref:cue.ref,...(cue.lineId&&{lineId:cue.lineId}),...(cue.estimated&&{estimated:true})};
}

/* The voice of the line on screen for the lookup card, asked for with every word looked up in it: a game recording of up to 30 s goes
   through the bridge's pipe, so the line is asked once. One take is kept, until the next line (next()). peek: only whether there is a
   voice; a line still being spoken is asked again when the voice itself is wanted, a silent one after RETRY. */
const RETRY=3500;
const sameLine=(a,b)=>!!a&&a.gameId===b.gameId&&a.hookSequence===b.hookSequence&&a.original===b.original&&a.text===b.text;
async function once(root,event,reader,{peek=false}={}){
 let kept=reader.lineTake;
 if(kept?.pending&&sameLine(kept.event,event))await kept.pending;
 kept=reader.lineTake;
 if(sameLine(kept?.event,event)&&(kept.take?.settled||(kept.take?.clip?.data?peek:Date.now()-kept.at<RETRY)))return kept.take;
 const own=reader.lineTake={event,take:null,at:Date.now()};
 own.pending=resolve(root,event,reader).catch(()=>null).then(take=>{own.take=take;own.at=Date.now();own.pending=null;});
 await own.pending;
 return own.take;
}
/* the finished take of this line, when the lookup card already has it */
function taken(event,reader){const kept=reader.lineTake;return kept?.take?.settled&&kept.take.clip?.data&&sameLine(kept.event,event)?kept.take:null;}
/* another line is on screen */
function next(reader,sequence){if(reader.lineTake&&reader.lineTake.event.hookSequence!==sequence)reader.lineTake=null;}

async function resolve(root,event,reader){
 const {cue,game,original}=event;
 const voice=record(cue);
 if(voice)return {voice,settled:true,clip:gv.audio(root,cue)};
 // Ask for this interval immediately. An old lookup snapshot has no right to
 // sample the current page's sound, even when its text happens to match.
 let settled=false;
 if(reader?.gal?.gameMedia&&active(reader,event)){
  const media=await reader.gal.gameMedia(original,Date.now(),false).catch(()=>null);
  settled=!!media?.settled;
  if(media?.matched&&media.audio?.data){
   const data=Buffer.from(media.audio.data,'base64');
   if(gv.kind(data)&&gv.recordedFits(root,original,data,game)){
    const {whole}=media.audio;
    return {settled,clip:{data,source:'capture',...(whole&&{whole:Buffer.from(whole.data,'base64'),from:whole.from,to:whole.to})}};
   }
  }
 }
 return {settled,clip:gv.audio(root,cue)};
}
module.exports={capture,active,record,resolve,once,taken,next};
