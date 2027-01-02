// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-11-21 (owner: 「差分只能是数据，绝不能带代码；服务端校验键和值域」) the value domain of every key of core/profiles/defaults.cjs.
   A game diff that comes from outside the repository (this PC's calibration, the relay's shared or official diff) passes clean()
   before it becomes a profile layer: unknown keys and values outside their domain are dropped (and listed), so shared data can
   only choose among the behaviours the kernel already has. The same file runs in the relay (relay/src/auto-profile.js) and in
   the app (services/auto-profile-feed.cjs). validation/profile-domains.test.cjs fails when a key of defaults.cjs has no domain.
   Kinds: enum (the listed values), bool, number [min,max] (nullable when listed), rect {x,y,w,h[,client]}, regexList (RegExp
   sources with flags 'u': no backreferences, no nested quantifiers, bounded size). */
/* draw.unityComponents: the Unity Mono plugin's component families (native/unitytext/MeguLitUnityText.Families.cs) */
const UNITY_COMPONENTS=['ngui','fairygui','imgui','utage'];
const LAYER_ROLE=/^(?:auto(?:-name|-choice|-log)?|[0-9A-Za-z._*-]{1,23}=(?:name|choice|log|probe))$/;
const DOMAINS={
 'input.keepPhysicalWheelOutsideLookup':{bool:true},
 'input.choicesToGame':{bool:true},
 'diagnostics.gpuDrawProbe':{enum:[true]}, // Only the local session may disable the draw probe.
 'page.probeDialogRecovery':{bool:true},
 'page.sceneAspectReturn':{bool:true},
 'page.coveredByPage':{bool:true},
 'placement.unplacedKeepsSize':{bool:true},'placement.gameRowPitch':{bool:true,layer:'game'},
 'page.sideBacklog':{bool:true,layer:'game'},
 'page.clearSkippedLine':{bool:true,layer:'version'},
 'source.ocrDialogue':{bool:true},
 'source.ocrScenePages':{bool:true,layer:'game'},
 'source.inlineColors':{bool:true},
 'source.scriptSemantics':{bool:true,layer:'game'},
 'source.drawnPieces':{bool:true,layer:'game'},
 'source.engineLines':{bool:true,layer:'game'},'source.engineLinesFirst':{bool:true,layer:'game'},
 'source.textPath':{bool:true,layer:'game'},
 'hide.giveBack':{bool:true,layer:'game'},
 'hide.engineOpenLine':{bool:true,layer:'game'},
 'hide.engineRetrial':{bool:true,layer:'game'},
 'hide.engineAlone':{bool:true,layer:'game'},
 'hide.engineOnly':{bool:true,layer:'game'},
 'hide.awayWithoutLine':{bool:true,layer:'game'},
 'hide.webMarkStays':{bool:true,layer:'game'},
 'hide.webRehide':{bool:true,layer:'game'},
 'hide.engineResync':{bool:true,layer:'game'},
 'hide.gpuByConvertedText':{bool:true,layer:'game'},
 'hide.gpuIndexRead':{bool:true,layer:'game'},
 'hide.gpuDrawBatches':{bool:true,layer:'game'},
 'hide.gpuHoldLine':{bool:true,layer:'game'},
 'hide.gpuFollowText':{bool:true,layer:'game'},'hide.gpuPageAdds':{bool:true,layer:'game'},'hide.gpuTargetMap':{bool:true,layer:'game'},
 'hide.gpuRemember':{bool:true,layer:'game'},'hide.gpuHoldKnown':{bool:true,layer:'game'},'hide.gpuInk':{bool:true,layer:'game'},
 'hide.twoDotLine':{bool:true,layer:'game'},
 'hide.startHold':{bool:true,layer:'game'},
 'source.labelRecheck':{bool:true,layer:'game'},
 'source.joinWraps':{bool:true,layer:'game'},
 'source.typedStream':{bool:true,layer:'game'},
 'source.bracketRuby':{bool:true,layer:'game'},
 'source.boxLineWave':{bool:true,layer:'game'},
 'source.drawnOnly':{bool:true,layer:'game'},
 'placement.insideClient':{bool:true,layer:'game'},'placement.translationAboveFirst':{bool:true,layer:'game'},
 'placement.webPageBottom':{bool:true,layer:'game'},
 'page.rowContinues':{bool:true,layer:'game'},
 'page.breakRunsOn':{bool:true,layer:'game'},
 'page.newestWaits':{bool:true,layer:'game'},
 'page.placesOverFlow':{bool:true},
 'page.lineWithoutWait':{bool:true,layer:'game'},
 'page.engineRowsFit':{bool:true,layer:'game'},'page.rowsAsTyped':{bool:true,layer:'game'},'page.halfAddedBelow':{bool:true,layer:'game'},
 'page.oldLineRuby':{bool:true,layer:'game'},
 'page.lineColors':{bool:true,layer:'game'},
 'page.lineAhead':{bool:true,layer:'game'},
 'page.pageVerdict':{bool:true,layer:'game'},
 'draw.placedRubyFit':{bool:true,layer:'game'},
 'draw.krkrAnyPackage':{bool:true,layer:'game'},
 'draw.krkrStdcall':{bool:true,layer:'game'},
 'draw.krkrStrings':{bool:true,layer:'game'},
 'draw.krkrNameLayers':{bool:true,layer:'game'},
 'draw.krkrNameEdge':{bool:true},
 'draw.ownFill':{bool:true,layer:'game'},
 'page.scriptWindow':{bool:true,layer:'game'},
 'source.scriptReading':{bool:true,layer:'game'},
 'source.arrowSoundCaptions':{bool:true},
 'source.scriptSpeakerCommentPrefix':{enum:['',';＜'],layer:'game'},
 'source.speakerColors':{bool:true},
 'source.formLabels':{bool:true,layer:'game'},
 'source.scriptNameLines':{bool:true,layer:'game'},
 'source.scriptWholeBox':{bool:true,layer:'game'},
 'source.utageMarkup':{bool:true},
 'source.artemisIetPages':{bool:true,layer:'version'},
 'source.emulatorGuestWrite':{bool:true},
 'source.yuzuUnitySetters':{bool:true,layer:'game'},
 'source.logStreamLines':{regexList:{max:8,chars:100},layer:'game'},
 'source.artemisDialogLayer':{number:[0,2147483647],nullable:true,int:true,layer:'version'},
 'source.bgiQuoteSpans':{bool:true,layer:'version'},
 'source.artemisQuoteSpans':{bool:true,layer:'version'},
 'source.autoSelectSkip':{regexList:{max:16,chars:100},layer:'version'},
 'source.uiTextRoute':{enum:[null,'naninovel'],layer:'game'},
 'source.keepStream':{regexList:{max:8,chars:100},layer:'game'},
 'source.stripCodes':{regexList:{max:16,chars:100}},
 'source.glyphLetters':{glyphLetters:true,nullable:true},
 'source.embedGlyphPieces':{regexList:{max:8,chars:100},layer:'game'},
 'source.firstGlyphSiblings':{bool:true},
 'source.firstSentence':{bool:true,layer:'game'},
 'source.scriptStreamPick':{bool:true,layer:'game'},
 'source.siglusDbsNameColumn':{number:[0,2147483647],nullable:true,int:true,layer:'version'},
 'source.versionMatch':{enum:['exe','prints']},
 'layout.defaultLineOffset':{number:[-1.9,4]},
 'layout.defaultRubyLineOffset':{number:[-1.9,4]},
 'placement.firstLineAnchor':{enum:[null,'glyph','box','page']},
 'placement.dialogueArea':{rect:true,nullable:true,text:true},
 'placement.fitDialogueArea':{bool:true,layer:'version'},
 'placement.messageWindow':{bool:true},
 'placement.scriptLayout':{bool:true},
 'placement.engineBody':{bool:true},
 'placement.speakerArea':{rect:true,nullable:true,layer:'version'},
 'placement.buttonArea':{rect:true,nullable:true,layer:'version'},
 'placement.coverFrameLook':{enum:[null,'blend','blur','panel','paper']},
 'placement.coverFrameArea':{rect:true,nullable:true},
 'placement.coverFrameRadius':{number:[0,2000],nullable:true},
 'placement.translationAbove':{bool:true},
 'placement.translationPastBox':{bool:true},
 'placement.calibrateThenHide':{bool:true},'placement.learnAside':{bool:true},'placement.learnAsideAfter':{number:[0,60]},'placement.learnGlyphs':{bool:true},'placement.layoutPerStream':{bool:true},'placement.lineOnItsPlace':{bool:true},
 'placement.lineOffsetY':{number:[-400,400]},
 'placement.drawWhileBlanking':{bool:true},
 'placement.translationGrowsDown':{bool:true},'placement.orphanDraw':{bool:true},'placement.bottomReserveLines':{number:[0,6]},'placement.translationButtonRows':{number:[0,6]},
 'page.effectFrames':{enum:[null,true,false]},
 'page.textPages':{enum:[null,true,false]},
 'page.presentation':{enum:[null,'adv','nvl','mixed'],layer:'version'},
 'page.flowPage':{enum:[null,true,false]},
 'page.holdMs':{number:[0,20000],nullable:true},
 'page.pairByDrawn':{bool:true},
 'page.reportClear':{bool:true},'page.engineRows':{enum:[null,true,false]},
 'page.revealWholeLine':{bool:true,layer:'game'},
 'page.keepHeld':{bool:true},
 'page.filterHookRedraws':{bool:true},
 'page.recoverScriptAdvance':{bool:true,layer:'version'},
 'page.hookAnnotationPatterns':{regexList:{max:16,chars:100}},
 'page.ocrNotice':{ocrNotice:true,nullable:true,layer:'version'},
 'page.skipMergedTail':{number:[20,400],nullable:true,int:true},
 'choice.contentInterleave':{bool:true},
 'choice.numbered':{bool:true,layer:'game'},
 'choice.dropEffectFrames':{bool:true},
 'choice.selectRecords':{bool:true},
 'choice.scriptOptionsAfterLine':{bool:true},
 'choice.afterClear':{bool:true},
 'safeMode.effectJudge':{bool:true},
 'choice.filters':{regexList:{max:20,chars:200}},
 'choice.pageFrames':{regexList:{max:20,chars:200}},
 'hide.textEffectsRead':{bool:true},
 'hide.legacyUnityDialogue':{bool:true},
 'hide.textTarget':{enum:[null,'unityTmp']},
 'hide.preflight':{enum:[null,true,false]},
 'hide.drawsHidden':{enum:[null,true,false]},
 'hide.pauseShowsLine':{bool:true},
 'hide.engineTrial.enabled':{enum:[null,true,false],layer:'version'},
 'hide.engineTrial.unconfirmedLines':{number:[1,10],nullable:true,int:true,layer:'version'},
 'hide.engineTrial.clickMs':{number:[100,10000],nullable:true,int:true,layer:'version'},
 'hide.engineTrial.skipAside':{enum:[null,true,false],layer:'version'},
 'hide.glyphTrial':{enum:[null,false]},
 'source.historyAfterLive':{enum:[null,false]},
 'source.movieTracks':{movieTracks:true,layer:'version'},
 'hide.glyphAfterLine':{bool:true},
 'hide.rawBlank':{bool:true},
 'hide.glyphFontBlank':{number:[6,200],nullable:true,int:true,layer:'game'},
 'hide.gpuBodyRecheck':{bool:true},
 'hide.nameChannel':{enum:[null,'stream','script','font','inline']},
 'hide.nameBrackets':{enum:[null,'【】','［］']},
 'hide.skipHidden':{regexList:{max:8,chars:100}},
 'choice.ocrLoose':{bool:true},
 'selfCheck.window':{number:[5,200]},
 'selfCheck.minLines':{number:[1,200]},
 'selfCheck.hideVisible':{number:[0,1]},
 'selfCheck.dropRate':{number:[0,1]},
 'selfCheck.repeatRate':{number:[0,1]},
 'selfCheck.choiceMismatch':{number:[0,100]},
 'selfCheck.positionPx':{number:[0,4000]},
 'selfCheck.pairRate':{number:[0,1]},
 'calibrate.positionSource':{enum:[null,'engine','glyph','ocr']},
 'calibrate.textBox':{rect:true,nullable:true},
 'calibrate.hideMethod':{enum:[null,'hide','engine','glyph','gpu','read']},
 'capture.manualWindowPicture':{enum:['dc','wgc']},
 'capture.automaticWindowPicture':{enum:['dc','wgc']},
 'capture.automaticRead':{bool:true},
 'draw.roles':{bool:true},
 'draw.artRows':{artRows:true},
 'draw.artPages':{artPages:true},
 'draw.catalogFacingPages':{bool:true,layer:'game'},
 'draw.advhdInput':{bool:true,layer:'version'},
 'draw.cmvsInput':{bool:true,layer:'version'},
 'draw.softpalMessage':{bool:true},
 'draw.aliceText':{bool:true},
 'draw.cmvsMessage':{bool:true},
 'draw.cmvsName':{bool:true},
 'draw.cmvsChoice':{bool:true},
 'draw.cmvsBacklog':{bool:true},
 'draw.cmvsChoiceText':{number:[0,11],nullable:true,int:true},
 'draw.majiroMessage':{bool:true},
 'draw.majiroName':{bool:true},
 'draw.majiroChoice':{bool:true},
 'draw.majiroBacklog':{bool:true},
 'draw.fvpInput':{bool:true,layer:'version'},
 'draw.minoriInput':{bool:true,layer:'version'},
 'draw.spikechunsoftInput':{bool:true,layer:'version'},
 'draw.kemcoSprites':{bool:true,layer:'version'},
 'draw.unityUiHide':{bool:true},
 'draw.unityLines':{bool:true},
 'draw.rgssLines':{bool:true},
 'draw.inkIsText':{bool:true},'draw.plainOutline':{bool:true},'draw.colorStays':{bool:true},'draw.bodySizeIsFont':{bool:true},'draw.glyphWatch':{bool:true},'draw.fontRemember':{bool:true},'draw.webLook':{bool:true,layer:'game'},
 'draw.unityNameHide':{bool:true},
 'draw.yuzuTextTitles':{titleIds:true},
 'draw.yuzuNameTitles':{titleIds:true},
 'draw.yuzuChoiceTitles':{titleIds:true},
 'draw.yuzuGuestMethods':{guestMethods:true,layer:'game'},
 'draw.unityChoiceHide':{bool:true},
 'draw.unityBacklog':{bool:true},
 'draw.unityComponents':{unityComponents:true},
 'draw.hideNames':{bool:true},
 'draw.krkrLinkHide':{bool:true},
 'draw.krkrBacklog':{bool:true},
 'draw.backlogSignal':{bool:true},
 'draw.engineWeight':{bool:true},
 'draw.lookFromPicture':{bool:true},
 'draw.tyranoBacklog':{bool:true},
 'draw.webUiHide':{bool:true},
 'draw.webNameHide':{bool:true},
 'draw.webChoiceHide':{bool:true},
 'draw.rpgmBacklog':{bool:true},
 'draw.rpgmMessageOnly':{bool:true},
 'draw.rpgmUiSize':{bool:true,layer:'game'},
 'draw.yurisMessage':{bool:true,layer:'version'},
 'draw.yurisBody':{bool:true,layer:'version'},
 'draw.cs2Plane':{bool:true,layer:'version'},
 'draw.yurisName':{bool:true,layer:'version'},
 'draw.yurisChoice':{bool:true,layer:'version'},
 'draw.yurisBacklog':{bool:true,layer:'version'},
 'draw.realliveBacklog':{bool:true,layer:'version'},
 'draw.nscripterText':{bool:true},
 'draw.nscripterBody':{bool:true},
 'draw.n2systemText':{bool:true},
 'draw.nscripterChoice':{bool:true},
 'draw.nscripterBacklog':{bool:true},
 'draw.embedAll':{bool:true},
 'draw.renpyNameHide':{bool:true},
 'draw.renpyChoiceHide':{bool:true},
 'draw.renpyBacklog':{bool:true},
 'draw.sourceHide':{number:[0,15],int:true,layer:'version'},
 'draw.engineBody':{bool:true},
 'draw.sourceHideProbe':{bool:true,layer:'version'},
 'draw.engineTable':{engineTable:true,nullable:true,layer:'version'},
 'draw.viaRoles':{regexList:{max:16,chars:64},layer:'version'},
 'draw.artemisBacklog':{bool:true},
 'draw.artemisLayerHide':{bool:true},
 'draw.artemisLines':{bool:true},
 'draw.layerRoles':{layerRoles:true,layer:'game'},
 'lang':{langMap:true},
 'library.partLabels':{partLabels:true,nullable:true},
 'safeMode.redrawRate':{number:[0,120],nullable:true},
 /* Cardinal scoring rules (core/cardinal/score.cjs, defaults.cjs cardinal): numbers only, never a user preference */
 'cardinal.rev':{number:[1,100000],int:true},
 'cardinal.lines':{number:[10,400],int:true},
 'cardinal.maxGapMs':{number:[200,10000],int:true},
 'cardinal.sampleMs':{number:[30,1000],int:true},
 'cardinal.minIntervalMin':{number:[0,1440]},
 'cardinal.maxLagMs':{number:[10,5000]},
 'cardinal.weights.row':{number:[0,100]},'cardinal.weights.stable':{number:[0,100]},'cardinal.weights.clean':{number:[0,100]},'cardinal.weights.clear':{number:[0,100]},
 'cardinal.weights.choice':{number:[0,100]},'cardinal.weights.pair':{number:[0,100]},'cardinal.weights.leak':{number:[0,100]},
 'cardinal.thresholds.settleMs':{number:[0,5000]},
 'cardinal.thresholds.shownRate':{number:[0,1]},
 'cardinal.thresholds.stablePx':{number:[0,200]},
 'cardinal.thresholds.cnOverlapPx':{number:[0,200]},
 'cardinal.thresholds.lineMs':{number:[100,10000]},
 'cardinal.thresholds.burstMs':{number:[0,5000]},
 'cardinal.thresholds.calibGapMs':{number:[100,10000]},
 'cardinal.thresholds.calibWatchMs':{number:[500,20000]},
 'cardinal.thresholds.choiceMs':{number:[200,20000]},
 'cardinal.thresholds.staleChars':{number:[1,40],int:true},
 'cardinal.thresholds.preflightMs':{number:[0,10000]},
};
/* lang.<bcp47>.{annotation, pairing, dictionary, fontFallback}: known fields are checked strictly, unknown fields of a block are
   dropped (an older client reading a newer diff); -> the cleaned map, or null when a known field is out of its domain */
