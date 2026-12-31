// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* From 1.4.27 to 1.4.48 the switch 以管理员身份运行, turned on in a MeguLit without administrator rights, ran its script in Windows' own
   System32 instead of the installation (#2940): folders there lost their own permissions, `config` among them. sfc, DISM and secedit do not
   put them back (tried on Windows 11, 2026-12-31). The permissions a Windows component gives its folders are recorded in the component's own
   manifest, on the same PC: this reads them there and gives them back to the folders that are still exactly as the switch left them. A folder
   without a record, or changed since, is left alone.
   Nothing runs by itself: the settings page shows a row only when damaged() is true, and the reader confirms, then Windows does. */
const fs=require('node:fs'),path=require('node:path');
const system32=(env=process.env)=>path.join(env.SystemRoot||'C:\\Windows','System32');
/* the switch's own note, in a folder where MeguLit is never installed, naming a program that is not there */
function damaged(folder=system32()){
 if(process.platform!=='win32')return false;
 try{
  const saved=JSON.parse(fs.readFileSync(path.join(folder,'elevated-task.json'),'utf8').replace(/^\uFEFF/,'')),exe=path.join(folder,'MeguLit.exe');
  return typeof saved.exe==='string'&&path.resolve(saved.exe).toLowerCase()===path.resolve(exe).toLowerCase()&&!fs.existsSync(exe);
 }catch{return false;}
}
/* The administrator script. Exit code 4: this PC does not have that damage. What it did goes to Windows\Logs\MeguLit-system32.txt.
   It throws, and the note stays, when `config` cannot be given its permissions back. */
const SCRIPT=String.raw`$ErrorActionPreference='Stop'
$env:PSModulePath=Join-Path $PSHOME 'Modules'
$sys=[Environment]::SystemDirectory;$win=Split-Path $sys;$marker=Join-Path $sys 'elevated-task.json'
$ours=$null;if(Test-Path -LiteralPath $marker){$ours=[IO.File]::ReadAllText($marker)|ConvertFrom-Json}
if(!$ours -or [string]$ours.exe -ne (Join-Path $sys 'MeguLit.exe')){exit 4}
$report=New-Object Collections.Generic.List[string]
# the compiler works in a folder only administrators can reach
$work=Join-Path $win ('Temp\megulit-'+[Guid]::NewGuid().ToString('N'));$locked=New-Object Security.AccessControl.DirectorySecurity
$locked.SetSecurityDescriptorSddlForm('O:BAD:P(A;OICI;FA;;;BA)(A;OICI;FA;;;SY)');[void][IO.Directory]::CreateDirectory($work,$locked);$env:TEMP=$work;$env:TMP=$work
try{
Add-Type -ReferencedAssemblies System.Xml -TypeDefinition @'
using System;using System.IO;using System.Text;using System.Xml;using System.Collections.Generic;using System.Runtime.InteropServices;
public static class MeguLitManifest{
 [StructLayout(LayoutKind.Sequential)]struct In{public IntPtr p;public UIntPtr n;public int e;}
 [StructLayout(LayoutKind.Sequential)]struct Out{public IntPtr p;public UIntPtr n;}
 [DllImport("msdelta.dll")]static extern bool ApplyDeltaB(long f,In s,In d,out Out o);
 [DllImport("msdelta.dll")]static extern bool DeltaFree(IntPtr p);
 [DllImport("kernel32",CharSet=CharSet.Unicode)]static extern IntPtr LoadLibraryExW(string n,IntPtr z,uint f);
 [DllImport("kernel32")]static extern IntPtr FindResourceW(IntPtr m,IntPtr n,IntPtr t);
 [DllImport("kernel32")]static extern IntPtr LoadResource(IntPtr m,IntPtr r);
 [DllImport("kernel32")]static extern uint SizeofResource(IntPtr m,IntPtr r);
 [DllImport("kernel32")]static extern IntPtr LockResource(IntPtr r);
 static byte[] b;
 static void Base(string store,string arch){string w=null;foreach(string d in Directory.GetDirectories(store,arch+"_microsoft-windows-servicingstack_*"))if(File.Exists(d+"\\wcp.dll"))w=d+"\\wcp.dll";
  if(w==null)throw new Exception("base manifest");IntPtr m=LoadLibraryExW(w,IntPtr.Zero,2),r=FindResourceW(m,(IntPtr)1,(IntPtr)0x266);if(r==IntPtr.Zero)throw new Exception("base manifest");
  b=new byte[SizeofResource(m,r)];Marshal.Copy(LockResource(LoadResource(m,r)),b,0,b.Length);}
 static string Read(string f,string store,string arch){byte[] d=File.ReadAllBytes(f);if(d.Length<4||d[0]!='D'||d[1]!='C'||d[2]!='M')return Encoding.UTF8.GetString(d);
  if(b==null)Base(store,arch);GCHandle x=GCHandle.Alloc(b,GCHandleType.Pinned),y=GCHandle.Alloc(d,GCHandleType.Pinned);
  try{In s=new In(),t=new In();s.p=x.AddrOfPinnedObject();s.n=(UIntPtr)b.Length;t.p=IntPtr.Add(y.AddrOfPinnedObject(),4);t.n=(UIntPtr)(d.Length-4);Out o;
   if(!ApplyDeltaB(0,s,t,out o))throw new Exception("manifest");byte[] r=new byte[(int)o.n];Marshal.Copy(o.p,r,0,r.Length);DeltaFree(o.p);return Encoding.UTF8.GetString(r);}
  finally{x.Free();y.Free();}}
 public static Dictionary<string,HashSet<string>> Folders(string store,string arch,string system){
  const string at="$(runtime.system32)\\";var newest=new Dictionary<string,KeyValuePair<Version,XmlDocument>>();
  foreach(string f in Directory.GetFiles(store+"\\Manifests",arch+"_*.manifest")){string t=Read(f,store,arch);
   if(t.IndexOf("<securityDescriptor name=",StringComparison.Ordinal)<0||t.IndexOf("destinationPath=\""+at,StringComparison.OrdinalIgnoreCase)<0)continue;
   var x=new XmlDocument();x.XmlResolver=null;x.LoadXml(t.TrimStart('\uFEFF'));var id=(XmlElement)x.GetElementsByTagName("assemblyIdentity")[0];
   string key=id.GetAttribute("name")+"|"+id.GetAttribute("language");var v=new Version(id.GetAttribute("version"));KeyValuePair<Version,XmlDocument> old;
   if(!newest.TryGetValue(key,out old)||old.Key<v)newest[key]=new KeyValuePair<Version,XmlDocument>(v,x);}
  var all=new Dictionary<string,HashSet<string>>(StringComparer.OrdinalIgnoreCase);
  foreach(var n in newest.Values){var defs=new Dictionary<string,XmlElement>();foreach(XmlElement d in n.Value.GetElementsByTagName("securityDescriptorDefinition"))defs[d.GetAttribute("name")]=d;
   foreach(XmlElement d in n.Value.GetElementsByTagName("directory")){string p=d.GetAttribute("destinationPath");var s=d.GetElementsByTagName("securityDescriptor");XmlElement e;
    if(s.Count==0||!p.StartsWith(at,StringComparison.OrdinalIgnoreCase)||!defs.TryGetValue(((XmlElement)s[0]).GetAttribute("name"),out e)||e.GetAttribute("operationHint")!="replace")continue;
    p=system+"\\"+p.Substring(at.Length).TrimEnd('\\');if(!all.ContainsKey(p))all[p]=new HashSet<string>();all[p].Add(e.GetAttribute("sddl"));}}
  return all;}
}
'@
$arch=@{AMD64='amd64';ARM64='arm64';x86='x86'}[$env:PROCESSOR_ARCHITECTURE]
# folder -> the permissions Windows' own newest component records for it
$wanted=[MeguLitManifest]::Folders((Join-Path $win 'WinSxS'),$arch,$sys)
$config=Join-Path $sys 'config'
if(!$wanted.ContainsKey($config)){throw 'no recorded permissions for config'}
$sids=[Security.Principal.SecurityIdentifier];$admins='*S-1-5-32-544'
# only a folder still exactly as the switch left it: owned by Administrators, every permission inherited. One an administrator may not read was never changed
function Test-Left($path){try{$a=[IO.Directory]::GetAccessControl($path,'Owner,Access')}catch{return $false}
 ('*'+$a.GetOwner($sids).Value) -eq $admins -and !$a.AreAccessRulesProtected -and !$a.GetAccessRules($true,$false,$sids).Count}
$icacls=Join-Path $env:SystemRoot 'System32\icacls.exe'
foreach($path in @($config)+@($wanted.Keys|Where-Object{$_ -ne $config}|Sort-Object)){
 if(![IO.Directory]::Exists($path) -or ([IO.File]::GetAttributes($path) -band [IO.FileAttributes]::ReparsePoint) -or !(Test-Left $path)){continue}
 if($wanted[$path].Count -ne 1){$report.Add('left '+$path);continue}
 $sddl=@($wanted[$path])[0];$owner=if($sddl -match '^O:BA'){$admins}elseif($sddl -match '^O:TI'){'*S-1-5-80-956008885-3418522649-1831038044-1853292631-2271478464'}else{'*S-1-5-18'}
 # the owner first: the permissions may leave administrators no right to change it. What is inside follows the folder
 try{& $icacls $path /setowner $owner /C /Q|Out-Null;$acl=New-Object Security.AccessControl.DirectorySecurity;$acl.SetSecurityDescriptorSddlForm($sddl,'Access');[IO.Directory]::SetAccessControl($path,$acl);$report.Add('restored '+$path)}
 catch{& $icacls $path /setowner $admins /C /Q|Out-Null;if($path -eq $config){throw};$report.Add('failed '+$path)}
}
if(![IO.Directory]::GetAccessControl($config,'Access').AreAccessRulesProtected){throw 'config is still open'}
# what else the switch left in this folder: the reader's own right to *.json files here, empty browser folders, a task for a program that is not there
foreach($file in [IO.Directory]::GetFiles($sys,'*.json')){if($file -eq $marker -or !$ours.sid){continue};try{$acl=[IO.File]::GetAccessControl($file,'Access')
 $given=@($acl.GetAccessRules($true,$false,$sids)|Where-Object{$_.IdentityReference.Value -eq [string]$ours.sid});if($given.Count){$given|ForEach-Object{[void]$acl.RemoveAccessRule($_)};[IO.File]::SetAccessControl($file,$acl)}}catch{}}
$cache=Join-Path $sys 'cache'
foreach($name in 'webview-profile','webview-profile-admin','smoke-profile','smoke-profile-admin','moji-web-profile','moji-web-profile-admin','kanji-go-profile','kanji-go-profile-admin',''){$dir=if($name){Join-Path $cache $name}else{$cache};try{[IO.Directory]::Delete($dir)}catch{}}
Get-ScheduledTask|Where-Object{$_.TaskPath -eq '\MeguLit\' -and $_.TaskName -eq 'MeguLit-Elevated' -and $_.Actions[0].Execute -eq [string]$ours.exe}|Unregister-ScheduledTask -Confirm:$false
[IO.File]::Delete($marker)
}catch{$report.Add('stopped '+$_.Exception.Message);throw}
finally{[IO.File]::WriteAllLines((Join-Path $win 'Logs\MeguLit-system32.txt'),$report);[IO.Directory]::SetCurrentDirectory($win);Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue}`;
/* thousands of manifests are read: 4 minutes in a slow virtual machine. The desktop host waits 4 minutes for an answer, so the page asks for the state instead */
const TIMEOUT=20*60*1000;
let job=null;
const status=(isDamaged=damaged)=>({damaged:isDamaged(),running:!!job});
function repair(root=process.env.MEGULIT_ROOT,{run=require('./elevation.cjs').administrator,isDamaged=damaged}={}){
 if(!job&&isDamaged())job=Promise.resolve().then(()=>run(root,SCRIPT,TIMEOUT)).catch(()=>{}).finally(()=>{job=null;});
 return status(isDamaged);
}
module.exports={damaged,status,repair,SCRIPT,TIMEOUT};
