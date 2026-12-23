// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Engine diff: NeXAS (GIGA / Team BALDRHEAD; *.pac archives, services/original-engines/nexas.cjs). Only keys of
   core/profiles/defaults.cjs that every NeXAS game needs and no other engine does; one game's fix goes to its game file. */
module.exports={
 engine:'nexas',
 /* 2026-11-27 (アイキス3 sexy: 「１・ちょっと教えて欲しい」 / 「２・当然みんなの事はちゃんと知ってる」 drawn by GetGlyphOutline in the dialogue font
    right after the line that names them were blanked by the glyph hide): NeXAS draws its options after the line in the same font */
 /* the NeXAS display codes in the hook text (services/original-engines/nexas.cjs clean(): @r<base>@<ruby>@ keeps the base, @v voice,
    @h face, @t wait, @n break, @k @d @g @b) */
 /* the options are yellow with a dark outline: Windows OCR reads half their characters */
 settings:{choice:{ocrLoose:true},hide:{glyphAfterLine:true},source:{scriptSemantics:true,stripCodes:['@[rR]([^@]*)@[^@]*@','@・@','@[vh][\\w-]+','@t\\d+','@[nkdgb]']}},
 bodyStream:'MeguLitBody',/* the message window's own text object; names, options and the backlog are never in it */
 /* no seed and no calibration: the message window's characters stay undrawn and the engine says where each one goes
    (native/megulithook/NexasBody.h, docs/engine-nexas-embed.md); a build it does not know is left alone */
 uncalibrated:{draw:{sourceHide:1,sourceHideProbe:true,engineBody:true,placedRubyFit:true},
  input:{choicesToGame:true},/* the options stay the game's; what is drawn over them takes no press */
  hide:{awayWithoutLine:true},
  page:{engineRows:true,reportClear:true,rowContinues:true,engineRowsFit:true,pageVerdict:true},
  source:{labelRecheck:true,joinWraps:true}},
 /* only once the engine side found this build's text layout (core/profiles/index.cjs). engineAlone: the engine side hides from the first
    line, before the text stream was chosen; its other text hooks repeat the line or cut it up, and are not taken */
 uncalibratedReady:{hide:{preflight:false,drawsHidden:true,glyphTrial:false,engineAlone:true}},
};