const LANG_TAG=/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8}){0,3}$/;
const LANG_FIELDS={annotation:v=>['ruby','ipa','pinyin','none'].includes(v),pairing:v=>['script','patch','machine','none'].includes(v),
 dictionary:v=>typeof v==='string'&&/^[a-z0-9][a-z0-9.-]{0,39}$/.test(v),fontFallback:v=>Array.isArray(v)&&v.length<=8&&v.every(f=>typeof f==='string'&&f&&f.length<=80&&!/[\/]/.test(f))};
function langMap(v){if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).length>16)return null;const out={};
 for(const [tag,block] of Object.entries(v)){if(!LANG_TAG.test(tag)||!block||typeof block!=='object'||Array.isArray(block))return null;const b={};
  for(const [k,x] of Object.entries(block)){if(!(k in LANG_FIELDS))continue;if(x===null)continue;if(!LANG_FIELDS[k](x))return null;b[k]=Array.isArray(x)?x.slice():x;}out[tag]=b;}
 return out;}
const plain=v=>v&&typeof v==='object'&&!Array.isArray(v);
function catalogLabels(value){
 const member=/^[A-Za-z_][A-Za-z0-9_]{0,38}\.[A-Za-z_][A-Za-z0-9_]{0,38}$/;
 return plain(value)&&Object.keys(value).length<=32&&Object.entries(value).every(([site,label])=>
  (member.test(site)||/^[0-9a-f]{1,8}$/.test(site))&&typeof label==='string'&&member.test(label));
}
const tableValue=x=>typeof x==='string'&&/^[A-Za-z0-9_.-]{1,40}$/.test(x)||typeof x==='number'&&Number.isFinite(x)&&Math.abs(x)<=0x7fffffff;
/* a RegExp source that cannot blow up: compiles, no backreference, no quantified group that itself repeats */
function safeRegex(src,chars=200){if(typeof src!=='string'||!src||src.length>chars)return false;if(/\\[1-9]|\\k</.test(src))return false;if(/\((?:[^()\\]|\\.)*[+*}](?:[^()\\]|\\.)*\)[+*{]/.test(src))return false;try{new RegExp(src,'u');return true;}catch{return false;}}
function okValue(d,v){
 if(d.artPages)return Array.isArray(v)&&v.length<=32&&v.every(p=>{
  if(!plain(p)||typeof p.name!=='string'||!/^([a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\.png$/.test(p.name))return false;
  if(!Array.isArray(p.size)||p.size.length!==2||!p.size.every(n=>Number.isInteger(n)&&n>0&&n<=8192))return false;
  if(p.scene!==undefined&&!(typeof p.scene==='string'&&/^([a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+$/.test(p.scene)))return false;
  const [w,h]=p.size,quad=q=>Array.isArray(q)&&q.length===4&&q.every(n=>Number.isInteger(n)&&n>=0);
  const layout=p.translationLayout;
  if(layout!==undefined&&!(plain(layout)&&Array.isArray(p.rows)&&Number.isInteger(layout.headingRows)&&
   layout.headingRows>=0&&layout.headingRows<p.rows.length&&Number.isFinite(layout.fontSize)&&layout.fontSize>0&&layout.fontSize<=h&&
   Number.isFinite(layout.buttonTop)&&layout.buttonTop>0&&layout.buttonTop<=h))return false;
  return Array.isArray(p.samples)&&p.samples.length>=8&&p.samples.length<=64&&
   p.samples.every(q=>quad(q)&&q[0]<w&&q[2]<w&&q[1]<h&&q[3]<h)&&okValue({artRows:true},p.rows)&&p.rows.length>0&&
   p.rows.every(r=>Array.isArray(r.boxes)&&r.boxes.length>0&&r.boxes.length<=8&&r.boxes.every(q=>quad(q)&&q[2]>0&&q[3]>0&&q[0]+q[2]<=w&&q[1]+q[3]<=h));
 });
 /* source.movieTracks (core/movie-track.cjs): text and times only; lines in time order, none over another */
 if(d.movieTracks){
  const label=s=>typeof s==='string'&&s.trim().length>0&&s.length<=240&&!/[\u0000-\u001f\u007f]/u.test(s);
  const ms=n=>Number.isInteger(n)&&n>=0&&n<=7200000;
  const keys=(o,allowed)=>plain(o)&&Object.keys(o).every(k=>allowed.includes(k));
  return Array.isArray(v)&&v.length<=16&&new Set(v.map(t=>t?.cue)).size===v.length&&v.every(t=>keys(t,['cue','skip','lines'])&&
   typeof t.cue==='string'&&/^[A-Za-z0-9_.-]{1,40}$/.test(t.cue)&&(t.skip===undefined||t.skip==='input')&&
   Array.isArray(t.lines)&&t.lines.length>0&&t.lines.length<=128&&t.lines.every((line,i)=>keys(line,['start','end','ja','zh'])&&
    ms(line.start)&&ms(line.end)&&line.start<line.end&&(i===0||line.start>=t.lines[i-1].end)&&label(line.ja)&&(line.zh===undefined||label(line.zh))));
 }
 if(d.artRows){
  const label=s=>typeof s==='string'&&s.length>0&&s.length<=240;
  return Array.isArray(v)&&v.length<=128&&v.every(r=>plain(r)&&label(r.ja)&&label(r.zh)&&
   plain(r.ruby)&&Object.entries(r.ruby).every(([word,kana])=>r.ja.includes(word)&&label(word)&&label(kana))&&
   (r.aliases===undefined||Array.isArray(r.aliases)&&r.aliases.length<=8&&r.aliases.every(label)));
 }
 if(v===null)return !!d.nullable||(d.enum||[]).includes(null);
 if(d.enum)return d.enum.includes(v);
 if(d.bool)return typeof v==='boolean';
 if(d.number)return typeof v==='number'&&Number.isFinite(v)&&v>=d.number[0]&&v<=d.number[1]&&(!d.int||Number.isInteger(v));
 if(d.rect){if(!plain(v))return false;const keys=Object.keys(v);if(!keys.every(k=>['x','y','w','h','client',...(d.text?['text']:[])].includes(k)))return false;
  /* where the first character stands, how wide a row is, the size and the row step (web/reader/modules/text-place.js placeBand) */
  if(v.text!==undefined&&!(plain(v.text)&&Object.keys(v.text).sort().join()==='size,step,w,x,y'&&Object.values(v.text).every(n=>typeof n==='number'&&n>0&&n<=100000)))return false;
  if(!['x','y','w','h'].every(k=>typeof v[k]==='number'&&Number.isFinite(v[k])&&Math.abs(v[k])<=100000))return false;
  return v.client===undefined||Array.isArray(v.client)&&v.client.length===2&&v.client.every(n=>typeof n==='number'&&n>0&&n<=100000);}
 if(d.langMap)return langMap(v)!==null;
 if(d.ocrNotice)return plain(v)&&Object.keys(v).length===2&&Array.isArray(v.anchors)&&v.anchors.length>=2&&v.anchors.length<=8&&
  new Set(v.anchors).size===v.anchors.length&&v.anchors.every(s=>typeof s==='string'&&s.length>=5&&s.length<=40&&/^[ぁ-ヿ㐀-鿿]+$/u.test(s))&&
  typeof v.text==='string'&&v.text.trim().length>0&&v.text.length<=600&&!/[\u0000-\u0009\u000b-\u001f\u007f]/u.test(v.text);
 /* library.partLabels (core/library.cjs steamParts): {'.': root label, '<folder>': part label}, a folder name, never a path */
 if(d.partLabels)return plain(v)&&Object.keys(v).length>=1&&Object.keys(v).length<=16&&Object.entries(v).every(([k,x])=>(k==='.'||/^[^\/:*?"<>|]{1,64}$/.test(k)&&k!=='..')&&typeof x==='string'&&x.trim()&&x.length<=40);
 /* draw.engineTable: one exe's engine data, such as module offsets and managed method names. */
 if(d.engineTable)return plain(v)&&/^[a-z0-9]{1,16}$/.test(String(v.engine||''))&&Object.keys(v).length<=32&&Object.entries(v).every(([k,x])=>/^[A-Za-z][A-Za-z0-9]{0,31}$/.test(k)&&((k==='catalogLabels'&&v.engine==='naninovel'&&catalogLabels(x))||(k==='assemblySha256'&&typeof x==='string'&&/^[0-9a-f]{64}$/.test(x))||tableValue(x)||Array.isArray(x)&&x.length<=8&&x.every(tableValue)));
 if(d.glyphLetters)return plain(v)&&Object.keys(v).length<=64&&Object.entries(v).every(([k,x])=>[...k].length===1&&typeof x==='string'&&/^[^\s\u0000-\u001f]{1,4}$/u.test(x));
 if(d.titleIds)return Array.isArray(v)&&v.length<=64&&v.every(s=>typeof s==='string'&&/^[A-F0-9]{16}$/.test(s));
 /* "<title ID>:<namespace>.<class>.<method>@<x register>", the namespace may be empty (".Class.Method@1") */
 if(d.guestMethods)return Array.isArray(v)&&v.length<=8&&new Set(v).size===v.length&&v.every(s=>typeof s==='string'&&s.length<=200&&/^[0-9A-F]{16}:(?:[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*)?\.[A-Za-z_]\w*\.[A-Za-z_]\w*@[0-7](?:\/center)?$/.test(s));
 if(d.regexList)return Array.isArray(v)&&v.length<=d.regexList.max&&v.every(s=>safeRegex(s,d.regexList.chars));
 /* draw.layerRoles: "auto", or "<layer ids>=<role>" in the grammar the engine side reads (native/megulithook/ArtemisTags.h Roles) */
 if(d.unityComponents)return Array.isArray(v)&&v.length<=UNITY_COMPONENTS.length&&new Set(v).size===v.length&&v.every(s=>UNITY_COMPONENTS.includes(s));
 if(d.layerRoles)return Array.isArray(v)&&v.length<=16&&v.every(s=>typeof s==='string'&&LAYER_ROLE.test(s));
 return false;}
/* settings (a nested layer) -> {value, rejected}: only domain keys with in-domain values survive (any depth: hide.engineTrial.*) */
const groups=new Set(Object.keys(DOMAINS).flatMap(k=>{const p=k.split('.'),out=[];for(let i=1;i<p.length;i++)out.push(p.slice(0,i).join('.'));return out;}));
/* keys a diff written before may still carry, read and dropped without a word: a rejected key would drop its whole layer.
   draw.embed / draw.embedTranslation: the game drew MeguLit's ruby and Chinese; it never draws MeguLit's text (owner 2026-12-10) */
const RETIRED=new Set(['draw.embed','draw.embedTranslation']);
function clean(settings){const value={},rejected=[];if(!plain(settings))return {value,rejected:settings==null?[]:['(not an object)']};
 const walk=(obj,at,out)=>{for(const [k,v] of Object.entries(obj)){const p=at?at+'.'+k:k,d=DOMAINS[p];if(RETIRED.has(p))continue;
  if(d){if(okValue(d,v))out[k]=d.langMap?langMap(v):Array.isArray(v)?v.slice():plain(v)?JSON.parse(JSON.stringify(v)):v;else rejected.push(p);continue;}
  if(groups.has(p)&&plain(v)){const inner={};walk(v,p,inner);if(Object.keys(inner).length)out[k]=inner;continue;}
  if(plain(v)&&Object.keys(v).length){for(const c of Object.keys(v))rejected.push(p+'.'+c);continue;}rejected.push(p);}};
 walk(settings,'',value);return {value,rejected};}
/* every leaf of a defaults tree (for the test that keeps DOMAINS complete) */
function leaves(tree,at=''){const out=[];for(const [k,v] of Object.entries(tree))if(plain(v)&&Object.keys(v).length)out.push(...leaves(v,at+k+'.'));else out.push(at+k);return out;}
/* 2026-11-21 (owner: 差分分版本层和游戏层) which layer a key belongs to:
   version  only for one exe (its native hook, signature offsets, exe-only switches): used when the exe itself matched (exe hash or
            the probe's size + first/last MiB hash / PE time stamp)
   game     for every version of the game (text box, effect frames, choice filters, hide method, self-check, placement): used when
            the exe or the game identity matched (archive fingerprint, Steam app id, VNDB id, title)
   Every key is labelled (DOMAINS[k].layer); a key not marked 'version' is a game key. */
for(const d of Object.values(DOMAINS))if(d.layer!=='version')d.layer='game';
const layerOf=key=>DOMAINS[key]?.layer==='version'?'version':'game',tierOf=layerOf;
/* settings -> {version, game}: the same nested shape, each key in its tier's half */
function split(settings){const out={version:{},game:{}};const walk=(obj,at,dst)=>{for(const [k,v] of Object.entries(obj||{})){const p=at?at+'.'+k:k;
  if(DOMAINS[p]){let o=dst[layerOf(p)];const path=p.split('.');for(const seg of path.slice(0,-1))o=o[seg]||(o[seg]={});o[path.at(-1)]=v;continue;}
  if(plain(v))walk(v,p,dst);}};walk(settings,'',out);return out;}
// User-editable style ranges are deliberately separate from the shared DOMAINS allowlist.
const localTextRanges=Object.fromEntries(Object.keys(require('./defaults.cjs').localTextLayers)
 .map(key=>[key,[0,key==='translationBlurRadius'?20:1]]));
module.exports={localTextRanges,langMap,LANG_TAG,layerOf,tierOf,split,DOMAINS,RETIRED,clean,okValue,safeRegex,leaves,UNITY_COMPONENTS};
