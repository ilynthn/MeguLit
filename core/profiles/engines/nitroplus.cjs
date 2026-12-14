// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Nitroplus. draw.sourceHide 1 (2026-12-15, docs/engine-nitroplus-draw.md): while MeguLit hides the game's text, the dialogue is left
   undrawn at the glyph routine of the 2003-era runtime (system.dll, native/megulithook/NitroDraw.h): its typewriter glyphs are drawn
   as the full-width space, options and every other text stay the game's. Live-checked on 沙耶の唄 with the Chinese patch and with the
   Japanese script restored. A Nitroplus build without that routine (the later NPA / NPK runtimes) finds nothing to hook, so the key
   changes nothing there. */
module.exports={engine:'nitroplus',settings:{draw:{sourceHide:1}}};
