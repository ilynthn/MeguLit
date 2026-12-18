# SPDX-License-Identifier: GPL-3.0-or-later
# 2026-12-18 cover mode's text detection model (native/TextDetect.cs; owner approved shipping it): PP-OCRv4 mobile text detection
# (PaddleOCR, Apache-2.0) in the ONNX export RapidOCR publishes (Apache-2.0). It is not in the repository: the release fetches it here,
# from the same file at pinned revisions, and packages it only when its length and SHA-256 match. It ships as
# native/text-detect/ch_PP-OCRv4_det_infer.onnx next to the bridge, a folder the updater replaces (not data/ or models/, which it keeps).
$TextDetectModel = @{
  file = 'native/text-detect/ch_PP-OCRv4_det_infer.onnx'
  size = 4745517
  sha256 = 'd2a7720d45a54257208b1e13e36a8479894cb74155a5efe29462512d42f49da9'
  urls = @(
    'https://www.modelscope.cn/models/RapidAI/RapidOCR/resolve/v3.10.1/onnx/PP-OCRv4/det/ch_PP-OCRv4_det_mobile.onnx',
    'https://hf-mirror.com/SWHL/RapidOCR/resolve/1cfba2e90fc938db55889873735088de210cc173/PP-OCRv4/ch_PP-OCRv4_det_infer.onnx',
    'https://huggingface.co/SWHL/RapidOCR/resolve/1cfba2e90fc938db55889873735088de210cc173/PP-OCRv4/ch_PP-OCRv4_det_infer.onnx'
  )
}

function New-TextDetectReleaseFiles([string]$Directory, [string]$OfflineModel = $env:MEGULIT_TEXT_DETECT_MODEL) {
  $out = Join-Path $Directory 'ch_PP-OCRv4_det_infer.onnx'
  $tried = @()
  foreach ($url in @($(if ($OfflineModel) { $OfflineModel }) + $TextDetectModel.urls)) {
    try {
      if ($url -match '^https://') { Invoke-WebRequest -Uri $url -UseBasicParsing -OutFile $out -TimeoutSec 180 } else { Copy-Item -LiteralPath $url -Destination $out -Force }
      $length = (Get-Item -LiteralPath $out).Length
      $hash = (Get-FileHash -LiteralPath $out -Algorithm SHA256).Hash.ToLowerInvariant()
      if ($length -eq $TextDetectModel.size -and $hash -eq $TextDetectModel.sha256) { return @{ $TextDetectModel.file = $out } }
      $tried += "$url ($length bytes, sha256 $hash)"
    } catch { $tried += "$url ($($_.Exception.Message))" }
  }
  throw ("Text detection model not fetched with the pinned SHA-256:`n  " + ($tried -join "`n  "))
}
