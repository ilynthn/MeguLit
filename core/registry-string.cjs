// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {runProbe,readyLine}=require('./powershell-probe.cjs');
const hives={HKCU:'HKEY_CURRENT_USER',HKCR:'HKEY_CLASSES_ROOT',HKLM:'HKEY_LOCAL_MACHINE',HKU:'HKEY_USERS',HKCC:'HKEY_CURRENT_CONFIG'};
async function registryString(key,name,timeout=10000){
 // Get-ItemProperty can load the management module and the registry provider
 // after the probe is ready. Read just the requested value through .NET so the
 // query budget is spent on the registry, with no cmdlet or formatter startup.
 key=key.replace(/^HK(?:CU|CR|LM|U|CC)(?=\\|$)/i,hive=>hives[hive.toUpperCase()]);
 const script=`[Console]::OutputEncoding=[Text.Encoding]::UTF8;${readyLine};[Console]::Out.Write([string][Microsoft.Win32.Registry]::GetValue($env:MEGULIT_REG_KEY,$env:MEGULIT_REG_NAME,$null))`;
 const out=await runProbe(['-NoProfile','-NonInteractive','-Command',script],{timeout,env:{...process.env,MEGULIT_REG_KEY:key,MEGULIT_REG_NAME:name}});
 return String(out||'').replace(/^\uFEFF/,'').trim();
}
module.exports={registryString};
