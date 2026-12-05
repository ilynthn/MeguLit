# SPDX-License-Identifier: GPL-3.0-or-later

function Find-ReleaseByTag([string]$Tag) {
  try { return (Api GET "/releases/tags/$Tag") }
  catch { if (-not $_.Exception.Response -or [int]$_.Exception.Response.StatusCode -ne 404) { throw } }
  # GitHub may not return a draft from the tag endpoint until it has a published tag.
  # Windows PowerShell emits the REST JSON array as a single pipeline item. Enumerate its members before filtering.
  $releases = Api GET '/releases?per_page=100'
  $releases | Where-Object { $_.tag_name -ceq $Tag } | Select-Object -First 1
}

function Assert-ReleaseTagCommit([string]$Tag, [string]$Commit) {
  try { $gitTag = (Api GET "/git/ref/tags/$Tag").object }
  catch {
    if ($_.Exception.Response -and [int]$_.Exception.Response.StatusCode -eq 404) { return }
    throw
  }
  while ($gitTag.type -eq 'tag') { $gitTag = (Api GET "/git/tags/$($gitTag.sha)").object }
  if ($gitTag.type -ne 'commit' -or $gitTag.sha -ne $Commit) { throw "Tag $Tag points to a different commit" }
}

function Publish-SignedRelease {
  $run = Api GET "/actions/runs/$SignedRunId"
  if ($run.repository.full_name -ne $Repo -or $run.head_repository.full_name -ne $Repo -or
      $run.event -ne 'workflow_dispatch' -or $run.path -notmatch '^\.github/workflows/sign\.yml(@.*)?$' -or
      $run.head_branch -ne $Branch -or $run.conclusion -ne 'success') {
    throw "Run $SignedRunId is not a successful Signed build on $Branch"
  }
  $work = Join-Path ([IO.Path]::GetTempPath()) ('megulit-signed-' + [guid]::NewGuid().ToString('N'))
  [void][IO.Directory]::CreateDirectory($work)
  try {
    & gh run download $SignedRunId -R $Repo --name MeguLit-release-signed --dir $work
    if ($LASTEXITCODE -ne 0) { throw 'Could not download the signed release artifact' }
    $package = Get-Content -LiteralPath (Join-Path $work 'release-package.json') -Raw | ConvertFrom-Json
    $setup = Get-Content -LiteralPath (Join-Path $work 'release-setup.json') -Raw | ConvertFrom-Json
    if ($package.version -cne $Label -or $package.tag -cne $Tag -or $package.sourceCommit -ne $run.head_sha -or
        $package.hotfix -ne [bool]$Hotfix -or $setup.name -cne $SetupAsset) {
      throw 'The signed artifact does not match the requested release version, commit or mode'
    }
    Publish-ReleaseFiles $work $package $setup $run.head_sha -Signed
  } finally {
    [IO.Directory]::Delete($work, $true)
  }
}

