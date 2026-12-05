# SPDX-License-Identifier: GPL-3.0-or-later
# Local GitHub fixture. The draft and first uploaded asset survive between script invocations.
$draftPath = Join-Path $env:TEMP 'draft.json'
$fixtureZip = 'MeguLit-v1.0.0-win-x64.zip'
$cache = [IO.Directory]::CreateDirectory((Join-Path $env:TEMP 'megulit-release-1.0.0'))
$previous = Join-Path $cache.FullName $fixtureZip
if (-not [IO.File]::Exists($previous)) {
  $zip = [IO.Compression.ZipFile]::Open($previous, 'Create')
  try { [void]$zip.CreateEntry('MeguLit/setup/vc_redist.x64.exe') } finally { $zip.Dispose() }
}
function Save-Draft($draft) {
  [IO.File]::WriteAllText($draftPath, ($draft | ConvertTo-Json -Depth 5))
}
function Find-ReleaseByTag($tag) {
  if ([IO.File]::Exists($draftPath)) { Get-Content $draftPath -Raw | ConvertFrom-Json }
}
function Api($method, $route, $data) {
  switch ("$method $route") {
    'GET /releases/latest' {
      return @{ tag_name='v1.0.0'; name='v1.0.0'; assets=@(@{name=$fixtureZip; digest='sha256:' + (Get-FileHash $previous).Hash.ToLowerInvariant()}) }
    }
    "GET /git/ref/tags/$Tag" {
      $draft = Find-ReleaseByTag $Tag
      $target = if ($draft) { $draft.target_commitish } else { $headNow }
      return @{ object=@{type='commit'; sha=$target} }
    }
    'GET /releases/8' { return (Find-ReleaseByTag $Tag) }
    'POST /releases' {
      $draft = @{ id=8; draft=$true; prerelease=$false; target_commitish=$data.target_commitish; assets=@(); html_url='fixture' }
      Save-Draft $draft
      return $draft
    }
    'PATCH /releases/8' {
      $draft = Find-ReleaseByTag $Tag
      $draft.draft = $data.draft
      Save-Draft $draft
      return $draft
    }
    default { throw "Unexpected API request: $method $route" }
  }
}
function Upload-ReleaseAsset($release, $file, $name) {
  $interrupt = Join-Path $env:TEMP 'interrupted'
  if (Get-ReleaseAsset $release $name) { return }
  if ($name -eq $Asset -and -not (Test-Path $interrupt)) {
    [IO.File]::WriteAllText($interrupt, '')
    throw 'simulated interrupted upload'
  }
  $release.assets += @{ name=$name; state='uploaded'; size=$file.size; digest=('sha256:' + $file.sha256) }
  Save-Draft $release
}
function Upload-ReleaseAssets($release, $files) {
  foreach ($file in $files) {
    Upload-ReleaseAsset $release $file $file.name
  }
}
