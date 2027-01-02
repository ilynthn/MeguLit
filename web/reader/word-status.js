// SPDX-License-Identifier: GPL-3.0-or-later
import {underlineStyle} from './underline-style.js';
const api=(command,args={})=>window.__megulitInvoke(command,args);let prefs=window.__megulitNativePreferences||{},revision=0,queued=false;
const painted=new WeakMap();
/* 同形词 (#658, docs/assumptions-audit.md「单词状态着色」3): the word list keeps one row per spelling and reading, so 辛い can be saved as
   つらい and as からい with different levels. A token takes the row whose reading is the one the tokenizer gave it (compared without the
   kana ending, so 辛かった からかった finds からい); when its reading tells none apart, the least known row, never the database's order. */
const hiragana=s=>String(s||'').replace(/[ァ-ヶ]/g,c=>String.fromCharCode(c.charCodeAt(0)-0x60));
const stem=(reading,word)=>{const r=hiragana(reading),tail=hiragana(/[\p{Script=Hiragana}\p{Script=Katakana}ー]*$/u.exec(word||'')[0]);return tail&&r.endsWith(tail)?r.slice(0,-tail.length):r;};
function statusOf(rows,token,form){if(!rows?.length)return undefined;if(rows.length===1)return rows[0].status;
 const spoken=token.reading?stem(token.reading,token.surface):'',same=spoken?rows.filter(row=>stem(row.reading,form)===spoken):[];
 return Math.min(...(same.length?same:rows).map(row=>Number(row.status)));}
/* 2027-01-02 (ほたるゆき（萤雪）): every character typed had the sentence of before and the one being typed split into words again, for the underlines; seven questions
   in ten were these, and the readings of the new sentence stood in line behind them. A text is split once, when nothing was added to it for a round, and not at
   all with the underlines off */
const split=new Map();
function words(b,text){let tokens=split.get(text);if(!tokens){tokens=Promise.resolve((b.lineWords||b.localTokenize)(text));split.set(text,tokens);tokens.catch(()=>split.delete(text));if(split.size>32)split.delete(split.keys().next().value);}return tokens;}
function schedule(){if(queued)return;queued=true;setTimeout(()=>{queued=false;paint();},120);}
async function paint(){const b=window.__megulitChinese;if(!b?.localTokenize)return;for(const host of document.querySelectorAll('.sentence-text')){
 const chars=[...host.querySelectorAll('.char-token')],text=chars.map(char=>char.textContent).join(''),key=revision+':'+text,previous=painted.get(host);
 if(!text){painted.delete(host);continue;}
 if(previous?.key===key&&previous.chars?.length===chars.length&&chars.every((char,i)=>char===previous.chars[i]))continue;
 if(!prefs.word_highlight_enabled||!prefs.underline_mined_words){if(!chars.some(char=>char.dataset.wordStatus!==undefined))continue;}
 else if(previous&&previous.text!==text&&text.startsWith(previous.text)){painted.set(host,{text});schedule();continue;}
 const entry={key,chars,text};painted.set(host,entry);
 try{const tokens=await words(b,text),rows=await api('word_states',{forms:tokens.map(token=>token.base_form||token.normalized||token.surface)});if(!host.isConnected||painted.get(host)!==entry)continue;const states=new Map();for(const row of rows){const list=states.get(row.spelling);if(list)list.push(row);else states.set(row.spelling,[row]);}
  for(const char of chars){char.style.removeProperty('text-decoration');char.style.removeProperty('text-decoration-color');char.style.removeProperty('text-decoration-thickness');char.style.removeProperty('--word-line-color');char.style.removeProperty('--word-line-height');delete char.dataset.wordStatus;}
  const configured=Number(prefs.status_underline_width??1);
  const width=Number.isFinite(configured)?Math.max(0,Math.min(5,configured)):1;
  for(const token of tokens){const form=token.base_form||token.normalized||token.surface,status=statusOf(states.get(form),token,form);if(status===undefined||!prefs.word_highlight_enabled||!prefs.underline_mined_words)continue;const color=prefs.word_level_colors?.[status];
   for(const char of chars.slice(token.start,token.end)){
    const line=underlineStyle(width,/^#[a-f0-9]{6}$/i.test(color)?color:'',window.devicePixelRatio);
    char.dataset.wordStatus=String(status);Object.assign(char.style,line);
    char.style.setProperty?.('--word-line-color',line.textDecorationColor||'currentColor');
    char.style.setProperty?.('--word-line-height',line.textDecorationThickness);
   }}
 }catch{if(painted.get(host)===entry)painted.delete(host);}
}}
new MutationObserver(schedule).observe(document.documentElement,{subtree:true,childList:true,characterData:true});addEventListener('megulit-word-status-changed',()=>{api('get_settings').then(value=>{prefs=value;window.__megulitNativePreferences=value;revision++;split.clear();schedule();}).catch(()=>{});});
addEventListener('storage',()=>{api('get_settings').then(value=>{prefs=value;window.__megulitNativePreferences=value;revision++;split.clear();schedule();}).catch(()=>{});});schedule();
