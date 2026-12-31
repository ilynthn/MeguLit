param([switch]$Check,[switch]$TestsOnly,[switch]$TestsChanged,[switch]$Full)
$ErrorActionPreference = 'Stop'
$taskRoot = Split-Path -Parent $PSScriptRoot
# Toolchain discovery (local offline tools folder, or a standard Windows setup); see tools/build-env.ps1.
. (Join-Path $taskRoot 'tools/build-env.ps1')
if ($taskProblems.Count) { $taskProblems | ForEach-Object { Write-Error "MISSING: $_" -ErrorAction Continue }; throw 'Build environment incomplete; run tools/check-env.ps1 for details' }
function Invoke-TaskTests([switch]$Changed) {
 # Test resume (tools/test-resume.cjs): with the same code fingerprint only failed, new or edited test files run again;
 # a changed fingerprint runs the whole suite. MEGULIT_TEST_STATE names the state file (Release.ps1: one per tag).
 # -TestsChanged (tools/changed-tests.cjs): only the test files that name a file changed since the merge-base with
 # origin/main (MEGULIT_TEST_BASE: another base), or a source one require away from it; shared ground runs everything.
 $taskState = if ($env:MEGULIT_TEST_STATE) { $env:MEGULIT_TEST_STATE } else { Join-Path $env:TEMP 'megulit-build-tests.json' }
 $taskList = Join-Path $env:TEMP ('megulit-tests-run-' + $PID + '.txt')
 if ($Changed) {
  $taskBase = @(); if ($env:MEGULIT_TEST_BASE) { $taskBase = @('--base', $env:MEGULIT_TEST_BASE) }
  & $taskNode (Join-Path $taskRoot 'tools/changed-tests.cjs') @taskBase --out $taskList
  if ($LASTEXITCODE -ne 0) { throw 'Test selection failed (tools/changed-tests.cjs)' }
 } else {
  & $taskNode (Join-Path $taskRoot 'tools/test-resume.cjs') select $taskState $taskRoot $taskList
  if ($LASTEXITCODE -ne 0) { throw 'Test selection failed (tools/test-resume.cjs)' }
 }
 $taskRun = @(Get-Content -LiteralPath $taskList | Where-Object { $_ })
 if (-not $taskRun.Count) { Remove-Item -LiteralPath $taskList -Force -ErrorAction SilentlyContinue; Write-Output $(if ($Changed) { 'tests: no test file names the changed files; none run' } else { 'tests: every test file passed with this code already; none run' }); return }
 # Cap test parallelism: at full CPU concurrency the timing-sensitive tests (runtime-harvest, relay-race, topmost/altt window checks) flake under load, though each passes alone. 2 keeps the suite fast while not saturating the machine.
 # MEGULIT_TEST_CONCURRENCY (1-32) overrides the default 2 on a machine that keeps the timing-sensitive tests green at a higher value
 $taskConcurrency = 2; if ($env:MEGULIT_TEST_CONCURRENCY -match '^\d+$' -and [int]$env:MEGULIT_TEST_CONCURRENCY -ge 1 -and [int]$env:MEGULIT_TEST_CONCURRENCY -le 32) { $taskConcurrency = [int]$env:MEGULIT_TEST_CONCURRENCY }
 # Paths relative to the repository root: 544 absolute paths passed 32767 characters and Windows refused to start node ("filename or extension is too long").
 # TAP named explicitly: Node 23+ prints spec by default even when piped, and test-resume.cjs record and the "not ok" summary below read TAP only.
 # 2026-11-28 (1.4.26): 993 relative paths passed 32767 characters too (a glob is not expanded through run-isolated); the files go in batches of at most 20000 characters, outputs joined, the worst exit kept
 $taskBatches = @(); $taskCur = @(); $taskLen = 0
 foreach ($f in @($taskRun | ForEach-Object { $_.Replace('/','\') })) { if ($taskLen + $f.Length + 3 -gt 20000 -and $taskCur.Count) { $taskBatches += ,$taskCur; $taskCur = @(); $taskLen = 0 }; $taskCur += $f; $taskLen += $f.Length + 3 }
 if ($taskCur.Count) { $taskBatches += ,$taskCur }
 Push-Location -LiteralPath $taskRoot
 try { $taskTestOutput = @(); $taskWorst = 0; foreach ($b in $taskBatches) { $taskTestOutput += & $taskNode (Join-Path $taskRoot 'tools/run-isolated.cjs') $taskNode --test --test-reporter=tap --test-force-exit "--test-concurrency=$taskConcurrency" @b 2>&1; if ($LASTEXITCODE -ne 0) { $taskWorst = $LASTEXITCODE } }; $global:LASTEXITCODE = $taskWorst } finally { Pop-Location}
 $taskTestExit = $LASTEXITCODE
 $taskTestOutput | Set-Content -LiteralPath (Join-Path $taskRoot 'validation/automated-results.txt') -Encoding utf8
 & $taskNode (Join-Path $taskRoot 'tools/test-resume.cjs') record $taskState $taskRoot $taskList (Join-Path $taskRoot 'validation/automated-results.txt') $taskTestExit
 Remove-Item -LiteralPath $taskList -Force -ErrorAction SilentlyContinue
 $taskTestText = $taskTestOutput -join "`n"
 @{ recordedAt=[DateTime]::UtcNow.ToString('o'); exitCode=$taskTestExit; tests=[int]([regex]::Match($taskTestText,'(?m)tests\s+(\d+)').Groups[1].Value); passed=[int]([regex]::Match($taskTestText,'(?m)pass\s+(\d+)').Groups[1].Value); failed=[int]([regex]::Match($taskTestText,'(?m)fail\s+(\d+)').Groups[1].Value) } | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $taskRoot 'validation/automated-results.json') -Encoding utf8
 Write-Output ($taskTestOutput | Select-Object -Last 9)
 # exit 3 = tests failed after a good build: Release.ps1 then retries only the failed test files, without building again
 if ($taskTestExit -ne 0) { $taskTestOutput | Select-String -Pattern '^not ok' -Context 0,24 | ForEach-Object { Write-Output $_.Line; $_.Context.PostContext | Where-Object { $_ -match '^\s' } | ForEach-Object { Write-Output $_ } }; Write-Output 'Independent data checks failed; see validation/automated-results.txt'; exit 3 }
 if (-not ([regex]::Match($taskTestText,'(?m)tests\s+(\d+)').Success) -or [int]([regex]::Match($taskTestText,'(?m)tests\s+(\d+)').Groups[1].Value) -eq 0) { throw 'Test runner reported zero tests' }
}
if ($TestsOnly) { Invoke-TaskTests; exit 0 }
if ($TestsChanged) { Invoke-TaskTests -Changed; exit 0 }
# #2496: a native component (native/, engine/) is built again only when tools/native-cache.cjs finds a reason: first run, the
# toolchain, its parameters or its sources changed, or an output is missing, altered, stale or lacks its marker. Otherwise the
# outputs of the last build stay. -Full builds everything. A step's parameters are its commands below as written.
$taskNativeCache = Join-Path $taskRoot 'tools/native-cache.cjs'
$taskVsDev = Resolve-First (@($env:MEGULIT_VS, (Join-Path $taskTools 'vs2022\Common7\Tools\VsDevCmd.bat')) + @(if (Test-Path -LiteralPath $vswhere) { & $vswhere -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath | ForEach-Object { Join-Path $_ 'Common7\Tools\VsDevCmd.bat' } }))
if (-not $taskVsDev) { throw 'VsDevCmd.bat not found: the MSVC C++ toolset is needed for the native DLLs (set MEGULIT_VS)' }
$env:MEGULIT_VS = $taskVsDev; Remove-Item Env:MEGULIT_FONT_OUT -ErrorAction SilentlyContinue
# What the outputs also depend on: the compilers the build scripts really get (cl, link, headers and libraries after VsDevCmd or
# the local x86 setup script), csc, Rust, Windows itself (.winmd and .NET Framework references), the variables that steer them,
# and these scripts. When it cannot be told, the answer is new each time, so everything is built.
function Get-TaskFolderState([string]$Folder) {
 if (-not $Folder -or -not (Test-Path -LiteralPath $Folder)) { return "$Folder none" }
 "$Folder " + ((Get-ChildItem -LiteralPath $Folder -File | Sort-Object Name | ForEach-Object { "$($_.Name)|$($_.Length)|$($_.LastWriteTimeUtc.Ticks)" }) -join ';')
}
function Get-TaskNativeTools {
 try {
  $taskX86 = if ($env:MEGULIT_VS_X86) { $env:MEGULIT_VS_X86 } else { 'E:\Apps\work\euphoria-test-build\toolchain\msvc\setup_x86.bat' }
  $taskSetups = @("`"$taskVsDev`" -arch=x86 -host_arch=x64 -no_logo", "`"$taskVsDev`" -arch=x64 -host_arch=x64 -no_logo")
  $taskState = @()
  if (Test-Path -LiteralPath $taskX86) { $taskSetups += "`"$taskX86`""; $taskState += "x86=" + (Get-FileHash -LiteralPath $taskX86).Hash }
  foreach ($taskSetup in $taskSetups) {
   $taskSeen = @(& cmd /d /c "call $taskSetup >nul 2>&1 & where cl 2>nul & where link 2>nul & set INCLUDE & set LIB")
   if (-not ($taskSeen -match '\\cl\.exe$')) { throw "no cl.exe after $taskSetup" }
   $taskState += $taskSetup; $taskState += $taskSeen
   foreach ($taskLine in $taskSeen) {
    if ($taskLine -match '\\(cl|link)\.exe$') { $taskState += Get-TaskFolderState (Split-Path -Parent $taskLine) }
    elseif ($taskLine -match '^(INCLUDE|LIB)=(.*)$') { foreach ($taskDir in ($Matches[2] -split ';' | Where-Object { $_ })) { $taskState += Get-TaskFolderState $taskDir } }
   }
  }
  $taskWindows = Get-ItemProperty -LiteralPath 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion'
  $taskState += "windows=$($taskWindows.CurrentBuildNumber).$($taskWindows.UBR)", "msvc=$($taskMsvc.FullName)", "sdk=$($taskSdk.FullName)", "rc=$env:RC"
  $taskState += "csc=" + (Get-TaskFolderState (Split-Path -Parent $taskCsc))
  $taskState += "rustc=" + ((& $env:RUSTC -vV) -join ' '), "cargo=" + (& $taskCargo -V), "node=" + (& $taskNode --version), "python=$((Get-Command python.exe -ErrorAction SilentlyContinue).Source)"
  $taskState += Get-ChildItem Env: | Where-Object { $_.Name -match '^(_?CL_?|_?LINK_?|RUSTFLAGS|CARGO_\w+|MEGULIT_(VS|VS_X86|HOOK_TREE|ROSLYN_CSC|BUILD_TOOLS|RC|NATIVE_INPUT_TESTS|\w+_OUT))$' } | Sort-Object Name | ForEach-Object { "$($_.Name)=$($_.Value)" }
  foreach ($taskScript in 'tools/Build.ps1','tools/build-env.ps1','tools/native-cache.cjs') { $taskState += "$taskScript=" + (Get-FileHash -LiteralPath (Join-Path $taskRoot $taskScript)).Hash }
  $taskHasher = [Security.Cryptography.SHA256]::Create()
  return ([BitConverter]::ToString($taskHasher.ComputeHash([Text.Encoding]::UTF8.GetBytes($taskState -join "`n"))) -replace '-','').ToLowerInvariant()
 } catch { Write-Warning "native toolchain not identified, everything is built: $($_.Exception.Message)"; return [Guid]::NewGuid().ToString() }
}
$env:MEGULIT_NATIVE_TOOLS = Get-TaskNativeTools
function Invoke-NativeStep([string]$Name,[scriptblock]$Build,[string[]]$Sources=@(),[string[]]$Outputs=@(),[switch]$Entry) {
 $taskCacheArgs = @(); if ($Entry) { $taskCacheArgs = @('--entry',$Name) }
 $env:MEGULIT_NATIVE_STEP = if ($Entry) { '' } else { @{ name=$Name; sources=$Sources; outputs=$Outputs; params=$Build.ToString() } | ConvertTo-Json -Compress }
 $taskAsk = $taskCacheArgs; if ($Full) { $taskAsk += '--full' }
 & $taskNode $taskNativeCache check @taskAsk; if ($LASTEXITCODE -eq 0) { return }
 $script:taskSelfTestSkipped = $false
 & $Build
 # a self-test this machine could not run has not passed: no record, so it is asked again next time
 if ($script:taskSelfTestSkipped) { return }
 & $taskNode $taskNativeCache record @taskCacheArgs; if ($LASTEXITCODE -ne 0) { Write-Warning "native $($Name): build not recorded, it is built again next time" }
}
& (Join-Path $taskRoot 'tools/build-tray-icon.ps1')
& $taskNode (Join-Path $taskRoot 'tools/prepare-reader.cjs')
if ($LASTEXITCODE -ne 0) { throw 'Original overlay source preparation failed' }
& $taskNode (Join-Path $taskRoot 'tools/restore-native-host.cjs')
if ($LASTEXITCODE -ne 0) { throw 'Native overlay host preparation failed' }
Invoke-NativeStep 'reader-bridge' -Sources @('tools/build-reader-bridge.ps1','native/*.cs') -Outputs @('native/GalWindowBridge.exe') {
& (Join-Path $taskRoot 'tools/build-reader-bridge.ps1')
}
Invoke-NativeStep 'hookbridge' -Sources @('native/Build-HookBridge.ps1','native/*.cs') -Outputs @('native/HookBridge.exe','native/D3D9Probe.exe') {
$taskHookPending = Join-Path $taskRoot 'native/HookBridge.updated.exe'
$taskHookFinal = Join-Path $taskRoot 'native/HookBridge.exe'
& (Join-Path $taskRoot 'native/Build-HookBridge.ps1') -OutputPath $taskHookPending
try { Copy-Item -LiteralPath $taskHookPending -Destination $taskHookFinal -Force; Remove-Item -LiteralPath $taskHookPending -Force }
catch [System.IO.IOException] { Write-Output 'Hook bridge update staged for the next attach' }
}
# E667: the native DLLs/exes in native/native-builds.json are not tracked (*.dll, *.exe ignored) and Release.ps1 packages
# whatever sits in native/; beta37/38 shipped MeguLitFont and MeguLitHook32 builds older than their merged sources. Every
# entry is rebuilt here with its own script and its self-tests fail the build; tools/native-stale.cjs (validation and
# Release.ps1) then refuses any binary older than its sources or missing its marker. An entry whose external tree
# ("requires", e.g. the LunaHook source) is not on this machine is left as it is: the staleness check decides.
# stderr is merged inside the child: VsDevCmd's harmless "vswhere.exe is not recognized" must not stop the build under ErrorAction Stop.
function Invoke-TaskPowerShell([string]$Script,[switch]$Isolated) {
 $previous = $env:MEGULIT_BUILD_STEP_PATH
 try {
  $env:MEGULIT_BUILD_STEP_PATH = $Script
  $powerShell = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
  $arguments = @('-NonInteractive','-NoProfile','-ExecutionPolicy','Bypass','-Command','& $env:MEGULIT_BUILD_STEP_PATH 2>&1; exit $LASTEXITCODE')
  if ($Isolated) { & $taskNode (Join-Path $taskRoot 'tools/run-isolated.cjs') $powerShell @arguments | Out-Host }
  else { & $powerShell @arguments | Out-Host }
  return $LASTEXITCODE
 } finally { $env:MEGULIT_BUILD_STEP_PATH = $previous }
}
function Invoke-TaskCmd([string]$Script) {
 if ($Script -like '*.ps1') { return (Invoke-TaskPowerShell $Script) }
 & cmd /c ('""' + $Script + '" 2>&1"') | Out-Host; return $LASTEXITCODE }
function Invoke-TaskSelfTest([string]$Script) {
 return (Invoke-TaskPowerShell $Script -Isolated)
}
foreach ($taskNb in (Get-Content -LiteralPath (Join-Path $taskRoot 'native/native-builds.json') -Raw | ConvertFrom-Json)) {
 $taskRequiredSource = $taskNb.requires
 if ($taskNb.name -eq 'megulithook' -and $env:MEGULIT_HOOK_TREE) { $taskRequiredSource = Join-Path $env:MEGULIT_HOOK_TREE 'src' }
 if ($taskRequiredSource -and -not (Test-Path -LiteralPath $taskRequiredSource)) { Write-Warning "native $($taskNb.name): $taskRequiredSource not on this machine, not rebuilt"; continue }
 Invoke-NativeStep $taskNb.name -Entry {
 if ((Invoke-TaskCmd (Join-Path $taskRoot $taskNb.build)) -ne 0) { throw "Native build failed: $($taskNb.name) ($($taskNb.build))" }
 foreach ($taskSt in @($taskNb.selftests)) { if (-not $taskSt) { continue }
  if ($taskNb.selftestNeeds -eq 'python' -and -not (Get-Command python.exe -ErrorAction SilentlyContinue)) { Write-Warning "native $($taskNb.name): no python on PATH, $taskSt skipped"; $script:taskSelfTestSkipped = $true; continue }
  if ((Invoke-TaskSelfTest (Join-Path $taskRoot $taskSt)) -ne 0) { throw "Native self-test failed: $($taskNb.name) ($taskSt)" } }
 }
}
$taskStaleArgs = @(); if ($env:GITHUB_ACTIONS -eq 'true') { $taskStaleArgs = @('--ci') }  # CI has no LunaHook tree: entries with "ci": false may be missing
& $taskNode (Join-Path $taskRoot 'tools/native-stale.cjs') @taskStaleArgs; if ($LASTEXITCODE -ne 0) { throw 'A shipped native binary is older than its sources (tools/native-stale.cjs)' }
Invoke-NativeStep 'gamestyleprobe' -Sources @('native/Build-GameStyleProbe.ps1','native/*.cs') -Outputs @('native/GameStyleProbe.exe') {
& (Join-Path $taskRoot 'native/Build-GameStyleProbe.ps1')
}
Invoke-NativeStep 'startupisland' -Sources @('native/Build-StartupIsland.ps1','native/*.cs','native/splash-logo-cape.png','native/splash-logo-rest.png') -Outputs @('native/StartupIsland.exe') {
& (Join-Path $taskRoot 'native/Build-StartupIsland.ps1') -OutputPath (Join-Path $taskRoot 'native/StartupIsland.exe')
}
Invoke-NativeStep 'csharp-helpers' -Sources @('native/*.cs') -Outputs @('native/GameProcess.exe','native/HookInjector32.exe','native/HookInjector64.exe','native/ColdCapture32.exe','native/ColdCapture64.exe','native/KeyVault.exe','native/RuntimeHarvest.exe','native/ColdDesk.exe','native/JobRun.exe') {
& $taskCsc /nologo /deterministic+ /target:exe /optimize+ ("/out:" + (Join-Path $taskRoot 'native\GameProcess.exe')) (Join-Path $taskRoot 'native\GameProcess.cs')
if ($LASTEXITCODE -ne 0) { throw 'Native game process helper build failed' }
# The hook injectors (one per game bitness) and the API key vault were only shipped as prebuilt binaries; build them here.
foreach ($taskHelper in @(@('HookInjector32.exe','/platform:x86','HookInjector.cs','HookTarget.cs'),@('HookInjector64.exe','/platform:x64','HookInjector.cs','HookTarget.cs'),@('ColdCapture32.exe','/platform:x86','ColdCapture.cs'),@('ColdCapture64.exe','/platform:x64','ColdCapture.cs'),@('KeyVault.exe','/reference:System.Security.dll','KeyVault.cs'),@('RuntimeHarvest.exe','/platform:x64','RuntimeHarvest.cs'),@('JobRun.exe','/platform:x64','JobRun.cs'))) {
 & $taskCsc /nologo /deterministic+ /target:exe /optimize+ $taskHelper[1] ('/out:' + (Join-Path $taskRoot ('native\' + $taskHelper[0]))) @($taskHelper[2..($taskHelper.Count-1)] | ForEach-Object { Join-Path $taskRoot ('native\' + $_) })
 if ($LASTEXITCODE -ne 0) { throw "Native helper build failed: $($taskHelper[0])" }
}
# 2026-11-21 idle-time cold test: the game on a hidden desktop, muted, PostMessage input, client-area pictures (docs/cold-test.md)
& $taskCsc /nologo /deterministic+ /target:exe /optimize+ /platform:x64 /reference:System.Drawing.dll ('/out:' + (Join-Path $taskRoot 'native\ColdDesk.exe')) (Join-Path $taskRoot 'native\ColdDesk.cs')
if ($LASTEXITCODE -ne 0) { throw 'Native helper build failed: ColdDesk.exe' }
}
& $taskNode --check (Join-Path $taskRoot 'services\bridge.cjs')
if ($LASTEXITCODE -ne 0) { throw 'Service syntax check failed' }
foreach ($taskScript in @('web/app.js','web/primary-buttons.js','web/library-grid-fit.js','web/tray-menu.js','web/launch-feedback.js','web/reader/game-ui.js','web/reader/storage-names.js','web/home-motion.js','web/library-refresh.js','web/series-library.js','web/series-i18n.js','web/game-reception.js','web/settings-autosave.js','web/path-picker.js','web/game-language.js','web/cn-version-guide.js','web/game-detail.js','web/adaptation-overview.js','web/diagnostics-ui.js','web/settings.js','web/settings-layout.js','web/settings-search.js','web/settings-help.js','web/select-control.js','web/translation-settings.js','web/speech-settings.js','web/voice-style.js','web/background-crop.js','web/backup-ui.js','web/settings-reset.js','web/anki-review.js','web/anki-fit.js','web/anki-card.js','web/reader/host-transport.js','web/reader/bootstrap.js','web/reader/learning-notice.js','web/reader/host-startup.js','web/reader/host-regions.js','web/reader/module-list.js','web/reader/word-status.js','web/reader/underline-style.js')) {
 & $taskNode --check (Join-Path $taskRoot $taskScript)
 if ($LASTEXITCODE -ne 0) { throw "UI syntax check failed: $taskScript" }
}
foreach ($taskScript in @(Get-ChildItem -LiteralPath (Join-Path $taskRoot 'web/reader/modules') -Filter '*.js' -File | ForEach-Object {$_.FullName}) + @('services/reader.cjs','services/legacy-reader-sql.cjs','services/runtime.cjs','services/game-detail.cjs','services/diagnostics.cjs','services/diagnostics-upload.cjs','services/adaptation-overview.cjs','services/anki-review.cjs','services/anki-media.cjs','services/settings-schema.cjs','services/store.cjs','services/assets.cjs','services/locale-launch.cjs','services/patch-swap.cjs','services/game-readiness.cjs','core/game-ui.cjs','core/translate.cjs','services/library-scan.cjs','services/series.cjs','services/series-migration.cjs','services/game-enrichment.cjs','services/launch-path.cjs','core/series-recognition.cjs','services/anki-model.cjs','core/python-installer.cjs','core/lookup-models.cjs','services/brand-migration.cjs','tools/prepare-reader.cjs')) {
 & $taskNode --check $(if ([IO.Path]::IsPathRooted($taskScript)) { $taskScript } else { Join-Path $taskRoot $taskScript })
 if ($LASTEXITCODE -ne 0) { throw "Syntax check failed: $taskScript" }
}
# Link the final host with Rust's bundled LLVM linker, without Visual Studio linker helper processes.
if (-not (Test-Path -LiteralPath $taskLld)) { throw 'Bundled Rust LLVM linker not found' }
if (-not $taskMsvc -or -not $taskSdk) { throw 'Local Windows import libraries not found' }
$taskLibBefore = $env:LIB
$env:LIB = (Join-Path $taskMsvc.FullName 'lib\x64')+';'+(Join-Path $taskSdk.FullName 'ucrt\x64')+';'+(Join-Path $taskSdk.FullName 'um\x64')
Invoke-NativeStep 'engine' -Sources @('engine') -Outputs @('native/megulit-engine.exe') {
& $taskCargo build $taskCargoNet --locked --release --manifest-path (Join-Path $taskRoot 'engine\Cargo.toml')
if ($LASTEXITCODE -ne 0) { throw 'Script reader build failed' }
Copy-Item -LiteralPath (Join-Path $taskRoot 'engine\target\release\megulit-engine.exe') -Destination (Join-Path $taskRoot 'native\megulit-engine.exe') -Force
}
& $taskCargo rustc $taskCargoNet --locked --release --features custom-protocol --manifest-path (Join-Path $taskRoot 'desktop\Cargo.toml') -- -C "linker=$taskLld" -C linker-flavor=lld-link -L ("native="+(Join-Path $taskMsvc.FullName 'lib\x64')) -L ("native="+(Join-Path $taskSdk.FullName 'ucrt\x64')) -L ("native="+(Join-Path $taskSdk.FullName 'um\x64'))
if ($LASTEXITCODE -ne 0) { throw 'Independent desktop build failed' }
$env:LIB = $taskLibBefore
$taskBuilt = Join-Path $taskRoot 'desktop\target\release\megulit.exe'
$taskOutput = Join-Path $taskRoot 'MeguLit.exe'
try { Copy-Item -LiteralPath $taskBuilt -Destination $taskOutput -Force }
catch [System.IO.IOException] {
 $taskOutput = Join-Path $taskRoot 'MeguLit.next.exe'
 Copy-Item -LiteralPath $taskBuilt -Destination $taskOutput -Force
 Write-Output 'The running app was left open; the new build is staged as MeguLit.next.exe'
}
$taskWebViewLoader = Get-ChildItem -LiteralPath (Join-Path $taskRoot 'desktop\target\release\build') -Filter WebView2Loader.dll -File -Recurse | Where-Object { $_.Directory.Name -eq 'x64' } | Select-Object -First 1
if (-not $taskWebViewLoader) { throw 'x64 WebView2 loader not found in dependency build outputs' }
$taskLoader = Join-Path $taskRoot 'WebView2Loader.dll'
if (-not (Test-Path -LiteralPath $taskLoader) -or (Get-FileHash -LiteralPath $taskLoader).Hash -ne (Get-FileHash -LiteralPath $taskWebViewLoader.FullName).Hash) { Copy-Item -LiteralPath $taskWebViewLoader.FullName -Destination $taskLoader -Force }
$taskHash = (Get-FileHash -LiteralPath $taskOutput -Algorithm SHA256).Hash.ToLowerInvariant()
@{ schema=1; name='MeguLit'; identity='app.megulit'; artifact=[IO.Path]::GetFileName($taskOutput); builtAt=[DateTime]::UtcNow.ToString('o'); sha256=$taskHash; upstreamRuntime=$false } | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $taskRoot 'build-manifest.json') -Encoding utf8
Write-Output "Built $taskOutput ($taskHash)"
# Tests may exit 3 and resume with -TestsOnly. Stage the freshly linked host before running them.
if ($Check) { Invoke-TaskTests }
