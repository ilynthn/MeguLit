// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {runProbe,readyLine}=require('./powershell-probe.cjs');
async function registryString(key,name,timeout=10000){
 const script=`[Console]::OutputEncoding=[Text.Encoding]::UTF8;${readyLine};(Get-ItemProperty -LiteralPath ("Registry::"+$env:MEGULIT_REG_KEY) -Name $env:MEGULIT_REG_NAME -ErrorAction Stop).($env:MEGULIT_REG_NAME)`;
 const out=await runProbe(['-NoProfile','-NonInteractive','-Command',script],{timeout,env:{...process.env,MEGULIT_REG_KEY:key,MEGULIT_REG_NAME:name}});
 return String(out||'').replace(/^\uFEFF/,'').trim();
}
module.exports={registryString};
