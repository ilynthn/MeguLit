// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');

function decode(line){
 const match=/-EncodedCommand (\S+) -EncodedArguments (\S+)$/.exec(line);
 assert.ok(match,'the launcher carries both encoded arguments');
 const source=Buffer.from(match[1],'base64').toString('utf16le');
 const xml=Buffer.from(match[2],'base64').toString('utf16le');
 const data=JSON.parse(Buffer.from(/<S>([^<]+)<\/S>/.exec(xml)[1],'base64').toString('utf8'));
 return {encoded:match[1],encodedArguments:match[2],source,data,mark:path.join(data.root,'cache','update',data.mark)};
}

async function capture(update,root){
 let launched;
 const acknowledge=(cmd,args,{env})=>{
  launched=decode(env.MEGULIT_UPDATE_COMMAND);
  const child=new EventEmitter();
  process.nextTick(()=>{
   fs.mkdirSync(path.dirname(launched.mark),{recursive:true});
   fs.writeFileSync(launched.mark,'1');
   child.emit('exit',0);
  });
  return child;
 };
 assert.equal(await update.launchScript(root,{run:acknowledge}),true);
 return launched;
}

module.exports={decode,capture};
