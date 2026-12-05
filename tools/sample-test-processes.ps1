# SPDX-License-Identifier: GPL-3.0-or-later
# Manual CI measurements only. Log test basenames and counts, never process command lines or profiles.
param([switch]$Once)

$ErrorActionPreference = 'Stop'
$cpu = [System.Diagnostics.PerformanceCounter]::new('Processor', '% Processor Time', '_Total')
$memory = [System.Diagnostics.PerformanceCounter]::new('Memory', 'Available MBytes')
$null = $cpu.NextValue()
do {
    $processes = Get-CimInstance Win32_Process -Filter "Name='msedge.exe' OR Name='node.exe'" -Property Name,CommandLine,ProcessId
    $edges = @($processes | Where-Object Name -eq 'msedge.exe')
    $roots = @($edges | Where-Object { $_.CommandLine -match '--headless' -and $_.CommandLine -notmatch '--type=' })
    $nodes = @($processes | Where-Object Name -eq 'node.exe')
    $services = @($nodes | Where-Object { $_.CommandLine -match 'services[/\\]server\.cjs["\s]*$' })
    $workers = @(foreach ($node in $nodes) {
        if ($node.CommandLine -notmatch '\s--test\s' -and $node.CommandLine -match 'validation[/\\]([\w.-]+)\.test\.cjs["\s]*$') {
            $Matches[1]
        }
    })
    # Distinct browser PIDs allow consecutive samples to distinguish a lingering root from a new launch.
    '{0},{1},{2},{3},{4},{5},{6},{7},{8}' -f [DateTime]::UtcNow.ToString('HH:mm:ss.fff'),
        [math]::Round($cpu.NextValue()), [math]::Round($memory.NextValue()), $nodes.Count,
        $edges.Count, $roots.Count, $services.Count, ($roots.ProcessId -join '|'), ($workers -join '|')
    if (-not $Once) { Start-Sleep -Seconds 5 }
} while (-not $Once)
