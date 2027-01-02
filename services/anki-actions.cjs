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
    const account=()=>new(require('./anki-account.cjs').AnkiAccount)({root,config:new(require('./settings.cjs').Settings)(root).read('anki'),anki:new(require('../core/anki.cjs').Anki)(),runner:runtime?.ankiProcess()});
    const decks=()=>new(require('./anki-decks.cjs').AnkiDecks)({root,account:account(),runner:runtime?.ankiProcess()});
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
        runtime?.emit('reader-event',{type:'word-status-changed'});
        if(request.round===true)account().auto().catch(()=>{});
        return result;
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
      /* 整理旧卡 (anki-tidy.cjs): list, move, put back */
      case 'anki_tidy':case 'anki_tidy_apply':case 'anki_tidy_undo':{
        const tidy=new(require('./anki-tidy.cjs').AnkiTidy)({root,db,config:new(require('./settings.cjs').Settings)(root).read('anki'),locale:require('./store.cjs').publicPreferences(root)?.language});
        if(request.action==='anki_tidy')return await tidy.preview();
        if(runtime?.ankiRunner?.review)throw Error('ANKI_REVIEWING');
        return request.action==='anki_tidy_apply'?await tidy.apply(String(request.token||'')):await tidy.undo(String(request.id||''));
      }
      /* which deck is which work of the library, and their covers (anki-works.cjs) */
      case 'anki_works':return require('./anki-works.cjs').places(db,root,new(require('./settings.cjs').Settings)(root).read('anki'),(Array.isArray(request.decks)?request.decks:[]).filter(deck=>typeof deck==='string').slice(0,5000));
      case 'anki_work_covers':return require('./anki-works.cjs').covers(db,root,(Array.isArray(request.works)?request.works:[]).map(String));
      /* 记忆曲线的开关 (anki-curve.cjs) */
      case 'anki_curve':case 'anki_curve_set':{
        const curve=new(require('./anki-curve.cjs').AnkiCurve)({db,config:new(require('./settings.cjs').Settings)(root).read('anki')});
        return request.action==='anki_curve'?await curve.status():await curve.set(request.on===true);
      }
      case 'anki_hide':return {hidden:(await runtime.ankiProcess().hide())>0};
      /* 推荐卡组和 Anki 账号（anki-decks.cjs、anki-account.cjs） */
      case 'anki_decks':return await decks().list(request);
      case 'anki_deck_add':return decks().add(String(request.id||''),{update:request.update===true});
      case 'anki_deck_import':return decks().bring(request.path);
      case 'anki_deck_status':return decks().status();
      case 'anki_account':return await account().status();
      case 'anki_account_switch':{
        if(runtime?.ankiRunner?.review)throw Error('ANKI_REVIEWING');
        /* a deck on its way in belongs to the profile that is open now */
        if(require('./anki-decks.cjs').importing())throw Error('DECK_BUSY');
        /* the card, the practice round and the review of ticked decks were all of the profile that is left */
        db.prepare("DELETE FROM meta WHERE key IN ('anki-review-state','anki-practice')").run();
        db.prepare("UPDATE meta SET value=json_remove(value,'$.active','$.share') WHERE key='anki-mix' AND json_valid(value)").run();
        return await account().switch(String(request.profile||''));
      }
      case 'anki_web_sync':return await account().sync();
      case 'anki_open':if(request.target==='import')return await decks().openInAnki();return await runtime.ankiProcess().open(String(request.target||''),String(request.deck||''));
      case 'anki_status':case 'anki_current':case 'anki_start':case 'anki_show_answer':case 'anki_grade':case 'anki_play_audio':case 'anki_mix':case 'anki_outlook':case 'anki_stop':case 'anki_practice':case 'anki_deck_config':case 'anki_deck_limits':{
        const {AnkiReviewer}=require('./anki-review.cjs');
        const reviewConfig=store.readJSON(path.join(root,'data','config','v4-preferences.json'),store.readJSON(path.join(root,'migration','baseline-20261103','config','v4-preferences.json')));const reviewer=new AnkiReviewer({db,config:reviewConfig,mediaDir:require('../core/anki-media-cache.cjs').dirFor(root),voiceCheck:async(text,buf)=>{const gv=require('./game-voice.cjs');await Promise.race([gv.refreshStale(root),new Promise(r=>setTimeout(r,8000).unref?.())]);return gv.verdict(root,text)==='ambiguous'?null:gv.recordedFits(root,text,buf);},gameVoice:async text=>{const v=require('./game-voice.cjs').find(root,text);return v?.source==='scan'?v:null;},speak:runtime?async text=>{const c=runtime.config?.()||reviewConfig;try{await runtime.services().ensureSpeech(c.aivisUrl,c.aivisGpu);}catch{}return runtime.speech().synthesize({surface:text,reading:'',pitch:[]},c);}:null});
        if(request.action==='anki_status'){
         const status=await reviewer.status({counts:request.counts!==false});status.queue=require('./card-queue.cjs').of(root).status();
         if(status.counts){const {undoable}=require('./anki-tidy.cjs');status.tidied=undoable(root)&&undoable(root,String(await reviewer.call('getActiveProfile').catch(()=>'')||''));}
         if(status.connected)return process.platform==='darwin'?{...status,macHost:true}:status;
         const runner=runtime?.ankiRunner;
         return {...status,...(process.platform==='darwin'?{macHost:true}:{}),canReveal:!!(runner?.started&&runner.hidden)};
        }
        const running=runtime?.ankiRunner,theirs=running?.handedOver===true;
        if(request.action==='anki_current'){
         if(theirs&&request.resume!==true)return running.review?{handedOver:true,deck:running.review.deck}:{done:true};
         /* Anki may have moved on, or be back on the question side: what MeguLit remembered of the card no longer counts */
         if(theirs){running.handedOver=false;reviewer.saveSession(null);}
         const mix=reviewer.mix();
         return inReview(running,mix.active?await mix.current():await reviewer.snapshot(null,{recover:true}));
        }
        /* 勾几副一起背 (anki-mix.cjs): the decks ticked on the page, kept for next time → what a review of them holds */
        if(request.action==='anki_mix'){const mix=reviewer.mix();if(Array.isArray(request.decks))mix.choose(request.decks);return await mix.counts();}
        if(request.action==='anki_outlook')return await reviewer.mix().outlook(request.decks,{single:request.single===true});
        if(request.action==='anki_stop'){
         if(running)running.review=null;
         if(theirs){reviewer.saveSession(null);reviewer.endPractice();return {stopped:true};}
         return await reviewer.stop();
        }
        if(theirs&&(request.action==='anki_show_answer'||request.action==='anki_grade'))return {handedOver:true,refused:true,deck:running.review?.deck||''};
        if(request.action==='anki_practice')return request.end===true?reviewer.endPractice():await reviewer.practice(String(request.deck||''),request.advance===true,request.resume===true);
        if(request.action==='anki_deck_config')return await reviewer.deckConfig(String(request.deck||''));
        if(request.action==='anki_deck_limits')return await reviewer.saveDeckLimits(String(request.deck||''),{newPerDay:request.newPerDay,revPerDay:request.revPerDay,presetId:request.presetId});
        /* AnkiConnect's review actions can bring a hidden Anki's main window back: MeguLit's own hidden Anki is hidden again */
        if(request.action==='anki_start'){const runner=runtime.ankiProcess();runner.handedOver=false;const r=Array.isArray(request.decks)&&request.decks.length?await reviewer.mix().start(request.decks):await reviewer.start(String(request.deck||''));runner.rehide();return inReview(runner,r);}
        if(request.action==='anki_show_answer')return inReview(running,await(reviewer.session()?.mix?reviewer.mix():reviewer).showAnswer(Number(request.cardId)));
        if(request.action==='anki_play_audio')return await reviewer.playAudio(Number(request.cardId));
        return inReview(running,await reviewer.grade({cardId:Number(request.cardId),ease:Number(request.ease),operationId:request.operationId}));
      }
      default:throw Error('UNKNOWN_ACTION');
    }
}
module.exports={handle};
