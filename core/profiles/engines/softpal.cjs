// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Engine diff: Softpal ADV (dll\\PAL.dll, data.pac). Only keys of core/profiles/defaults.cjs that every Softpal game needs.
   draw.softpalMessage: the speaker's name row takes blanks while the dialogue line is hidden and the reader draws the name at its
   place (native/megulithook/PalMessage.h). The hook acts only where it recognises the build's script function table. */
module.exports={engine:'softpal',settings:{source:{scriptSemantics:true},draw:{softpalMessage:true}}};
