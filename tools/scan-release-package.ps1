# SPDX-License-Identifier: GPL-3.0-or-later
# Run on a disposable Windows machine. Only archive members are read, never executed.
param([Parameter(Mandatory)][string]$Package)

$ErrorActionPreference = 'Stop'
$archive = Get-Item -LiteralPath $Package
$status = Get-MpComputerStatus
if (-not $status.AntivirusEnabled -or -not $status.AMServiceEnabled) {
    throw 'Defender Antivirus is unavailable. The package has not been scanned.'
}
Update-MpSignature -ErrorAction Stop
$status = Get-MpComputerStatus
if (-not $status.AntivirusSignatureVersion -or $status.DefenderSignaturesOutOfDate) {
    throw 'No current Defender security intelligence. The package has not been scanned.'
}
Write-Host "Engine $($status.AMEngineVersion), signatures $($status.AntivirusSignatureVersion) ($($status.AntivirusSignatureLastUpdated.ToUniversalTime().ToString('o')))"
Write-Host "$($archive.Name) SHA256 $((Get-FileHash -LiteralPath $archive.FullName).Hash)"
$platform = Join-Path $env:ProgramData 'Microsoft/Windows Defender/Platform'
$scanner = Get-ChildItem -Path "$platform/*/MpCmdRun.exe" | Sort-Object { $_.VersionInfo.FileVersionRaw } -Descending | Select-Object -First 1
if (-not $scanner) { $scanner = Get-Item (Join-Path $env:ProgramFiles 'Windows Defender/MpCmdRun.exe') }

Add-Type -AssemblyName System.IO.Compression.FileSystem
$temp = [IO.Directory]::CreateTempSubdirectory('megulit-defender-')
$zip = [IO.Compression.ZipFile]::OpenRead($archive.FullName)
try {
    $entries = @($zip.Entries | Where-Object { [IO.Path]::GetExtension($_.Name) -in '.ps1', '.cmd', '.exe' })
    if (-not $entries.Count) { throw 'No scan targets in ZIP' }
    $started = Get-Date
    $failed = 0
    # The archive scan also covers other scripts and preserves their original ZIP names.
    & $scanner.FullName -Scan -ScanType 3 -File $archive.FullName -DisableRemediation
    if ($LASTEXITCODE -ne 0) {
        Write-Warning "Archive scan exit code $LASTEXITCODE"
        $failed++
    }
    $index = 0
    foreach ($entry in $entries) {
        $index++
        # The original ZIP path is only a label. Use generated paths for extraction.
        $file = Join-Path $temp.FullName ("$index" + [IO.Path]::GetExtension($entry.Name))
        Write-Host "[$index/$($entries.Count)] $($entry.FullName)"
        try {
            [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $file)
            & $scanner.FullName -Scan -ScanType 3 -File $file -DisableRemediation
            if ($LASTEXITCODE -ne 0) { throw "Defender scan exit code $LASTEXITCODE" }
            if (-not (Test-Path -LiteralPath $file -PathType Leaf)) { throw 'File disappeared during scan' }
        } catch {
            $failed++
            Write-Warning "$($entry.FullName): $($_.Exception.Message)"
        }
    }
    # Real-time protection can intercept a file before the explicit scan opens it.
    foreach ($detection in Get-MpThreatDetection | Where-Object { $_.InitialDetectionTime -ge $started }) {
        foreach ($resource in $detection.Resources) {
            if ($resource -match ([regex]::Escape($temp.FullName) + '[\\/](\d+)\.')) {
                $affected = $entries[[int]$Matches[1] - 1].FullName
                $threat = Get-MpThreat -ThreatID $detection.ThreatID
                Write-Warning "Real-time detection $($threat.ThreatName) in $affected"
                $failed++
            }
        }
    }
    if ($failed) { throw "Defender reported detections or incomplete scans ($failed). See member results above." }
    Write-Host "Scanned $index files with no reported detections"
} finally {
    $zip.Dispose()
    $temp.Delete($true)
}
