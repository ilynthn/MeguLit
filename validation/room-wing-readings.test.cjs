// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2027-01-01, 魔法使いの夜（魔法使之夜）: 二部屋 in 「二部屋で事足りる」 was read にぶ + や, 西館 にしだて (a family name). Numbers of rooms and the wings of a
   house, and the words that only look like them. The tokens are what SudachiDict gives: surface/reading/part of speech. */
const test=require('node:test'),assert=require('node:assert/strict');
const {numberTokens}=require('../core/counter-reading.cjs'),{contextReadings}=require('../core/context-reading.cjs');
const kana=s=>s.replace(/[ァ-ヶ]/g,c=>String.fromCharCode(c.charCodeAt(0)-96));
const line=spec=>{let at=0;return spec.split(' ').map(piece=>{const [surface,reading,pos]=piece.split('/'),start=at,grammar=[...pos.split('-'),'*','*'].slice(0,3);at+=[...surface].length;
 return {surface,reading,base_form:surface,grammar,pos:grammar[0],start,end:at,pitch:[]};});};
const NUM='名詞-数詞',NOUN='名詞-普通名詞-一般',ROOM='部屋/ヘヤ/'+NOUN,PART='部/ブ/名詞-普通名詞-助数詞可能',DAI='第/ダイ/接頭辞',NO='の/ノ/助詞-格助詞',NAME='名詞-固有名詞-人名';
/* as core/learning-native.cjs runs them */
const read=spec=>contextReadings(numberTokens(numberTokens(line(spec)),true)).map(t=>t.surface+':'+kana(t.reading)).join(' ');
for(const [what,rows] of Object.entries({
 'rooms are counted ひとへや, ふたへや, then with the plain number':[
  ['それ/ソレ/代名詞 も/モ/助詞-係助詞 二部/ニブ/'+NOUN+' 屋/ヤ/接尾辞-名詞的-一般 で/デ/助詞-格助詞 事足りる/コトタリル/動詞-一般','二部屋:ふたへや'],
  ['一部/イチブ/名詞-普通名詞-副詞可能 屋/ヤ/接尾辞-名詞的-一般 しか/シカ/助詞-副助詞','一部屋:ひとへや'],
  ['もう/モウ/副詞 一/イチ/'+NUM+' '+ROOM+' 借りる/カリル/動詞-一般','一部屋:ひとへや'],
  ['2/ニ/'+NUM+' '+ROOM,'2部屋:ふたへや'],['２/ニ/'+NUM+' '+ROOM,'２部屋:ふたへや']],
 'a part, and the second of something, stay':[
  ['二部/ニブ/'+NOUN+' だけ/ダケ/助詞-副助詞','二部:にぶ'],['二部/ニブ/'+NOUN+' 構成/コウセイ/名詞-普通名詞-サ変可能','二部:にぶ 構成:こうせい'],
  [DAI+' 二/ニ/'+NUM+' '+PART,'二:に 部:ぶ'],[DAI+' 二/ニ/'+NUM+' '+ROOM,'二:に 部屋:へや'],
  ['二部/ニブ/'+NOUN+' 屋上/オクジョウ/'+NOUN,'二部:にぶ 屋上:おくじょう'],['一部/イチブ/名詞-普通名詞-副詞可能 屋根/ヤネ/'+NOUN,'一部:いちぶ 屋根:やね'],
  ['一部/イチブ/名詞-普通名詞-副詞可能 '+NO+' 屋敷/ヤシキ/'+NOUN,'一部:いちぶ の:の 屋敷:やしき']],
 'the wings of a house':[
  ['東館/ヒガシカン/'+NOUN+' と/ト/助詞-格助詞 西館/ニシダテ/'+NAME+' と/ト/助詞-格助詞','東館:ひがしかん と:と 西館:にしかん'],
  ['西館/ニシダテ/'+NAME+' に/ニ/助詞-格助詞 行く/イク/動詞-非自立可能','西館:にしかん'],['西館/ニシダテ/'+NAME,'西館:にしかん'],
  ['北館/キタダテ/'+NAME+' と/ト/助詞-格助詞 南館/ミナミカン/'+NOUN,'北館:きたかん と:と 南館:みなみかん']],
 'a person called so, and other houses, stay':[
  ['西館/ニシダテ/'+NAME+' さん/サン/接尾辞-名詞的-一般','西館:にしだて さん:さん'],['西館/ニシダテ/'+NAME+' 太郎/タロウ/'+NAME,'西館:にしだて 太郎:たろう'],
  ['西/ニシ/'+NOUN+' '+NO+' 館/ヤカタ/'+NOUN,'西:にし の:の 館:やかた'],['図書館/トショカン/'+NOUN,'図書館:としょかん'],['洋館/ヨウカン/'+NOUN,'洋館:ようかん']],
}))test(what,()=>{for(const [spec,want] of rows){const said=read(spec);assert.ok((' '+said+' ').includes(' '+want+' '),want+' in '+said);}});
