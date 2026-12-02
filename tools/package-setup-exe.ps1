# SPDX-License-Identifier: GPL-3.0-or-later
param(
    [Parameter(Mandatory=$true)][string]$ZipPath,
    [Parameter(Mandatory=$true)][string]$OutputPath
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$zip = (Resolve-Path -LiteralPath $ZipPath).Path
$output = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutputPath)
if ([IO.Path]::GetExtension($output) -ine '.exe') { throw 'OutputPath must name an EXE' }
Add-Type -AssemblyName System.IO.Compression,System.IO.Compression.FileSystem
$package = [IO.Compression.ZipFile]::OpenRead($zip)
try {
    foreach ($entry in 'MeguLit/MeguLit.exe', 'MeguLit/setup/setup-runtime.ps1') {
        if (-not $package.GetEntry($entry)) { throw "Update ZIP is missing $entry" }
    }
} finally { $package.Dispose() }

$csc = Join-Path $env:SystemRoot 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$options = @(
    '/nologo', '/target:winexe', '/platform:x64', '/optimize+', '/codepage:65001',
    '/reference:System.Windows.Forms.dll', '/reference:System.IO.Compression.dll', '/reference:System.IO.Compression.FileSystem.dll',
    "/out:$output", "/resource:$zip,MeguLit.Package.zip",
    "/win32manifest:$root\setup\SetupLauncher.manifest", "/win32icon:$root\desktop\icons\icon.ico"
)
& $csc @options (Join-Path $root 'setup/SetupLauncher.cs')
if ($LASTEXITCODE -ne 0) { throw 'Setup launcher compilation failed' }
