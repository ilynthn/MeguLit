# SPDX-License-Identifier: GPL-3.0-or-later
# Who uses the processor: seconds of CPU per process since the last look, every five seconds.
param([string]$Out)
$cores=[Environment]::ProcessorCount;$last=@{};Add-Content $Out "cores $cores"
while($true){
 $now=@{};$rows=@()
 foreach($p in Get-CimInstance Win32_Process){$t=([double]$p.KernelModeTime+[double]$p.UserModeTime)/1e7;$now[$p.ProcessId]=$t;$d=$t-[double]$last[$p.ProcessId]
  if($last.Count -and $d -gt 0.15){$k='';if($p.CommandLine -match '--type=([\w-]+)'){$k=':'+$Matches[1]};$rows+=[pscustomobject]@{d=$d;n="$($p.Name)$k#$($p.ProcessId)"}}}
 $last=$now;$top=($rows|Sort-Object d -Descending|Select-Object -First 9|ForEach-Object{'{0:n1} {1}' -f $_.d,$_.n}) -join '; '
 Add-Content $Out ((Get-Date).ToUniversalTime().ToString('HH:mm:ss.fff')+'  '+$top);Start-Sleep 5}
