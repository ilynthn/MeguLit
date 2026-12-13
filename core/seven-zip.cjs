// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs=require('node:fs'), path=require('node:path');
const {execFile}=require('node:child_process');
const {promisify}=require('node:util');
const exec=promisify(execFile);
function archivePassword(site) {
  return require('../services/remote-games/site-index.json').find(s=>s.id===site)?.archivePassword||'';
}
function archiveError(e) {
  // stdout contains member names from the listing or progress, never diagnostics.
  const message=[e.code,e.stderr].join(' ');
  if (/ENOSPC|not enough space on the disk|disk (?:is )?full|no space left/i.test(message)) return Error('HOSTED_SPACE');
  if (/missing volume|unexpected end of archive/i.test(message)) return Error('HOSTED_VOLUMES');
  if (/wrong password|password is incorrect|encrypted|enter password/i.test(message)) return Error('HOSTED_PASSWORD');
  return Error('HOSTED_FORMAT');
}
function sevenZip(env=process.env,exists=fs.existsSync) {
  for (const file of [env.MEGULIT_7Z,path.join(__dirname,'../native/7z.exe'),
    ...[env.ProgramFiles,env['ProgramFiles(x86)'],env.LOCALAPPDATA&&path.join(env.LOCALAPPDATA,'Programs')].filter(Boolean).map(d=>path.join(d,'7-Zip','7z.exe'))]) {
    if (file && path.isAbsolute(file) && exists(file)) return file;
  }
  return '';
}
// Only the fixed switches are passed to the shell-free CLI. Passwords never enter job state or error messages.
async function unpack(command,archive,output,{signal,password,site,check,space,onProgress}) {
  const pw=password||archivePassword(site);
  if (typeof pw!=='string'||/[\r\n\0]/.test(pw)) throw Error('HOSTED_PASSWORD');
  const run=async args=>{
    const progress=args[0]==='x' && onProgress;
    const proc=exec(command,[...args,'-sccUTF-8','-bse2',...(progress?['-bso0','-bsp1']:['-bd']),'-y','--',archive],
      {windowsHide:true,signal,maxBuffer:16*1024**2});
    if (progress) {
      // 7-Zip writes percentages and carriage returns to the progress stream.
      let tail='';
      proc.child.stdout.on('data',chunk=>{
        const text=tail+chunk;
        for (const match of text.matchAll(/(?:^|[\s\b])(\d{1,3})%/g)) onProgress(Number(match[1]));
        tail=text.match(/\d{1,3}$/)?.[0]||'';
      });
    }
    proc.child.stdin.on('error',()=>{}); proc.child.stdin.end(pw+'\n');
    try { return (await proc).stdout; }
    catch(e) {
      signal?.throwIfAborted();
      throw archiveError(e);
    }
  };
  // With encrypted headers 7-Zip prints the password prompt before the technical listing.
  const listing=(await run(['l','-slt','-ba'])).replace(/^\s*Enter password \(will not be echoed\):\s*/i,'');
  // Only the line breaks at the end go: the last field of the last member may be empty ("Volume Index = ", "Block = ").
  const members=listing.replace(/[\r\n]+$/,'').split(/\r?\n\r?\n/);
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
    if (fields.Encrypted==='+'&&!pw) throw Error('HOSTED_PASSWORD');
  }
  await space(output,total);
  await run(['x','-o'+output,'-aos','-bb0']);
  onProgress?.(100);
}
module.exports={sevenZip,unpack,archivePassword,archiveError};
