// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Switch titles on yuzu/Eden. A Unity title the hook's table has no row for is read from the Unity UI text setters the guest scan
   finds (source.yuzuUnitySetters, native/megulithook/YuzuEngine.cpp); tried live on ときめきメモリアル Girl's Side 4th Heart and
   薄桜鬼異聞 ベレジンスキーの魔女 with their table rows switched off. CRIWARE, the audio and movie middleware most Switch titles carry, prints its
   warnings into a debug console some titles keep as a Unity text: such a stream is a log, never the dialogue (source.logStreamLines) */
module.exports={engine:'yuzu', /* a title with a measured layout has a seed, and core/yuzu-placement.cjs reports its places; any other title is learned like every emulated game */ uncalibrated:require('../emulators.cjs').uncalibrated,
 settings:{source:{yuzuUnitySetters:true,logStreamLines:['^\\[CRIWARE\\] ']}}};
