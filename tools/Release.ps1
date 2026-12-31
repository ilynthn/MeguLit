# SPDX-License-Identifier: GPL-3.0-or-later
# Prepare and package locally, or publish artifacts from an approved Signed build workflow.
#
#   .\tools\Release.ps1 -Version 1.1.3 -Notes docs\release-notes.md -SignedRunId 123
#   .\tools\Release.ps1 -Version 1.1.3 -Notes docs\release-notes.md -DryRun  # bump, build, test and package only; nothing is pushed
#   .\tools\Release.ps1 -Version 1.1.6 -Prepare                 # bump, build and test before submitting the version commit
#   -SkipBuild                                            # reuse an unchanged local build with -DryRun
#   -PackageOnly -PackageOutput <path>                     # build the ZIP, hot delta and unsigned installer in sign.yml
#   .\tools\Release.ps1 -Version 1.4.27 -Notes docs\release-notes.md -Unsigned [-SkipBuild]  # publish a local unsigned build (version merged first)
#
# Dry runs remember the version bump and can retry a timing-sensitive self-test once.
#
# docs/release-notes.md: Chinese first, then a line with only ---, then English (the in-app update card shows the reader's half).
# The package keeps the updater contract: MeguLit-vX.Y.Z-win-x64.zip with every entry under MeguLit/ (see
# services/update.cjs). Its file list is the previous release's list plus newly tracked files under core/, services/,
# web/ and setup/; files that are not in the repository (prebuilt helpers) are carried over from the previous zip.
param(
 [Parameter(Mandatory=$true)][string]$Version,
 [string]$Notes,
 [switch]$DryRun,
 [switch]$Prepare,
 [switch]$SkipBuild,
 [switch]$TrustMainCi, # build locally using main CI, allowing intervening release metadata
 [switch]$Hotfix,    # replace the package of the latest release (same version); installs from v1.1.8 on pick it up
 [switch]$Restart,
 [switch]$Beta,      # The maintainer keeps beta releases drafted.
 [ValidatePattern('^[1-9]\d*$')][string]$SignedRunId,
 [switch]$PackageOnly,
 [string]$PackageOutput,
 [switch]$Unsigned   # maintainer 2026-12-03: until SignPath is set up, publish the local build of HEAD without signing
)
$ErrorActionPreference='Stop'
Set-StrictMode -Version 2
$Repo='ilynthn/MeguLit'
$Root=Split-Path -Parent $PSScriptRoot
Set-Location $Root
Add-Type -AssemblyName System.IO.Compression,System.IO.Compression.FileSystem
function Step($m){Write-Host "== $m" -ForegroundColor Yellow}
# A native program's stderr text (vswhere, git progress...) is not a failure: only the exit code is (E-resume).
function G{ $e=$ErrorActionPreference;$ErrorActionPreference='Continue';try{& git.exe @args}finally{$ErrorActionPreference=$e}; if($LASTEXITCODE -ne 0){throw "git $($args -join ' ') failed"} }
function Utf8NoBom{New-Object System.Text.UTF8Encoding($false)}
function ReadText($p){[IO.File]::ReadAllText((Join-Path $Root $p),[Text.Encoding]::UTF8)}
function WriteText($p,$t){[IO.File]::WriteAllText((Join-Path $Root $p),$t,(Utf8NoBom))}
function Swap($p,$pattern,$replacement){$t=ReadText $p;$n=[regex]::Replace($t,$pattern,$replacement);if($n -eq $t -and -not ($t -match [regex]::Escape($Version))){throw "version not found in $p"};if($n -ne $t){WriteText $p $n}}

