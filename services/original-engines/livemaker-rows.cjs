// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const {add}=require('./semantic-rows.cjs');

// The legacy index splits at variables. In the displayed message a variable
// takes up a slot between the surrounding glyphs, even at either end.
function insert(scene,{scenario,command,target,hist,wait,stop}){
 const {glyphs,decorators,conditions}=scenario;
 const box=typeof target==='string'&&target?target:undefined;
 let row,start,style,alignment,padding,actor,alternate,speed,prior;
 function cue(type,fields){
  if(row)(row.controls??=[]).push({type,at:row.text.length,...fields});
 }
 function closeRun(){
  if(!style)return;
  const d=decorators[style.id];
  // Count applies to the whole decorator. A disjoint or conditional
  // subset cannot establish which part of a reading belongs here.
  if(d?.ruby&&d.count===style.count&&style.count===counts.get(style.id)){
   const base=row.text.slice(style.start);
   (row.ruby??=[]).push([base,d.ruby]);
   (row.readings??=[]).push({start:style.start,end:row.text.length,reading:d.ruby});
  }
  style=null;
 }
 function flush(){
  if(!row)return;
  closeRun();
  if(!row.text&&!row.refs){row=null;return;}
  const kind=alternate?'unknown':!row.text?'template':actor?'dialogue':'unknown';
  const id=command+'.'+start;
  if(alternate){row.role='conditional';row.conditional=true;}
  else{
   if(actor){
    row.speaker=actor;
    add(scene,id+'.name','speaker-name','',{text:actor});
   }else if(kind==='unknown')row.role='body';
   if(typeof hist==='boolean')row.backlog=hist;
  }
  const windowId=alternate||box;
  if(windowId||padding)row.window={...(windowId&&{id:windowId}),...padding};
  if(alignment)row.align=alignment;
  prior=add(scene,id,kind,'',row);
  row=null;
 }
 const counts=new Map();
 for(const g of glyphs)if(g.decorator>=0)counts.set(g.decorator,(counts.get(g.decorator)||0)+1);
 for(const [i,g] of glyphs.entries()){
  if(g.type===1||g.type===7){
   // A condition names a different recipient (e.g. the history box).
   // Keep such text addressable but never merge it into the active line.
   const recipient=conditions[g.condition]?.target;
   const other=recipient&&recipient!==box?recipient:undefined;
   if(row&&other!==alternate)flush();
   if(!row){
    start=i;alternate=other;speed=undefined;
    row={text:'',command:'TextIns'};
   }
   const offset=row.text.length;
   if(speed!==g.speed){speed=g.speed;cue('speed',{value:String(speed)});}
   if(g.type===7){
    closeRun();
    // TpWord 100 and 101 give an expression, not a name: the line cannot be joined across a value nobody can name
    if(g.variable===undefined){flush();continue;}
    if(g.variable)(row.refs??=[]).push({start:offset,end:offset,ref:g.variable});
    continue;
   }
   if(g.decorator!==style?.id){
    closeRun();
    if(g.decorator>=0)style={start:offset,id:g.decorator,count:0};
   }
   if(style)style.count++;
   row.text+=g.ch;
   continue;
  }
  closeRun();
  if(g.type===9||g.type===10)continue; // a picture standing in the sentence, or a variable only the history shows
  const control=g.type===3?['break','page','wait','clear'][g.breakType]:
   g.type===4?'indent':g.type===5?'undent':
    g.type===6&&g.event.split('\r\n',1)[0]==='\x01PAUSE'?'wait':null;
  if(control){
   if(!row)add(scene,command+'.'+i,'system','',{command:'TextIns',controls:[{at:0,type:control}],...(box&&{window:{id:box}})});
   else if(control==='break')row.text+='\n';
   else cue(control);
   if(!row||g.type===4||g.type===5||control==='break')continue;
  }
  flush();
  if(g.type===2){
   alignment=({1:'left',2:'right',3:'center'})[g.align];
   padding=scenario.version===105?{paddingLeft:g.paddingLeft,paddingRight:g.paddingRight,
    ...(g.noHeight<=1&&{noHeight:!!g.noHeight})}:undefined;
  }else if(g.type===6){
   const [event,name]=g.event.split('\r\n',2);
   if(event==='NAMELABEL')actor=name;
   else if(event==='\x01NAMELABEL')actor=undefined;
  }
 }
 flush();
 // TextIns.Wait has no effect unless StopEvent is enabled. It blocks
 // until the message box finishes, not necessarily until a mouse click.
 if(wait===true&&stop===true&&prior&&!alternate)
  (prior.controls??=[]).push({type:'waitWindow',at:prior.text.length});
}

function model(script,name){
 const scene={name,records:[],choices:[]};
 const messages=new Map(script.scenarios.map(s=>[s.command,s]));
 for(const [i,cmd] of script.commands.entries()){
  if(cmd.mute)continue;
  if(cmd.type===20)insert(scene,messages.get(i));
  else if((cmd.type===4||cmd.type===5)&&cmd.page){
   // LSB references are page + label, not a byte offset or menu choice.
   add(scene,i,'system','',{role:'branch',command:cmd.type===4?'Jump':'Call',
    target:cmd.page+':'+cmd.label,targetKind:'label',
    ...(cmd.enabled===undefined?{conditional:true}:{enabledWhen:cmd.enabled})});
  }
 }
 return scene;
}
module.exports={model};
