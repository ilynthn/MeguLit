// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* KEMCO's own Unity message component (レイジングループ and others built on it, docs/re-unity-kemco.md): each character of the body,
   the name plate and the choices is a legacy TextMesh glyph that MainScene / Message / Button keep, so the Unity plugin's TextMeshPro
   and uGUI paths find nothing. Known by the component's names in the game's Assembly-CSharp (the plugin checks the actual fields and
   Mes method again before it reads or hides anything), never by a hash. Not a scenario framework: the scripts stay with the Unity
   readers (core/profiles/index.cjs unityComponent). */
const fs=require('node:fs'),path=require('node:path');
/* the metadata string heap shares suffixes (Message can be stored as the tail of nameMessage), so a name is looked for with its end only */
const NAMES=['MainScene','Message','messageSprite','parentObject','LastMes','nameMessage','dialogList','waitArray','CurrentFrame','rubyArray','fontSprite'];
let cached=null;
function matches(exe){
 const {dir,name}=path.parse(String(exe||'')),file=path.join(dir,name+'_Data','Managed','Assembly-CSharp.dll');
 const stat=fs.statSync(file,{throwIfNoEntry:false});
 if(!stat?.isFile()||stat.size>16*1024*1024)return false;
 if(cached?.file===file&&cached.size===stat.size&&cached.mtime===stat.mtimeMs)return cached.match;
 let match=false;try{const image=fs.readFileSync(file);match=NAMES.every(n=>image.includes(n+'\0'));}catch{}
 cached={file,size:stat.size,mtime:stat.mtimeMs,match};
 return match;
}
/* for a game nobody calibrated: the plugin reads the component, hides its glyphs while MeguLit hides, and the reader draws the line,
   the name plate and the choices in place, a press on a choice going to the game's own hidden button (native/unitytext/MeguLitUnityText.Kemco.cs, core/web-ui-text.cjs) */
module.exports={engine:'kemco',parent:'unity',matches,settings:{},uncalibrated:{/* the plugin reports the places */placement:{calibrateThenHide:false},/* and tells the whole sentence itself (unity-kemco-source.cjs): the rows it reports while they are typed are not sentences.
   2026-12-26: nothing it does not tell is a line either; the backlog's 「戻る」 button was read off the picture and stood there translated */source:{engineLines:false,ocrDialogue:false},draw:{kemcoSprites:true,placedRubyFit:true},page:{engineRows:true,engineRowsFit:true},input:{choicesToGame:true}}};
