// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// Bracketed terms inside prose are common. Only a heading at the start of a
// line opens a section. Preserve hard wraps within one section in both languages.
function paragraphs(text){
 return text.split(/\r?\n[ \t　]*\r?\n|\r?\n(?=【[^】\r\n]+】)/u).map(part=>part.trim()).filter(Boolean);
}
function menuFields(hooks,slot,text){
 if(slot!=='paragraphs')return {};
 const parts=paragraphs(text),official=hooks.officialTranslation?.(text,'ui');
 // Some editions reflow their localization into a different number of paragraphs.
 // Both complete fields are still the same entry, so give them one display region.
 return {paragraphs:official&&paragraphs(official).length!==parts.length?[text]:parts};
}
function translationPart(translation,message){
 if(!message.paragraph||!(message.paragraphCount>1))return translation;
 const parts=paragraphs(translation);
 if(parts.length===message.paragraphCount)return parts[message.paragraphIndex]||'';
 return message.paragraphIndex===message.paragraphCount-1?translation:'';
}
module.exports={menuFields,translationPart};
