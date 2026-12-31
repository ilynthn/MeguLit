// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* anki_ actions of the bridge: sync, installing and running Anki, reviewing.
   dispatch passes its own require, so a test that swaps a module inside bridge.cjs reaches these actions too. */
/* A review goes on in MeguLit while it shows a card of Anki's. When the user opens Anki themselves (AnkiProcess.handOver) it is
   theirs: nothing is shown or graded in it from here until they press 继续. A rating already on its way is finished and counted. */
function inReview(runner,card){
  if(!runner)return card;
  runner.review=card?.cardId&&!card.done?{deck:card.deck||''}:null;
  return runner.handedOver&&runner.review?{...card,handedOver:true}:card;
}
async function handle(db,root,request,runtime,{require,path,store,findAnki}) {
    switch(request.action) {
      case 'anki_sync':{
        const {AnkiSync,pickEntry,studyLanguages}=require('./anki-sync.cjs'),{Anki}=require('../core/anki.cjs');
        const config=store.readJSON(path.join(root,'data','config','v4-preferences.json')),anki=new Anki();
        await anki.applyAutoplay(config).catch(()=>{});
        const result=await new AnkiSync({db,anki,config,resolveEntry:async(text,reading)=>{if(!runtime)return null;const result=await runtime.learning().request('lookup_exact',{text,start:0,end:[...text].length},'zh');return pickEntry(result.entries,text,reading,result);}}).run();
        for(const studyLanguage of studyLanguages(db)){
          const profile=require('../core/study-anki.cjs').target(config,studyLanguage);
          const extra=await new AnkiSync({db,anki,config:profile.config,studyLanguage}).run();
          for(const k of ['linked','imported','reviews','status','skipped'])result[k]+=extra[k];
        }
        runtime?.emit('reader-event',{type:'word-status-changed'});return result;
      }
      case 'anki_find':return {path:await findAnki(runtime)};
      /* 2026-12-12 设置 → Anki 制卡: the word books (decks) and card templates (note types) Anki already has, for the two pickers */
      case 'anki_choices':{const config=new(require('./settings.cjs').Settings)(root).read('anki'),anki=new(require('../core/anki.cjs').Anki)();try{const [decks,models]=await Promise.all([anki.call(config,'deckNames'),anki.call(config,'modelNames')]),editedBack=Array.isArray(models)&&models.includes(config.ankiModel)?await anki.editedBack(config).catch(()=>null):null;return {connected:true,decks:Array.isArray(decks)?decks.filter(name=>!require('../core/anki-deck.cjs').isStudyDeck(name)):[],models:Array.isArray(models)?models:[],...(editedBack&&{editedBack})};}catch(error){return {connected:false,reason:String(error?.message||error)};}}
      /* 2026-11-12 one-click Anki: download the official installer, install it, add AnkiConnect, start and connect */
      case 'anki_install':return require('../core/anki-installer.cjs').start(root,{runtime});
      case 'anki_install_status':return require('../core/anki-installer.cjs').status();
      case 'anki_install_connect':return await require('../core/anki-process.cjs').installAnkiConnect(process.env,{locate:()=>findAnki(runtime)});
      case 'anki_connect_status':return {installed:require('../core/anki-process.cjs').ankiConnectInstalled()};
      case 'anki_launch':{const runner=runtime.ankiProcess();if(String(request.reason||'')==='ANKI_PORT_TAKEN')return await runner.repair();return await runner.start({source:'learning'});}
      case 'anki_repair':return await runtime.ankiProcess().repair();
      case 'anki_reconnect':return await runtime.ankiProcess().reconnect();
      /* cards kept here until Anki takes them (card-queue.cjs) */
      case 'anki_queue_retry':return await require('./card-queue.cjs').of(root).retry(String(request.id||''));
      case 'anki_queue_delete':return require('./card-queue.cjs').of(root).remove(String(request.id||''));
      case 'anki_hide':return {hidden:(await runtime.ankiProcess().hide())>0};
      case 'anki_open':return await runtime.ankiProcess().open(String(request.target||''),String(request.deck||''));
      case 'anki_status':case 'anki_current':case 'anki_start':case 'anki_show_answer':case 'anki_grade':case 'anki_play_audio':case 'anki_stop':case 'anki_practice':case 'anki_deck_config':case 'anki_deck_limits':{
        const {AnkiReviewer}=require('./anki-review.cjs');
        const reviewConfig=store.readJSON(path.join(root,'data','config','v4-preferences.json'),store.readJSON(path.join(root,'migration','baseline-20261103','config','v4-preferences.json')));const reviewer=new AnkiReviewer({db,config:reviewConfig,mediaDir:require('../core/anki-media-cache.cjs').dirFor(root),voiceCheck:async(text,buf)=>{const gv=require('./game-voice.cjs');await Promise.race([gv.refreshStale(root),new Promise(r=>setTimeout(r,8000).unref?.())]);return gv.verdict(root,text)==='ambiguous'?null:gv.recordedFits(root,text,buf);},gameVoice:async text=>{const v=require('./game-voice.cjs').find(root,text);return v?.source==='scan'?v:null;},speak:runtime?async text=>{const c=runtime.config?.()||reviewConfig;try{await runtime.services().ensureSpeech(c.aivisUrl,c.aivisGpu);}catch{}return runtime.speech().synthesize({surface:text,reading:'',pitch:[]},c);}:null});
        if(request.action==='anki_status'){
         const status=await reviewer.status({counts:request.counts!==false});status.queue=require('./card-queue.cjs').of(root).status();
         if(status.connected)return process.platform==='darwin'?{...status,macHost:true}:status;
         const runner=runtime?.ankiRunner;
         return {...status,...(process.platform==='darwin'?{macHost:true}:{}),canReveal:!!(runner?.started&&runner.hidden)};
        }
        const running=runtime?.ankiRunner,theirs=running?.handedOver===true;
        if(request.action==='anki_current'){
         if(theirs&&request.resume!==true)return running.review?{handedOver:true,deck:running.review.deck}:{done:true};
         /* Anki may have moved on, or be back on the question side: what MeguLit remembered of the card no longer counts */
         if(theirs){running.handedOver=false;reviewer.saveSession(null);}
         return inReview(running,await reviewer.snapshot(null,{recover:true}));
        }
        if(request.action==='anki_stop'){
         if(running)running.review=null;
         if(theirs){reviewer.saveSession(null);reviewer.endPractice();return {stopped:true};}
         return await reviewer.stop();
        }
        if(theirs&&(request.action==='anki_show_answer'||request.action==='anki_grade'))return {handedOver:true,refused:true,deck:running.review?.deck||''};
        if(request.action==='anki_practice')return request.end===true?reviewer.endPractice():await reviewer.practice(String(request.deck||''),request.advance===true,request.resume===true);
        if(request.action==='anki_deck_config')return await reviewer.deckConfig(String(request.deck||''));
        if(request.action==='anki_deck_limits')return await reviewer.saveDeckLimits(String(request.deck||''),{newPerDay:request.newPerDay,revPerDay:request.revPerDay});
        /* AnkiConnect's review actions can bring a hidden Anki's main window back: MeguLit's own hidden Anki is hidden again */
        if(request.action==='anki_start'){const runner=runtime.ankiProcess();runner.handedOver=false;const r=await reviewer.start(String(request.deck||''));runner.rehide();return inReview(runner,r);}
        if(request.action==='anki_show_answer')return inReview(running,await reviewer.showAnswer(Number(request.cardId)));
        if(request.action==='anki_play_audio')return await reviewer.playAudio(Number(request.cardId));
        return inReview(running,await reviewer.grade({cardId:Number(request.cardId),ease:Number(request.ease),operationId:request.operationId}));
      }
      default:throw Error('UNKNOWN_ACTION');
    }
}
module.exports={handle};
