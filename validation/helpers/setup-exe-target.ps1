# SPDX-License-Identifier: GPL-3.0-or-later
param([Parameter(Mandatory=$true)][string]$Work)
$ErrorActionPreference = 'Stop'
$path = Join-Path $PSScriptRoot '../../setup/setup-runtime.ps1'
$ast = [Management.Automation.Language.Parser]::ParseFile($path, [ref]$null, [ref]$null)
foreach ($name in 'Default-Target', 'Resolve-InstallTarget') {
  $fn = $ast.FindAll({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq $name }, $true)[0]
  . ([scriptblock]::Create($fn.Extent.Text))
}
$FromSetupLauncher = $true
$env:LOCALAPPDATA = Join-Path $Work 'local'
$tempRoot = (Join-Path $Work 'temp') + '\'
$sourceRoot = Join-Path $tempRoot 'extract\MeguLit'
$stageName = '.megulit-download'
$pendingName = '.megulit-installing'
$default = Default-Target
if ($default -ne (Join-Path $Work 'local\Programs\MeguLit')) { throw 'Wrong per-user default' }

$target = Join-Path $Work 'custom\existing [test]'
[void][IO.Directory]::CreateDirectory($target)
$old = Join-Path $target 'MeguLit.exe'
[IO.File]::WriteAllText($old, 'previous version')
$selected = $null
try { $selected = Resolve-InstallTarget $target } catch {}
if ($selected -or [IO.File]::ReadAllText($old) -ne 'previous version') { throw 'Existing app can be overwritten' }

$selected = $null
try { $selected = Resolve-InstallTarget $sourceRoot } catch {}
if ($selected) { throw 'Setup may install into disposable scratch space' }

$pending = Join-Path $Work 'custom\unfinished'
[void][IO.Directory]::CreateDirectory($pending)
[IO.File]::WriteAllText((Join-Path $pending $pendingName), 'MeguLit setup')
[IO.File]::WriteAllText((Join-Path $pending 'build-shell.txt'), 'copied')
if ((Resolve-InstallTarget $pending) -ne $pending) { throw 'A partial install cannot resume in its chosen folder' }
'verified'
