// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {add}=require('./semantic-rows.cjs');

// SCB 2E 01 contains two operand tags, a padded comparison and two
// little-endian words. Preserve the tags and the order of tests. We do
// not evaluate registers or assume how multiple comparisons combine.
function comparison(bytes,at,next){
 if(next-at!==11)return;
 const types=bytes.toString('latin1',at+3,at+5);
 const operator=bytes.toString('latin1',at+5,at+7).replace(/\0$/,'');
 if(!['R0','RR'].includes(types)||!['=','<','>','<=','>='].includes(operator))return;
 return {at,operator,left:{type:types[0],word:bytes.readUInt16LE(at+7)},
  right:{type:types[1],word:bytes.readUInt16LE(at+9)}};
}

// Only the archive itself can confirm a transfer. A member must have
// parsed through its 40 terminator and occur exactly once in that index.
function archive(){
 const names=new Set(),unique=new Set(),destinations=[];
 return {
  member(name,model){
   if(!names.has(name)&&model)unique.add(name);
   else unique.delete(name);
   names.add(name);
   if(!model)return;
   for(const row of model.records)if(row.targetKind==='label')destinations.push(row);
   for(const group of model.choices)for(const option of group.options)destinations.push(option);
  },
  finish(){
   for(const row of destinations)if(!unique.has(row.target?.slice(1))){
    delete row.target;
    delete row.targetKind;
   }
  },
 };
}

function reader(bytes,model,fields){
 let menu,tests=[],invalid=false;
 function command(at,op,next){
  const width=next-at,sub=op===0x2e&&width>=3?bytes[at+2]:null;
  if(sub===1){
   if(menu?.header===at)menu.valid=false;
   const test=comparison(bytes,at,next);
   // The known SCB uses at most five comparisons in a row. Do not
   // retain an unbounded sequence from truncated or foreign data.
   if(!test||tests.length>=5)invalid=true;
   else tests.push(test);
   return;
  }
  // One operand immediately after the tests, then 2E 04. In particular
  // there must not be an intervening command or a second option.
  const closed=bytes[next]===3&&bytes[next+1]===0x2e&&bytes[next+2]===4;
  let condition;
  if(invalid||tests.length){
   if(!invalid&&closed&&(op===0x21||op===0x24))condition={at:tests[0].at,tests,end:next};
   else if(menu)menu.valid=false;
   tests=[];invalid=false;
  }
  if(sub===13&&width===3){
   if(menu)menu.valid=false;
   else menu={valid:true,header:next,group:model.choices.length,guards:[]};
  }else if(sub===5&&width===3){
   if(menu?.valid&&menu.group===model.choices.length-1){
    const group=model.choices[menu.group],rows=model.records.slice(-group.options.length);
    if(group.options.length===menu.guards.length&&rows.every(r=>r.choiceGroup===group.id)){
     for(const [i,guard] of menu.guards.entries())if(guard){
      const flags={conditional:true,condition:guard};
      Object.assign(group.options[i],flags);
      Object.assign(rows[i],flags);
     }
    }
   }
   menu=null;
  }else if(menu){
   if(at===menu.header){
    // The leading 24 sets up the menu. It has no text or destination.
    if(op!==0x24||width!==11||!bytes.readUInt32LE(at+2))menu.valid=false;
   }else if(op===0x24&&width>6&&!bytes.readUInt32LE(at+2))menu.guards.push(condition);
   else if(!(op===0x3e||sub===4&&width===3))menu.valid=false;
  }
  if(op!==0x21)return;
  const values=fields(bytes.subarray(at+2,next));
  if(values.length!==1)return;
  const label=/^(!?@)(.+)$/.exec(values[0]);
  if(!label)return;
  // Keep !@ and @ distinct without inferring a return or an entry point.
  add(model,at,'unknown','',{role:'branch',command:op,mode:label[1],
   target:'@'+label[2],targetKind:'label',...(condition&&{conditional:true,condition})});
 }
 return {command};
}
module.exports={archive,reader};
