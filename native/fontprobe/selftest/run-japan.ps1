# SPDX-License-Identifier: GPL-3.0-or-later
param([string]$Dlls,[string]$Hosts)
$ErrorActionPreference='Stop'
$failed=0;function Check($ok,$what){if($ok){"ok   $what"}else{"FAIL $what";$script:failed++}}
foreach($bit in 64,32){
 $exe=Join-Path $Hosts "$(if($bit -eq 64){'x64'}else{'x86'})\japanhost.exe";$out=Join-Path $Hosts "result$bit.txt"
 $launcher=Join-Path $Dlls "MeguLitLaunch$bit.exe";$dll=Join-Path $Dlls "MeguLitFont$bit.dll"
 function Answers($mode,$arguments=@()){
  if(Test-Path $out){Remove-Item $out};$env:MEGULIT_JAPANESE_WINDOWS=$mode
  if($mode -eq 'none'){$env:MEGULIT_JAPANESE_WINDOWS='';Start-Process $exe -ArgumentList "`"$out`"" -Wait}
  else{$null=& $launcher $dll $exe $out;if($LASTEXITCODE){"launcher exit $LASTEXITCODE";$script:failed++}}
  for($i=0;$i -lt 100 -and -not (Test-Path $out);$i++){Start-Sleep -Milliseconds 100}
  Start-Sleep -Milliseconds 200;(Get-Content $out -Raw).Trim()
 }
 function Field($line,$name){if($line -match "$name=(.*?)(?= [a-z]+=|$)"){$Matches[1].Trim()}}
 $plain=Answers 'none';$other=Answers '';"[$bit] Windows: $plain"
 Check ($other -eq $plain) "[$bit] another game gets Windows' own answers"
 foreach($mode in '1','only'){
  $line=Answers $mode;"[$bit] ${mode}: $line"
  Check ($line -like 'accepted *') "[$bit] $mode the program accepts this Windows"
  Check ((Field $line 'name') -and (Field $line 'name') -eq (Field $plain 'name')) "[$bit] $mode the other strings of the system file are still found"
  foreach($same in 'other','bias','answer','lcid','admin'){Check ((Field $line $same) -eq (Field $plain $same)) "[$bit] $mode $same is untouched"}
 }
 # a copy that already stands at its message is closed with its own OK, then started again
 if((Answers 'none') -like 'refused *'){
  Remove-Item $out;$first=Start-Process $exe -ArgumentList "`"$out`"",'box' -PassThru
  for($i=0;$i -lt 100 -and -not $first.MainWindowHandle;$i++){Start-Sleep -Milliseconds 100;$first.Refresh()}
  $env:MEGULIT_JAPANESE_WINDOWS='only';$env:MEGULIT_LAUNCH_REPLACE="$($first.Id)";$null=& $launcher $dll $exe $out 'box';$code=$LASTEXITCODE;$env:MEGULIT_LAUNCH_REPLACE=''
  Check ($code -eq 0 -and $first.HasExited -and $first.ExitCode -eq 2) "[$bit] the refused copy ended through its own message (launcher $code)"
  Start-Sleep -Milliseconds 500;Check (@(Get-Content $out)[-1] -like 'accepted *') "[$bit] the next copy starts"
  if(-not $first.HasExited){$first.Kill()}
  $env:MEGULIT_LAUNCH_REPLACE="$PID";$null=cmd /c "`"$launcher`" `"$dll`" `"$exe`" `"$out`" 2>nul";Check ($LASTEXITCODE -eq 5) "[$bit] a program without that message is left alone";$env:MEGULIT_LAUNCH_REPLACE=''
 }
}
$env:MEGULIT_JAPANESE_WINDOWS=''
if($failed){"FAIL $failed";exit 1}
'PASS a program made for Japanese Windows only'
