# SPDX-License-Identifier: GPL-3.0-or-later
# Run on a disposable Windows runner. Archive members are never executed.
param([Parameter(Mandatory)][object[]]$Assets, [Parameter(Mandatory)][string]$Report)

$ErrorActionPreference = 'Stop'
Update-MpSignature
$status = Get-MpComputerStatus
if (!$status.AntivirusEnabled -or !$status.AMServiceEnabled -or !$status.AntivirusSignatureVersion -or $status.DefenderSignaturesOutOfDate) {
    throw 'Current Defender engine and definitions are required'
}
Write-Host "Defender $($status.AMEngineVersion); signatures $($status.AntivirusSignatureVersion)"
$scanner = Get-ChildItem "$env:ProgramData/Microsoft/Windows Defender/Platform/*/MpCmdRun.exe" |
    Sort-Object { $_.VersionInfo.FileVersionRaw } -Descending | Select-Object -First 1
if (!$scanner) { $scanner = Get-Item "$env:ProgramFiles/Windows Defender/MpCmdRun.exe" }

$findings = [Collections.Generic.List[object]]::new()
$errorsFound = [Collections.Generic.List[string]]::new()
function Record-Detection($asset, $member, $threat) {
    $findings.Add(@{ asset = $asset.name; digest = $asset.digest; member = $member; threat = $threat })
    ConvertTo-Json -InputObject $findings.ToArray() | Set-Content -Encoding utf8 -LiteralPath $Report
    Write-Warning "$($asset.name) / ${member}: $threat"
}
function Scan-File($asset, $member, $path) {
    $output = & $scanner.FullName -Scan -ScanType 3 -File $path -DisableRemediation 2>&1
    $code = $LASTEXITCODE
    # With remediation disabled Defender reports custom-scan detections on stdout, not in history.
    $names = [regex]::Matches(($output -join "`n"), '\b[A-Za-z][A-Za-z0-9_-]*:[A-Za-z0-9_-]+/[\w.!+@-]+') |
        ForEach-Object Value | Sort-Object -Unique
    foreach ($name in $names) { Record-Detection $asset $member $name }
    if ($code -ne 0 -or !(Test-Path -LiteralPath $path)) {
        $output | Out-Host
        throw "MpCmdRun exit $code or missing scan target"
    }
}

Add-Type -AssemblyName System.IO.Compression.FileSystem
foreach ($asset in $Assets) {
    $root = Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString())
    $dir = [IO.Directory]::CreateDirectory($root)
    $zipPath = Join-Path $dir.FullName 'release.zip'
    $labels = @{ $zipPath = '(ZIP)' }
    $started = Get-Date
    $count = 0
    try {
        Invoke-WebRequest $asset.browser_download_url -OutFile $zipPath
        $digest = 'sha256:' + (Get-FileHash -LiteralPath $zipPath).Hash.ToLowerInvariant()
        if ($digest -ne $asset.digest) { throw 'Release asset digest mismatch' }
        Write-Host "$($asset.name) $digest"
        try { Scan-File $asset '(ZIP)' $zipPath } catch { $errorsFound.Add("$($asset.name): $_") }
        $zip = [IO.Compression.ZipFile]::OpenRead($zipPath)
        try {
            foreach ($entry in $zip.Entries) {
                if (!$entry.Name) { continue }
                $count++
                # Never use a member's path to select its extraction destination.
                $suffix = [IO.Path]::GetExtension($entry.Name)
                if ($suffix -notmatch '^\.[A-Za-z0-9]{1,16}$') { $suffix = '.bin' }
                $path = Join-Path $dir.FullName ("$count" + $suffix)
                $labels[$path] = $entry.FullName
                try {
                    [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $path)
                    Scan-File $asset $entry.FullName $path
                } catch {
                    $errorsFound.Add("$($asset.name) / $($entry.FullName): $_")
                } finally { [IO.File]::Delete($path) }
            }
            if (!$count) { throw 'Empty ZIP' }
        } finally { $zip.Dispose() }
    } catch { $errorsFound.Add("$($asset.name): $_") }
    finally {
        try {
            # Real-time protection can intercept a download or extraction before MpCmdRun opens it.
            foreach ($d in Get-MpThreatDetection | Where-Object { $_.InitialDetectionTime -ge $started.AddSeconds(-1) }) {
                foreach ($resource in $d.Resources) {
                    if ($resource -notmatch ([regex]::Escape($dir.FullName) + '[\\/][^;|\r\n]+')) { continue }
                    $parts = $Matches[0] -split '->', 2
                    $file = $parts[0].Trim()
                    if (!$labels.ContainsKey($file)) { continue }
                    $member = if ($parts.Count -gt 1) { $parts[1] } else { $labels[$file] }
                    $threat = (Get-MpThreat -ThreatID $d.ThreatID).ThreatName
                    if (!$threat) { $threat = "Defender ThreatID $($d.ThreatID)" }
                    Record-Detection $asset $member $threat
                }
            }
        } finally { $dir.Delete($true) }
    }
    Write-Host "$($asset.name): $count ZIP members processed"
}
$errorsFound | ForEach-Object { Write-Warning $_ }
if ($errorsFound.Count -or $findings.Count) { throw "Defender detections: $($findings.Count); incomplete scans: $($errorsFound.Count)" }
