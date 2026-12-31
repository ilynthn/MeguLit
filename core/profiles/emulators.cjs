// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* A console emulator by its program name -> the engine file of its games. The library and the LunaHook class check read a game's folder;
   an emulator's folder holds no game, so a game in one had no engine at all and ran as a PC game nobody knows (2026-12-31, a player's PSP
   disc image in PPSSPP: the reader waited for a layer to say where the text is, and nothing on the emulator's process ever does).
   The hook files: native/megulithook/YuzuEngine.cpp, PpssppEngine.cpp, Vita3kEngine.cpp, Pcsx2Engine.cpp. */
const path=require('node:path');
const YUZU=['yuzu','suyu','sudachi','sumi','citron','eden'];
const FAMILIES=[['yuzu',new RegExp('^(?:'+YUZU.join('|')+')$')],['ppsspp',/^ppsspp/],['vita3k',/^vita3k$/],['pcsx2',/^pcsx2/]];
function emulatorEngine(exe){const name=path.win32.basename(String(exe||'')).toLowerCase().replace(/\.exe$/,'');return name?FAMILIES.find(([,re])=>re.test(name))?.[0]||'':'';}
/* An emulated game nobody calibrated. Its text is drawn inside the emulated machine: only the write-back into the game's own string hides it
   (native/megulithook/GuestText.h), and only the picture says where it stands. So the layout is learned off the first lines as for any
   other unknown engine (placement.calibrateThenHide), with the reader beside the game's text until then, and the game's string is blanked
   from there on, our line exactly at the measured place (lineOnItsPlace); a console game has no row of buttons under its text (translationButtonRows). A string the hook cannot write stays, and the reader lays its line on it unpainted (core/layout-learn.cjs `off`). */
const uncalibrated={source:{emulatorGuestWrite:true},placement:{learnAside:true,learnGlyphs:false,layoutPerStream:true,lineOnItsPlace:true,translationButtonRows:0}};
module.exports={YUZU,emulatorEngine,uncalibrated};
