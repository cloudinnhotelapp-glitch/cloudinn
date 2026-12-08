# Tutorial narration (owner request 2026-12-05): turns narration lines into WAV files with the voices installed in Windows
# (offline; nothing is sent anywhere). Input: a UTF-8 JSON file of [{ "text": "...", "voice": "Heera", "out": "C:\\...\\x.wav" }].
param([Parameter(Mandatory = $true)][string]$Jobs)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Media.SpeechSynthesis.SpeechSynthesizer, Windows.Media.SpeechSynthesis, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.DataReader, Windows.Storage.Streams, ContentType = WindowsRuntime]
$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
} | Select-Object -First 1

# Waits for a WinRT operation and returns its result.
function Wait-Operation($operation, [type]$resultType) {
  $task = $asTask.MakeGenericMethod($resultType).Invoke($null, @($operation))
  $task.Wait()
  $task.Result
}

$synth = New-Object Windows.Media.SpeechSynthesis.SpeechSynthesizer
$voices = [Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices
$list = Get-Content -Raw -Encoding UTF8 $Jobs | ConvertFrom-Json
foreach ($job in $list) {
  $voice = $voices | Where-Object { $_.DisplayName -like "*$($job.voice)*" } | Select-Object -First 1
  if ($null -eq $voice) { throw "Voice not installed: $($job.voice)" }
  $synth.Voice = $voice
  # A slightly slower pace than the default, for staff who are new to the software.
  $synth.Options.SpeakingRate = 0.95
  $stream = Wait-Operation ($synth.SynthesizeTextToStreamAsync($job.text)) ([Windows.Media.SpeechSynthesis.SpeechSynthesisStream])
  $reader = New-Object Windows.Storage.Streams.DataReader($stream.GetInputStreamAt(0))
  $size = [uint32]$stream.Size
  $null = Wait-Operation ($reader.LoadAsync($size)) ([uint32])
  $bytes = New-Object byte[] $size
  $reader.ReadBytes($bytes)
  [IO.File]::WriteAllBytes($job.out, $bytes)
}
"done $($list.Count)"
