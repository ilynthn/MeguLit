# SPDX-License-Identifier: GPL-3.0-or-later
param([switch]$AllowInstalledDefinitions)

$ErrorActionPreference = 'Stop'
# Inspect native exit codes ourselves so a failed default source can fall back.
$PSNativeCommandUseErrorActionPreference = $false
$scanner = Get-ChildItem "$env:ProgramData/Microsoft/Windows Defender/Platform/*/MpCmdRun.exe" |
    Sort-Object { $_.VersionInfo.FileVersionRaw } -Descending | Select-Object -First 1
if (!$scanner) { $scanner = Get-Item "$env:ProgramFiles/Windows Defender/MpCmdRun.exe" }
Add-Content -LiteralPath $env:GITHUB_ENV -Value "DEFENDER_SCANNER=$($scanner.FullName)" -Encoding utf8

& $scanner.FullName -SignatureUpdate
if ($LASTEXITCODE -ne 0) {
    Write-Host "MpCmdRun -SignatureUpdate exited with $LASTEXITCODE, trying MMPC"
    & $scanner.FullName -SignatureUpdate -MMPC
    if ($LASTEXITCODE -ne 0) {
        if (!$AllowInstalledDefinitions) { throw "Defender MMPC update failed with exit code $LASTEXITCODE" }
        Write-Warning "Defender MMPC update failed with exit code $LASTEXITCODE, checking installed definitions"
    }
}
# GitHub's pwsh wrapper propagates LASTEXITCODE. The PR gate checks freshness next.
exit 0
