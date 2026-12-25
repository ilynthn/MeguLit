// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* The receipt of the applied settings names a key in the user's language. A key named only in Chinese stood as source.firstSentence in
   the English and Japanese interface (review of #2686). Every key of settingNames (web/profile-summary.js) has an English and a Japanese
   name: in foreignNames beside it, or, for older ones, in web/first-player.js. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'..','web',f),'utf8'),summary=read('profile-summary.js'),receipt=read('first-player.js');
const load=()=>import('data:text/javascript;base64,'+Buffer.from(summary).toString('base64'));
/* named only in Chinese before the guard. Give one its names and take it off; never add one */
const OLD=`
source.arrowSoundCaptions source.bgiQuoteSpans source.artemisQuoteSpans source.keepStream source.stripCodes source.embedGlyphPieces
source.firstGlyphSiblings source.scriptStreamPick source.scriptSpeakerCommentPrefix page.skipMergedTail source.siglusDbsNameColumn source.versionMatch
placement.firstLineAnchor placement.dialogueArea placement.speakerArea placement.coverFrameLook placement.coverFrameArea placement.coverFrameRadius
placement.lineOffsetY placement.drawWhileBlanking placement.translationGrowsDown placement.orphanDraw placement.translationAbove
placement.translationPastBox layout.defaultLineOffset layout.defaultRubyLineOffset page.effectFrames page.textPages page.presentation page.flowPage
page.holdMs page.pairByDrawn page.reportClear page.engineRows page.keepHeld page.filterHookRedraws page.hookAnnotationPatterns
choice.contentInterleave choice.dropEffectFrames choice.ocrLoose choice.filters choice.pageFrames choice.selectRecords choice.scriptOptionsAfterLine
hide.textEffectsRead hide.legacyUnityDialogue hide.textTarget hide.preflight hide.drawsHidden hide.engineTrial.enabled
hide.engineTrial.unconfirmedLines hide.engineTrial.clickMs hide.engineTrial.skipAside hide.glyphAfterLine hide.glyphFontBlank hide.rawBlank
hide.nameChannel hide.nameBrackets hide.skipHidden hide.gpuBodyRecheck selfCheck.window selfCheck.minLines selfCheck.hideVisible selfCheck.dropRate
selfCheck.repeatRate selfCheck.choiceMismatch selfCheck.positionPx selfCheck.pairRate calibrate.positionSource calibrate.textBox calibrate.hideMethod
capture.automaticRead hide.pauseShowsLine capture.manualWindowPicture capture.automaticWindowPicture draw.roles draw.artRows draw.artPages
draw.advhdInput draw.cmvsInput draw.softpalMessage draw.cmvsMessage draw.cmvsName draw.cmvsChoice draw.cmvsBacklog draw.cmvsChoiceText
draw.majiroMessage draw.majiroName draw.majiroChoice draw.majiroBacklog draw.fvpInput draw.minoriInput draw.spikechunsoftInput
draw.unityUiHide draw.unityBacklog draw.unityComponents draw.unityChoiceHide draw.unityNameHide draw.hideNames draw.krkrLinkHide draw.krkrBacklog
draw.backlogSignal draw.engineWeight draw.lookFromPicture source.drawnPieces hide.giveBack hide.engineAlone hide.awayWithoutLine hide.engineResync source.labelRecheck
source.joinWraps page.rowContinues page.engineRowsFit page.pageVerdict draw.placedRubyFit draw.krkrAnyPackage draw.krkrStdcall draw.tyranoBacklog
draw.rpgmBacklog draw.webNameHide draw.webChoiceHide draw.webUiHide draw.yurisMessage draw.yurisName draw.yurisChoice draw.yuzuTextTitles
draw.yuzuNameTitles draw.yuzuChoiceTitles draw.yuzuGuestMethods draw.yurisBacklog draw.realliveBacklog draw.nscripterText draw.nscripterBody
draw.nscripterChoice draw.nscripterBacklog draw.embedAll draw.sourceHide draw.sourceHideProbe draw.engineTable draw.viaRoles placement.messageWindow
draw.artemisBacklog draw.layerRoles lang library.partLabels safeMode.redrawRate safeMode.effectJudge cardinal.rev cardinal.lines cardinal.maxGapMs
cardinal.sampleMs cardinal.minIntervalMin cardinal.maxLagMs cardinal.weights.row cardinal.weights.stable cardinal.weights.clean cardinal.weights.clear
cardinal.weights.choice cardinal.weights.pair cardinal.weights.leak cardinal.thresholds.settleMs cardinal.thresholds.shownRate
cardinal.thresholds.stablePx cardinal.thresholds.cnOverlapPx cardinal.thresholds.lineMs cardinal.thresholds.burstMs cardinal.thresholds.calibGapMs
cardinal.thresholds.calibWatchMs cardinal.thresholds.choiceMs cardinal.thresholds.staleChars cardinal.thresholds.preflightMs
`.trim().split(/\s+/);
function chineseKeys(){const a=summary.indexOf('const settingNames = {'),b=summary.indexOf('\n};',a);assert.ok(a>=0&&b>a);return [...summary.slice(a,b).matchAll(/^ (?:'([^']+)'|(\w+)):/gm)].map(m=>m[1]||m[2]);}

test('every named setting has an English and a Japanese name; the list of old ones without only shrinks',async()=>{
 const {foreignNames}=await load(),keys=chineseKeys();assert.ok(keys.length>200);
 const without=keys.filter(k=>!Object.hasOwn(foreignNames,k)&&!receipt.includes("'"+k+"'"));
 assert.deepEqual(without.filter(k=>!OLD.includes(k)),[],'add the English and Japanese names to foreignNames in web/profile-summary.js');
 assert.deepEqual(OLD.filter(k=>!without.includes(k)),[],'named now (or gone): take it off OLD');
 assert.ok(OLD.length<=171,'OLD never grows');
 for(const [key,names] of Object.entries(foreignNames)){
  assert.ok(keys.includes(key),key+' has a Chinese name too');assert.equal(names.length,2,key);
  assert.match(names[0],/^[\x20-\x7e]+$/,key+': English');assert.match(names[1],/[\u3040-\u30ff]/,key+': Japanese');
 }
});

test('the receipt says the name and On / Off in the interface language',async()=>{
 const {foreignProfileSetting:say}=await load();
 assert.equal(say('page.lineWithoutWait',true,'en'),'Place a question that goes straight into its options = On');
 assert.equal(say('page.lineWithoutWait',false,'ja'),'クリック待ちなしで選択肢が続く質問文も元の位置に表示する = オフ');
 assert.equal(say('no.such.key',true,'en'),null);
 assert.match(receipt,/const named=foreignProfileSetting\(key,value,locale\);if\(named\)return named;/);
});
