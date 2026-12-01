// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs=require('node:fs'),path=require('node:path');
// Reduced decoded commands from the first Trial04 objection menu. Values retain the actual
// script positions, handler and nested wait/goto. The label of a choice is a text-map reference.
function trial(){
 const name='Act01_Chapter01/Act01_Chapter01_Trial04',refs=[],commands=[],lines=[];
 const value=v=>({hasValue:1,value:v}),part=id=>value({parts:[{id,text:''}]});
 function command(lineIndex,indent,cls,fields={}){
  const rid=1000+refs.length;
  refs.push({rid,type:{class:cls},data:{indent,playbackSpot:{lineIndex,inlineIndex:0},...fields}});
  commands.push({rid});
 }
 command(115,0,'AddChoice',{ChoiceSummary:part('0101Trial04_Choice002'),HandlerId:value('Trial')});
 command(116,1,'PlaySfxModified');command(117,1,'StopVoice');command(118,1,'CancelGosub');
 command(119,1,'GotoModified',{Path:value({value:value('Judge1-4-4')})});
 command(121,0,'AddChoice',{ChoiceSummary:part('Common_Return'),HandlerId:value('Trial')});
 command(122,1,'ChangeTrialPauseMode');command(123,1,'Wait');command(124,1,'Return');
 command(126,0,'StopForChoice');
 return {path:name,textMap:{idToText:{keys:['0101Trial04_Choice002','Common_Return'],values:['矢は刺さらなかった','戻る']}},
  playlist:{commands},lines,references:{RefIds:refs}};
}
function install(dir){
 const scripts=path.join(dir,'Demo_Data','StreamingAssets','Naninovel','Scripts');
 fs.mkdirSync(scripts,{recursive:true});
 // The colored AnAn line and the narrative sentence are short source samples from Trial12 and Bad05.
 // Remaining commands exercise the same Naninovel syntax in a separate, synthetic menu.
 const source=['; menu fixture','@showUI DebateUI','AnAn: <color=#9c8eff><b>【エマを疑え】</b></color>！',
  '@choice "上"','@choice "下" goto:.next','@wait 1','@choice "戻る"','@stop',
  '@print "<ruby=かんしゅ>看守</ruby>"','ハンナの言う通りだった。'];
 fs.writeFileSync(path.join(scripts,'Demo.nani'),source.join('\n'));
 return path.join(dir,'Demo.exe');
}
function models(dir){
 install(dir);
 return require('../../services/original-engines/naninovel.cjs').semanticScenes?.(dir)||[];
}
if(require.main===module){
 const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'nani-schema-'));
 try{process.stdout.write(JSON.stringify(models(root)));}finally{fs.rmSync(root,{recursive:true,force:true});}
}
module.exports={trial,install,models};
