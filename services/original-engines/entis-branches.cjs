// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

// Cotopha scenario wrappers register options in order. ChkSelect(1) tests
// the first registration, not the integer passed as AddSelect's second
// argument. Keep the return/status path separate from that predicate.
function selectionBranches(limit,model){
 const returned=Symbol(),status=Symbol(),exitGuard=Symbol();
 const later=new Map();
 let priorStops=false,active,registered=0,foreign=false;

 function show(op,slot,count){
  const complete=registered===count&&!foreign;
  registered=0;foreign=false;
  if(!model||!count||!complete||op.call!=='StartSelect'||op.mode!==5)return;
  const options=model.choices.at(-1).options;
  if(options.some(o=>!Number.isInteger(o.selection)))return;
  active={rows:model.records.slice(-count),options,slot,stack:[returned]};
 }

 function advance(op,source){
  if(source!==undefined){
   // Resume a forward non-match only if it is the sole incoming edge.
   // An unrelated jump, catch or fall-through could carry a different menu.
   const route=later.get(op.pos);
   active=priorStops&&route&&route.from===source?route.state:null;
   later.delete(op.pos);
  }
  priorStops=op.code===6||op.code===9;
  if(op.functionEntry){later.clear();registered=0;foreign=false;}
  if(op.call==='AddSelect'){
   registered++;
   if(op.mode!==5)foreign=true;
  }
  if(!active)return;
  const {stack,rows,options}=active;
  if(op.arg&&stack.length<8){
   if(Number.isInteger(op.value))stack.push(op.value);
   else if(active.stored&&op.slot===active.slot)stack.push(status);
   else active=null;
   return;
  }
  if(op.free&&stack.length){stack.pop();return;}
  // The wrapper may save StartSelect's return code, test 20/30 (exit)
  // or 40 (return), then check the actual choice on the normal path.
  if(op.code===3&&op.operand===255&&active.slot!=null&&stack.at(-1)===returned){
   active.stored=true;stack[stack.length-1]=status;return;
  }
  if(op.code===14&&op.operand===1&&stack.at(-2)===status&&[20,30,40].includes(stack.at(-1))){
   stack.splice(-2,2,exitGuard);return;
  }
  if(op.code===12&&[6,9].includes(op.operand)&&stack.at(-2)===exitGuard&&stack.at(-1)===exitGuard){
   stack.splice(-2,2,exitGuard);return;
  }
  if(op.call==='ChkSelect'&&op.mode===5&&op.argc===1){
   const ordinal=stack.pop();
   if(Number.isInteger(ordinal)&&ordinal>0&&ordinal<=rows.length){
    stack.push({index:ordinal-1});return;
   }
  }
  // Only the result consumed by this CJump can prove an edge. The
  // push-condition variants are part of a larger boolean expression.
  if(op.code===7&&op.flag<=1&&op.target!==op.end){
   const condition=stack.pop();
   if(condition===exitGuard||condition?.index!=null){
    const yes=op.flag?op.target:op.end,no=op.flag?op.end:op.target;
    const i=condition.index;
    if(i!=null&&yes<limit&&rows[i].target==null){
     const fields={target:yes,targetKind:'byte'};
     Object.assign(rows[i],fields);
     Object.assign(options[i],fields);
    }
    if(no===op.end)return;
    if(no>op.end&&no<limit)later.set(no,{from:op.pos,state:active});
   }
  }
  active=null;
 }
 return {advance,show};
}
module.exports={selectionBranches};
