// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* draw.sourceHide / draw.sourceHideProbe (2026-12-08, docs/engine-reallive-embed.md) are not turned on here: until they have passed a full
   live check in MeguLit, a game's version diff turns them on (sourceHide 3: the dialogue and the speaker's name are left undrawn at the
   engine's one character routine, native/megulithook/RealliveDraw.h; sourceHideProbe true: the mask is also sent while the hide probe runs,
   since RealLive's text stream cannot write back). With the keys off every RealLive game behaves as before. */
module.exports = {engine:'reallive',settings:{source:{scriptSemantics:true}}};
