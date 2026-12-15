# SPDX-License-Identifier: GPL-3.0-or-later
# Only installed Windows voices. Dialogue comes through stdin, never the command line.
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [System.Text.Encoding]::UTF8
$request = [Console]::In.ReadToEnd() | ConvertFrom-Json
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$voices = [Windows.Media.SpeechSynthesis.SpeechSynthesizer, Windows.Media.SpeechSynthesis, ContentType=WindowsRuntime]::AllVoices
$voice = $null
foreach ($tag in $request.languages) {
    $voice = $voices | Where-Object { $_.Language -eq $tag } | Select-Object -First 1
    if ($voice) { break }
}
if (!$voice) { exit 3 }
$engine = [Windows.Media.SpeechSynthesis.SpeechSynthesizer]::new()
try {
    $engine.Voice = $voice
    $engine.Options.SpeakingRate = $request.speed
    $op = $engine.SynthesizeTextToStreamAsync([string]$request.text)
    $method = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
        $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation' + [char]96 + '1'
    } | Select-Object -First 1
    $streamType = [Windows.Media.SpeechSynthesis.SpeechSynthesisStream, Windows.Media.SpeechSynthesis, ContentType=WindowsRuntime]
    $task = $method.MakeGenericMethod($streamType).Invoke($null, @($op))
    if (!$task.Wait(12000)) { exit 4 }
    $stream = $task.Result
    $reader = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($stream)
    try { $reader.CopyTo([Console]::OpenStandardOutput()) }
    finally { $reader.Dispose(); $stream.Dispose() }
} finally { $engine.Dispose() }
