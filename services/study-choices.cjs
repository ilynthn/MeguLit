// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {language,base}=require('../core/study-languages.cjs');
const study=require('./study-dialogue.cjs');
const furigana=require('../web/reader/modules/furigana.js');
const printed=item=>item.displayText||item.text;
const identifies=(a,b)=>a&&b&&(a===b||base(a)===base(b)&&(a===base(a)||b===base(b)));
const sameText=(a,b)=>typeof a==='string'&&a.normalize('NFC').trim()===String(b).normalize('NFC').trim();
const hasReading=item=>item.hasRuby===true||item.nativeRuby===true||item.ruby===true||
  (Array.isArray(item.ruby)?item.ruby.some(v=>v?.reading):!!item.ruby?.reading)||
  !!item.readings?.some?.(r=>r?.reading);

// Keep the server's menu, not the browser's guesses at option ids. A move of
// a button is not a new menu. A different route, title, pair or option is.
function packet(reader,selected,message) {
  if (!selected||message?.type==='gameClosed'||message?.bound===false||message?.hookActive===false) {
    reader.studyMenu=null;
    return message;
  }
  if (!message || !Object.hasOwn(message,'hookChoices')) return message;
  const panel=message.hookChoices;
  if (!panel?.items?.length) {
    reader.studyMenu=null;
    return message;
  }
  const hooks=reader.gal?.hooks,launch=reader.runtime.launchChoice;
  const items=panel.items.map(item=>({...item}));
  const signature=JSON.stringify([selected.id,selected.languages,selected.inventory?.edition,
    reader.visualGeneration,hooks?.scriptSync?.position,message.hookSequence??hooks?.state?.hookSequence,
    panel.scene,panel.group,items.map(i=>[i.id,i.choiceGroup,i.target,i.targetKind,i.text,i.displayText,hasReading(i)])]);
  let menu=reader.studyMenu;
  if (!menu||menu.signature!==signature||menu.launch!==launch||menu.hooks!==hooks) {
    const serial=reader.menuSerial=(reader.menuSerial||0)+1;
    menu=reader.studyMenu={serial,signature,launch,hooks,items};
  }
  return {...message,hookChoices:{...panel,studyMenu:menu.serial,languages:selected.languages}};
}
function displayedLanguage(item,authored,current) {
  const shown=printed(item);
  const candidates=[...authored.tracks].filter(([,r])=>sameText(r.text,shown)).map(([tag])=>tag);
  if (candidates.length===1) return candidates[0];
  const hint=language(current);
  if (hint && (!candidates.length||candidates.includes(hint))) return hint;
  if (/[ぁ-ゖァ-ヺ]/u.test(shown)) return 'ja';
  if (/\p{Script=Hangul}/u.test(shown)) return 'ko';
  return '';
}
function resolve(reader,selected,item) {
  const authored=study.authored(reader,selected,item.text,'choice',item);
  const displayLanguage=displayedLanguage(item,authored,selected.inventory?.current);
  const displayed=printed(item);
  const part=tag=>{
    const entry=study.track(authored.tracks,tag);
    if (entry && !sameText(entry.text,displayed)) return {...entry,language:tag};
    if (entry || identifies(tag,displayLanguage)) return {text:displayed,source:'script',language:tag,displayed:true};
    return {language:tag,state:'unverified'};
  };
  const [top,bottom]=selected.languages.map(part);
  return {displayed,displayLanguage,study:top,assist:bottom,
    sourceText:authored.row?authored.original:displayed,
    sourceLanguage:authored.row?authored.primary:displayLanguage};
}
function local(reader,selected,item,target) {
  const pair=resolve(reader,selected,item);
  const row=[pair.study,pair.assist].find(r=>r.language===target);
  if (!row?.text) return null;
  return {text:row.displayed?'':row.text,source:row.source};
}
async function annotate(reader,text,requested) {
  if (!requested||!text||!/[\p{Script=Han}々〆]/u.test(text)) return [];
  try {
    const tokens=await reader.runtime.learning().request('tokenize_text',{text},reader.prefs().learnerLanguage||'zh',{names:true});
    return furigana.annotations(text,furigana.contextual(text,tokens));
  } catch { return []; } // A missing reading engine cannot discard both scripts.
}
function visible(pair) {
  const other=[pair.assist,pair.study].find(r=>!r.displayed&&r.text);
  return {text:other?.text||'',source:other?.source||'',provider:other?.provider||'',
    study:pair.study,assist:pair.assist,displayLanguage:pair.displayLanguage,displayRuby:pair.displayRuby||[]};
}
async function translate(reader,selected,texts,request={}) {
  const launch=reader.runtime.launchChoice,hooks=reader.gal?.hooks,menu=reader.studyMenu;
  const generation=reader.visualGeneration;
  const result={target:selected.languages[1],languages:selected.languages,studyMenu:menu?.serial,rows:[]};
  const items=menu?.items||texts.map(text=>({text}));
  if (request.studyMenu!==menu?.serial||items.length!==texts.length||
    items.some((item,i)=>item.text!==texts[i])||(menu&&(menu.launch!==launch||menu.hooks!==hooks))) return result;
  const turn=reader.choiceRequest={};
  const current=()=>reader.choiceRequest===turn&&reader.active()&&generation===reader.visualGeneration&&
    hooks===reader.gal?.hooks&&launch===reader.runtime.launchChoice&&selected.id===reader.gameId&&menu===reader.studyMenu;
  const pending=hooks?.semanticPending?hooks.semanticBinding?.work:reader.studyLoading;
  if (pending) await pending.catch(()=>{});
  if (!current()) return result;
  const cursor=(hooks?.scriptSync||reader.studyScript)?.position;
  const valid=()=>current()&&cursor===(hooks?.scriptSync||reader.studyScript)?.position;
  const group=(hooks?.scriptSync||reader.studyScript)?.choiceGroup?.(texts);
  const pairs=items.map(item=>resolve(reader,selected,{...item,choiceGroup:item.choiceGroup??group?.id}));
  const ruby=request.furigana===true&&reader.gal?.preferences?.furigana!==false;
  const enabled=request.translate!==false;
  const missing=pairs.some(p=>!p.study.text||!p.assist.text);
  if (missing&&enabled) {
    for (const pair of pairs) study.needed(reader,selected,[pair.study,pair.assist].filter(p=>!p.text).map(p=>p.language),pair.sourceLanguage);
  }
  if (missing&&enabled&&Number.isSafeInteger(request.request)&&pairs.some(p=>p.study.text||p.assist.text)) {
    reader.emit('reader-event',{type:'call',method:'deliverChoiceTranslations',
      args:[request.request,{...result,rows:pairs.map(visible)}]});
  }
  await Promise.all(pairs.map(async(pair,i)=>{
    const display=base(pair.displayLanguage)==='ja'&&!hasReading(items[i]);
    const displayRuby=annotate(reader,pair.displayed,ruby&&display);
    await Promise.all([pair.study,pair.assist].map(async part=>{
      if (part.displayed||!enabled) return;
      if (!part.text && valid() && pair.sourceLanguage&&!identifies(pair.sourceLanguage,part.language)) {
        const value=await study.translate(reader,pair.sourceText,pair.sourceLanguage,part.language,valid)
          .catch(()=>({state:'failed'}));
        if (value) Object.assign(part,value,{state:value.text?'ready':value.state});
      }
      if (part.text && valid() && base(part.language)==='ja') part.ruby=await annotate(reader,part.text,ruby);
    }));
    pair.displayRuby=await displayRuby;
  }));
  if (valid()) result.rows=pairs.map(visible);
  return result;
}
module.exports={packet,local,translate};
