// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

// Only the legacy TextController / TextArea capability can use this renderer.
module.exports={
 engine:'unity',
 /* capture.manualWindowPicture: a Unity player presents through a flip-model swap chain, and BitBlt from such a window's DC gives
    the picture of the first read for the rest of the session (measured on 魔法少女ノ魔女裁判: the title screen two dialogue lines
    later, while Windows.Graphics.Capture showed the current line). */
 settings:{source:{inlineColors:true},hide:{legacyUnityDialogue:true},capture:{manualWindowPicture:'wgc'}},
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
