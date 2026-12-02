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

function Upload-ReleaseAsset($release, $file, [string]$name) {
  Add-Type -AssemblyName System.Net.Http
  $url = "https://uploads.github.com/repos/$Repo/releases/$($release.id)/assets?name=$([Uri]::EscapeDataString($name))&label=$([Uri]::EscapeDataString($file.label))"
  $client = [Net.Http.HttpClient]::new()
  $client.Timeout = [TimeSpan]::FromMinutes(15)
  $client.DefaultRequestHeaders.UserAgent.ParseAdd('megulit-release')
  $client.DefaultRequestHeaders.Authorization = [Net.Http.Headers.AuthenticationHeaderValue]::new('Bearer', $Token)
  try {
    $stream = [IO.File]::OpenRead($file.path)
    $content = [Net.Http.StreamContent]::new($stream)
    try {
      $content.Headers.ContentType = [Net.Http.Headers.MediaTypeHeaderValue]::new('application/octet-stream')
      $response = $client.PostAsync($url, $content).GetAwaiter().GetResult()
      try {
        if (-not $response.IsSuccessStatusCode) { throw "Upload failed for $($name): HTTP $([int]$response.StatusCode)" }
      } finally { $response.Dispose() }
    } finally { $content.Dispose(); $stream.Dispose() }
  } finally { $client.Dispose() }
}

function Complete-DraftRelease($release, [object[]]$files, [switch]$KeepDraft) {
  if ($release.draft) {
    foreach ($file in $files) {
      $existing = Get-ReleaseAsset $release $file.name
      if ($existing -and $existing.state -eq 'starter') {
        Api DELETE "/releases/assets/$($existing.id)" | Out-Null
        $existing = $null
      }
      if (-not $existing) { Upload-ReleaseAsset $release $file $file.name }
    }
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
  foreach ($file in $files) {
    if (Test-ReleaseAsset (Get-ReleaseAsset $release $file.name) $file) { continue }
    $name = 'next-' + $file.name
    $existing = Get-ReleaseAsset $release $name
    if ($existing -and $existing.state -eq 'starter') {
      Api DELETE "/releases/assets/$($existing.id)" | Out-Null
      $existing = $null
    }
    if (-not $existing) { Upload-ReleaseAsset $release $file $name }
  }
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
