// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* #1872 WHITE ALBUM2（白色相簿2）, Leaf. Two things left the first lines after a bind wrong (live 2026-12-06, hook-diagnostics):
   1. "font probe draws with Segoe UI 12px (gdi, 30 chars)", then "glyph pass-through trial line chars=4": the only GDI glyphs of
      the game are its window menu bar, the dialogue comes from its own font sheets. HookBridge still passed one dialogue line back
      unchanged to see whether the font layer could blank it; nothing could, so the game's 「あ…」 stayed under MeguLit's own line.
      The game's seed now says hide.glyphTrial=false: no trial line, the writable stream is written back hidden from its first line
      (live after the fix: "guarded replace EmbedLeaf chars=4" for that same first line).
   2. first run on a PC: "auto-select Leaf", "source id=45151f chars=11", "select id=451554 name=EmbedLeaf" within 20 ms. The
      writable sibling's history still ended with the sentence before; it was sent as the line on screen and the reader stayed on
      「あ…」 over the game's 「とうとう、降ってきた。」. A history line is no longer sent right after a live line of the same click
      (live after the fix: "history not sent EmbedLeaf: a live line of this click is newer").
   The bridge is native: its rules are checked by HookBridge.exe --self-test (Build-HookBridge.ps1, CI native self-tests); this
   file checks that the seed reaches the bridge and that the bridge holds the rules and their self-tests. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const P = require('../core/profiles/index.cjs');
const { HookNative } = require('../core/hook-native.cjs');
const { seededFor } = require('./helpers/kirikiri-seeded.cjs');
const { DOMAINS, okValue } = require('../core/profiles/domains.cjs');
const bridgeProfile = profile => HookNative.prototype.bridgeProfile.call({ profile });
const bridge = fs.readFileSync(path.join(__dirname, '..', 'native', 'HookBridge.cs'), 'utf8');

test('WHITE ALBUM2 tells the bridge its text never goes through Windows glyph calls; other games keep the trial line', () => {
  const wa2 = P.profileFor({ exe: 'WA2.exe', exeSha256: 'c395d93f74695d2bb7a4fb2fe30486a5d37715b4c30bf20451883569bba3990b' });
  assert.equal(wa2.gameKey, 'white-album-2');
  assert.equal(wa2.hide.glyphTrial, false);
  assert.equal(bridgeProfile(wa2).glyphTrial, false);
  /* any build of the game: the key sits in the game layer, not with one exe */
  const byTitle = P.profileFor({ engine: 'leaf', exe: 'D:/games/wa2/WA2.exe', title: 'WHITE ALBUM2' });
  assert.equal(byTitle.gameKey, 'white-album-2');
  assert.equal(bridgeProfile(byTitle).glyphTrial, false);
  for (const profile of [P.profileFor({}), P.profileFor({ engine: 'kirikiri', exe: 'D:/x/other.exe', title: 'other' }), seededFor('bgi', { exe: 'D:/x/BGI.exe', title: 'x' })]) {
    assert.equal(profile.hide.glyphTrial, null, 'the kernel decides');
    assert.equal('glyphTrial' in bridgeProfile(profile), false, 'nothing is sent: the bridge keeps its rule');
  }
  assert.equal(okValue(DOMAINS['hide.glyphTrial'], false), true);
  assert.equal(okValue(DOMAINS['hide.glyphTrial'], null), true);
  assert.equal(okValue(DOMAINS['hide.glyphTrial'], true), false, 'a diff cannot force a trial the kernel would not make');
});

test('WHITE ALBUM2 always takes the writable EmbedLeaf stream: the read-only Leaf stream is never auto-selected', () => {
  /* #1872 user diagnostics (1.4.32): no stream was ever remembered on that PC, so each launch took whichever hook's line came first.
     08:39:40 "auto-select Leaf (first dialogue stream of 3)": the read-only stream, hidden only by the GPU layer and placed by its
     backbuffer boxes; 07:09:02 "auto-select EmbedLeaf": the writable stream the 11-30 acceptance (#1520) ran on. */
  const wa2 = P.profileFor({ exe: 'WA2.exe', exeSha256: 'c395d93f74695d2bb7a4fb2fe30486a5d37715b4c30bf20451883569bba3990b' });
  const skip = bridgeProfile(wa2).autoSelectSkip;
  assert.deepEqual(skip, ['^Leaf$'], 'the bridge is told to leave the read-only stream auxiliary');
  const skipped = name => skip.some(pattern => new RegExp(pattern, 'u').test(name));
  assert.equal(skipped('Leaf'), true);
  assert.equal(skipped('EmbedLeaf'), false, 'the writable stream stays selectable');
  assert.equal(okValue(DOMAINS['source.autoSelectSkip'], skip), true);
  for (const profile of [P.profileFor({}), P.profileFor({ engine: 'leaf', exe: 'D:/x/other.exe', title: 'other Leaf game' })])
    assert.equal('autoSelectSkip' in bridgeProfile(profile), false, 'other games keep the kernel rule');
  assert.match(bridge, /Diagnostic\("leave "\+left\+": the profile's autoSelectSkip names it"\)/, 'a stream taken before the profile arrived is left for the dialogue stream');
});

