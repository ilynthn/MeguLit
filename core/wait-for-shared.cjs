// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// Stop waiting for work owned by another caller (a shared queue or local model startup).
module.exports=function waitForShared(work,signal){
 if(!signal)return work;
 return new Promise((resolve,reject)=>{
  const cancel=()=>reject(signal.reason);
  signal.addEventListener('abort',cancel,{once:true});
  if(signal.aborted)cancel();
  work.then(resolve,reject).finally(()=>signal.removeEventListener('abort',cancel));
 });
};
