// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs=require('node:fs'), path=require('node:path');
const {execFile}=require('node:child_process');
const {promisify}=require('node:util');
const exec=promisify(execFile);
const defaultPassword='otoame';
function sevenZip(env=process.env,exists=fs.existsSync) {
  for (const file of [env.MEGULIT_7Z,path.join(__dirname,'../native/7z.exe'),
    ...[env.ProgramFiles,env['ProgramFiles(x86)'],env.LOCALAPPDATA&&path.join(env.LOCALAPPDATA,'Programs')].filter(Boolean).map(d=>path.join(d,'7-Zip','7z.exe'))]) {
    if (file && path.isAbsolute(file) && exists(file)) return file;
  }
  return '';
}
// Only the fixed switches are passed to the shell-free CLI. Passwords never enter job state or error messages.
async function unpack(command,archive,output,{signal,password,check,space}) {
  const run=async (args,pw)=>{
    const proc=exec(command,[...args,'-sccUTF-8','-bd','-y',...(pw?['-p'+pw]:[]),'--',archive],
      {windowsHide:true,signal,maxBuffer:16*1024**2});
    proc.child.stdin.on('error',()=>{}); proc.child.stdin.end();
    try { return (await proc).stdout; }
    catch(e) {
      signal?.throwIfAborted();
      throw Error(/missing volume|unexpected end of archive/i.test(e.stderr||'')?'HOSTED_VOLUMES':/password|encrypted/i.test(e.stderr||'')?'HOSTED_PASSWORD':'HOSTED_FORMAT');
    }
  };
  let pw=password||'',listing;
  try { listing=await run(['l','-slt','-ba'],pw); }
  catch(e) {
    if (pw || e.message!=='HOSTED_PASSWORD') throw e;
    pw=defaultPassword; listing=await run(['l','-slt','-ba'],pw);
  }
  const members=listing.trimEnd().split(/\r?\n\r?\n/);
  if (members.length>100000) throw Error('HOSTED_LIMIT');
  let total=0;
  for (const member of members) {
    const lines=member.split(/\r?\n/);
    if (lines.some(l=>!/^[-\w ]+ = /.test(l))) throw Error('HOSTED_FORMAT');
    const fields=Object.fromEntries(lines.map(l=>[l.slice(0,l.indexOf(' = ')),l.slice(l.indexOf(' = ')+3)]));
    if (!fields.Path || Object.keys(fields).length!==lines.length || !/^\d+$/.test(fields.Size) ||
        /^(Symbolic Link|Hard Link|Alternate Stream|Reparse Point) = .+/m.test(member) || /(^| )l[rwx-]/.test(fields.Attributes)) throw Error('HOSTED_FORMAT');
    check(fields.Path.replaceAll('\\','/'),fields.Folder==='+'||/^D| d[rwx-]/.test(fields.Attributes));
    total+=Number(fields.Size);
    if (fields.Encrypted==='+') pw ||= defaultPassword;
  }
  await space(output,total);
  await run(['x','-o'+output,'-aos','-bb0'],pw);
}
module.exports={sevenZip,unpack,defaultPassword};
