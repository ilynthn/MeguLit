# SPDX-License-Identifier: GPL-3.0-or-later
# 2026-12-18 cover mode in place (native/TextErase.cs; owner approved the AOT model): the AOT-GAN inpainting model manga-image-translator
# trained (MIT), in the ONNX export ogkalu publishes on Hugging Face (MIT). It is not in the repository: the release fetches it here, from
# the same file at a pinned revision, and packages it only when its length and SHA-256 match. It ships as native/text-erase/aot.onnx next
# to the bridge, a folder the updater replaces (not data/ or models/, which it keeps).
$TextEraseModel = @{
  file = 'native/text-erase/aot.onnx'
  size = 23068213
  sha256 = 'ffd39ed8e2a275869d3b49180d030f0d8b8b9c2c20ed0e099ecd207201f0eada'
  urls = @(
    'https://huggingface.co/ogkalu/aot-inpainting/resolve/42ffc84ff1bd46dd95f1c5a41e83ee7e98f39189/aot.onnx',
    'https://hf-mirror.com/ogkalu/aot-inpainting/resolve/42ffc84ff1bd46dd95f1c5a41e83ee7e98f39189/aot.onnx'
  )
}

function New-TextEraseReleaseFiles([string]$Directory, [string]$OfflineModel = $env:MEGULIT_TEXT_ERASE_MODEL) {
  $out = Join-Path $Directory 'aot.onnx'
  $tried = @()
  foreach ($url in @($(if ($OfflineModel) { $OfflineModel }) + $TextEraseModel.urls)) {
    try {
      if ($url -match '^https://') { Invoke-WebRequest -Uri $url -UseBasicParsing -OutFile $out -TimeoutSec 300 } else { Copy-Item -LiteralPath $url -Destination $out -Force }
      $length = (Get-Item -LiteralPath $out).Length
      $hash = (Get-FileHash -LiteralPath $out -Algorithm SHA256).Hash.ToLowerInvariant()
      if ($length -eq $TextEraseModel.size -and $hash -eq $TextEraseModel.sha256) { return @{ $TextEraseModel.file = $out } }
      $tried += "$url ($length bytes, sha256 $hash)"
    } catch { $tried += "$url ($($_.Exception.Message))" }
  }
  throw ("Text erase model not fetched with the pinned SHA-256:`n  " + ($tried -join "`n  "))
}
