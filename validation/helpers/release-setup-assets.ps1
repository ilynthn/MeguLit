# SPDX-License-Identifier: GPL-3.0-or-later
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot '../../tools/release-assets.ps1')
. (Join-Path $PSScriptRoot '../../tools/release-signing.ps1')
$project = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
if ('native/megulit-engine.exe' -notin (Get-ReleaseSignablePaths $project)) { throw 'The script reader is missing from first-party signing' }
$versionRoot = Join-Path ([IO.Path]::GetTempPath()) ('megulit-version-' + [guid]::NewGuid().ToString('N'))
try {
  $null = New-Item -ItemType Directory (Join-Path $versionRoot 'web')
  $versionFile = Join-Path $versionRoot 'web/about.js'
  [IO.File]::WriteAllText($versionFile, "// VERSION='9.1.0';`n/*`nexport const VERSION='9.1.0';`n*/`nexport const VERSION='9.0.0';")
  if ((Get-ReleaseVersionLabel $versionRoot) -cne '9.0.0') { throw 'A comment must not select the release version' }
} finally {
  if ([IO.Directory]::Exists($versionRoot)) { [IO.Directory]::Delete($versionRoot, $true) }
}
$zip = @{ name = 'MeguLit-v9.1.0-win-x64.zip'; size = 20; sha256 = ('a' * 64); label = 'Update' }
$exe = @{ name = 'MeguLit-v9.1.0-win-x64-setup.exe'; size = 40; sha256 = ('b' * 64); label = 'Setup' }
$files = @($zip, $exe)
$rel = @{ id = 1; draft = $true; assets = @() }
$script:publishCount = 0
function Api($method, $route, $data) {
  if ($method -eq 'GET' -and $route -eq '/releases/1') { return $rel }
  if ($method -eq 'PATCH' -and $route -eq '/releases/1' -and $data.draft -eq $false) {
    $script:publishCount++
    $rel.draft = $false
    return $rel
  }
  throw "Unexpected API request: $method $route"
}
function Upload-ReleaseAssets($release, $files) {
  foreach ($file in $files) {
    if (Get-ReleaseAsset $release $file.name) { continue }
    $digest = if ($file.name -like '*.exe' -and $script:failDigest) { 'sha256:' + ('c' * 64) } else { 'sha256:' + $file.sha256 }
    $release.assets += @{ name = $file.name; state = 'uploaded'; size = $file.size; digest = $digest }
  }
}
$script:failDigest = $true
try {
  Complete-DraftRelease $rel $files
  throw 'Expected bad EXE digest to stop draft publication'
} catch {
  if ($_.Exception.Message -notlike 'GitHub digest or size differs*') { throw }
}
if ($script:publishCount -ne 0 -or -not $rel.draft) { throw 'Public release before verification' }

# A missing digest is equally unsafe. The checks run on the assets GitHub reports after uploading.
$rel.assets[1].digest = ''
try { Complete-DraftRelease $rel $files; throw 'Expected the absent digest to stop publication' }
catch { if ($_.Exception.Message -notlike 'GitHub digest or size differs*') { throw } }
if ($script:publishCount -ne 0) { throw 'Published with no digest' }

# The maintainer can resume the same draft after the failed upload has been replaced.
$rel.assets = @($rel.assets[0])
$script:failDigest = $false
$null = Complete-DraftRelease $rel $files
if ($script:publishCount -ne 1 -or $rel.draft) { throw 'Expected verified draft to become public' }
$rel.draft = $true
$null = Complete-DraftRelease $rel $files -KeepDraft
if ($script:publishCount -ne 1 -or -not $rel.draft) { throw 'Beta became public' }
'verified'
