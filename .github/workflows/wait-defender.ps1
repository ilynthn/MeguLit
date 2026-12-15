# SPDX-License-Identifier: GPL-3.0-or-later
$ErrorActionPreference = 'Stop'

try { $service = Get-Service -Name WinDefend }
catch { throw "Cannot query WinDefend service: $_" }
if ($service.StartType -eq 'Disabled') { throw 'WinDefend service is disabled' }

# Budget half of the two-minute step for startup (30 s each for SCM and
# provider), leaving the other half for cmdlet latency. The step timeout
# also bounds a blocked service or WMI call. Never retry updates or scans.
if ($service.Status -ne 'Running') {
    Write-Host "WinDefend status: $($service.Status)"
    if ($service.Status -ne 'StartPending') { $service.Start() }
    $service.WaitForStatus('Running', [TimeSpan]::FromSeconds(30))
}

for ($attempt = 0; $attempt -le 15; $attempt++) {
    try {
        if ($null -ne (Get-MpComputerStatus)) {
            Write-Host "WinDefend running, Defender provider ready after $attempt wait(s)"
            return
        }
        $reason = 'Get-MpComputerStatus returned no status'
    } catch { $reason = $_.Exception.Message }
    if ($attempt -lt 15) { Start-Sleep -Seconds 2 }
}
throw "Timed out waiting for Defender provider: $reason"
