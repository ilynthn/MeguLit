# SPDX-License-Identifier: GPL-3.0-or-later

function Test-ReleaseAsset($asset, $file) {
  $null -ne $asset -and $asset.state -eq 'uploaded' -and $asset.size -eq $file.size -and $asset.digest -eq "sha256:$($file.sha256)"
}

function Get-ReleaseAsset($release, [string]$name) {
  if ($null -eq $release) { return }
  $release.assets | Where-Object { $_.name -ceq $name } | Select-Object -First 1
}

function Assert-ReleaseAsset($asset, $file) {
  if (-not (Test-ReleaseAsset $asset $file)) { throw "GitHub digest or size differs for $($file.name)" }
}

function Upload-ReleaseAssets($release, [object[]]$files, [switch]$StagedHotfix) {
  $pending = @(foreach ($file in $files) {
    if (Test-ReleaseAsset (Get-ReleaseAsset $release $file.name) $file) { continue }
    $name = if ($StagedHotfix) { 'next-' + $file.name } else { $file.name }
    $existing = Get-ReleaseAsset $release $name
    if ($existing -and $existing.state -ne 'starter') { Assert-ReleaseAsset $existing $file; continue }
    @{name=$name; path=$file.path; label=$file.label; size=$file.size; sha256=$file.sha256}
  })
  if (-not $pending.Count) { return }
  $request = @{repo=$Repo; releaseId=$release.id; files=$pending; stagedHotfix=[bool]$StagedHotfix}
  if (-not ($env:HTTPS_PROXY -or $env:HTTP_PROXY)) {
    $proxy = [Net.WebRequest]::DefaultWebProxy
    $request.systemProxies = @{}
    $destination = if ($env:MEGULIT_RELEASE_UPLOAD_TOKEN) { 'dl.megulit.com' } else { 'uploads.github.com' }
    foreach ($server in 'api.github.com', $destination) {
      $uri = [uri]("https://$server")
      if ($proxy -and -not $proxy.IsBypassed($uri)) { $request.systemProxies[$server] = $proxy.GetProxy($uri).AbsoluteUri }
    }
  }
  # The request goes through a UTF-8 file, not native stdin: on a code page 65001 console Windows PowerShell 5.1 puts a
  # UTF-8 BOM before anything it pipes to a native command (1.4.33: the base64 no longer decoded and no upload started).
  $json = $request | ConvertTo-Json -Compress -Depth 4
  $requestFile = Join-Path ([IO.Path]::GetTempPath()) ('megulit-upload-' + [guid]::NewGuid().ToString('N') + '.json')
  [IO.File]::WriteAllText($requestFile, $json, (New-Object System.Text.UTF8Encoding $false))
  try {
    & node --use-env-proxy --use-system-ca (Join-Path $PSScriptRoot 'release-upload.mjs') $requestFile | ForEach-Object { Write-Host $_ }
    $uploadExit = $LASTEXITCODE
  } finally { Remove-Item -LiteralPath $requestFile -Force -ErrorAction SilentlyContinue }
  if ($uploadExit -ne 0) { throw 'Asset upload stopped. See the asset, attempt and failure above; the verified files can be reused.' }
}

function Complete-DraftRelease($release, [object[]]$files, [switch]$KeepDraft) {
  if ($release.draft) {
    Upload-ReleaseAssets $release $files
  }
  $release = Api GET "/releases/$($release.id)"
  foreach ($file in $files) { Assert-ReleaseAsset (Get-ReleaseAsset $release $file.name) $file }
  if ($release.draft -and -not $KeepDraft) {
    return (Api PATCH "/releases/$($release.id)" @{ draft = $false; make_latest = 'true' })
  }
  $release
}

# An in-place hotfix keeps the public release and numeric tag. Check all staged files before touching the old assets.
function Set-HotfixAssets($release, [object[]]$files) {
  Upload-ReleaseAssets $release $files -StagedHotfix
  $release = Api GET "/releases/$($release.id)"
  foreach ($file in $files) {
    if (Test-ReleaseAsset (Get-ReleaseAsset $release $file.name) $file) { continue }
    Assert-ReleaseAsset (Get-ReleaseAsset $release ('next-' + $file.name)) $file
  }
  foreach ($file in $files) {
    $old = Get-ReleaseAsset $release $file.name
    if (Test-ReleaseAsset $old $file) { continue }
    $next = Get-ReleaseAsset $release ('next-' + $file.name)
    if ($old) { Api DELETE "/releases/assets/$($old.id)" | Out-Null }
    Api PATCH "/releases/assets/$($next.id)" @{ name = $file.name; label = $file.label } | Out-Null
  }
  $release = Api GET "/releases/$($release.id)"
  foreach ($file in $files) { Assert-ReleaseAsset (Get-ReleaseAsset $release $file.name) $file }
  $release
}
