'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {x86}=require('../core/locale-emulator.cjs');
// The original Josou Sanmyaku build can exit before the first process sample on a non-Japanese system.
function josouOriginal(exe){
 return path.basename(exe).toLowerCase()==='女装山脈.exe'&&fs.existsSync(path.join(path.dirname(exe),'pac','jyosou.ico'));
}
function useJapanese(profile,library,exe){
 if(profile.localeMode==='off')return false;
 if(profile.localeMode==='japanese'||profile.localeJapanese===true)return true;
 if(require('../core/locale-policy.cjs').chineseSystem4Patch(exe))return false;
 return library.localeAutoJapanese!==false&&x86(exe);
}
// What the library shows as 转区 is what a launch does: the user's choice, else the scan's recommendation.
// The recommendation was made for the Japanese program: a copy switched to its Chinese version does not take it.
function mode(library){
 return library?.localeMode||(library?.localeJapanese===true&&library?.contentLanguage!=='zh'?'japanese':'auto');
}
function requiresAdministrator(exe){
 const requested=/<requestedExecutionLevel\b[^>]*\blevel\s*=\s*['"]requireAdministrator['"]/i;
 try{
  const file=exe+'.manifest',stat=fs.statSync(file);
  if(stat.isFile()&&stat.size<=65536){
   const bytes=fs.readFileSync(file);
   if(['utf8','utf16le'].some(encoding=>requested.test(bytes.toString(encoding).replace(/<!--[\s\S]*?-->/g,''))))return true;
  }
 }catch{}
 return false;
}
module.exports={mode,useJapanese,requiresAdministrator,josouOriginal};
