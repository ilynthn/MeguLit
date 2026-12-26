# SPDX-License-Identifier: GPL-3.0-or-later
param([string]$Dlls,[string]$Hosts)
$ErrorActionPreference='Stop'
Add-Type -TypeDefinition @'
using System;using System.Runtime.InteropServices;using System.Text;
public static class HoldDesk{
 [StructLayout(LayoutKind.Sequential,CharSet=CharSet.Unicode)] struct SI{public int cb;public string r,desktop,title;public int x,y,w,h,cx,cy,fill,flags;public short show,n;public IntPtr p,i,o,e;}
 [StructLayout(LayoutKind.Sequential)] struct PI{public IntPtr process,thread;public int pid,tid;}
 [DllImport("user32.dll",CharSet=CharSet.Unicode,SetLastError=true)] static extern IntPtr CreateDesktopW(string n,IntPtr d,IntPtr m,int f,uint access,IntPtr s);
 [DllImport("user32.dll",SetLastError=true)] static extern bool SetThreadDesktop(IntPtr d);
 [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)] static extern bool CreateProcessW(string a,StringBuilder c,IntPtr p,IntPtr t,bool i,uint f,IntPtr e,string d,ref SI s,out PI o);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern IntPtr FindWindowExW(IntPtr p,IntPtr a,string c,string t);
 [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr w);
 [DllImport("user32.dll")] static extern IntPtr SendMessageTimeoutW(IntPtr w,uint m,IntPtr a,IntPtr b,uint f,uint ms,out IntPtr r);
 static IntPtr desk;
 public static int Start(string exe,string args){if(desk==IntPtr.Zero){desk=CreateDesktopW("MeguLitHoldTest",IntPtr.Zero,IntPtr.Zero,0,0x10000000,IntPtr.Zero);if(desk==IntPtr.Zero)throw new Exception("desktop");}
  var s=new SI();s.cb=Marshal.SizeOf(s);s.desktop="MeguLitHoldTest";PI p;if(!CreateProcessW(null,new StringBuilder("\""+exe+"\" "+args),IntPtr.Zero,IntPtr.Zero,false,0,IntPtr.Zero,null,ref s,out p))throw new Exception("start");return p.pid;}
 // what the held window answers to a message sent from another program; -1: no answer. A thread of its own, on the test's desktop
 public static long Ask(){long said=-1;var t=new System.Threading.Thread(()=>{SetThreadDesktop(desk);IntPtr w=FindWindowExW(IntPtr.Zero,IntPtr.Zero,"MeguLitHoldHost","MeguLit hold host"),r;if(w!=IntPtr.Zero&&IsWindowVisible(w)&&SendMessageTimeoutW(w,0x8000,IntPtr.Zero,IntPtr.Zero,2,1000,out r)!=IntPtr.Zero)said=(long)r;});t.Start();t.Join();return said;}
}
'@
$failed=0;function Check($ok,$what){if($ok){"ok   $what"}else{"FAIL $what";$script:failed++}}
foreach($bit in 64,32){
 $exe=Join-Path $Hosts "$(if($bit -eq 64){'x64'}else{'x86'})\holdhost.exe";$out=Join-Path $Hosts "result$bit.txt"
 $launcher=Join-Path $Dlls "MeguLitLaunch$bit.exe";$dll=Join-Path $Dlls "MeguLitFont$bit.dll"
 # $release: ms after the start at which "MeguLit is there" is said; -1: never. Returns the host's own report and the answer it gave meanwhile
 function Run([string]$how,[int]$release,[bool]$held=$true){
  if(Test-Path $out){Remove-Item $out};$watch=$null
  if($held){$i=New-Object Diagnostics.ProcessStartInfo $launcher,"--hold `"$dll`" 20 `"$exe`"";$i.UseShellExecute=$false;$i.RedirectStandardOutput=$true;$i.CreateNoWindow=$true;$watch=[Diagnostics.Process]::Start($i);if($watch.StandardOutput.ReadLine() -ne 'ready'){throw 'watcher'}}
  $id=[HoldDesk]::Start($exe,"`"$out`" $how");$answer=$null;$open=$false
  if($release -ge 0){Start-Sleep -Milliseconds $release;$answer=[HoldDesk]::Ask();try{$go=[Threading.EventWaitHandle]::OpenExisting("MeguLitHold-$id");$open=$true;$null=$go.Set();$go.Dispose()}catch{}}
  for($k=0;$k -lt 400 -and -not (Test-Path $out);$k++){Start-Sleep -Milliseconds 20};Start-Sleep -Milliseconds 100
  $line=if(Test-Path $out){(Get-Content $out -Raw).Trim()}else{'nothing'};if($watch){try{$watch.Kill()}catch{}}
  "[$bit] $how release=$release held=${held}: $line answer=$answer open=$open" | Out-Host
  if($line -match 'wrote=(\d+).*opens=(\d+) loaded=(\d+)'){@{wrote=[int]$Matches[1];opens=[int]$Matches[2];loaded=[int]$Matches[3];answer=$answer;open=$open}}else{@{wrote=-1;opens=-1;answer=$answer;open=$open}}
 }
 $plain=Run 'show' -1 $false;Check ($plain.wrote -ge 0 -and $plain.wrote -lt 1000) "[$bit] without a hold the sentence is written at once"
 foreach($how in 'show','create','small'){
  $r=Run $how 1500;Check ($r.open -and $r.wrote -ge 1200 -and $r.wrote -lt 2800) "[$bit] ${how}: nothing is written before MeguLit is there, and at once after"
  Check ($r.answer -eq 77) "[$bit] ${how}: the waiting window still answers other programs"
 }
 $r=Run 'settings' 1500;Check ($r.opens -ge 0 -and $r.opens -lt 1000 -and $r.wrote -ge 1200) "[$bit] settings: a settings window does not wait, the game's own does"
 $r=Run 'loading' 1500;Check ($r.loaded -gt 0 -and $r.loaded -lt 1000 -and $r.wrote -ge 1200) "[$bit] loading: a DLL that is just being loaded does not wait (nothing else could be loaded then), the game's own text does"
 $r=Run 'again' -1;Check ($r.wrote -ge 3500) "[$bit] again: a program that only starts the game does not take the game's place"
 $r=Run 'show' -1;Check ($r.wrote -ge 3500 -and $r.wrote -lt 6000) "[$bit] nobody comes: the game goes on by itself"
}
if($failed){"FAIL $failed";exit 1}
'PASS the game waits at its first window'
