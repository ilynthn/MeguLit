// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Engine diff: Majiro (MajiroArc *.arc, .mjo). Only keys of core/profiles/defaults.cjs that every Majiro game needs.
   draw.majiroMessage: the old engine's message draw call takes blanks while the dialogue is hidden (native/megulithook/MajiroMessage.h).
   The hook acts only where it recognises the build's opcode table and that one call, so a build it does not know is as before. */
module.exports={engine:'majiro',settings:{source:{scriptSemantics:true},draw:{majiroMessage:true}}};
