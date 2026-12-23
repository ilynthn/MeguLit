// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-22 an NScripter game no seed knows (Moonlight Wedding 1.30): the interpreter's text routine was found in the
   build, but nothing asked for it, so the generic stream picker took the code page conversions and showed the font name
   as the line while the real dialogue stayed drawn by the game. Such a game now gets the engine's own reader for the
   dialogue and the standard select menu from the engine file's uncalibrated layer; a later diff (seed, version or the
   player's own switch) still decides. */
process.env.MEGULIT_RELAY_BASE??='off';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const ED=require('../core/engine-draw.cjs'),Profiles=require('../core/profiles/index.cjs'),auto=require('../core/auto-profile.cjs');
const {HookNative}=require('../core/hook-native.cjs'),{inputOf}=require('../services/self-check-live.cjs'),{seededFor}=require('./helpers/kirikiri-seeded.cjs');

test('an NScripter game without a seed reads the dialogue and choices from the interpreter',()=>{
 const p=Profiles.profileFor({engine:'nscripter'});
 assert.match(p.layers,/engine-uncalibrated/);
 assert.equal(Profiles.get(p,'draw.nscripterBody',null),true);
 assert.equal(Profiles.get(p,'draw.nscripterChoice',null),true);
 const cfg=ED.settings(p);
 assert.equal(cfg.nscripterText,true);assert.equal(cfg.nscripterRoles,3);
 assert.match(ED.krkrControlText(cfg,new Map()),/ nscripterRoles=3/);
});

test('a later diff that turns the reader off still wins over the engine recommendation',()=>{
 const p=Profiles.apply(Profiles.profileFor({engine:'nscripter'}),{draw:{nscripterBody:false,nscripterChoice:false}},'test');
 assert.equal(Profiles.get(p,'draw.nscripterBody',null),false);
 assert.ok(!('nscripterText' in ED.settings(p)));
});

test('a measured build with a seed keeps exactly what its seed says',()=>{
 /* うみねこのなく頃に（海猫鸣泣之时）EP1: its version file grants the dialogue only */
 const p=Profiles.profileFor({exeSha256:'7bd024621f91d3d30c8c7598472d25e00bf0e1d3d6a54eca9d88eef7cfba1034'});
 assert.equal(p.gameKey,'umineko-no-naku-koro-ni');
 assert.doesNotMatch(p.layers,/engine-uncalibrated/);
 assert.equal(Profiles.get(p,'draw.nscripterBody',null),true);
 assert.equal(Profiles.get(p,'draw.nscripterChoice',null),false);
});

/* 2026-12-23 a piece whose place the interpreter does not give (vertical text, a build whose pen was not found) would be hidden and
   drawn nowhere: a game nobody measured hides only what was placed. A seeded game's control line stays byte for byte. */
test('未校准的游戏只藏已经报出位置的正文；有种子的游戏控制行一字不变',()=>{
 const line=p=>ED.krkrControlText({...ED.settings(p),nscripterHide:true},new Map());
 assert.equal(line(Profiles.profileFor({engine:'nscripter'})),'#cfg roles=0 embed=0 zh=1 nscripterRoles=3 nscripterHide=1 nscripterPlaced=1\r\n');
 const seeded=Profiles.profileFor({exeSha256:'7bd024621f91d3d30c8c7598472d25e00bf0e1d3d6a54eca9d88eef7cfba1034'});
 assert.match(line(seeded),/^#cfg roles=0 embed=0 zh=1 nscripterRoles=1 nscripterHide=1\r\n/);assert.doesNotMatch(line(seeded),/nscripterPlaced/);
 assert.equal(Profiles.DEFAULTS.draw.nscripterPlacedOnly,false);
 const native=fs.readFileSync(path.join(__dirname,'../native/megulithook/NScripterText.h'),'utf8');
 assert.match(native,/MayHide\(\) \{ return Placed \|\| !InterlockedCompareExchange\(&PlacedOnly, 0, 0\); \}/);
 assert.match(native,/Placed = Position\([^;]*\);\s*if \(InterlockedCompareExchange\(&SourceHide, 0, 0\) && MayHide\(\)\)/,'the place is known before the piece is hidden');
 assert.match(native,/Blank\(buffer\.data, buffer\.size\) && MayHide\(\)/,'a blank answer of the bridge cannot hide it either');
});

/* Automatic calibration records the version before left on the player's machine (core/auto-profile.cjs): on these builds they were
   measured from the generic text hooks. */
const HASH='ab'.repeat(32),SCRIPT='cd'.repeat(32),EXE='D:/g/NoSeed.exe';
const score={metrics:{dropRate:0,hideVisible:0,repeatRate:0,choiceMismatch:0,positionPx:2,pairRate:1},cost:0,lines:30};
const recorded=read=>({calibrate:{positionSource:read?null:'glyph',textBox:{x:90,y:400,w:800,h:120},hideMethod:read?'read':'hide'},page:{effectFrames:true},hide:{textEffectsRead:read},...(read?{}:{placement:{firstLineAnchor:'glyph'}})});
const old=read=>{const {base,...rec}=auto.record({key:HASH,engine:'nscripter',exe:EXE,version:'1.4.46',source:'calibration',result:{mode:read?'read':'hide',settings:recorded(read),score}});assert.equal(base,undefined);return rec;};
const withRecord=stored=>inputOf({key:HASH,exe:EXE,input:{engine:'nscripter',exe:EXE},script:SCRIPT,stored,profile:Profiles.profileFor({engine:'nscripter',exe:EXE}),shared:null});
const wire=p=>ED.krkrControlText({...ED.settings(p),nscripterHide:true},new Map());
test('上一版没验证过的自动校准记录：隐藏方式和没有记录时一样，不会再叠一种隐藏',()=>{
 const plain=Profiles.profileFor({engine:'nscripter',exe:EXE});
 for(const read of [false,true]){
  const p=Profiles.profileFor(withRecord(old(read)));
  assert.match(p.layers,/engine-uncalibrated\+auto$/);
  assert.equal(wire(p),wire(plain));assert.match(wire(p),/ nscripterRoles=3 nscripterHide=1 nscripterPlaced=1/);
  for(const k of ['preflight','drawsHidden','glyphTrial','awayWithoutLine'])assert.equal(p.hide[k],plain.hide[k],k);
  assert.deepEqual(HookNative.prototype.bridgeProfile.call({profile:p}),HookNative.prototype.bridgeProfile.call({profile:plain}),'the bridge reads and hides the same stream');
 }
});
test('上一版验证过的记录：和升级前完全一样，引擎一侧一个字都不藏',()=>{
 const rec={...old(false),verifiedScript:SCRIPT},p=Profiles.profileFor(withRecord(rec));
 assert.doesNotMatch(p.layers,/engine-uncalibrated/);assert.match(p.layers,/verified-local$/);
 const before=seededFor('nscripter',withRecord(rec));
 for(const k of Object.keys(Profiles.DEFAULTS))assert.deepEqual(p[k],before[k],k);
 assert.doesNotMatch(wire(p),/nscripter/);
});