# ---------- checks ----------
if($Beta){if($Version -notmatch '^\d+\.\d+\.\d+-beta\.\d+$'){throw 'Beta version must look like 1.2.3-beta.1'};if($Hotfix){throw '-Beta cannot be a -Hotfix; bump the beta number'}}
elseif($Version -notmatch '^\d+\.\d+\.\d+[a-z]?$'){throw 'Version must look like 1.2.3 or 1.2.3a'}
# Hotfix letters (1.2.8a, 1.2.8b ...): shown in the app and on the release page; the tag, package name and Cargo/Tauri
# version stay numeric so installed updaters keep finding the package. A lettered version is a hotfix of its base when
# that release exists, otherwise the first release of the base.
$Label=$Version;$Version=$Version -replace '-beta\.\d+$','' -replace '[a-z]$',''
$publish = -not ($Prepare -or $DryRun -or $PackageOnly)
if (@($Prepare, $DryRun, $PackageOnly).Where({ $_ }).Count -gt 1) { throw 'Choose one of -Prepare, -DryRun and -PackageOnly' }
if ($Unsigned -and ($Prepare -or $PackageOnly -or $SignedRunId)) { throw '-Unsigned is for publishing or -DryRun, without -SignedRunId' }
if ($publish -and -not $SignedRunId -and -not $Unsigned) { throw 'Pass -SignedRunId from the approved Signed build workflow (or -Unsigned)' }
if (-not $publish -and $SignedRunId) { throw '-SignedRunId applies only when publishing' }
if ($PackageOnly -and -not $PackageOutput) { throw '-PackageOnly requires -PackageOutput' }
if ($SkipBuild -and -not ($Prepare -or $DryRun -or $Unsigned)) { throw '-SkipBuild is for local preparation and dry runs' }
if ($TrustMainCi -and ($SignedRunId -or $PackageOnly)) { throw '-TrustMainCi requires a local build stage' }
# The adapt component loader runs signed engine JS; a release must not trust the development key (tools/adapt-component-release-keys.cjs)
if(-not $DryRun -and -not $Prepare){$ea=$ErrorActionPreference;$ErrorActionPreference='Continue';& node (Join-Path $Root 'tools/adapt-component-release-keys.cjs');$ErrorActionPreference=$ea;if($LASTEXITCODE -ne 0){throw 'services/adapt-component-keys.json still trusts the development key; the maintainer replaces c1 with the release public key first'}}
$Body=''
if($publish -or $Unsigned){
 if(-not $Notes){throw 'Pass -Notes docs\release-notes.md (or -Prepare to only build)'}
 $NotesPath=(Resolve-Path $Notes).Path
 $Body=[IO.File]::ReadAllText($NotesPath,[Text.Encoding]::UTF8)
 if($Body -notmatch "(?m)^---\s*$"){throw 'Notes need a --- line between the Chinese and English halves'}
}
$Tag="v$Version";if($Beta){$Tag="v$Label"};$Branch=if($Beta){'beta'}else{'main'};$Asset="MeguLit-$Tag-win-x64.zip"
$SetupAsset = "MeguLit-$Tag-win-x64-setup.exe"
# One click to the package at the top of the release page, however many hotfix sections follow (user, 2026-11-09).
# The in-app update card drops this line (services/update.cjs).
$DownloadLine="> **[⬇ Windows 安装程序 / Windows installer](https://github.com/$Repo/releases/download/$Tag/$SetupAsset)**"
# E297 (user, 2026-11-10: every release note, hotfixes too, bilingual and collapsible like DangoMusic's): the notes file
# stays "Chinese --- English"; the page shows each language in its own collapsed <details> block, and a hotfix is
# one collapsed block holding both. A --- line still separates the halves for update cards older than 1.2.4.
$Halves=[regex]::Split($Body.Trim(),"(?m)^---\s*$");$Zh=$Halves[0].Trim();$En=($Halves | Select-Object -Skip 1) -join "`n";$En=$En.Trim()
function LangBlocks($zh,$en,$openZh){$o=if($openZh){' open'}else{''};return "<details$o>`n<summary><b>中文</b></summary>`n`n$zh`n`n</details>`n`n---`n`n<details>`n<summary><b>English</b></summary>`n`n$en`n`n</details>"}
$Token=if($env:GH_TOKEN){$env:GH_TOKEN}else{$env:GITHUB_TOKEN}
$Headers=@{'User-Agent'='megulit-release';'Accept'='application/vnd.github+json'}
if($Token){$Headers.Authorization="Bearer $Token"}
function Api($method,$path,$body=$null){
 $p=@{Method=$method;Uri="https://api.github.com/repos/$Repo$path";Headers=$Headers}
 if($body){$p.Body=[Text.Encoding]::UTF8.GetBytes(($body|ConvertTo-Json -Depth 5));$p.ContentType='application/json; charset=utf-8'}
 if ($publish) { Write-Host "  GitHub $method $path" }
 Invoke-RestMethod @p -UseBasicParsing -TimeoutSec 60
}
. (Join-Path $Root 'tools/release-signing.ps1')
if ($publish -or $Unsigned) {
  if ($publish -and -not $Token) { throw 'Set GH_TOKEN or GITHUB_TOKEN in the environment' }
  . (Join-Path $Root 'tools/release-assets.ps1')
  . (Join-Path $Root 'tools/publish-signed-release.ps1')
}
if ($publish -and -not $Unsigned) {
  Publish-SignedRelease
  return
}
# An unsigned release publishes exactly origin/<branch>: its version commit went through a PR, nothing local is shipped.
function Assert-CleanReleaseInputs([string[]]$Paths, [switch]$IncludeIgnored) {
  $options = @('--porcelain', '--untracked-files=all')
  if ($IncludeIgnored) { $options += '--ignored' }
  # Keep literal ZIP paths (including spaces and brackets) under the Windows command-line limit.
  for ($i = 0; $i -lt $Paths.Count; $i += 32) {
    $batch = $Paths[$i..([Math]::Min($i + 31, $Paths.Count - 1))]
    $dirty = G --literal-pathspecs status @options -- @batch
    if ($dirty) { throw "Uncommitted program files would ship in the unsigned release:`n$($dirty -join [Environment]::NewLine)" }
  }
}
if ($publish -and $Unsigned) {
  if ((Get-ReleaseVersionLabel $Root) -cne $Label) { throw "Merge the version $Label into $Branch through a PR before an unsigned release" }
  G fetch -q origin $Branch
  if ((G rev-parse HEAD) -ne (G rev-parse "origin/$Branch")) { throw "An unsigned release publishes origin/$Branch; check it out first" }
  Assert-CleanReleaseInputs @('web', 'services', 'core', 'setup', 'The Seed', 'desktop', 'engine', 'native')
}

