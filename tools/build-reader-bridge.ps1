param()
$ErrorActionPreference='Stop'
$bridgeRoot=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\native'))
$frameworkRoot=Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319'
$bridgeSources=@('CaptureSchedule.cs','GalWindowBridge.cs','EvidenceCapture.cs','ReaderPointerGate.cs','GameTextMask.cs','TextDetect.cs','TextRead.cs','TextErase.cs','LayoutInk.cs','GlyphLook.cs','TextPresence.cs','PageLocator.cs','OcrGeometry.cs','PageArtTemplate.cs','OwnCover.cs','DialogBoxProbe.cs','GameWaitMarker.cs','NativeMaskLayer.cs','DialogDetector.cs','GameHookVerifier.cs','GameCapture.cs','GameAudio.cs','GlassLayer.cs','GameSceneProbe.cs','GameUiLayer.cs','WaitPageMarker.cs','TopmostGuard.cs','ReaderLayerPolicy.cs','BridgeHotkeys.cs') | ForEach-Object {Join-Path $bridgeRoot $_}
$bridgeReferences=@('System.dll','System.Core.dll','System.Drawing.dll','System.Web.Extensions.dll','System.Windows.Forms.dll')+@('System.Runtime.dll','System.Runtime.WindowsRuntime.dll','System.Runtime.InteropServices.WindowsRuntime.dll' | ForEach-Object {Join-Path $frameworkRoot $_} | Where-Object {Test-Path -LiteralPath $_})+@(Get-ChildItem -LiteralPath (Join-Path $env:WINDIR 'System32\WinMetadata') -Filter *.winmd -File | ForEach-Object {$_.FullName})
# Roslyn's csc.exe on its own (no Visual Studio process, no compiler server), with /deterministic+: the same sources give the
# same exe (#2496; the .NET Framework csc stamps the time and a random module id into each build). References stay the
# .NET Framework's.
$bridgeCompiler=& (Join-Path $bridgeRoot 'Build-HookBridge.ps1') -CompilerPathOnly
$bridgePending=Join-Path $bridgeRoot 'GalWindowBridge.updated.exe'
$bridgeArgs=@('/nologo','/deterministic+','/langversion:5','/optimize+','/target:exe','/platform:x64','/codepage:65001','/utf8output',('/out:'+$bridgePending))+@($bridgeReferences | ForEach-Object {'/reference:'+$_})+$bridgeSources
& $bridgeCompiler @bridgeArgs
if($LASTEXITCODE -ne 0){throw 'Reader bridge compilation failed'}
$bridgeTarget=Join-Path $bridgeRoot 'GalWindowBridge.exe'
try { Copy-Item -LiteralPath $bridgePending -Destination $bridgeTarget -Force;Remove-Item -LiteralPath $bridgePending -Force }
catch [System.IO.IOException] {Write-Output 'Reader bridge is in use; it will be replaced at the next MeguLit startup'}
