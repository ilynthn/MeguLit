// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {language,order,base} = require('../core/study-languages.cjs');
const {resolveOptions} = require('../core/providers.cjs');
const chain = require('./translation-chain.cjs');
const {wordless} = require('../core/translation-format.cjs');
const {isBody,ScriptLineSync} = require('../core/script-line-sync.cjs');

function choice(reader) {
  const selected = reader.runtime?.launchChoice;
  if (!selected || selected.mode !== 'learn' || selected.id !== reader.gameId) return null;
  const languages = order(selected.languages);
  return languages && {...selected,languages};
}
function awaitingGame(reader) {
  const selected = reader.runtime?.launchChoice;
  return !reader.gameId && !!reader.pendingLines && selected?.mode === 'learn' && !!order(selected.languages);
}
// A model used solely for reading two tracks must not opt the hook into
// semantic filtering. Reuse its worker and cache without advancing its cursor.
function bind(reader, exe, profile) {
  const hooks = reader.gal?.hooks;
  if (hooks) {
    const launch=reader.runtime?.launchChoice;
    hooks.studyBody=exe&&choice(reader) ? text=>{
      if (reader.runtime.launchChoice!==launch || reader.gal?.hooks!==hooks || !reader.active() || reader.gameId!==launch.id) return false;
      const row=require('./language-source.cjs').languageRow(reader,text,'body');
      if (!row || row.machine || row.filled) return false;
      // Native frames can end with a layout newline. Preserve internal spaces.
      const observed=String(text).trim().normalize('NFC');
      const equals=value=>typeof value==='string'&&value.trim().normalize('NFC')===observed;
      if (equals(row.text) && (language(row.lang)||language(launch.inventory?.current))) return true;
      return Object.entries(row.langs||{}).some(([tag,value])=>equals(value) && language(tag));
    } : null;
  }
  if (!exe || !choice(reader) || !profile || hooks?.semanticBinding?.id || hooks?.scriptSync) {
    reader.studyModel = reader.studyLoading = reader.studyScript = null;
    return;
  }
  const holder = reader.studyModel ||= {
    setScriptModel(scripts) {
      if (reader.studyModel === this) reader.studyScript = scripts && new ScriptLineSync(scripts);
    }
  };
  const work = require('./script-model.cjs').bind(holder,reader.root,exe,
    {...profile,source:{...profile.source,scriptSemantics:true}},false,true,choice(reader));
  if (work && holder.semanticBinding?.id) {
    reader.studyLoading = work;
    const done = () => { if (reader.studyLoading === work) reader.studyLoading = null; };
    work.then(done,done);
  }
}

/* These are clues about a particular spoken line, never an inventory of
   available releases. A name, a menu label or a voice track proves neither. */
function spoken(text, hint) {
  if (/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text)) return 'ja';
  if (/\p{Script=Hangul}/u.test(text)) return 'ko';
  return language(hint);
}
function track(tracks, tag) {
  if (tracks.has(tag)) return tracks.get(tag);
  if (tag === 'zh-Hans') return tracks.get('zh-CN') || tracks.get('zh');
  if (tag === 'zh-Hant') return tracks.get('zh-TW');
  if (tag !== base(tag)) return null;
  const variants = [...tracks.keys()].filter(k => base(k) === tag);
  return tracks.get(variants.find(k=>k==='zh-Hans') || variants[0]);
}
function authored(reader, selected, text, role='body', fields) {
  const hooks = reader.gal?.hooks;
  const row = require('./language-source.cjs').languageRow(reader,text,role,fields);
  const tracks = new Map();
  const add = (tag,value,source) => {
    tag = language(tag);
    if (tag && typeof value === 'string' && value.trim() && value.length <= 4000 && !tracks.has(tag))
      tracks.set(tag,{text:value,source});
  };
  const original = row?.text || text;
  const primary = language(row?.lang) || spoken(original, selected.inventory?.current);
  add(primary, original, 'script');
  if (!row?.machine && !row?.filled) {
    for (const [tag,value] of Object.entries(row?.langs || {})) {
      if (value !== original) add(tag, value, row.official ? 'official' : 'script');
    }
  }
  /* The old reader also has bilingual containers and verified patch/original
     pairs. A remembered machine translation is never an authored track. */
  if ((role!=='choice'||row) && primary === 'ja' && selected.languages.some(tag=>base(tag)==='zh') && !track(tracks,'zh')) {
    const result = {};
    const value = role === 'choice' ? hooks?.officialTranslation?.(text,'choice',row?.id)
      : hooks?.scriptTranslation?.(text,result,'body');
    if (value && value !== original && ['script','official','patch','group'].includes(result.source || 'official'))
      add('zh', value, result.source || 'official');
    if (!track(tracks,'zh') && role==='body') {
      const human = reader.humanLine?.(text);
      if (human && ['group','official'].includes(human.source)) add('zh',human.text,human.source);
    }
  }
  return {original,primary,tracks,row};
}

