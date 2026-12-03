# SPDX-License-Identifier: GPL-3.0-or-later
param([Parameter(Mandatory)][string]$Destination)
$ErrorActionPreference = 'Stop'
$native = Join-Path $PSScriptRoot '../../native'
$bridge = Join-Path $native 'Build-HookBridge.ps1'
$out = [IO.Directory]::CreateDirectory($Destination).FullName
& $bridge -OutputPath (Join-Path $out 'HookBridge.exe')
$compiler = & $bridge -CompilerPathOnly
& $compiler /nologo /optimize+ /platform:x64 "/out:$out/WineWindow.exe" (Join-Path $native 'macos/WineWindow.cs')
if ($LASTEXITCODE -ne 0) { throw "Build failed for the Wine window query" }
foreach ($target in @(@('32','x86'), @('64','x64'))) {
    $file = Join-Path $out ('HookInjector' + $target[0] + '.exe')
    & $compiler /nologo /optimize+ /codepage:65001 "/platform:$($target[1])" "/out:$file" (Join-Path $native 'HookInjector.cs') (Join-Path $native 'HookTarget.cs')
    if ($LASTEXITCODE -ne 0) { throw "Build failed for PE$($target[0])" }
}
