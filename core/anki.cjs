'use strict';
const {createHash}=require('node:crypto'),{cleanV4}=require('./v4-config.cjs');
const fields=['Word','Pitch','PartOfSpeech','Meaning','Sentence','Audio'];
const extraFields=['SentenceFurigana','SentenceTranslation','SentenceAudio','Screenshot','WordReading','Game','TranslationSource'];
const CIRCLED='⓪①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳';
// Answer-side reading rule (user, 2026-11-09): words with kanji get their reading in hiragana on its own line;
// kana-only words need none. Dictionary readings may arrive in katakana.
const KANJI=/[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff々〆ヶ]/;
const hiragana=s=>String(s||'').replace(/[\u30a1-\u30f4]/g,c=>String.fromCharCode(c.charCodeAt(0)-0x60));
const katakana=s=>String(s||'').replace(/[\u3041-\u3094]/g,c=>String.fromCharCode(c.charCodeAt(0)+0x60));
const answerReading=(word,reading)=>KANJI.test(String(word||''))?hiragana(reading):'';
/* the cards' tags began with the project's first code name; new cards use megulit:: and both are looked for (cards already in the user's Anki are never rewritten) */
const {legacyNamespace}=require('../web/legacy-data.js');
const tagQuery=id=>'(tag:'+legacyNamespace+'::'+id+' or tag:megulit::'+id+')';
const cardKeyTag=tagQuery('cardkey');
const noteKey=word=>createHash('sha256').update(JSON.stringify(word.cardKey?[word.cardKey]:[word.base||word.surface,word.reading])).digest('hex');
const noteQuote=s=>'"'+String(s||'').replace(/([\\"*_])/g,'\\$1')+'"';
const circled=list=>(list||[]).filter(n=>Number.isInteger(n)&&n>=0&&n<=20).map(n=>CIRCLED[n]).join('');
// Card design: word + pitch on the front with the context sentence dimmed; back adds reading, meaning,
// the sentence with furigana and the word highlighted, its translation and audio.
const FRONT=`<div class="tm-card">
<div class="tm-head"><a class="tm-search" href="https://www.weblio.jp/content/{{text:Word}}" title="Weblio">&#128269;</a><span class="tm-word">{{Word}}</span><sup class="tm-pitch">{{Pitch}}</sup></div>
{{#Sentence}}<div class="tm-sec"><div class="tm-ex tm-dim"><span class="tm-tag">[例]</span>{{Sentence}}</div></div>{{/Sentence}}
</div>`;
const BACK=`<div class="tm-card">
<div class="tm-head"><a class="tm-search" href="https://www.weblio.jp/content/{{text:Word}}" title="Weblio">&#128269;</a><span class="tm-word">{{Word}}</span><sup class="tm-pitch">{{Pitch}}</sup><span class="tm-play">{{Audio}}</span></div>
<div class="tm-sec">
{{#WordReading}}<div class="tm-reading">{{WordReading}}<sup class="tm-pitch">{{Pitch}}</sup></div>{{/WordReading}}
<div class="tm-mean">{{#PartOfSpeech}}<span class="tm-pos">[{{PartOfSpeech}}]</span>{{/PartOfSpeech}}{{Meaning}}</div></div>
{{#Sentence}}<div class="tm-sec"><div class="tm-ex"><span class="tm-tag">[例]</span><span class="tm-jp">{{#SentenceFurigana}}{{SentenceFurigana}}{{/SentenceFurigana}}{{^SentenceFurigana}}{{Sentence}}{{/SentenceFurigana}}</span><span class="tm-play">{{SentenceAudio}}</span></div>
{{#SentenceTranslation}}<div class="tm-tr"><span class="tm-tag">[訳]</span>{{SentenceTranslation}}</div>{{/SentenceTranslation}}{{#Game}}<div class="tm-src">{{Game}}{{#TranslationSource}} · {{TranslationSource}}{{/TranslationSource}}</div>{{/Game}}</div>{{/Sentence}}
{{#Screenshot}}<div class="tm-sec tm-shot">{{Screenshot}}</div>{{/Screenshot}}
</div>`;
/* 2026-12-31 (users: 「导入 Anki 的单词句子能不能自动播放」). The cards carry <audio> players, not [sound:] tags: MeguLit's own review turns
   the card in Anki too (guiShowAnswer), and Anki would play over it. So playing on turn is a switch (ankiAutoplay, off by default) that
   lives in the back template: cards already in Anki follow it, and no note, media file or schedule is touched.
   The Anki MeguLit keeps hidden stays silent. Qt is not told that its window was hidden from outside, so document.hidden stays false there
   (measured in Anki, 2026-12-31); what a hidden window never has is the keyboard. On the desktop the card therefore plays when it has the
   focus. Anki gives it the focus right after turning it, also when the button in the bar below was clicked, so that moment is waited for.
   Anki on a phone has no hidden window and is not asked. */
const PLAY=`
<script>
(function () {
  if (document.hidden) return;
  var desktop = /QtWebEngine/.test(navigator.userAgent);
  var clips = [].slice.call(document.querySelectorAll('.tm-play audio'));
  function next() {
    var clip = clips.shift();
    if (!clip) return;
    clip.onended = next;
    var started = clip.play();
    if (started && started.catch) started.catch(next);
  }
  if (!desktop || document.hasFocus()) return next();
  window.addEventListener('focus', next, { once: true });
  setTimeout(function () { window.removeEventListener('focus', next); }, 1000);
})();
</script>`;
const backOf=config=>config.ankiAutoplay?BACK+PLAY:BACK;
const CSS=`.card{font-family:"Hiragino Mincho ProN","Yu Mincho","Noto Serif JP","Source Han Serif",serif;font-size:22px;text-align:left;color:#222;background:#fafafa}
.card.nightMode,.nightMode .card{color:#e8e8e8;background:#2c2c2c}
.tm-card{max-width:680px;margin:18px auto;border:1px solid rgba(140,140,140,.35);border-radius:10px;overflow:hidden}
.tm-head{position:relative;display:flex;align-items:center;justify-content:center;padding:26px 64px;min-height:44px}
.tm-word{font-size:42px;letter-spacing:.04em}
.tm-pitch{font-size:.55em;margin-left:2px;vertical-align:super;opacity:.9}
.tm-head .tm-pitch{font-size:22px}
.tm-search{position:absolute;left:16px;top:50%;transform:translateY(-50%);text-decoration:none;font-size:22px}
.tm-head .tm-play{position:absolute;right:16px;top:50%;transform:translateY(-50%)}
.tm-sec{border-top:1px solid rgba(140,140,140,.35);padding:14px 18px}
.tm-reading{font-size:30px;margin-bottom:8px}
.tm-mean{font-size:21px;line-height:1.6}
.tm-pos{margin-right:6px}
.tm-ex{display:flex;align-items:center;gap:6px;font-size:24px;line-height:2.1;margin:2px 0}
.tm-ex .tm-jp{flex:1}
.tm-dim{color:#8c8c8c}
.tm-tag{color:#8c8c8c;margin-right:4px;white-space:nowrap}
.tm-tr{color:#8c8c8c;font-size:21px;line-height:1.7;margin:0 0 6px}
.tm-hl{color:#f0883e;font-weight:600}
.tm-src{color:#8c8c8c;font-size:15px;text-align:right;margin-top:4px}
ruby rt{font-size:.5em;opacity:.85}
.tm-shot img{display:block;max-width:100%;height:auto;margin:0 auto;border-radius:6px}
.tm-hl rt{color:#f0883e}
.replay-button{color:inherit}.replay-button svg{width:40px;height:40px}`;
/* Every front, back and styling MeguLit has given its note type, as hashes. One of these is MeguLit's own text and is brought up to date;
   anything else was written by the user in Anki and is never replaced. A change to FRONT, BACK, PLAY or CSS adds its new hash here and
   keeps the old ones (validation/anki-template-kept.test.cjs). */
const RELEASED={
 Front:['6d680ac98d57bb28'],
 Back:['f097ad3d29d9c56c','bec9eebe1b7d550f','d832eea4f3a4c4ac',/* with PLAY */'6812134b6f2fa13f','f51b2c8457659b24'],
 css:['3a01b66aa84a43b5','98a8f57fc3ccbedc']};
const textHash=text=>createHash('sha256').update(String(text??'').replace(/\r\n/g,'\n').trim()).digest('hex').slice(0,16);
const isReleased=(part,text)=>RELEASED[part].includes(textHash(text));
/* The note type MeguLit creates in the user's Anki and keeps up to date (fields, front and back, styling). MeguLit is its name;
   the early ToMe demo named it ToMe (or by its first code name, below), and a user whose cards are in one of those keeps using it: it is maintained
   the same way and never renamed, moved or emptied. No screen offers the old names. */
const ownModel=name=>['MeguLit','ToMe',legacyNamespace+'_megumin'].includes(String(name||''));
const html=s=>String(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])).replace(/\n/g,'<br>');
const plainText=v=>String(v?.value??v??'').replace(/<br\s*\/?>/gi,'\n').replace(/<[^<>]*>/g,'').replace(/&nbsp;|\u00a0/gi,' ').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;|&apos;|&#x27;/gi,"'").replace(/&amp;/g,'&').trim();
// Native Anki queues [sound:] tags automatically. MeguLit notes use a
// manual player so showing or grading a card never starts the media.
const audioField=(name,manual)=>manual?'<audio controls preload="none" src="'+name+'"></audio>':'[sound:'+name+']';
const sentenceDigest=(data,language='')=>createHash('sha256').update(language?language+'\0'+data:data).digest('hex').slice(0,16);
const meaningField=(word,extra)=>html(word.meaning)+(extra.aiNote?.text?'<div class="megulit-ai-note"><br><b>'+(extra.aiNote.kind==='summary'?'AI 归纳义项':'AI 上下文解释')+'</b><br>'+html(extra.aiNote.text)+'</div>':'');
/* What a failure means for a card on its way (services/card-queue.cjs). ANKI_UNREACHABLE: nothing is known to be wrong with the card, it can
   go again later as it is (busy: Anki answers but has no collection open: starting, syncing, choosing a profile). ANKI_REFUSED: Anki, or
   what is set up in it, says no to it. */
const failed=(code,message,more)=>Object.assign(Error(message),{code,...more});
const unreachable=(message,more)=>failed('ANKI_UNREACHABLE',message,more),refused=(message,kind)=>failed('ANKI_REFUSED',message,{kind});
const NO_COLLECTION=/\b(?:collection|decks|models|scheduler|database|media) (?:is|are) not available|CollectionNotOpen|collection (?:is )?not open/i;
class Anki{
 constructor(fetcher=fetch,{mediaDir=''}={}){this.fetch=fetcher;this.pending=new Map();this.mediaDir=mediaDir;this.upgradedModels=new Set();this.fixedModels=new Set();}
 async call(config,action,params={},{timeout=15000}={}){const c=cleanV4(config);let response;try{response=await this.fetch(c.ankiUrl,{method:'POST',redirect:'error',signal:AbortSignal.timeout(timeout),headers:{'Content-Type':'application/json'},body:JSON.stringify({action,version:6,params})});}catch(e){const code=e?.cause?.code||e?.name||'';if(code==='ECONNREFUSED'){/* tell the two causes apart when the add-on folder can be read */const installed=require('./anki-process.cjs').ankiConnectInstalled?.();if(installed===false)throw unreachable('没装 AnkiConnect 插件：在 Anki 里点 工具 → 插件 → 获取插件，输入代码 2055492159，装完重启 Anki');throw unreachable('连不上 '+c.ankiUrl+'：Anki 没打开，或没装 AnkiConnect 插件（插件代码 2055492159，装完要重启 Anki）');}if(code==='TimeoutError')throw unreachable('AnkiConnect 超时：Anki 可能卡在弹窗或同步中');throw unreachable('连接 AnkiConnect 失败（'+(code||e.message)+'）：检查地址 '+c.ankiUrl);}if(!response.ok)throw unreachable('AnkiConnect HTTP '+response.status);let b;try{b=await response.json();}catch{}if(b?.error){const text='AnkiConnect：'+String(b.error).slice(0,200);throw NO_COLLECTION.test(b.error)?unreachable(text,{busy:true}):refused(text,/duplicate/i.test(b.error)?'DUPLICATE':'');}if(!b||!Object.hasOwn(b,'result'))throw unreachable('无效的 AnkiConnect 响应');/* keep MeguLit's own copy of the clips it stores, so cards play them without Anki */if(action==='storeMediaFile'&&this.mediaDir)require('./anki-media-cache.cjs').write(this.mediaDir,params.filename,params.data);return b.result;}
 // Card state + review history for every note in the word book, for the statistics page.
 async stats(config){const c=cleanV4(config),quote=v=>'"'+v.replace(/\\/g,'\\\\').replace(/"/g,'\\"')+'"';
  const ids=await this.call(c,'findNotes',{query:'deck:'+quote(c.ankiDeck)+' note:'+quote(c.ankiModel)}),notes=[];
  const batchSize=5000;
  for(let i=0;i<ids.length;i+=batchSize)notes.push(...await this.statsBatch(c,ids.slice(i,i+batchSize)));
  return notes;
 }
 async statsBatch(c,ids){
  const notes=await this.call(c,'notesInfo',{notes:ids}),cardIds=notes.flatMap(n=>n.cards||[]);
  const cards=cardIds.length?await this.call(c,'cardsInfo',{cards:cardIds}):[],byId=new Map(cards.map(x=>[x.cardId,x]));
  const reviews=cardIds.length?await this.call(c,'getReviewsOfCards',{cards:cardIds.map(String)}):{};
  const level=x=>{if(!x)return 0;if(x.type===0||x.queue===0)return 0;if(x.type===1||x.type===3||x.queue===1||x.queue===3)return 1;const ivl=Number(x.interval)||0;return ivl>=21?4:ivl>=7?3:2;};
  return notes.map(n=>{const cs=(n.cards||[]).map(id=>byId.get(id)).filter(Boolean);const key=plainText(n.fields?.StudyKey);return {noteId:n.noteId,word:plainText(n.fields?.Word),...(key&&{studyKey:key,studyLanguage:plainText(n.fields?.StudyLanguage)}),reading:plainText(n.fields?.WordReading)||plainText(n.fields?.Reading)||plainText(n.fields?.IPA)||plainText(n.fields?.Pronunciation)||plainText(n.fields?.Pinyin),sentence:plainText(n.fields?.Sentence),status:cs.length?Math.max(...cs.map(level)):0,reviews:(n.cards||[]).flatMap(id=>(reviews[String(id)]||[]).map(r=>Number(r.id)).filter(Number.isFinite))};});
 }
 async status(c){return {version:await this.call(c,'version'),decks:await this.call(c,'deckNames'),models:await this.call(c,'modelNames')};}
 async sync(word,config,audio,extra={}){
  if(word?.studyLanguage&&require('./study-languages.cjs').base(word.studyLanguage)!=='ja')return require('./study-anki.cjs').sync(this,word,config,audio,extra);
  const c=cleanV4(config);if(!word?.surface||!word?.reading)throw Error('当前词没有确定读音，无法制卡');const id=noteKey(word),lock=JSON.stringify([c.ankiUrl,c.ankiDeck,c.ankiModel,id]);if(this.pending.has(lock))return this.pending.get(lock);const job=this.save(word,c,audio,id,extra).finally(()=>this.pending.delete(lock));this.pending.set(lock,job);return job;}
 /* The word's own note: in the language's deck and the ones below it, otherwise wherever the user has moved it (the newest, when an earlier
    choice of deck left several). */
 async findScopedNotes(word,config,id=noteKey(word)){
  const c=cleanV4(config),model=' note:'+noteQuote(c.ankiModel);
  const here=await this.call(c,'findNotes',{query:tagQuery(id)+' deck:'+noteQuote(c.ankiDeck)+model});
  if(!Array.isArray(here)||here.length)return here;
  const moved=await this.call(c,'findNotes',{query:tagQuery(id)+model});
  return Array.isArray(moved)&&moved.length>1?[Math.max(...moved)]:moved;
 }
 /* The deck a new note goes to. Anki gives a deck it makes its Default preset (new cards a day, steps, FSRS); the levels made here below the
    user's own deck (core/anki-deck.cjs: 「…::游戏」) take that deck's preset instead, as cards put straight into it had before. A deck that is
    there already keeps whatever preset it has. */
 async ensureDeck(config,deck,parent){
  const c=cleanV4(config),fold=name=>String(name).normalize('NFKC').toLowerCase();
  let known=null;try{known=await this.call(c,'deckNames');}catch{}
  const have=new Set((Array.isArray(known)?known:[]).map(fold));if(have.has(fold(deck)))return;
  await this.call(c,'createDeck',{deck});if(!Array.isArray(known))return; // which decks are new is not known: Anki's own choice stays
  const top=String(parent||'').split('::'),levels=deck.split('::');
  if(!parent||levels.length<=top.length||fold(levels.slice(0,top.length).join('::'))!==fold(parent))return;
  const made=levels.map((_,i)=>levels.slice(0,i+1).join('::')).slice(top.length).filter(name=>!have.has(fold(name)));
  try{const preset=await this.call(c,'getDeckConfig',{deck:parent});if(made.length&&Number.isSafeInteger(preset?.id))await this.call(c,'setDeckConfigId',{decks:made,configId:preset.id});}
  catch{} // an AnkiConnect without these leaves Anki's own choice: the card is saved all the same
 }
 async prepareModel(config,{fixReadings=true}={}){const c=cleanV4(config),models=await this.call(c,'modelNames'),own=ownModel(c.ankiModel);
  const model=JSON.stringify([c.ankiUrl,c.ankiModel,c.ankiAutoplay]);
  if(!models.includes(c.ankiModel)){if(!own)throw refused('所选笔记类型不存在，请先在 Anki 中创建','MODEL');await this.call(c,'createModel',{modelName:c.ankiModel,inOrderFields:[...fields,...extraFields],css:CSS,cardTemplates:[{Name:'日本語',Front:FRONT,Back:backOf(c)}]});this.upgradedModels.add(model);}
  let available=await this.call(c,'modelFieldNames',{modelName:c.ankiModel});
  if(fields.some(f=>!available.includes(f)))throw refused('笔记类型缺少需要字段：'+fields.join(', '),'FIELDS');
  if(own&&!this.upgradedModels.has(model)){for(const f of extraFields)if(!available.includes(f)){await this.call(c,'modelFieldAdd',{modelName:c.ankiModel,fieldName:f,index:available.length});available=[...available,f];}if(await this.refreshTemplate(c).then(()=>true,()=>false))this.upgradedModels.add(model);}
  if(fixReadings&&own&&available.includes('WordReading')&&!this.fixedModels.has(model)){this.fixedModels.add(model);this.fixReadings(c).catch(()=>{});}
  return {available,owned:own};
 }
 /* Brings the parts of the card that are still MeguLit's own up to date. A part the user edited stays exactly as it is, and when Anki cannot
    say what is there, nothing is written (the next card tries again). */
 async refreshTemplate(c,parts=['Front','Back','css']){
  const [name,card]=Object.entries(await this.call(c,'modelTemplates',{modelName:c.ankiModel})||{})[0]||[],latest={Front:FRONT,Back:backOf(c)};let changed=false;
  if(name){
   const next={Front:card.Front,Back:card.Back};for(const part of ['Front','Back'])if(parts.includes(part)&&isReleased(part,card[part]))next[part]=latest[part];
   if(next.Front!==card.Front||next.Back!==card.Back){await this.call(c,'updateModelTemplates',{model:{name:c.ankiModel,templates:{[name]:next}}});changed=true;}
  }
  if(parts.includes('css')){
   const css=(await this.call(c,'modelStyling',{modelName:c.ankiModel}))?.css;
   if(css!==CSS&&isReleased('css',css)){await this.call(c,'updateModelStyling',{model:{name:c.ankiModel,css:CSS}});changed=true;}
  }
  return changed;
 }
 // The switch was turned: MeguLit's own note type gets the matching back at once, without waiting for the next card.
 async applyAutoplay(config){
  const c=cleanV4(config);if(!ownModel(c.ankiModel)||!(await this.call(c,'modelNames')).includes(c.ankiModel))return false;
  return this.refreshTemplate(c,['Back']);
 }
 /* the back the user wrote, for the settings page: null while it is MeguLit's own; autoplay: whether theirs plays by itself */
 async editedBack(config){
  const c=cleanV4(config);if(!ownModel(c.ankiModel))return null;
  const card=Object.values(await this.call(c,'modelTemplates',{modelName:c.ankiModel})||{})[0];
  return typeof card?.Back!=='string'||isReleased('Back',card.Back)?null:{autoplay:card.Back.includes("querySelectorAll('.tm-play audio')")};
 }
 // Existing MeguLit notes follow the same reading rule: katakana readings become hiragana, kana-only words drop it.
 async fixReadings(c){
  const quote=s=>'"'+s.replace(/\\/g,'\\\\').replace(/"/g,'\\"')+'"',ids=await this.call(c,'findNotes',{query:'note:'+quote(c.ankiModel)});let changed=0;
  for(let i=0;i<ids.length;i+=200){
   for(const n of await this.call(c,'notesInfo',{notes:ids.slice(i,i+200)})){
    const word=String(n.fields?.Word?.value||'').replace(/<[^>]*>/g,''),current=String(n.fields?.WordReading?.value??'');if(!n.fields?.WordReading)continue;
    const want=answerReading(word,current);if(want===current)continue;
    try{await this.call(c,'updateNoteFields',{note:{id:n.noteId,fields:{WordReading:want}}});changed++;}catch{}
   }
  }
  return changed;
 }
 async storeMedia(c,id,audio,extra,available,owned,values){
  // Game window picture taken for this card (answer side).
  if(extra.screenshot&&available.includes('Screenshot')){const name='megulit_p_'+createHash('sha256').update(extra.screenshot).digest('hex').slice(0,16)+'.jpg';await this.call(c,'storeMediaFile',{filename:name,data:extra.screenshot});values.Screenshot='<img src="'+name+'">';}
  // The game's own voice for the line when it was recorded, otherwise the synthesized sentence.
  if(extra.sentenceAudio&&available.includes('SentenceAudio')){const name=(extra.gameAudio?'megulit_g_':'megulit_s_')+sentenceDigest(extra.sentenceAudio.data,extra.studyLanguage)+(extra.sentenceAudio.ext||'.wav');await this.call(c,'storeMediaFile',{filename:name,data:extra.sentenceAudio.data});
   if(extra.scriptVoice)require('./anki-media-cache.cjs').markScript(this.mediaDir,name);
   values.SentenceAudio=audioField(name,owned);}
  if(audio){const filename='megulit_'+id+'_'+createHash('sha256').update(audio.data).digest('hex').slice(0,12)+'.wav';await this.call(c,'storeMediaFile',{filename,data:audio.data});values.Audio=audioField(filename,owned);}
 }
 async save(word,c,audio,id,extra={}){const {available,owned}=await this.prepareModel(c);
  const quote=noteQuote,tag='megulit::'+id;
  let found=await this.findScopedNotes(word,c,id),renamed=false;
  const rawWord=String(word.base||word.surface||'').trim();
  if(!found.length&&!word.cardKey){
   const rawReading=String(word.reading||''),trimmed=rawReading.trim(),said=String(word.saidReading||'').trim();
   for(const altReading of new Set([trimmed,hiragana(trimmed),katakana(trimmed),said,hiragana(said),katakana(said)])){
    if(!altReading||altReading===rawReading)continue;
    const altId=createHash('sha256').update(JSON.stringify([rawWord,altReading])).digest('hex');
    const altFound=await this.findScopedNotes(word,c,altId);
    if(altFound.length){found=altFound;renamed=true;break;}
   }
  }
  if(found.length>1)throw refused('找到多个同步词条，请先在 Anki 中消除重复笔记','REPEATED');
  let allowDuplicate=false;
  if(!found.length){
   if(word.cardKey)allowDuplicate=true;
   else{
    const htmlWord=html(rawWord),wordQuery=htmlWord!==rawWord?'(Word:'+quote(rawWord)+' OR Word:'+quote(htmlWord)+')':'Word:'+quote(rawWord);
    const sameWordIds=await this.call(c,'findNotes',{query:'note:'+quote(c.ankiModel)+' '+wordQuery});
    if(sameWordIds.length){
     const [inDeckList,cardKeyList]=await Promise.all([
      this.call(c,'findNotes',{query:'deck:'+quote(c.ankiDeck)+' note:'+quote(c.ankiModel)+' '+wordQuery}),
      this.call(c,'findNotes',{query:cardKeyTag+' note:'+quote(c.ankiModel)+' '+wordQuery}),
     ]);
     const inDeckIds=new Set(inDeckList),cardKeyIds=new Set(cardKeyList),exact=[];
     for(let i=0;i<sameWordIds.length;i+=500){
      const infos=await this.call(c,'notesInfo',{notes:sameWordIds.slice(i,i+500)});
      for(const n of infos)if((!n.modelName||n.modelName===c.ankiModel)&&plainText(n.fields?.Word)===rawWord)exact.push(n);
     }
     if(exact.length){
      const inDeck=exact.filter(n=>inDeckIds.has(n.noteId)&&!cardKeyIds.has(n.noteId));
      const hasKanji=KANJI.test(rawWord),wantReading=hiragana(String(word.reading||'').trim());
      const readingOf=n=>hiragana(plainText(n.fields?.WordReading)||plainText(n.fields?.Reading));
      const same=inDeck.find(n=>{const r=readingOf(n);return hasKanji?(r!==''&&r===wantReading):(r===''||r===wantReading);});
      if(same)return {id:same.noteId,updated:false,screenshotAttached:false};
      const deckClear=!inDeck.length||(hasKanji&&wantReading&&inDeck.every(n=>{const r=readingOf(n);return r!==''&&r!==wantReading;}));
      if(deckClear)allowDuplicate=true;
     }
    }
   }
  }
  const values={Word:html(word.base||word.surface),Pitch:circled(word.pitch),PartOfSpeech:html(word.pos),Meaning:meaningField(word,extra),Sentence:html(word.sentence),Audio:''};
  if(available.includes('SentenceFurigana'))values.SentenceFurigana=extra.sentenceHtml||'';if(available.includes('SentenceTranslation'))values.SentenceTranslation=html(extra.translation||'');{/* sentence card: game title and where the translation came from (human first) */const f=require('../services/learning-insights.cjs').ankiSentenceFields({translation:extra.translation,translationSource:extra.translationSource,gameTitle:extra.gameTitle},available);if('Game' in f)values.Game=html(f.Game);if('TranslationSource' in f)values.TranslationSource=html(f.TranslationSource);}if(available.includes('SentenceAudio'))values.SentenceAudio='';
  if(available.includes('Screenshot'))values.Screenshot='';
  // E215.6 (user): the answer shows the word's reading under the word, as common decks do.
  if(available.includes('WordReading'))values.WordReading=word.noReading?'':html(answerReading(word.base||word.surface,word.reading));
  await this.storeMedia(c,id,audio,extra,available,owned,values);
  if(found.length){if(!audio)delete values.Audio;if(!values.Pitch)delete values.Pitch;
   /* The sentence's voice, picture, translation and game belong to that sentence: they are kept only while the card keeps it.
      Mining the same word from another line used to show the new sentence with the old line's voice and screenshot. */
   let same=true;try{
    const [info]=await this.call(c,'notesInfo',{notes:[found[0]]});
    const old=info?.fields?.Sentence?.value,game=info?.fields?.Game?.value;
    if(typeof old==='string')same=old.trim()===values.Sentence.trim();
    if(game&&values.Game&&game.trim()!==values.Game.trim())same=false;
   }catch{}
   if(same){if(!extra.sentenceAudio&&!extra.clearSentenceAudio)delete values.SentenceAudio;if(!extra.screenshot)delete values.Screenshot;if(!extra.translation){delete values.SentenceTranslation;delete values.TranslationSource;}if(!extra.gameTitle)delete values.Game;}
   else for(const k of ['SentenceAudio','Screenshot','SentenceTranslation','TranslationSource','Game'])if(available.includes(k)&&!(k in values))values[k]='';await this.call(c,'updateNoteFields',{note:{id:found[0],fields:values}});
   if(renamed)await this.call(c,'addTags',{notes:found,tags:tag}).catch(()=>{}); // found under the reading it used to have; the card itself is saved
   return {id:found[0],updated:true,screenshotAttached:!!extra.screenshot&&available.includes('Screenshot')};}
  /* extra.place: the deck and tags core/anki-deck.cjs chose when the card was made */
  const at=extra.place,deckName=at?.keep?require('./anki-deck.cjs').settle(at,await this.call(c,'deckNames')):at?.deck||c.ankiDeck;
  await this.ensureDeck(c,deckName,at?.parent||c.ankiDeck);
  const tags=['megulit_megumin',tag,...(word.cardKey?['megulit::cardkey']:[]),...(at?.tags||[])];
  const note=await this.call(c,'addNote',{note:{deckName,modelName:c.ankiModel,fields:values,options:{allowDuplicate},tags}});if(!note)throw refused('Anki 未创建笔记');return {id:note,updated:false,screenshotAttached:!!extra.screenshot&&available.includes('Screenshot')};
 }
}
module.exports={Anki,noteKey,ownModel,meaningField,sentenceDigest,answerReading,hiragana,fields,extraFields,html,circled,FRONT,BACK,PLAY,CSS,isReleased};