# Publishes the installer, update ZIP and optional hot delta in $work. The signed path passes the files of a Signed build
# run; -Unsigned (maintainer 2026-12-03, no SignPath yet) passes the ones Release.ps1 just packaged from HEAD.
# -DryRun stops after the read-only checks, before anything on GitHub changes.
function Publish-ReleaseFiles([string]$work, $package, $setup, [string]$Commit, [switch]$Signed, [switch]$DryRun) {
    $files = @()
    $names = @{}
    foreach ($entry in @($setup) + @($package.files)) {
      if ($names.ContainsKey($entry.name)) { throw "Duplicate asset: $($entry.name)" }
      $names[$entry.name] = $true
      $description = switch -CaseSensitive ($entry.name) {
        $SetupAsset { 'Windows 安装程序 / Windows installer'; break }
        $Asset { '应用内自动更新用，不用下载 / In-app updates only'; break }
        default {
          if ($entry.name -cnotmatch "^MeguLit-v$([regex]::Escape($Label))-hot-from-v\d+\.\d+\.\d+[a-z]?-[0-9a-f]{12}\.zip$") {
            throw "Unexpected release asset: $($entry.name)"
          }
          '应用内自动更新用，不用下载 / In-app updates only'
        }
      }
      $path = Join-Path $work $entry.name
      Step "verify $($entry.name) ($($entry.size) bytes)"
      $local = Get-ReleaseFile $path
      if ($local.sha256 -cne $entry.sha256 -or $local.size -ne $entry.size) { throw "Workflow checksum differs for $($entry.name)" }
      $files += @{ name = $local.name; size = $local.size; sha256 = $local.sha256; path = $path; label = $description }
    }
    if (-not $names.ContainsKey($Asset) -or $files.Count -gt 3) { throw 'Expected the installer, update ZIP and at most one hot delta' }
    if ($Signed) { Assert-ReleaseSignature (Join-Path $work $SetupAsset) }

    Step "locate $Tag and verify the previous update ZIP"
    $release = Find-ReleaseByTag $Tag
    $latest = Api GET '/releases/latest'
    $base = Get-ReleaseAsset $latest "MeguLit-$($package.previousTag)-win-x64.zip"
    $localZip = $files | Where-Object { $_.name -eq $Asset }
    $currentZip = Get-ReleaseAsset $release $Asset
    $nextZip = Get-ReleaseAsset $release ('next-' + $Asset)
    $replacing = $Hotfix -and $release -and $release.id -eq $latest.id -and ($null -eq $currentZip) -and (Test-ReleaseAsset $nextZip $localZip)
    if (-not (Test-ReleaseAsset $currentZip $localZip) -and -not $replacing -and
        ($latest.tag_name -ne $package.previousTag -or -not $base -or $base.digest -ne "sha256:$($package.previousDigest)")) {
      throw 'Latest update ZIP changed after signing. Build a new signed artifact against the current release.'
    }
    if ($DryRun) {
      foreach ($file in $files) { Write-Host "  would upload $($file.name)  $($file.size) bytes  sha256 $($file.sha256)" }
      Step "dry run: $($files.Count) assets checked for $Tag at $Commit; nothing published"
      return
    }

    $body = "$DownloadLine`n`n## MeguLit v$Label`n`n" + (LangBlocks $Zh $En $false)
    if ($Hotfix) {
      if (-not $release -or $release.draft -or $release.id -ne $latest.id) { throw '-Hotfix requires the latest public release' }
      $release = Set-HotfixAssets $release $files
      foreach ($stale in @($release.assets | Where-Object { $_.name -match '^MeguLit-.*-hot-from-.*\.zip$' -and -not $names.ContainsKey($_.name) })) {
        Api DELETE "/releases/assets/$($stale.id)" | Out-Null
      }
      $marker = if ($Signed) { "<!-- megulit-signed-run:$SignedRunId -->" } else { "<!-- megulit-unsigned:$Commit -->" }
      if ($release.body -notlike "*$marker*") {
        $old = ([string]$release.body) -replace '(?m)^> \*\*\[⬇[^\r\n]*\r?\n*', ''
        $section = "<details>`n<summary><b>🔧 v$Label Hotfix</b>（点击展开 / click to expand）</summary>`n`n" +
          (LangBlocks $Zh $En $false) + "`n`n</details>`n$marker"
        $release = Api PATCH "/releases/$($release.id)" @{ name = "MeguLit v$Label"; body = "$DownloadLine`n`n$old`n`n---`n`n$section" }
      }
      Api POST '/dispatches' @{event_type='megulit-packages-uploaded';client_payload=@{tag=$Tag}} | Out-Null
    } else {
      Assert-ReleaseTagCommit $Tag $Commit
      if (-not $release) {
        $release = Api POST '/releases' @{
          tag_name = $Tag; target_commitish = $Commit; name = "MeguLit v$Label"; body = $body
          draft = $true; prerelease = [bool]$Beta; make_latest = 'false'
        }
      }
      if ($release.target_commitish -ne $Commit -or $release.prerelease -ne [bool]$Beta) {
        throw 'The release already targets a different commit or release channel'
      }
      $release = Complete-DraftRelease $release $files -KeepDraft:$Beta
    }
    Step "Verified SHA-256 for $($files.Count) assets on $($release.html_url)"
}
