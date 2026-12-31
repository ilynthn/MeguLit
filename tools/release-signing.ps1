# SPDX-License-Identifier: GPL-3.0-or-later

function Get-ReleaseVersionLabel([string]$Root) {
  $source = [IO.File]::ReadAllText((Join-Path $Root 'web/about.js'))
  $declaration = [regex]::Match($source, "\A(?:[\r\n\t ]|//[^\r\n]*|/\*(?:(?!\*/)[\s\S])*\*/|import [^\r\n]+\r?\n)*export const VERSION='([0-9]+\.[0-9]+\.[0-9]+(?:[a-z]|-beta\.[0-9]+)?)';[\t ]*(?:\r?\n|\z)")
  if (-not $declaration.Success) { throw 'Missing version declaration in web/about.js' }
  return $declaration.Groups[1].Value
}

function Get-ReleaseSignablePaths([string]$Root) {
  $native = Get-Content -LiteralPath (Join-Path $Root 'native/native-builds.json') -Raw | ConvertFrom-Json
  @('MeguLit.exe', 'native/HookBridge.exe', 'native/D3D9Probe.exe', 'native/GameStyleProbe.exe',
    'native/StartupIsland.exe', 'native/GameProcess.exe', 'native/HookInjector32.exe', 'native/HookInjector64.exe',
    'native/ColdCapture32.exe', 'native/ColdCapture64.exe', 'native/ColdDesk.exe', 'native/KeyVault.exe',
    'native/RuntimeHarvest.exe', 'native/JobRun.exe', 'native/megulit-engine.exe') + @($native | ForEach-Object { $_.outputs }) | Sort-Object -Unique
}

function Assert-ReleaseSignature([string]$Path) {
  $sig = Get-AuthenticodeSignature -LiteralPath $Path
  if ($sig.Status -ne 'Valid' -or -not $sig.TimeStamperCertificate -or $sig.SignerCertificate.Subject -notmatch '\bSignPath Foundation\b') {
    throw "Missing valid timestamped SignPath Foundation signature for $([IO.Path]::GetFileName($Path))"
  }
}

function Copy-ReleaseSignableFiles([string]$Root, [string]$From, [string]$To, [switch]$Signed) {
  foreach ($relative in (Get-ReleaseSignablePaths $Root)) {
    $source = Join-Path $From $relative
    $dest = Join-Path $To $relative
    if (-not (Test-Path -LiteralPath $source -PathType Leaf)) { throw "Missing release binary: $relative" }
    if ($Signed) { Assert-ReleaseSignature $source }
    [void][IO.Directory]::CreateDirectory((Split-Path -Parent $dest))
    Copy-Item -LiteralPath $source -Destination $dest -Force
  }
}

function Get-ReleaseFile([string]$Path) {
  $file = Get-Item -LiteralPath $Path
  [pscustomobject]@{ name = $file.Name; size = $file.Length; sha256 = (Get-FileHash -LiteralPath $file.FullName).Hash.ToLowerInvariant() }
}

# 2026-12-04 (v1.4.27 shipped without the Unity text plugin: only test builds staged one, and nothing here asked for it):
# every file setup/unity-text/pack.json lists must be in the package, at its listed size.
function Assert-ReleaseUnityTextPack([string]$Root, [string]$ZipPath) {
  $pack = Get-Content -LiteralPath (Join-Path $Root 'setup/unity-text/pack.json') -Raw | ConvertFrom-Json
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  $zip = [IO.Compression.ZipFile]::OpenRead($ZipPath)
  try {
    foreach ($file in @([pscustomobject]@{ path = 'pack.json'; size = $null }) + @($pack.files)) {
      $entry = $zip.GetEntry("MeguLit/setup/unity-text/$($file.path)")
      if (-not $entry) { throw "Package has no setup/unity-text/$($file.path) (Unity text plugin pack)" }
      if ($null -ne $file.size -and $entry.Length -ne $file.size) { throw "Package has another setup/unity-text/$($file.path) than pack.json lists" }
    }
  } finally { $zip.Dispose() }
}
