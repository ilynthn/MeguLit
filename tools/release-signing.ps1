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
    'native/RuntimeHarvest.exe', 'native/megulit-engine.exe') + @($native | ForEach-Object { $_.outputs }) | Sort-Object -Unique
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
