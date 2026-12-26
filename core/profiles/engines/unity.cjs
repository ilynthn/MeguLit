// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

// Only the legacy TextController / TextArea capability can use this renderer.
module.exports={
 engine:'unity',
 /* capture.manualWindowPicture: a Unity player presents through a flip-model swap chain, and BitBlt from such a window's DC gives
    the picture of the first read for the rest of the session (measured on 魔法少女ノ魔女裁判: the title screen two dialogue lines
    later, while Windows.Graphics.Capture showed the current line). capture.automaticRead stays off: 2026-12-03 (owner, test pack
    combined-1203c, 魔法少女ノ魔女裁判) with it on, the first line of a new game was shown in the original again; the first line being
    hidden comes before an automatic calibration. A calibration the user starts reads through automaticWindowPicture's session. */
 settings:{source:{inlineColors:true},hide:{legacyUnityDialogue:true},capture:{manualWindowPicture:'wgc',automaticRead:false,automaticWindowPicture:'wgc'}},
 /* 2026-12-23 a game nobody calibrated: the hook follows the dialogue component itself (draw.unityLines, native/megulithook/UnityLines.h),
    so what that component laid out is the line and the page. The backlog stays the game's. Other setters (NGUI, UI Toolkit, 3D text) keep the write-back and the
    player's own calibration, so hide.preflight and hide.drawsHidden stay the kernel's. */
 uncalibrated:{
  /* the hook reports the places */placement:{calibrateThenHide:false},
  source:{engineLines:true,labelRecheck:true,joinWraps:true},
  page:{engineRows:true,reportClear:true,engineRowsFit:true,pageVerdict:true},
  hide:{glyphTrial:false,engineAlone:true,awayWithoutLine:true,engineResync:true},
  draw:{unityLines:true,unityNameHide:true,unityChoiceHide:true,placedRubyFit:true,inkIsText:true},
 },
 families:[{
  id:'07th-higurashi',
  matches:(gameKey,exe)=>gameKey ? gameKey.startsWith('higurashi-hou-') : /^higurashiep(?:0[1-9]|10)\.exe$/i.test(exe),
  settings:{
   source:{ocrDialogue:false,keepStream:['^MeguLitHigurashi$']},
   hide:{textTarget:'unityTmp',preflight:false,pauseShowsLine:true},
   lang:{ja:{annotation:'ruby'}},
  },
 }],
};