# ---------- resume state ----------
if ($TrustMainCi) {
  G fetch -q origin '+refs/heads/main:refs/remotes/origin/main'
  $commit = G rev-parse origin/main
  if ((G rev-parse HEAD) -ne $commit) { throw '-TrustMainCi requires HEAD at the current origin/main' }
  if (G ls-files --others --exclude-standard -- core services web setup 'The Seed' desktop engine native tools validation) {
    throw '-TrustMainCi cannot use CI for untracked build or test inputs'
  }
  function Get-CiPages($route) {
    # gh writes UTF-8; Windows PowerShell 5.1 decodes native output with the console code page, which garbles commit
    # messages in Chinese or Japanese and breaks the JSON (1.4.29 release, 2026-12-04).
    $previousEncoding = [Console]::OutputEncoding
    [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
    try { $json = & gh api --paginate --slurp "repos/$Repo/$route" } finally { [Console]::OutputEncoding = $previousEncoding }
    if ($LASTEXITCODE -ne 0) { throw "Could not verify ci.yml: gh api $route failed" }
    return (ConvertFrom-Json -InputObject ($json -join "`n"))
  }
  function Get-CiProblem($sha) {
    $runs = @(Get-CiPages "actions/workflows/ci.yml/runs?branch=main&head_sha=$sha&per_page=100" |
      ForEach-Object { $_.workflow_runs } | Where-Object { $_.event -in 'push', 'workflow_dispatch' })
    if (-not $runs.Count) { return "No ci.yml run on origin/main at $sha" }
    foreach ($run in $runs) {
      $checks = @(Get-CiPages "check-suites/$($run.check_suite_id)/check-runs?filter=latest&per_page=100" | ForEach-Object { $_.check_runs })
      if (-not $checks.Count) { return "No ci.yml checks for suite $($run.check_suite_id) at $sha" }
      foreach ($check in $checks) {
        if ($check.status -ne 'completed' -or $check.conclusion -notin 'success', 'skipped') {
          return "ci.yml check '$($check.name)' at $sha is $($check.status) / $($check.conclusion)"
        }
      }
      if ($run.status -ne 'completed' -or $run.conclusion -notin 'success', 'skipped') {
        return "ci.yml at $sha is $($run.status) / $($run.conclusion)"
      }
    }
  }
  $ciCommit = $commit
  $headProblem = Get-CiProblem $commit
  $problem = $headProblem
  while ($problem) {
    $parent = & node (Join-Path $Root 'tools/release-ci-parent.cjs') $ciCommit
    if ($LASTEXITCODE -ne 0) { throw "Could not verify release metadata at $ciCommit" }
    if (-not $parent) { throw $headProblem }
    $ciCommit = $parent
    $problem = Get-CiProblem $ciCommit
  }
  if ($ciCommit -ne $commit) {
    Step "reuse ci.yml at $ciCommit for origin/main at $commit"
    G log --reverse --format=%H "$ciCommit..$commit"
  }
}
$StateFile=Join-Path $env:TEMP "megulit-release-state-$Tag-dry.json";$State=@{head='';stages=@{}};$Resuming=$false
$headNow=(G rev-parse HEAD)
function Publish-SavedUnsignedRelease($directory, $sourceCommit) {
  Step "verify the saved installer and packages for $Tag at $sourceCommit"
  $saved = Get-Content -LiteralPath (Join-Path $directory 'unsigned-release.json') -Raw -Encoding UTF8 | ConvertFrom-Json
  if ($saved.package.version -cne $Label -or $saved.package.tag -cne $Tag -or
      $saved.package.sourceCommit -cne $sourceCommit -or $saved.package.hotfix -ne [bool]$Hotfix -or
      $saved.setup.name -cne $SetupAsset) { throw 'Saved unsigned files belong to a different release' }
  Publish-ReleaseFiles $directory $saved.package $saved.setup $sourceCommit
  [IO.Directory]::Delete($directory, $true)
}
if($DryRun -and (Test-Path $StateFile)){
 try{$s=Get-Content $StateFile -Raw|ConvertFrom-Json
  if($s.head -eq $headNow){foreach($p in $s.stages.PSObject.Properties){$State.stages[$p.Name]=$p.Value};$State.head=$s.head;$Resuming=$State.stages.Count -gt 0}
  else{Write-Host '  recorded progress is for a different commit; starting from the first stage'}}catch{Write-Host "  progress file unreadable ($($_.Exception.Message)); starting over"}
}
$versionFiles = @('web/about.js','desktop/Cargo.toml','desktop/tauri.conf.json','desktop/Cargo.lock','README.md')
function Get-BumpFingerprint {
  $hashes = foreach ($file in $versionFiles) { (Get-FileHash -LiteralPath (Join-Path $Root $file)).Hash }
  "$Label/$($hashes -join '/')"
}
if ($TrustMainCi) {
  $dirty = @(G diff --name-only)
  $sameBump = $DryRun -and $State.stages['ciBump'] -and $State.stages['ciBump'] -ceq (Get-BumpFingerprint)
  if ((G diff --cached --name-only) -or ($dirty -and (-not $sameBump -or @($dirty | Where-Object { $_ -notin $versionFiles }).Count))) {
    throw '-TrustMainCi requires clean tracked files or the exact version bump saved by this dry run'
  }
  if ($Resuming -and -not $sameBump) { $State.stages.Clear(); $Resuming=$false }
}
if ($DryRun -and $Restart) { $State.stages.Clear(); $Resuming=$false }
if ($publish -and $Unsigned) {
  $mode = if ($Hotfix) { 'hotfix' } else { 'release' }
  $prefix = "megulit-unsigned-$Label-$mode-"
  $savedDirectory = Join-Path $env:TEMP "$prefix$headNow"
  if ([IO.Directory]::GetDirectories($env:TEMP, "$prefix*").Count) {
    $candidate = $headNow
    while ($candidate) {
      $directory = Join-Path $env:TEMP "$prefix$candidate"
      if ([IO.Directory]::Exists($directory)) {
        Step "resume upload of the verified files for $Label built at $candidate (HEAD $headNow)"
        Publish-SavedUnsignedRelease $directory $candidate
        return
      }
      # The same per-commit check as -TrustMainCi, including every commit introduced by a merge.
      $candidate = & node (Join-Path $Root 'tools/release-ci-parent.cjs') $candidate
      if ($LASTEXITCODE -ne 0) { throw 'Could not verify the history of the saved unsigned package' }
    }
  }
}
if(-not $State.head){$State.head=$headNow}
if($Resuming){Write-Host ("  RESUMING $Tag after: "+(($State.stages.Keys|Sort-Object) -join ', '));$SkipBuild=[switch]$true}
function SaveState{if($DryRun){($State|ConvertTo-Json -Depth 4)|Set-Content $StateFile -Encoding ascii}}
function Done($n){[bool]$State.stages[$n]}
function Mark($n){$State.stages[$n]=$true;SaveState;if($env:MEGULIT_RELEASE_FAIL_AFTER -eq $n){throw "injected failure after stage $n (MEGULIT_RELEASE_FAIL_AFTER)"}}
function Skip($n){Write-Host "  stage $n already done; skipping"}
SaveState

$latest=Api GET '/releases/latest'
$prev=$latest.tag_name -replace '^v',''
$prevAsset=$latest.assets | Where-Object {$_.name -match '^MeguLit-v\d+\.\d+\.\d+-win-x64\.zip$'} | Select-Object -First 1
if(-not $prevAsset){throw 'Previous release has no package to take the file list from'}
if($Hotfix){if($Version -ne $prev){throw "-Hotfix replaces the latest release ($prev); pass -Version $prev"}}
elseif([version]$Version -le [version]$prev){if($Beta){throw "Beta $Label must be for a version after the latest stable release $prev"};throw "Version $Version is not newer than the latest release $prev"}
# E392 the labels people see (1.3.1a), not only the numeric tags: the progress band and the log read this line
$prevLabelShown=$prev;if($latest.name -match 'v(\d+\.\d+\.\d+[a-z]?)$'){$prevLabelShown=$matches[1]}
Write-Host "previous release v$prevLabelShown -> v$Label ($Tag)"

# ---------- version ----------
if($PackageOnly){
  if ((Get-ReleaseVersionLabel $Root) -cne $Label -or
      (ReadText 'desktop/tauri.conf.json' | ConvertFrom-Json).version -ne $Version) {
    throw "Expected the selected commit to contain version $Label before building release files"
  }
}else{
Step 'bump version'
if(Done 'bump'){Skip 'bump'}else{
Swap 'web/about.js' "export const VERSION='\d+\.\d+\.\d+(?:[a-z]|-beta\.\d+)?';" "export const VERSION='$Label';"
Swap 'desktop/Cargo.toml' '(?m)^version = "\d+\.\d+\.\d+"' "version = `"$Version`""
Swap 'desktop/tauri.conf.json' '"version": "\d+\.\d+\.\d+"' "`"version`": `"$Version`""
Swap 'desktop/Cargo.lock' '(name = "megulit"\r?\nversion = )"\d+\.\d+\.\d+"' "`${1}`"$Version`""
if(-not $Beta){ # README download links stay on the stable release
$readme=ReadText 'README.md'
$readme=[regex]::Replace($readme,'MeguLit-v\d+\.\d+\.\d+-win-x64-setup\.exe',$SetupAsset)
$readme=[regex]::Replace($readme,'\u4e0b\u8f7d v\d+\.\d+\.\d+',"$([char]0x4e0b)$([char]0x8f7d) $Tag")
if($readme -ne (ReadText 'README.md')){WriteText 'README.md' $readme}
}
if ($TrustMainCi -and $DryRun) { $State.stages['ciBump'] = Get-BumpFingerprint }
Mark 'bump'}

# ---------- build ----------
Step 'build and test'
# Reuse rule: the last build was for this version and no source file is newer than MeguLit.exe. The bump above only
# writes files whose content changes, and cargo's own rewrite of Cargo.lock happens before the exe is produced.
$stampFile=Join-Path $env:TEMP 'megulit-release-stamp.json';$exePath=Join-Path $Root 'MeguLit.exe'
function NewestSource{
 $files=git ls-files --cached --others --exclude-standard web services core setup 'The Seed' desktop/src desktop/Cargo.toml desktop/tauri.conf.json native
 $newest=$null;foreach($f in $files){if($f -match '\.(exe|dll|lib|obj|png|jpg|webp|ico)$'){continue};$p=Join-Path $Root $f;if(-not (Test-Path -LiteralPath $p)){continue};$t=(Get-Item -LiteralPath $p).LastWriteTimeUtc;if(-not $newest -or $t -gt $newest.Time){$newest=@{Time=$t;File=$f}}}
 $newest
}
$reuse=$false
if($SkipBuild -and -not $TrustMainCi -and (Test-Path $stampFile) -and (Test-Path $exePath)){
 $stamp=Get-Content $stampFile -Raw | ConvertFrom-Json;$exeTime=(Get-Item $exePath).LastWriteTimeUtc;$src=NewestSource
 if($stamp.version -eq $Version -and $stamp.exe -eq (Get-FileHash $exePath -Algorithm SHA256).Hash -and $src.Time -le $exeTime){$reuse=$true}
 elseif($src.Time -gt $exeTime){Write-Host "  $($src.File) changed after the last build"}
}
if($reuse){Write-Host "  nothing changed since the last build of $Tag; reusing MeguLit.exe"}
else{
 if ($TrustMainCi) {
   Step "build using ci.yml results for $ciCommit"
   $ea=$ErrorActionPreference
   try {
     $ErrorActionPreference='Continue'
     & powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $Root 'tools/Build.ps1')
     if ($LASTEXITCODE -ne 0) { throw 'Build.ps1 failed' }
   } finally { $ErrorActionPreference=$ea }
 } else {
 if($SkipBuild){Write-Host '  building (no reusable build for this version)'}
 # stderr from the child (vswhere...) is not a failure; only its exit code is. One automatic retry: the timing-sensitive
 # self-tests (D2D and friends) flake now and then, and a second run is cheap (cargo is incremental).
 $ea=$ErrorActionPreference;$ErrorActionPreference='Continue'
 # Test resume (user 2026-11-21): one state file per tag. Build.ps1 exits 3 when the build was good and only tests failed;
 # the retry then reruns just the failed test files (-TestsOnly), never the build. Any other failure retries the whole build.
 $env:MEGULIT_TEST_STATE=Join-Path $env:TEMP "megulit-release-tests-$Tag.json"
 try{$args1=@('-Check');for($try=1;$try -le 2;$try++){& powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $Root 'tools/Build.ps1') @args1;if($LASTEXITCODE -eq 0){break};if($try -eq 1){if($LASTEXITCODE -eq 3){$args1=@('-TestsOnly');Write-Host '  tests failed; rerunning only the failed test files (no rebuild)' -ForegroundColor Yellow}else{Write-Host '  build failed; retrying once (unstable self-test?)' -ForegroundColor Yellow}}}}finally{$ErrorActionPreference=$ea}
 if($LASTEXITCODE -ne 0){throw 'Build or tests failed (twice)'}
 }
 @{version=$Version;exe=(Get-FileHash $exePath -Algorithm SHA256).Hash} | ConvertTo-Json | Set-Content $stampFile
}
if(-not $Prepare){Mark 'build'}
if($Prepare){Step "prepared $Tag (built and tested; commit the version before running Signed build)";return}
}
# E667: also when the build is reused, no native binary older than its sources (native/native-builds.json) is packaged.
Push-Location $Root;try{$ea=$ErrorActionPreference;$ErrorActionPreference='Continue';& node tools/native-stale.cjs;$ErrorActionPreference=$ea;if($LASTEXITCODE -ne 0){throw 'A native binary is older than its sources or lacks its marker; run Build.ps1 (see tools/native-stale.cjs output)'}}finally{Pop-Location}

# ---------- package ----------
Step 'package'
$work=Join-Path $env:TEMP ('megulit-release-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory $work | Out-Null
$prevZip=Join-Path $work ("previous-"+$prevAsset.name) # a hotfix downloads a package of the same name it then writes
# E386 the previous package: a local copy from the last release, then our mirror dl.megulit.com, then GitHub (from here
# GitHub can take an hour for 20 MB). Whatever the source, its SHA-256 must match GitHub's digest of the asset.
$want=([string]$prevAsset.digest) -replace '^sha256:','';$got=$false
if ($want -notmatch '^[0-9a-f]{64}$') { throw 'Previous update ZIP has no valid GitHub digest' }
$local=Join-Path $env:TEMP ("megulit-release-$prev\"+$prevAsset.name)
if($want -and (Test-Path $local) -and (Get-FileHash $local -Algorithm SHA256).Hash.ToLower() -eq $want){Copy-Item $local $prevZip -Force;$got=$true;Write-Host '  previous package from the local copy'}
if(-not $got -and $want){try{Invoke-WebRequest -Uri "https://dl.megulit.com/files/$want/$($prevAsset.name)" -OutFile $prevZip -UseBasicParsing -TimeoutSec 300;$got=(Get-FileHash $prevZip -Algorithm SHA256).Hash.ToLower() -eq $want;if($got){Write-Host '  previous package from dl.megulit.com'}}catch{}}
if(-not $got){Invoke-WebRequest -Uri $prevAsset.browser_download_url -OutFile $prevZip -UseBasicParsing -TimeoutSec 1800;if($want -and (Get-FileHash $prevZip -Algorithm SHA256).Hash.ToLower() -ne $want){throw 'Previous package hash differs from GitHub digest'}}
$old=[IO.Compression.ZipFile]::OpenRead($prevZip)
$names=New-Object 'System.Collections.Generic.SortedSet[string]' ([StringComparer]::Ordinal)
# E-pkg: carry over only files the repository never tracked (prebuilt native helpers, fonts); a file git deleted stays deleted.
function Get-DroppedPaths([string[]]$Paths){$gone=@{};foreach($f in (git log --diff-filter=D --name-only --format= -- core services web setup native 'The Seed')){if($f){$gone[$f]=1}};$live=@{};foreach($f in (git ls-files)){$live[$f]=1};@($Paths | Where-Object {$gone.ContainsKey($_) -and -not $live.ContainsKey($_) -and -not (Test-Path -LiteralPath (Join-Path $Root ($_ -replace '/','\')))})}
$prevNames=@(foreach($e in $old.Entries){if($e.FullName -like 'MeguLit/*' -and $e.FullName -ne 'MeguLit/build-shell.txt' -and -not $e.FullName.EndsWith('/') -and $e.FullName -notmatch '\.(lib|obj|pdb|exp|ilk|iobj|ipdb)$' -and $e.FullName -notmatch '/build/'){$e.FullName.Substring(8)}})
$dropped=Get-DroppedPaths $prevNames
. (Join-Path $Root 'tools/package-vc-runtime.ps1')
$vcFiles = New-VcRuntimeReleaseFiles $work
# 2026-12-18 cover mode's text detection model: fetched like the VC runtime and packaged only with its pinned SHA-256
. (Join-Path $Root 'tools/package-text-detect.ps1')
$detectFiles = New-TextDetectReleaseFiles $work
foreach ($n in $detectFiles.Keys) { $vcFiles[$n] = $detectFiles[$n] }
# 2026-12-18 cover mode in place, its text erase model (AOT): the same way
. (Join-Path $Root 'tools/package-text-erase.ps1')
$eraseFiles = New-TextEraseReleaseFiles $work
foreach ($n in $eraseFiles.Keys) { $vcFiles[$n] = $eraseFiles[$n] }
foreach($n in $prevNames){if($vcFiles.ContainsKey($n)){continue};if($dropped -contains $n){Write-Host "  dropped deleted $n"}else{[void]$names.Add($n)}}
$noticeFeed = 'site/public/assets/updates.json'
$noticeEntry = 'setup/site-updates.json'
# The installer's entry point sits at the top of the package and next to its scripts in the repository.
$launcherEntry = 'Install MeguLit.cmd'
$launcherSource = "setup/$launcherEntry"
[void]$names.Remove($noticeEntry) # Always take the release commit's feed, including in a hot delta.
[void]$names.Add($launcherEntry)
# --others: files added in this release are not tracked yet when the list is built (-IncludeWorkingChanges)
<# 2026-11-21 The Seed/ (owner): the built-in game diffs ship with the code, one folder in MeguLit/ #>
foreach($f in (git ls-files --cached --others --exclude-standard core services web setup 'The Seed')){if($f -notlike 'web/fonts/*' -and $f -notlike 'setup/SetupLauncher.*' -and $f -ne $launcherSource){[void]$names.Add($f)}}
# Prebuilt native helpers added after the previous package (not tracked: *.dll is ignored); E293 scene capture.
# E301 Ren'Py positions: the DLLs run native/MeguLitRenpy.py, which must ship next to them.
# E297 cold run helpers (built by Build.ps1, *.exe is not tracked).
foreach($f in 'native/MeguLitFontDot32.dll','native/MeguLitFontDot64.dll','native/ColdCapture32.exe','native/ColdCapture64.exe','native/ColdDesk.exe','native/JobRun.exe','native/MeguLitLaunch32.exe','native/MeguLitLaunch64.exe','native/RuntimeHarvest.exe','native/MeguLitScn32.dll','native/MeguLitScn64.dll','native/MeguLitDpDecline32.dll','native/MeguLitDpDecline64.dll','native/MeguLitKrkr32.dll','native/MeguLitKrkr32Std.dll','native/MeguLitKrkr64.dll','native/MeguLitRenpy32.dll','native/MeguLitRenpy64.dll','native/MeguLitRenpy.py','native/MeguLitFont32.dll','native/MeguLitFont64.dll','native/MeguLitGpu32.dll','native/MeguLitGpu64.dll','native/MeguLitBorderless32.dll','native/MeguLitBorderless64.dll','native/MeguLitBorderlessLaunch32.exe','native/MeguLitBorderlessLaunch64.exe','native/MeguLitCompositor.exe','native/megulithook/MeguLitHook32.dll','native/megulithook/MeguLitHook64.dll','native/text-detect/LICENSE','native/text-detect/NOTICE.md','native/text-erase/LICENSE','native/text-erase/NOTICE.md'){if(Test-Path -LiteralPath (Join-Path $Root $f)){[void]$names.Add($f)}}
$signable = @(Get-ReleaseSignablePaths $Root)
foreach ($f in $signable) {
  if (-not (Test-Path -LiteralPath (Join-Path $Root $f))) { throw "Missing release binary: $f" }
  [void]$names.Add($f)
}
$thirdParty = @('WebView2Loader.dll', 'setup/vc_redist.x64.exe',
  'setup/webview2/Microsoft.Web.WebView2.Core.dll', 'setup/webview2/Microsoft.Web.WebView2.WinForms.dll',
  'setup/webview2/x64/WebView2Loader.dll', 'setup/webview2/x86/WebView2Loader.dll')
# setup/unity-text: committed prebuilt files (BepInEx 5 as released, and the Unity text plugin until it is built and signed here)
$thirdParty += @((Get-Content -LiteralPath (Join-Path $Root 'setup/unity-text/pack.json') -Raw | ConvertFrom-Json).files | ForEach-Object { 'setup/unity-text/' + $_.path } | Where-Object { $_ -match '\.dll$' })
if ($publish -and $Unsigned) {
  # A previous ZIP can also name local inputs outside the source trees. Only classified binaries
  # may come from ignored build outputs. The VC runtime files come from the verified bundle.
  $binaries = @($signable) + $thirdParty
  Assert-CleanReleaseInputs $binaries
  # Written by the build itself from tracked sources (tools/prepare-reader.cjs, run by Build.ps1), ignored by git and
  # shipped in every package: not a local input (1.4.29 release, 2026-12-04).
  $buildOutputs = @('web/reader/modules/local-font.js')
  $sources = @($names | ForEach-Object { if ($_ -eq $launcherEntry) { $launcherSource } else { $_ } } | Where-Object { $_ -notin $binaries -and $_ -notin $buildOutputs -and -not $vcFiles.ContainsKey($_) })
  Assert-CleanReleaseInputs ($sources + $noticeFeed) -IncludeIgnored
}
foreach ($f in $names) {
  if ($f -match '\.(exe|dll)$' -and $f -notin $signable -and $f -notin $thirdParty) { throw "Release binary has no signing classification: $f" }
}
# E578 (live beta38: the GDI hide and the glyph hide were merged but the shipped MeguLitHook32.dll / MeguLitFont32.dll were the old builds,
# so neither ran): a native DLL whose committed sources add a marker string must carry that marker, or the release stops.
foreach($m in @(@('native/megulithook/MeguLitGdiHide.h','native/megulithook/MeguLitHook32.dll','MeguLit_GDIHIDE'),@('native/megulithook/MeguLitGdiHide.h','native/megulithook/MeguLitHook64.dll','MeguLit_GDIHIDE armed version=2'),@('native/megulithook/MeguLitGdiHide.h','native/megulithook/MeguLitHook32.dll','MeguLit_GDIHIDE armed version=2'),@('native/fontprobe/GlyphMatch.h','native/MeguLitFont32.dll','ToMe_GLYPHHIDE'),@('native/fontprobe/GlyphMatch.h','native/MeguLitFont64.dll','ToMe_GLYPHHIDE'),@('native/fontprobe/FontProbe.cpp','native/MeguLitFont32.dll','ToMe_GLYPHDOT'),@('native/fontprobe/FontProbe.cpp','native/MeguLitFont64.dll','ToMe_GLYPHDOT'),@('native/gpuhide/GpuHide.cpp','native/MeguLitGpu32.dll','MeguLitGpu version=1'),@('native/gpuhide/GpuHide.cpp','native/MeguLitGpu64.dll','MeguLitGpu version=1'))){$src=Join-Path $Root $m[0];$dll=Join-Path $Root $m[1];if((Test-Path -LiteralPath $src)-and(Test-Path -LiteralPath $dll)){$bytes=[IO.File]::ReadAllBytes($dll);if([Text.Encoding]::ASCII.GetString($bytes).IndexOf($m[2],[StringComparison]::Ordinal)-lt 0){throw ($m[1]+' is an old build: it lacks '+$m[2]+' from '+$m[0]+'; rebuild it before releasing')}}}
# Hot updates (services/hot-update.cjs, user 2026-11-13: 不重启装更新): build-shell.txt fingerprints what MeguLit.exe is made of
# apart from the page scripts it serves from the web folder after a hot update: its Rust code and config (version lines
# left out), the HTML (CSP hashes) and the fonts (not shipped as files). Equal fingerprints = the old exe can run the new files.
function Sha256Text($t){([BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash([Text.Encoding]::UTF8.GetBytes($t)))).Replace('-','').ToLower()}
function ShellHash{
 $files=@(git ls-files --cached --others --exclude-standard desktop/src desktop/build.rs desktop/Cargo.toml desktop/Cargo.lock desktop/tauri.conf.json desktop/capabilities desktop/icons)+@(git ls-files --cached --others --exclude-standard web | Where-Object {$_ -match '\.html?$' -or $_ -like 'web/fonts/*'})
 $sb=New-Object Text.StringBuilder
 foreach($f in ($files | Sort-Object -Unique)){$p=Join-Path $Root $f;if(-not (Test-Path -LiteralPath $p -PathType Leaf)){continue}
  if($f -match '\.(toml|lock|json|rs)$'){$t=[IO.File]::ReadAllText($p) -replace "`r`n","`n"
   if($f -eq 'desktop/Cargo.toml'){$t=$t -replace '(?m)^version = "[^"]+"',''}
   if($f -eq 'desktop/tauri.conf.json'){$t=$t -replace '"version": "[^"]+"',''}
   if($f -eq 'desktop/Cargo.lock'){$t=$t -replace '(name = "megulit"\nversion = )"[^"]+"','$1'}
   $h=Sha256Text $t}else{$h=(Get-FileHash -LiteralPath $p -Algorithm SHA256).Hash.ToLower()}
  [void]$sb.Append("$f $h`n")}
 Sha256Text $sb.ToString()
}
$Shell=ShellHash;$shellFile=Join-Path $work 'build-shell.txt';[IO.File]::WriteAllText($shellFile,$Shell,(Utf8NoBom))
<# 2026-12-18 The Seed/index.json (core/profiles/seed.cjs, tools/seed-index.cjs): made here from the seeds and the rules being packed,
   so a start reads one file instead of every seed. A build output: git ignores it, it leaves the checkout once packed. #>