/* A missing edition is not consent to send the line to another provider.
   Use only an explicitly configured translator, including its prompt and local
   runtime. Do not enqueue the legacy chain's other APIs or free MT. */
async function translate(reader, text, sourceLanguage, targetLanguage, current) {
  const prefs = reader.prefs();
  if (!sourceLanguage || !prefs.provider || prefs.enabled === false || !current()) return {state:'unverified'};
  // Older dictionary-only saves could write the default provider without a
  // corresponding translation profile. Do not promote that to consent.
  if (prefs.provider==='google' && reader.folder && !Object.hasOwn(require('../core/json-file.cjs').read(
    require('node:path').join(reader.folder,'translation-profiles.json'))||{},'google')) return {state:'unverified'};
  if (wordless(text)) return {text,source:'script',provider:''};
  const options = resolveOptions({...prefs,sourceLanguage,targetLanguage,detached:true,
    translationPrompt:reader.workPrompt || '',gameMemory:reader.gameMemoryView?.()});
  reader.loadKeys();
  if (chain.isLocal(options.provider)) await reader.localReady(options,null,current);
  if (!current()) return null;
  const answer = await reader.translator().translate(text,options,current);
  if (!answer?.trim()) return {state:'failed'};
  return {text:answer.trim(),source:chain.sourceOf(options),provider:options.provider};
}

