// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// E287 (user, 2026-11-10: "complete an incomplete patch and make every line zero-latency"). When the running script can
// be read (services/original-text.cjs provider), the lines just ahead of the reading position that have no translation
// yet (not in the patch, or no patch at all) are translated in the background and stored per game, so the line is
// translated before it is shown. A separate translator keeps the reader's own sentence context untouched; the script's
// preceding lines are the context instead. Called once per captured line: ahead(reader).
const fs=require('node:fs'),path=require('node:path');
const {engineMarkup}=require('../core/language-tracks.cjs');
const AHEAD=6,KEY_REFRESH=10*60*1000;
function translator(reader){
 let t=reader.scriptPrefetch;
 if(!t){t=reader.scriptPrefetch={service:require('../core/providers.cjs').createTranslationService(undefined,'',{onUsage:(key,row)=>require('../core/usage-meter.cjs').open(reader.folder).record(key,row)}),keysAt:0,running:false};}
 if(Date.now()-t.keysAt>KEY_REFRESH){t.keysAt=Date.now();
  try{if(fs.existsSync(path.join(reader.folder,'secrets.dpapi'))){const {SecretStore}=require('../core/secrets.cjs');
   for(const [base,key] of new SecretStore(reader.folder,undefined,path.join(reader.root,'native','KeyVault.exe')).entries())t.service.setKey(base,key);}}catch{}}
 return t;
}
async function ahead(reader,{count=AHEAD}={}){
 const provider=reader?.gal?.hooks?.originalText;
 const active=reader?.scriptPrefetch;
 if(active?.running)return active.refreshLocal?.(provider,count)??0;
 if(!provider?.upcoming||!provider.fill)return 0;
 // One language per store (Chinese); an English display keeps translating line by line as before.
 if(reader.zeroLatencyEnabled?.(reader.targetLanguage())||reader.displayLanguage?.()==='en')return 0;
 const prefs=reader.prefs?.()||{};if(prefs.scriptPrefetch===false)return 0;
 const t=translator(reader);t.running=true;let done=0,restart;
 try{
  const {resolveOptions,localEngine}=require('../core/providers.cjs');
  const options=resolveOptions({...prefs,translationPrompt:reader.workPrompt||'',gameMemory:reader.gameMemoryView?.()||null});
  if(options.learnerLanguage==='en')return 0;/* the store holds Chinese */
  let cancelled=false,inProgress;
  if(localEngine(options.provider,options.baseUrl)){
   t.cancelLocal=()=>{
    cancelled=true;t.service.cancelStaleLocal?.();
    restart?.resolve(0);restart=null;
   };
   t.refreshLocal=(next,limit)=>{
    // While starting the model the batch hasn't taken its cursor snapshot yet.
    // Once translating, match the slot too: the same text can recur after a jump.
    if(!cancelled&&next===provider&&(!inProgress||next.upcoming(limit,options.contextLines)
      .some(row=>row.at===inProgress.at&&row.text===inProgress.text)))return 0;
    if(!cancelled)t.cancelLocal();
    restart??=Promise.withResolvers();
    restart.count=limit;
    return restart.promise;
   };
  }
  const current=()=>!cancelled&&provider===reader.gal?.hooks?.originalText;
  // A local model is used only when it is already running; prefetch never starts a download.
  try{await reader.localReady?.(options,null,()=>false);}catch{return 0;}
  if(!current())return 0;
  const {normalizeTranslation}=require('../core/translation-format.cjs');
  for(const item of provider.upcoming(count,options.contextLines)){
   if(!current())break;
   if(provider.fill.has(item.text))continue;
   const source=engineMarkup(item.text);
   if(!source?.trim())continue;
   inProgress=item;
   /* the context lines and the line itself numbered by their place in the script (core/providers.cjs observeSource), so the window
      is aligned the same way for every line of a stretch and the provider's prefix cache applies */
   t.service.clearContext?.();
   item.context.forEach((line,k)=>{
    const visible=engineMarkup(line);
    if(visible?.trim())t.service.observeSource?.(visible,item.contextAt?.[k]);
   });
   t.service.observeSource?.(source,item.at);
   let text='';try{text=normalizeTranslation(await t.service.translate(source,{...options,speaker:item.speaker},current));}catch{break;}
   if(!current())break;
   const visible=engineMarkup(text);
   if(!visible?.trim())continue;
   provider.fill.set(item.text,text);
   if(current())reader.embedCached?.(item.text,visible,{language:options.learnerLanguage==='en'?'en':'',source:'machine'});
   done++;
  }
 }finally{
  t.running=false;delete t.cancelLocal;delete t.refreshLocal;
  // Re-read the latest cursor only after the old request has unwound.
  if(restart)restart.resolve(ahead(reader,{count:restart.count}));
 }
 return done;
}
module.exports={ahead};