test('the bridge skips the trial line only on that profile and its self-test covers both ways', () => {
  assert.match(bridge, /ProfileGlyphTrial=!\(d!=null&&d\.TryGetValue\("glyphTrial",out av\)&&false\.Equals\(av\)\)/, 'left out or true = the kernel rule');
  const rule = bridge.indexOf('if(!ProfileGlyphTrial){GlyphAllNote(');
  const trial = bridge.indexOf('Diagnostic("glyph pass-through trial line chars="');
  const proven = bridge.indexOf('if(GlyphProven)return true;');
  assert.ok(rule > 0 && trial > rule, 'the profile is asked before a trial line is taken');
  assert.ok(proven > 0 && proven < rule, 'a layer that has proven it hides this game still passes lines through');
  assert.ok(bridge.includes('ApplyProfile(Json.Deserialize<Dictionary<string,object>>("{\\"glyphTrial\\":false}"));if(ProfileGlyphTrial||GlyphAllOk('), 'self-test: GDI glyphs seen, no trial line');
  assert.ok(bridge.includes('ApplyProfile(Json.Deserialize<Dictionary<string,object>>("{}"));if(!ProfileGlyphTrial||!GlyphAllOk('), 'self-test: the kernel rule is back without the key');
});

test('WHITE ALBUM2 does not take a stream\'s history for the line on screen right after a live line of the same click; other games keep the kernel rule', () => {
  /* #1930 review: the rule is the game's (source.historyAfterLive=false), not a new kernel default for every stream switch */
  const wa2 = P.profileFor({ exe: 'WA2.exe', exeSha256: 'c395d93f74695d2bb7a4fb2fe30486a5d37715b4c30bf20451883569bba3990b' });
  assert.equal(wa2.source.historyAfterLive, false);
  assert.equal(bridgeProfile(wa2).historyAfterLive, false);
  for (const profile of [P.profileFor({}), P.profileFor({ engine: 'leaf', exe: 'D:/x/other.exe', title: 'other Leaf game' }), P.profileFor({ engine: 'kirikiri', exe: 'D:/x/other.exe', title: 'other' })]) {
    assert.equal(profile.source.historyAfterLive, null, 'the kernel decides');
    assert.equal('historyAfterLive' in bridgeProfile(profile), false, 'nothing is sent: the bridge sends the history as before');
  }
  assert.equal(okValue(DOMAINS['source.historyAfterLive'], false), true);
  assert.equal(okValue(DOMAINS['source.historyAfterLive'], true), false);
  assert.ok(bridge.includes('static bool HistoryCurrent(DateTime lastLive,DateTime now){return (now-lastLive).TotalMilliseconds>=EngineBatchMs;}'));
  assert.match(bridge, /!ReceivedText&&!String\.IsNullOrWhiteSpace\(s\)&&!\(ProfileLabelRecheck&&UnshownLabel\(s\)\)\)\{if\(!ProfileHistoryAfterLive&&!HistoryCurrent\(LastLiveSourceAt,DateTime\.UtcNow\)\)\{Diagnostic\("history not sent "/, 'only on that profile, asked before the history line is emitted');
  assert.ok(bridge.includes('static volatile bool ProfileHistoryAfterLive=true;'), 'left out = the kernel rule');
  assert.ok(bridge.includes('ReceivedText=true;LastSourceAt=DateTime.UtcNow;LastLiveSourceAt=LastSourceAt;Diagnostic("source id="'), 'only a live line of the selected stream counts');
  assert.ok(bridge.includes('LastSourceAt=DateTime.UtcNow;LastLiveSourceAt=DateTime.MinValue;Interlocked.Exchange(ref StreamProbe,0);'), 'a new game session starts without one: a remembered stream still shows the line on screen');
  assert.ok(bridge.includes('if(!HistoryCurrentSelfTest()){Console.Error.WriteLine("FAIL stream history after a live line");return 3;}'), 'checked by --self-test');
});
