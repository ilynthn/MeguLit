// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {createHash}=require('node:crypto');
const {cleanV4}=require('./v4-config.cjs');
const {language,base}=require('./study-languages.cjs');
const {html,CSS,meaningField}=require('./anki.cjs');

// No discovery, migration or repair of existing Japanese note types here.
// Names are stable across UI locales and do not make subdecks of a user's deck.
const profiles={
  en:{name:'English',reading:'IPA',fields:['IPA','SurfaceIPA','Forms']},
  ko:{name:'한국어',reading:'Pronunciation',fields:['Pronunciation','SurfacePronunciation','Conjugation'],displayField:'Inflection'},
  zh:{name:'中文',reading:'Pinyin',fields:['Pinyin','Simplified','Traditional'],displayField:'Variant'}
};
const shared=['Word','Surface','PartOfSpeech','Meaning','Audio','Sentence','SentenceAudio','SentenceTranslation',
  'Screenshot','Game','TranslationSource','StudyLanguage','AssistLanguage','Dictionary','Source','StudyKey'];
const failures={
  conflict:['该语言的 Anki 牌组或笔记类型与已有配置冲突，已停止写入','Anki deck or note type conflict. No note was written.','既存のデッキまたはノートタイプと競合したため、保存を中止しました'],
  entry:['请先选择一个已收录的学习词条','Select a dictionary entry first.','登録済みの辞書項目を先に選んでください'],
  save:['Anki 未返回有效笔记编号','Anki did not return a valid note ID.','Anki から有効なノート ID が返されませんでした']
};
function failure(code,locale){
  const err=Error(failures[code][{zh:0,en:1,ja:2}[locale]??0]);
  err.code='STUDY_ANKI_'+code.toUpperCase();
  return err;
}
function target(config,tag,locale) {
  const code=base(language(tag));
  if(!code||code==='ja')throw failure('entry',locale);
  const p=profiles[code]||{name:code.toUpperCase(),reading:'Pronunciation',fields:['Pronunciation']};
  const c=cleanV4(config),ankiDeck='MeguLit · '+p.name,ankiModel='MeguLit ('+code+')';
  const same=(a,b)=>a.trim().normalize('NFKC').toLowerCase()===b.normalize('NFKC').toLowerCase();
  if(same(c.ankiModel,ankiModel)||same(c.ankiDeck.split('::')[0],ankiDeck))throw failure('conflict',locale);
  const fields=[...shared,...p.fields];
  if(p.displayField)fields.push(p.displayField);
  return {...p,code,fields,config:{...c,ankiDeck,ankiModel},locale};
}
// Keep the established card structure and styling. Substitute only language fields.
// Templates and fields are sent once in createModel, never patched on an existing type.
function template(p){
  const header='<div class="tm-card">\n<div class="tm-head"><span class="tm-word">{{Word}}</span>';
  // Keep forms inside the reading block so the in-game review can move it
  // as one unit. The smaller line under the sentence belongs to the example.
  const forms=field=>'{{#'+field+'}}<div class="tm-forms tm-tr">{{'+field+'}}</div>{{/'+field+'}}';
  const reading=p.code==='en'?'{{#IPA}}/{{IPA}}/{{/IPA}}'+forms('Forms'):
    p.code==='ko'?'{{#Pronunciation}}[{{Pronunciation}}]{{/Pronunciation}}'+forms('Conjugation'):
    p.code==='zh'?'{{Pinyin}}{{#Variant}} <span class="tm-tag tm-tr">{{Variant}}</span>{{/Variant}}':'{{'+p.reading+'}}';
  const detail=p.code==='en'?'{{Surface}}{{#SurfaceIPA}} /{{SurfaceIPA}}/{{/SurfaceIPA}}':
    p.code==='ko'?'{{Surface}}{{#SurfacePronunciation}} [{{SurfacePronunciation}}]{{/SurfacePronunciation}}'+
      '{{#Inflection}} → {{Word}}{{/Inflection}}':'{{Surface}}';
  // Match Japanese ruby (half the example size), independently of the translation.
  const context=p.code==='zh'?'':'{{#Surface}}<div class="tm-ex"><span class="tm-dim" style="font-size:.5em">'+detail+'</span></div>{{/Surface}}';
  return {Name:p.name,Front:header+'</div>\n'+
    '{{#Sentence}}<div class="tm-sec"><div class="tm-ex tm-dim"><span class="tm-tag">[{{StudyLanguage}}]</span>{{Sentence}}</div></div>{{/Sentence}}\n</div>',
    Back:header+'<span class="tm-play">{{Audio}}</span></div>\n<div class="tm-sec">\n'+
      '<div class="tm-reading">'+reading+'</div>\n'+
      '<div class="tm-mean">{{#PartOfSpeech}}<span class="tm-pos">[{{PartOfSpeech}}]</span>{{/PartOfSpeech}}{{Meaning}}</div></div>\n'+
      '{{#Sentence}}<div class="tm-sec"><div class="tm-ex"><span class="tm-tag">[{{StudyLanguage}}]</span><span class="tm-jp">{{Sentence}}</span><span class="tm-play">{{SentenceAudio}}</span></div>\n'+
      context+
      '{{#SentenceTranslation}}<div class="tm-tr">{{#AssistLanguage}}<span class="tm-tag">[{{AssistLanguage}}]</span>{{/AssistLanguage}}{{SentenceTranslation}}</div>{{/SentenceTranslation}}'+
      '{{#Game}}<div class="tm-src">{{Game}}{{#TranslationSource}} · {{TranslationSource}}{{/TranslationSource}}</div>{{/Game}}</div>{{/Sentence}}'+
      '{{#Dictionary}}<div class="tm-src">{{Dictionary}}</div>{{/Dictionary}}'+
      '{{#Screenshot}}<div class="tm-sec tm-shot">{{Screenshot}}</div>{{/Screenshot}}\n</div>'};
}
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
async function prepare(anki,p){
  const c=p.config,modelName=c.ankiModel;
  const [models,decks]=await Promise.all([anki.call(c,'modelNames'),anki.call(c,'deckNames')]);
  if(!Array.isArray(models)||!Array.isArray(decks))throw failure('conflict',p.locale);
  const conflicts=(names,name)=>names.some(x=>x!==name&&x.normalize('NFKC').toLowerCase()===name.normalize('NFKC').toLowerCase());
  if(conflicts(models,modelName)||conflicts(decks,c.ankiDeck))throw failure('conflict',p.locale);
  if(!models.includes(modelName)){
    if(decks.includes(c.ankiDeck))throw failure('conflict',p.locale);
    await anki.call(c,'createModel',{modelName,inOrderFields:p.fields,css:CSS,cardTemplates:[template(p)]});
  }
  const fields=await anki.call(c,'modelFieldNames',{modelName});
  const templates=await anki.call(c,'modelTemplates',{modelName});
  // Earlier draft models lack only their final display field. They still
  // receive their original fields and never have their template rewritten.
  const original=models.includes(modelName)&&p.displayField&&fields?.length===p.fields.length-1;
  if(!Array.isArray(fields)||(!original&&fields.length!==p.fields.length)||fields.some((f,i)=>f!==p.fields[i])||
      !templates||Object.keys(templates).length!==1||!Object.hasOwn(templates,p.name))throw failure('conflict',p.locale);
  if(!decks.includes(c.ankiDeck))await anki.call(c,'createDeck',{deck:c.ankiDeck});
  return fields;
}
async function prior(anki,p,word,key){
  const c=p.config,ids=await anki.findScopedNotes(word,c,key);
  if(!Array.isArray(ids)||ids.length>1)throw failure('conflict',p.locale);
  if(!ids.length)return null;
  const [note]=await anki.call(c,'notesInfo',{notes:ids});
  if(!Number.isSafeInteger(ids[0])||note?.noteId!==ids[0]||note.modelName!==c.ankiModel||
      note.fields?.StudyKey?.value!==key||base(note.fields?.StudyLanguage?.value)!==p.code||
      !note.tags?.includes('megulit::'+key)||!note.cards?.length)throw failure('conflict',p.locale);
  const cards=await anki.call(c,'cardsInfo',{cards:note.cards});
  if(!Array.isArray(cards)||cards.length!==note.cards.length||
      cards.some(card=>!note.cards.includes(card.cardId)||card.deckName!==c.ankiDeck))throw failure('conflict',p.locale);
  return note;
}
function variant(word,locale){
  const {surface,simplified,traditional}=word;
  if(!simplified||!traditional||simplified===traditional)return '';
  const [simple,full]={en:['Simplified','Traditional'],ja:['簡体','繁体']}[locale]||['简','繁'];
  if(surface===traditional)return '['+simple+'] '+simplified;
  if(surface===simplified)return '['+full+'] '+traditional;
  return '';
}
function valuesFor(p,word,extra,key){
  const head=p.code==='zh'?word.surface:word.base||word.surface;
  const forms=word.forms||[];
  const conjugation=p.fields.includes('Inflection')?[...forms,word.surface].filter(t=>t!==head):[word.inflection,...forms];
  const all={Word:head,Surface:word.surface,PartOfSpeech:word.pos,Sentence:word.sentence,
    SentenceTranslation:extra.translation,Game:extra.gameTitle,TranslationSource:extra.translationSource,
    StudyLanguage:language(word.studyLanguage),AssistLanguage:language(extra.assistLanguage),
    Dictionary:word.dictionary,Source:word.sourcePage,StudyKey:key,
    [p.reading]:word.lemmaReading||word.reading,SurfaceIPA:word.reading,SurfacePronunciation:word.reading,
    Forms:[...new Set([word.surface,...forms].filter(t=>t&&t!==head))].join(' · '),
    Conjugation:[...new Set(conjugation.filter(Boolean))].join(' · '),
    Inflection:word.surface!==head?word.surface+' → '+head:'',
    Simplified:word.simplified,Traditional:word.traditional,Variant:variant(word,p.locale)};
  const values=Object.fromEntries(p.fields.map(f=>[f,html(all[f])]));
  values.Meaning=meaningField(word,extra);
  return values;
}
async function save(anki,profile,word,audio,extra,key){
  const c=profile.config;
  const lock=JSON.stringify([c.ankiUrl,c.ankiModel]);
  if(!anki.pending.has(lock))anki.pending.set(lock,prepare(anki,profile).finally(()=>anki.pending.delete(lock)));
  const p={...profile,fields:await anki.pending.get(lock)};
  const old=await prior(anki,p,word,key),fields=valuesFor(p,word,extra,key);
  await anki.storeMedia(c,key,audio,{...extra,studyLanguage:word.studyLanguage},p.fields,true,fields);
  const result={screenshotAttached:!!extra.screenshot};
  if(old){
    const same=old.fields.Sentence?.value===fields.Sentence&&old.fields.Game?.value===fields.Game;
    if(!audio)delete fields.Audio;
    if(!word.sentence){
      for(const f of ['Sentence','SentenceTranslation','TranslationSource','AssistLanguage','Game','Screenshot','SentenceAudio'])delete fields[f];
      // A dictionary-only re-save keeps the previous example. Its surface
      // reading and inflection must still describe that same example.
      if(old.fields.Sentence?.value){
        for(const f of ['Surface','SurfaceIPA','SurfacePronunciation','Inflection'])delete fields[f];
        if(p.code==='zh')for(const f of ['Word','Variant'])delete fields[f];
      }
    }else if(same){
      if(!extra.clearSentenceAudio&&!extra.sentenceAudio)delete fields.SentenceAudio;
      if(!extra.screenshot)delete fields.Screenshot;
      if(!extra.translation&&old.fields.AssistLanguage?.value===fields.AssistLanguage){
        delete fields.SentenceTranslation;delete fields.TranslationSource;
      }
    }
    await anki.call(c,'updateNoteFields',{note:{id:old.noteId,fields}});
    return {...result,id:old.noteId,updated:true};
  }
  const id=await anki.call(c,'addNote',{note:{deckName:c.ankiDeck,modelName:c.ankiModel,fields,
    options:{allowDuplicate:true},tags:['megulit_megumin','megulit::'+key,'megulit::study::'+p.code]}});
  if(!Number.isSafeInteger(id)||id<=0)throw failure('save',p.locale);
  return {...result,id,updated:false};
}
function sync(anki,word,config,audio,extra){
  const p=target(config,word.studyLanguage,extra.locale);
  if(!word.surface||!word.meaning)throw failure('entry',p.locale);
  const key=/^[a-f0-9]{64}$/.test(word.studyKey)?word.studyKey:
    hash([p.code,word.base||word.surface,word.lemmaReading||word.reading,word.pos,word.dictionary]);
  const lock=JSON.stringify([p.config.ankiUrl,p.config.ankiDeck,p.config.ankiModel,key]);
  if(!anki.pending.has(lock)){
    const job=save(anki,p,word,audio,extra,key).finally(()=>anki.pending.delete(lock));
    anki.pending.set(lock,job);
  }
  return anki.pending.get(lock);
}
module.exports={target,template,sync};
