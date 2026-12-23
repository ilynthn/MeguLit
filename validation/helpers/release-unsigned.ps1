# SPDX-License-Identifier: GPL-3.0-or-later
# Release.ps1 -Unsigned publishes the locally packaged files through the same checks as a signed run, minus SignPath.
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot '../../tools/release-assets.ps1')
. (Join-Path $PSScriptRoot '../../tools/release-signing.ps1')
. (Join-Path $PSScriptRoot '../../tools/publish-signed-release.ps1')

$Repo = 'example/MeguLit'; $Label = '9.1.0'; $Tag = 'v9.1.0'; $Hotfix = $false; $Beta = $false; $SignedRunId = ''
$Asset = 'MeguLit-v9.1.0-win-x64.zip'; $SetupAsset = 'MeguLit-v9.1.0-win-x64-setup.exe'
$DownloadLine = '> download'; $Zh = 'zh'; $En = 'English'
function Step($m) { }
function LangBlocks($zh, $en, $openZh) { "$zh`n---`n$en" }

$commit = 'c' * 40
$work = Join-Path ([IO.Path]::GetTempPath()) ('megulit-unsigned-' + [guid]::NewGuid().ToString('N'))
[void][IO.Directory]::CreateDirectory($work)
try {
  [IO.File]::WriteAllText((Join-Path $work $Asset), 'update zip')
  [IO.File]::WriteAllText((Join-Path $work $SetupAsset), 'installer without a signature')
  $package = @{ previousTag = 'v9.0.0'; previousDigest = ('d' * 64); files = @(Get-ReleaseFile (Join-Path $work $Asset)) }
  $setup = Get-ReleaseFile (Join-Path $work $SetupAsset)

  $script:writes = @()
  $script:rel = $null
  $latest = @{ id = 7; tag_name = 'v9.0.0'; assets = @(@{ name = 'MeguLit-v9.0.0-win-x64.zip'; state = 'uploaded'; digest = 'sha256:' + ('d' * 64) }) }
  function Api($method, $route, $data) {
    if ($method -eq 'GET' -and $route -eq '/releases/latest') { return $latest }
    if ($method -eq 'GET' -and $route -eq "/git/ref/tags/$Tag") { return @{ object = @{ type = 'commit'; sha = $commit } } }
    if ($method -eq 'GET' -and $route -eq '/releases/8') { return $script:rel }
    $script:writes += "$method $route"
    if ($method -eq 'POST' -and $route -eq '/releases') {
      $script:rel = @{ id = 8; draft = $true; prerelease = $false; target_commitish = $data.target_commitish; assets = @(); html_url = 'x' }
      return $script:rel
    }
    if ($method -eq 'PATCH' -and $route -eq '/releases/8' -and $data.draft -eq $false) { $script:rel.draft = $false; return $script:rel }
    throw "Unexpected API request: $method $route"
  }
  function Upload-ReleaseAssets($release, $files) {
    foreach ($file in $files) {
      $release.assets += @{ name = $file.name; state = 'uploaded'; size = $file.size; digest = 'sha256:' + $file.sha256 }
    }
  }

  # No release for the tag yet (the real lookup reads GitHub's 404).
  function Find-ReleaseByTag([string]$t) { $script:rel }

  # The signed path refuses an installer without a SignPath signature.
  try { Publish-ReleaseFiles $work $package $setup $commit -Signed; throw 'Signed publish accepted an unsigned installer' }
  catch { if ($_.Exception.Message -notlike 'Missing valid timestamped SignPath Foundation signature*') { throw } }
  if ($script:writes.Count) { throw "Signed check wrote to GitHub: $($script:writes -join ', ')" }

  # A dry run checks the files and the previous release but changes nothing on GitHub.
  Publish-ReleaseFiles $work $package $setup $commit -DryRun
  if ($script:writes.Count) { throw "Dry run wrote to GitHub: $($script:writes -join ', ')" }

  # The unsigned release is created on the given commit, gets both files and becomes public only after their digests match.
  Publish-ReleaseFiles $work $package $setup $commit
  if (-not $script:rel -or $script:rel.target_commitish -ne $commit) { throw 'Release does not target the published commit' }
  if ($script:rel.draft) { throw 'Verified unsigned release stayed a draft' }
  $names = @($script:rel.assets | ForEach-Object { $_.name }) | Sort-Object
  if (($names -join ',') -ne "$Asset,$SetupAsset") { throw "Unexpected assets: $($names -join ',')" }
} finally {
  [IO.Directory]::Delete($work, $true)
}

# Release.ps1 keeps the signed flow by default and takes -Unsigned only where it means something.
$release = Join-Path $PSScriptRoot '../../tools/Release.ps1'
foreach ($case in @(
  @{ args = @('-Version', '9.1.0', '-Notes', 'x.md'); want = 'Pass -SignedRunId*' },
  @{ args = @('-Version', '9.1.0', '-Prepare', '-Unsigned'); want = '-Unsigned is for publishing or -DryRun*' },
  @{ args = @('-Version', '9.1.0', '-Unsigned', '-SignedRunId', '5'); want = '-Unsigned is for publishing or -DryRun*' }
)) {
  $out = & powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -Command "try { & '$release' $($case.args -join ' ') } catch { `$_.Exception.Message }" 2>&1 | Out-String
  if ($out.Trim() -notlike $case.want) { throw "Release.ps1 $($case.args -join ' '): $out" }
}
'verified'
