// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {profileFor} = require('../core/profiles/index.cjs');
const {replay} = require('./helpers/hook-replay.cjs');

const game = {engine:'siglus',exe:'SiglusEngine_Steam.exe',title:'CLANNAD',
  exeSha256:'116a1b6ab5902bb6dc49e25086b1ef6f07d941dbb090b497fb7a158e997dea2d'};
// CLANNAD（克兰娜德）Steam window at 1280 x 960, plate measured in the reference client.
// Use the version setting when installed, and the same frame as a replay input in isolation.
const original = profileFor(game);
const area = original.placement.speakerArea || {x:76,y:679,w:315,h:58,client:[1243,933]};
const profile = {...original,placement:{...original.placement,speakerArea:area}};
const plate = {text:'春原',x:207,y:712,w:66,h:33};
const first = '「そん時は、岡崎、僕の背中はおまえに任せるぜっ」';
const second = '「派手に散ろうぜ」';
const row = {text:first,x:267,y:779,w:735,h:35};
const scan = (t,id,rows,extra={}) => ({t,m:{type:'artText',source:'ocr',id,visible:true,
  text:rows.map(r=>r.text).join(''),rows,sw:1280,sh:960,...extra}});
const line = (t,text) => ({t,m:{type:'hookSource',text,sourceName:'EmbedSiglus',stream:'96daa0:0:0'}});
function shown(tape,p=profile) {
  const {events} = replay(tape,{profile:p,name:game.exe});
  return events.filter(e=>e.hookSource).map(e=>[e.hookSource,e.hookSpeaker||'']);
}

test('CLANNAD（克兰娜德）重挂接只露出名牌时，春原从不占正文或翻译的一句',()=>{
  // 06:48:05.322 selected EmbedSiglus; +986 ms the only OCR group was 春原.
  // The hook was silent while the reader published that group as sequence 1.
  const picture = scan(6308,1,[plate]);
  assert.deepEqual(shown([picture]),[]);
  assert.deepEqual(shown([picture,line(7400,first),scan(8600,2,[{...plate,text:'岡崎'}]),line(9400,second)]),
    [[first,'春原'],[second,'岡崎']]);
});

test('a plate and the sentence can arrive together or in either order without losing the sentence',()=>{
  for(const groups of [[[plate,row]],[[row],[plate]],[[plate],[row]]]) {
    const tape = groups.map((rows,i)=>scan(6308,i+1,rows));
    assert.deepEqual(shown(tape),[[first,'春原']]);
  }
  assert.deepEqual(shown([scan(6308,1,[plate]),scan(7050,1,[plate,row])]),[[first,'春原']]);
});

test('a declared speaker wins over conflicting OCR, and a later plate cannot overwrite dialogue',()=>{
  assert.deepEqual(shown([{t:6200,m:{type:'hookName',text:'岡崎'}},scan(6308,1,[plate]),line(7350,first),
    scan(14000,2,[plate])]),[[first,'岡崎']]);
});

test('a letterboxed client scales the plate, while short body text outside it remains readable',()=>{
  const wide={sw:1920,sh:1080};
  assert.deepEqual(shown([scan(6308,1,[{...plate,x:473,y:801,w:74,h:37}],wide)]),[]);
  assert.deepEqual(shown([scan(6308,1,[{...plate,y:786}])]),[['春原','']]);
  const noPlate={...profile,placement:{...profile.placement,speakerArea:null}};
  assert.deepEqual(shown([scan(6308,1,[plate])],noPlate),[['春原','']]);
});
