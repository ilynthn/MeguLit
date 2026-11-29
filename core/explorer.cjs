// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* explorer.exe splits its own command line at spaces, commas and '='. A path or address with one of them opens Documents
   (an address may also be cut short) unless the quotes are around it: Node quotes the whole "/select,<path>" argument, and only for spaces. */
const {spawn}=require('node:child_process');
function run(prefix,file,options,start){
 if(String(file).includes('"'))throw Error('INVALID_PATH');/* not possible in a Windows path, and it would end the quotes */
 const child=start('explorer.exe',[prefix+'"'+file+'"'],{...options,windowsVerbatimArguments:true,detached:true,stdio:'ignore'});
 child.on('error',()=>{});child.unref();
 return child;
}
/* show the file selected in its folder */
const reveal=(file,start=spawn)=>run('/select,',file,{windowsHide:true},start);
/* open the file with its own program */
const open=(file,start=spawn)=>run('',file,{},start);
/* open the address in the default browser; href has no quotes (%22) and no spaces */
const browse=(url,start=spawn)=>run('',new URL(url).href,{windowsHide:true},start);
module.exports={reveal,open,browse};
