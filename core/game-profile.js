// SPDX-License-Identifier: GPL-3.0-or-later
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.MeguLitGameProfile=api;})(typeof globalThis==='object'?globalThis:this,function(){
 'use strict';
 // The same labels feed the reader, Settings and its search index.
 const textLayerLabels={
  translationBlurRadius:['译文模糊程度（px）','Translation blur (px)','訳文のぼかし（px）'],
  translationOpacity:['译文透明度','Translation opacity','訳文の不透明度'],
  japaneseOpacity:['日文原文透明度','Japanese opacity','日本語原文の不透明度'],
  nameOpacity:['人名透明度','Speaker name opacity','話者名の不透明度'],
  rubyOpacity:['注音透明度','Furigana opacity','ふりがなの不透明度'],
  choiceJpOpacity:['选项原文透明度','Choice text opacity','選択肢原文の不透明度'],
  choiceRubyOpacity:['选项注音透明度','Choice furigana opacity','選択肢のふりがなの不透明度'],
  choiceCnOpacity:['选项译文透明度','Choice translation opacity','選択肢訳文の不透明度'],
  menuJpOpacity:['菜单原文透明度','Menu text opacity','メニュー原文の不透明度'],
  menuRubyOpacity:['菜单注音透明度','Menu furigana opacity','メニューのふりがなの不透明度'],
  menuCnOpacity:['菜单译文透明度','Menu translation opacity','メニュー訳文の不透明度'],
 };
 const textKeys=['translationBlur','legacyTranslationBlur',...Object.keys(textLayerLabels),'choiceFont','choiceSelectedColor','choiceUnselectedColor','choiceCnColor','choiceCnScale','choiceCnFont','choiceCnX','choiceCnY','choiceRubyScale','choiceRubyFont','choiceRubyX','choiceRubyY','menuJpFont','menuCnFont','menuCnColor','menuCnScale','menuCnPlace','menuCnX','menuCnY','autoGameStyle','typewriter','typewriterSpeed','rubyFade','style','display','translationPlace','translationInline','japaneseOneLine','japaneseSize','translationSize','japaneseSpacingPx','chineseSpacingPx','lineHeight','lineHeightMode','translationLineHeight','gap','translationWidth','textColor','colorSource','readTextColor','speechTextColor','narrationTextColor','textGradient','textGradientTop','textGradientBottom','textGradientStart','readTextGradientStart','readTextGradient','readTextGradientTop','readTextGradientBottom','shadow','japaneseFont','japaneseFontSource','chineseFont','rubyFont','englishFont','englishEnabled','englishSize','englishSpacingPx','englishBold','englishOutline','englishOutlineColor','englishOutlineWidth','japaneseBold','chineseBold','japaneseOutline','chineseOutline','japaneseOutlineColor','chineseOutlineColor','japaneseOutlineWidth','chineseOutlineWidth','rubyOutline','rubyOutlineColor','rubyOutlineWidth','rubyScale','rubyOffsetX','rubyOffsetY','rubyRowOffsets','rubyRowOffsetsX','furigana','autoScale','sizeSource'];
 const positionKeys=['x','y','width','widthSource','height','paddingX','paddingY','livePosition','anchorDX','anchorDY'];
 // 内嵌 panel: original-text hiding, mask/scan, Hook switches and the wait marker are per work too (user, 2026-11-02).
 const embedKeys=['maskMode','maskModeSource','maskStyle','maskPadding','blurRadius','fastMask','scanAuto','scanX','scanY','scanWidth','scanHeight','hideWaitMarker','relocateWaitMarker','waitCoverStyle','coverFrame','coverFrameSource','coverFrameLook','coverFrameBlur','coverFrameDim','coverFrameTint','coverFrameAlpha','coverFrameFrost','coverFrameCorner','coverFrameEdge','coverFrameX','coverFrameY','coverFrameW','coverFrameH','coverFramePlace','hookProfile','hookHide','hookAutoStart','hookFast'];
 // Keep the capsule with the work, including history, but out of text/position imports and calibration.
 const capsuleKeys=['capsuleSize','capsuleOpacity','capsuleExpand','capsuleStyle','capsuleOn','capsuleX','capsuleSide','capsuleY','capsuleCorner','capsuleOutside','capsuleLeft','capsuleTop'];
 // A direct capsule gesture, or the display answer given at launch (services/launch-display.cjs: coverFrame with its
 // coverFrameSource), creates an entry without configuring the work's text or layout: the work still starts at the new-work place.
 const unplacedKeys=[...capsuleKeys,'coverFrame','coverFrameSource'];
 function capsuleOnly(entry){
  if(!entry?.prefs||entry.savedAt||entry.textSavedAt||entry.positionSavedAt||entry.positionMap||entry.history?.length)return false;
  const keys=Object.keys(entry.prefs);
  return keys.length>0&&keys.every(k=>unplacedKeys.includes(k));
 }
 const keysOf=kind=>kind==='text'?textKeys:kind==='position'?positionKeys:kind==='embed'?embedKeys:kind==='capsule'?capsuleKeys:kind==='base'?[...textKeys,...positionKeys]:[...textKeys,...positionKeys,...embedKeys,...capsuleKeys];
 function pick(p,kind='all'){const out={};for(const k of keysOf(kind))if(p&&(k==='lineHeight'&&p[k]===null||['number','boolean','string'].includes(typeof p[k])))out[k]=p[k];return out;}
 /* E550 (user, ファタモルガーナの館: calibration drew MS Gothic although the game font ＭＳ Ｐ明朝 was detected). Saved or default
    profile values that follow the game font (japaneseFontSource is not 'user') carry the font of the time they were saved, or the
    built-in default; applying them replaced the font the engine reports now. Only a font the user picked travels with a profile. */
 function followFont(p){if(!p||typeof p!=='object'||p.japaneseFontSource==='user')return p;const out={...p};delete out.japaneseFont;delete out.japaneseFontSource;return out;}
 /* Issue 800 (设置里改了字号存不住): a work's saved settings carried the text sizes of the moment it was saved although nobody set
    them for that work, so a size changed in Settings while the game was closed came back at its next start. A work holds a size only
    when it was chosen for it (Alt+T, a calibration, its own page in Settings): a size equal to the global one that the work did not
    already hold is left out, and the work follows Settings. sizes:1 marks entries written under this rule. */
 const sizeKeys=['japaneseSize','translationSize','englishSize'];
 const colourKeys=['textColor','readTextColor','speechTextColor','narrationTextColor','textGradient','textGradientTop','textGradientBottom','readTextGradient','readTextGradientTop','readTextGradientBottom'];
 function ownSizes(prefs,base,owned){const out={...prefs},has=k=>!!owned&&Object.hasOwn(owned,k);let kept=false;
  for(const k of sizeKeys){if(!(k in out))continue;if(!has(k)&&Number(out[k])===Number(base?.[k]))delete out[k];else kept=true;}
  if(!kept&&'sizeSource' in out&&!has('sizeSource'))delete out.sizeSource;return out;}
 /* Entries from before sizes:1 often copied the old built-in sizes (34 / 30 / 34). An unmarked copy follows Settings.
    Old Alt+T saves could also copy a global 'user' mark. Preserve these values because the old file cannot distinguish them from
    sizes chosen for the work, even when a value matches the current global preset. */
 const legacySizes={japaneseSize:34,translationSize:30,englishSize:34};
 function map(value){if(value===null)return null;if(!value||typeof value!=='object'||![value.s,value.bx,value.by,value.dx,value.dy,value.cw,value.ch].every(Number.isFinite)||value.s<=.1||value.s>=10||value.cw<=0||value.ch<=0||['bx','by','dx','dy'].some(k=>Math.abs(value[k])>20000))return undefined;const out={};for(const key of ['engine','s','bx','by','dx','dy','cw','ch'])if(key==='engine'?typeof value[key]==='string'&&value[key].length<40:Number.isFinite(value[key]))out[key]=value[key];return out;}
 function version(value){if(!value||!Number.isFinite(value.savedAt)||value.savedAt<=0)return null;const m=map(value.positionMap);return {id:String(value.id||value.savedAt).slice(0,80),savedAt:value.savedAt,prefs:pick(value.prefs),positionMap:m===undefined?null:m};}
 function normalize(entry){if(!entry||!entry.prefs)return null;const prefs=pick(entry.prefs);if(prefs.lineHeight!=null&&prefs.lineHeightMode!=='offset'&&prefs.lineHeightMode!=='pitch'){prefs.lineHeight=Number(prefs.lineHeight)-(Number(prefs.lineHeight)>=0?1.95:0);prefs.lineHeightMode='offset';}const textSavedAt=entry.textSavedAt??(textKeys.some(k=>k in prefs)?entry.savedAt:0),positionSavedAt=entry.positionSavedAt??(positionKeys.some(k=>k in prefs)?entry.savedAt:0);const history=Array.isArray(entry.history)?entry.history.map(version).filter(Boolean).sort((a,b)=>b.savedAt-a.savedAt).slice(0,7):[];
  if(entry.sizes!==1){const held=sizeKeys.filter(k=>k in prefs);
   if(prefs.sizeSource!=='user'&&held.every(k=>Number(prefs[k])===legacySizes[k]))for(const k of held)delete prefs[k];
   if(!sizeKeys.some(k=>k in prefs))delete prefs.sizeSource;}
  /* colours a work holds without the colorSource mark were measured or copied for it, not picked: they follow the game, and a mark
     set in Settings for every work does not lock them (2026-11-29) */
  if(!('colorSource' in prefs)&&colourKeys.some(k=>k in prefs))prefs.colorSource='';
  return {...entry,prefs,textSavedAt,positionSavedAt,history,sizes:1};}
 const copy=v=>v==null?null:JSON.parse(JSON.stringify(v));
 const canonical=v=>JSON.stringify(Object.fromEntries(Object.entries(v||{}).sort(([a],[b])=>a.localeCompare(b))));
 class Session{
  constructor(){this.key='';this.name='';this.savedAt=0;this.history=[];this.base={prefs:{},map:null};}
  load(key,name,prefs,positionMap,savedAt=0,history=[]){this.key=key||'';this.name=name||'';this.savedAt=savedAt||0;this.history=history.slice(0,7).map(version).filter(Boolean);this.base={prefs:copy(pick(prefs)),map:map(positionMap)||null};}
  dirty(prefs,positionMap){return canonical(pick(prefs))!==canonical(this.base.prefs)||canonical(map(positionMap)||{})!==canonical(this.base.map||{});}
  cancel(){return copy(this.base);}
  select(id){const h=this.history.find(v=>v.id===id);return h?{prefs:copy(h.prefs),map:copy(h.positionMap)}:null;}
  saved(key,prefs,positionMap,at,history){if(key!==this.key)return false;this.load(key,this.name,prefs,positionMap,at,history);return true;}
 }
 return {textLayerLabels,textKeys,positionKeys,embedKeys,sizeKeys,capsuleOnly,pick,ownSizes,followFont,normalize,map,version,Session};
});