function cancel(reader) {
  reader.studyTurn = null;
  reader.studyLine = null;
  reader.studyDeferred = null;
  reader.studyPreview = null;
}
function projection(message, studyLine) {
  return {...message,hookSource:studyLine.text,studyLine,
    ...(studyLine.original !== studyLine.text && {hookSourceColors:[],hookSourceRuby:[],hookSourceReadings:[],hookScriptReading:false})};
}
function restore(reader, state) {
  if (state?.hookChoices) state=require('./study-choices.cjs').packet(reader,choice(reader),state);
  if (!state?.hookSource || (!choice(reader) && !awaitingGame(reader))) return state;
  const line = reader.studyLine;
  return line && line.original === state.hookSource && line.hookSequence === state.hookSequence
    ? projection(state,line) : {...state,hookSource:''};
}
function needed(reader, selected, languages, sourceLanguage) {
  if (reader.studyNotice?.choice !== reader.runtime.launchChoice)
    reader.studyNotice = {choice:reader.runtime.launchChoice,asked:new Set()};
  const source=language(sourceLanguage),key=target=>source+'>'+target;
  const wanted = languages.filter(l=>!reader.studyNotice.asked.has(key(l)));
  if (!wanted.length) return;
  for (const l of wanted) reader.studyNotice.asked.add(key(l));
  reader.emit('study-language-needed',{id:selected.id,languages:wanted,status:'unverified',
    sourceLanguage:source,targets:languages,mode:'learn'});
}
// A newly verified local table supersedes even an in-flight translation. Only
// project the existing event again, without appending to the hook log or
// advancing the script, and invalidate the old per-option request.
function installed(reader,launch) {
  if (!reader || reader.runtime?.launchChoice!==launch || reader.gameId!==launch.id || !reader.active()) return;
  const hooks=reader.gal?.hooks,menu=reader.studyMenu,state=hooks?.state;
  reader.studyTurn?.refresh?.();
  if (menu && menu.launch===launch && menu.hooks===hooks && state?.hookChoices?.items?.length) {
    reader.studyMenu=null;
    const update={hookChoices:state.hookChoices,hookSequence:state.hookSequence};
    reader.emit('reader-event',require('./study-choices.cjs').packet(reader,choice(reader),update));
  }
}
function present(reader, message, selected) {
  if ('hookChoices' in message || reader.studyMenu) message=require('./study-choices.cjs').packet(reader,selected,message);
  if (message.hookSourcePreview === false && !('hookSource' in message) &&
      message.hookActive !== false && selected && reader.studyPreview) {
    message = {...reader.studyPreview,...message};
  }
  if (message.hookSource && awaitingGame(reader)) {
    // The first event can precede process-to-library binding. Never let the
    // previous game's language or its default translator handle that event.
    reader.studyDeferred = message;
    reader.emit('reader-event',{...message,hookSource:''});
    return;
  }
  if (!message.hookSource || !selected || message.hookActive === false ||
      (message.hookScriptFields?.kind && message.hookScriptFields.kind !== 'unknown' && !isBody(message.hookScriptFields))) {
    if ('hookSource' in message || message.hookActive === false) cancel(reader);
    reader.emit('reader-event',message);
    return;
  }
  const turn = reader.studyTurn = {};
  reader.studyPreview = message.hookSourcePreview ? message : null;
  const launch = reader.runtime.launchChoice, generation = reader.visualGeneration;
  const current = () => reader.studyTurn === turn && reader.active() && reader.runtime.launchChoice === launch &&
    reader.gameId === selected.id && reader.visualGeneration === generation;
  const [study,assist] = selected.languages;
  const original = message.hookSource, hookSequence = message.hookSequence;
  const publish = (top,bottom,displayLanguage=study) => {
    if (!current()) return;
    if (turn.top) {top=turn.top;displayLanguage=study;}
    if (turn.bottom) bottom=turn.bottom;
    const text = top?.text || '';
    const studyLine = {original,text,hookSequence,languages:selected.languages,displayLanguage,
      source:top?.source || '',state:top?.state || 'ready',assist:bottom};
    reader.studyLine = studyLine;
    reader.gal?.compositor?.study?.(studyLine);
    /* Only the renderers see the projection. Game geometry, the hook cursor, log,
       evidence and audio references remain in the original coordinates. */
    const frame=projection(message,studyLine);
    if (turn.published && frame.hookChoices) delete frame.hookChoices;
    turn.published=true;
    reader.emit('reader-event',frame);
  };
  const project = () => {
    if (!current()) return;
    const {tracks,primary,original:source} = authored(reader,selected,original,'body',message.hookScriptFields);
    const top = track(tracks,study), bottom = track(tracks,assist);
    if (top && bottom) { publish(top,bottom); return; }
    if (message.hookSourcePreview) { publish(top || {state:'pending'}, bottom || {state:'pending'}); return; }
    needed(reader,selected,selected.languages.filter(tag=>!track(tracks,tag)),primary);
    const prefs = reader.prefs();
    const ready = (a,b) => {
      if (a?.text) return publish(a,b);
      // The game has hidden this dialogue. Keep it legible while explaining
      // that there is no verified version yet. Never tokenize it as the target.
      publish({text:original,source:'original',state:a?.state || 'unverified'},
        b?.text===original ? {} : b,language(selected.inventory?.current) || (source===original ? primary : ''));
    };
    turn.refresh=()=>{
      if (!current()) return;
      const line=reader.studyLine;
      if (line?.original!==original || line.hookSequence!==hookSequence) return;
      const updated=authored(reader,selected,original,'body',message.hookScriptFields);
      turn.top=track(updated.tracks,study);
      turn.bottom=track(updated.tracks,assist);
      if (turn.top||turn.bottom) publish(line,line.assist,line.displayLanguage);
    };
    if (!primary || !prefs.provider || prefs.enabled === false) {
      ready(top || {state:'unverified'}, bottom || {state:'unverified'});
      return;
    }
    const missing = tag => translate(reader,source,primary,tag,current).catch(()=>({state:'failed'}));
    let lower = bottom || {state:'pending'};
    publish(top || {state:'pending'},lower);
    if (!top) missing(study).then(value=>ready(value,lower));
    if (!bottom) missing(assist).then(value => {
      if (!current() || !value || turn.bottom) return;
      lower = value;
      const line = reader.studyLine;
      if (!line?.text || line.text === value.text) return;
      reader.studyLine = {...line,assist:value};
      reader.gal?.compositor?.study?.(reader.studyLine);
      reader.emit('reader-event',{type:'call',method:'studyAssist',args:[hookSequence,line.text,value]});
    });
  };
  const hooks = reader.gal?.hooks;
  const pending = hooks?.semanticPending ? hooks.semanticBinding?.work : reader.studyLoading;
  if (pending) {
    publish({state:'pending'}, {state:'pending'});
    pending.then(project,project);
  } else project();
}

function choices(reader, selected, items, request) {
  return require('./study-choices.cjs').translate(reader,selected,items,request);
}
module.exports = {choice,awaitingGame,bind,authored,track,translate,needed,present,cancel,restore,choices,installed};
