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

# 2026-12-25 the reader of one line (native/TextRead.cs): options a game paints as pictures get their words from it, also on a Windows without
# Japanese OCR. PP-OCRv4 mobile Japanese recognition from the same two projects, fetched and checked the same way.
$TextReadModel = @{
  file = 'native/text-detect/japan_PP-OCRv4_rec_infer.onnx'
  size = 9753335
  sha256 = 'e1075a67dba758ecfc7ebc78a10ae61c95ac8fb66a9c86fab5541e33f085cb7a'
  urls = @(
    'https://www.modelscope.cn/models/RapidAI/RapidOCR/resolve/v3.10.1/onnx/PP-OCRv4/rec/japan_PP-OCRv4_rec_mobile.onnx',
    'https://github.com/ilynthn/MeguLit/releases/download/runtime-text-read-v1.0.0/japan_PP-OCRv4_rec_infer.onnx'
  )
}

function New-TextDetectReleaseFiles([string]$Directory, [string]$OfflineModel = $env:MEGULIT_TEXT_DETECT_MODEL, [string]$OfflineReader = $env:MEGULIT_TEXT_READ_MODEL) {
  $files = @{}
  foreach ($one in @(@($TextDetectModel, $OfflineModel), @($TextReadModel, $OfflineReader))) {
    $model = $one[0]; $out = Join-Path $Directory (Split-Path $model.file -Leaf); $tried = @()
    foreach ($url in @(@($one[1]) + $model.urls | Where-Object { $_ })) {
      try {
        if ($url -match '^https://') { Invoke-WebRequest -Uri $url -UseBasicParsing -OutFile $out -TimeoutSec 180 } else { Copy-Item -LiteralPath $url -Destination $out -Force }
        $length = (Get-Item -LiteralPath $out).Length
        $hash = (Get-FileHash -LiteralPath $out -Algorithm SHA256).Hash.ToLowerInvariant()
        if ($length -eq $model.size -and $hash -eq $model.sha256) { $files[$model.file] = $out; break }
        $tried += "$url ($length bytes, sha256 $hash)"
      } catch { $tried += "$url ($($_.Exception.Message))" }
    }
    if (-not $files[$model.file]) { throw ("Model $($model.file) not fetched with the pinned SHA-256:`n  " + ($tried -join "`n  ")) }
  }
  return $files
}
