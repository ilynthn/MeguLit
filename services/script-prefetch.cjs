// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// E287 (user, 2026-11-10: "complete an incomplete patch and make every line zero-latency"). When the running script can
// be read (services/original-text.cjs provider), the lines just ahead of the reading position that have no translation
// yet (not in the patch, or no patch at all) are translated in the background and stored per game, so the line is
// translated before it is shown. A separate translator keeps the reader's own sentence context untouched; the script's
// preceding lines are the context instead. Called once per captured line: ahead(reader).
const fs=require('node:fs'),path=require('node:path');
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
 // The previous batch belongs to the old script cursor. Do not start a second
 // batch alongside it while its HTTP request is winding down.
 reader?.scriptPrefetch?.cancelLocal?.();
 const provider=reader?.gal?.hooks?.originalText;if(!provider?.upcoming||!provider.fill)return 0;
 // One language per store (Chinese); an English display keeps translating line by line as before.
 if(reader.zeroLatencyEnabled?.(reader.targetLanguage())||reader.displayLanguage?.()==='en')return 0;
 const prefs=reader.prefs?.()||{};if(prefs.scriptPrefetch===false)return 0;
 const t=translator(reader);if(t.running)return 0;t.running=true;let done=0;
 try{
  const {resolveOptions,localEngine}=require('../core/providers.cjs');
  const options=resolveOptions({...prefs,translationPrompt:reader.workPrompt||'',gameMemory:reader.gameMemoryView?.()||null});
  let cancelled=false;
  if(localEngine(options.provider,options.baseUrl))t.cancelLocal=()=>{cancelled=true;t.service.cancelStaleLocal?.();};
  const current=()=>!cancelled&&provider===reader.gal?.hooks?.originalText;
  // A local model is used only when it is already running; prefetch never starts a download.
  try{await reader.localReady?.(options,null,()=>false);}catch{return 0;}
  const {normalizeTranslation}=require('../core/translation-format.cjs');
  for(const item of provider.upcoming(count,options.contextLines)){
   if(!current())break;
   if(provider.fill.has(item.text))continue;
   /* the context lines and the line itself numbered by their place in the script (core/providers.cjs observeSource), so the window
      is aligned the same way for every line of a stretch and the provider's prefix cache applies */
   t.service.clearContext?.();item.context.forEach((line,k)=>t.service.observeSource?.(line,item.contextAt?.[k]));
   /* 2026-11-16 (死に逝く君、館に芽吹く憎悪: 「然后%p-1;%fMS 哥特;——」): a script line's engine tags never go to the translator */const source=require('../core/language-tracks.cjs').engineMarkup(item.text);t.service.observeSource?.(source,item.at);let text='';try{text=normalizeTranslation(await t.service.translate(source,{...options,speaker:item.speaker},current));}catch{break;}
   if(!current())break;
   if(!text)continue;provider.fill.set(item.text,text);if(provider===reader.gal?.hooks?.originalText)reader.embedCached?.(item.text,text,{language:options.learnerLanguage==='en'?'en':'',source:'machine'});done++;
  }
 }finally{t.running=false;delete t.cancelLocal;}
 return done;
}
module.exports={ahead};