$seedIndex=Join-Path $Root 'The Seed/index.json'
$ea=$ErrorActionPreference;$ErrorActionPreference='Continue';& node (Join-Path $Root 'tools/seed-index.cjs');$ErrorActionPreference=$ea;if($LASTEXITCODE -ne 0){throw 'The Seed index could not be built (tools/seed-index.cjs)'}
[void]$names.Add('The Seed/index.json')
$zipPath=Join-Path $work $Asset
$out=[IO.Compression.ZipFile]::Open($zipPath,'Create')
try{
 foreach($n in $names){
  if ($vcFiles.ContainsKey($n)) { continue }
  $local=Join-Path $Root ($(if($n -eq $launcherEntry){$launcherSource}else{$n}) -replace '/','\')
  if(Test-Path -LiteralPath $local -PathType Leaf){[void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($out,$local,"MeguLit/$n",[IO.Compression.CompressionLevel]::Optimal)}
  else{
   $src=$old.GetEntry("MeguLit/$n");if(-not $src){throw "No source for $n"}
   $dst=$out.CreateEntry("MeguLit/$n",[IO.Compression.CompressionLevel]::Optimal);$dst.LastWriteTime=$src.LastWriteTime
   $i=$src.Open();$o=$dst.Open();try{$i.CopyTo($o)}finally{$o.Dispose();$i.Dispose()}
   Write-Host "  carried over $n"
  }
 }
 foreach ($n in $vcFiles.Keys) {
  [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($out,$vcFiles[$n],"MeguLit/$n",[IO.Compression.CompressionLevel]::Optimal)
 }
 [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($out,(Join-Path $Root $noticeFeed),"MeguLit/$noticeEntry",[IO.Compression.CompressionLevel]::Optimal)
 [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($out,$shellFile,'MeguLit/build-shell.txt',[IO.Compression.CompressionLevel]::Optimal)
}finally{$out.Dispose();$old.Dispose();Remove-Item -LiteralPath $seedIndex -Force -ErrorAction SilentlyContinue}
$check=[IO.Compression.ZipFile]::OpenRead($zipPath)
try {
 foreach ($required in 'Install MeguLit.cmd','setup/setup-vc-runtime.ps1','setup/setup-runtime.ps1','setup/vc-runtime.json','setup/vc_redist.x64.exe','native/text-detect/ch_PP-OCRv4_det_infer.onnx','native/text-detect/japan_PP-OCRv4_rec_infer.onnx','native/text-erase/aot.onnx') {
  if (-not $check.GetEntry("MeguLit/$required")) { throw "Package has no $required (setup prerequisite)" }
 }
} catch { $check.Dispose(); throw }
try{if(-not $check.GetEntry('MeguLit/MeguLit.exe')){throw 'Package has no MeguLit.exe'};foreach($u in 'MeguLit/setup/uninstall.ps1','MeguLit/services/uninstall.cjs'){if(-not $check.GetEntry($u)){throw "Package has no $u (uninstaller)"}};if($check.Entries | Where-Object {$_.FullName -like 'MeguLit/data/*'}){throw 'Package contains data/'};$count=$check.Entries.Count}finally{$check.Dispose()}
Assert-ReleaseUnityTextPack $Root $zipPath
$hash=(Get-FileHash $zipPath -Algorithm SHA256).Hash.ToLower();$size=(Get-Item $zipPath).Length
Write-Host "$Asset  $count files  $size bytes  sha256 $hash"

# ---------- hot package ----------
# Only the changed files, for installs running exactly the previous package (name carries its version and digest).
# Offered when MeguLit.exe's own code is unchanged (build-shell.txt) and every changed file is under web/, services/,
# core/, setup/ or The Seed/ and is not HTML. Betas are prereleases the updater never reads, so they get none.
$HotPath=$null;$HotAsset=$null
if(-not $Beta){
 $prevDigestHot=(Get-FileHash $prevZip -Algorithm SHA256).Hash.ToLower()
 $za=[IO.Compression.ZipFile]::OpenRead($prevZip);$zb=[IO.Compression.ZipFile]::OpenRead($zipPath);$why='';$changed=@()
 function EntryHash($e){$st=$e.Open();try{([BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash($st))).Replace('-','').ToLower()}finally{$st.Dispose()}}
 try{
  $oldShell=$za.GetEntry('MeguLit/build-shell.txt')
  if(-not $oldShell){$why='previous package has no build-shell.txt'}
  else{$rd=New-Object IO.StreamReader($oldShell.Open());$prevShell=$rd.ReadToEnd().Trim();$rd.Dispose();if($prevShell -ne $Shell){$why='MeguLit.exe code, HTML or fonts changed'}}
  <# 2026-11-19: the top-level documents (README.md carries the new download name every release) are not program files;
     counting them meant no release ever got a small package. A hot install simply keeps the previous copies. #>
  if(-not $why){foreach($e in $zb.Entries){$n=$e.FullName;if($n.EndsWith('/') -or $n -eq 'MeguLit/MeguLit.exe' -or $n -eq 'MeguLit/build-shell.txt' -or $n -match '^MeguLit/[^/]+\.md$'){continue}
   $h=EntryHash $e;$o=$za.GetEntry($n);if($o -and $o.Length -eq $e.Length -and (EntryHash $o) -eq $h){continue}
   $rel=$n.Substring(8);if($rel -notmatch '^(web|services|core|setup|The Seed)/' -or $rel -match '\.html?$' -or $vcFiles.ContainsKey($rel)){$why="$rel changed";break}
   $changed+=[pscustomobject]@{path=$rel;sha256=$h;entry=$e}}}
  if(-not $why -and -not $changed.Count){$why='no file changed'}
  if(-not $why){
   $HotAsset="MeguLit-v$Label-hot-from-v$prevLabelShown-$($prevDigestHot.Substring(0,12)).zip";$HotPath=Join-Path $work $HotAsset
   $hz=[IO.Compression.ZipFile]::Open($HotPath,'Create')
   try{
    foreach($c in $changed){$dst=$hz.CreateEntry("MeguLit/$($c.path)",[IO.Compression.CompressionLevel]::Optimal);$i=$c.entry.Open();$o=$dst.Open();try{$i.CopyTo($o)}finally{$o.Dispose();$i.Dispose()}}
    $manifest=@{version=$Label;from=$prevLabelShown;files=@($changed | ForEach-Object {@{path=$_.path;sha256=$_.sha256}})} | ConvertTo-Json -Depth 4
    $dst=$hz.CreateEntry('MeguLit/hot.json');$o=$dst.Open();try{$bytes=(Utf8NoBom).GetBytes($manifest);$o.Write($bytes,0,$bytes.Length)}finally{$o.Dispose()}
   }finally{$hz.Dispose()}
  }
 }finally{$za.Dispose();$zb.Dispose()}
 if($HotPath){Write-Host "$HotAsset  $($changed.Count) files  $((Get-Item $HotPath).Length) bytes (hot update from v$prevLabelShown)"}else{Write-Host "  no hot package: $why"}
}

$setupPath = Join-Path $work $SetupAsset
Step "build installer $SetupAsset"
& (Join-Path $Root 'tools/package-setup-exe.ps1') -ZipPath $zipPath -OutputPath $setupPath
if ($PackageOnly) {
  $output = [IO.Directory]::CreateDirectory($ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($PackageOutput)).FullName
  $files = @(Get-ReleaseFile $zipPath)
  if ($HotPath) { $files += Get-ReleaseFile $HotPath }
  $manifest = @{
    version = $Label; tag = $Tag; sourceCommit = $headNow; hotfix = [bool]$Hotfix
    previousTag = $latest.tag_name; previousDigest = $want; files = $files
  }
  foreach ($path in @($zipPath, $setupPath, $HotPath) | Where-Object { $_ }) { Copy-Item -LiteralPath $path -Destination $output }
  [IO.File]::WriteAllText((Join-Path $output 'release-package.json'), ($manifest | ConvertTo-Json -Depth 4), (Utf8NoBom))
  Step "built update and installer packages in $output"
  return
}
if ($Unsigned) {
  Step "hash release packages and installer for $Tag"
  $files = @(Get-ReleaseFile $zipPath)
  if ($HotPath) { $files += Get-ReleaseFile $HotPath }
  $package = @{
    version = $Label; tag = $Tag; sourceCommit = $headNow; hotfix = [bool]$Hotfix
    previousTag = $latest.tag_name; previousDigest = $want; files = $files
  }
  $setup = Get-ReleaseFile $setupPath
  if ($publish) {
    # Make all three assets and their original digests available together before the first upload.
    $ready = [IO.Directory]::CreateDirectory((Join-Path $work 'upload')).FullName
    foreach ($file in @($setup) + $files) {
      [IO.File]::Move((Join-Path $work $file.name), (Join-Path $ready $file.name))
    }
    $saved = @{package=$package; setup=$setup} | ConvertTo-Json -Depth 5
    [IO.File]::WriteAllText((Join-Path $ready 'unsigned-release.json'), $saved, (Utf8NoBom))
    [IO.Directory]::Move($ready, $savedDirectory)
    Step "saved verified files for $Tag at $headNow"
    [IO.Directory]::Delete($work, $true)
    Publish-SavedUnsignedRelease $savedDirectory $headNow
    return
  }
  Publish-ReleaseFiles $work $package $setup $headNow -DryRun
}
G checkout -- web/about.js desktop/Cargo.toml desktop/tauri.conf.json desktop/Cargo.lock README.md
Remove-Item -LiteralPath $StateFile -Force -ErrorAction SilentlyContinue
Step "dry run finished, unsigned installer and ZIP at $work"
