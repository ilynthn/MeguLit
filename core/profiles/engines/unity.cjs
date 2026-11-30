// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

// Only the legacy TextController / TextArea capability can use this renderer.
module.exports={
 engine:'unity',
 settings:{source:{inlineColors:true},hide:{legacyUnityDialogue:true,currentLineRenderer:true}},
 families:[{
  id:'07th-higurashi',
  matches:(gameKey,exe)=>gameKey ? gameKey.startsWith('higurashi-hou-') : /^higurashiep(?:0[1-9]|10)\.exe$/i.test(exe),
  settings:{
   source:{ocrDialogue:false,keepStream:['^MeguLitHigurashi$']},
   hide:{textTarget:'unityTmp',preflight:false},
   lang:{ja:{annotation:'ruby'}},
  },
 }],
};
