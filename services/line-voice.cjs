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

async function resolve(root,event,reader){
 const {cue,game,original}=event;
 const voice=record(cue);
 if(voice)return {voice,clip:gv.audio(root,cue)};
 // Ask for this interval immediately. An old lookup snapshot has no right to
 // sample the current page's sound, even when its text happens to match.
 if(reader?.gal?.gameMedia&&active(reader,event)){
  const media=await reader.gal.gameMedia(original,Date.now(),false).catch(()=>null);
  if(media?.matched&&media.audio?.data){
   const data=Buffer.from(media.audio.data,'base64');
   if(gv.kind(data)&&gv.recordedFits(root,original,data,game)){
    const {whole}=media.audio;
    return {clip:{data,source:'capture',...(whole&&{whole:Buffer.from(whole.data,'base64'),from:whole.from,to:whole.to})}};
   }
  }
 }
 return {clip:gv.audio(root,cue)};
}
module.exports={capture,active,record,resolve};
