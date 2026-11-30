// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

// Only the legacy TextController / TextArea capability can use this renderer.
module.exports={
 engine:'unity',
 settings:{source:{inlineColors:true},hide:{legacyUnityDialogue:true}},
 families:[{
  id:'07th-higurashi',
  matches:(gameKey,exe)=>gameKey ? gameKey.startsWith('higurashi-hou-') : /^higurashiep(?:0[1-9]|10)\.exe$/i.test(exe),
  settings:{
   source:{keepStream:['^MeguLitHigurashi$']},
   hide:{textTarget:'unityTmp'},
   placement:{dialogueArea:{x:232,y:39,w:816,h:481,client:[1280,720]}},
   lang:{ja:{annotation:'ruby'}},
  },
 }],
};
