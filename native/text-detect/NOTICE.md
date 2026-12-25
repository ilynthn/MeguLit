# Text detection model

`ch_PP-OCRv4_det_infer.onnx` in this folder is the PP-OCRv4 mobile text detection model of
[PaddleOCR](https://github.com/PaddlePaddle/PaddleOCR) (Copyright (c) 2016 PaddlePaddle Authors, Apache-2.0, see `LICENSE`),
in the ONNX export published by [RapidOCR](https://github.com/RapidAI/RapidOCR) (RapidAI, Apache-2.0):

- ModelScope `RapidAI/RapidOCR` tag `v3.10.1`, `onnx/PP-OCRv4/det/ch_PP-OCRv4_det_mobile.onnx`
- Hugging Face `SWHL/RapidOCR` revision `1cfba2e90fc938db55889873735088de210cc173`, `PP-OCRv4/ch_PP-OCRv4_det_infer.onnx`
- 4745517 bytes, SHA-256 `d2a7720d45a54257208b1e13e36a8479894cb74155a5efe29462512d42f49da9`

The file is unmodified. It is not in the repository; `tools/package-text-detect.ps1` fetches and checks it when a release is packaged.
MeguLit's cover mode runs it with Windows ML to find a game's dialogue box (`native/TextDetect.cs`).

`japan_PP-OCRv4_rec_infer.onnx` is the PP-OCRv4 mobile Japanese text recognition model of the same project (Apache-2.0), in the ONNX export
RapidOCR publishes:

- ModelScope `RapidAI/RapidOCR` tag `v3.10.1`, `onnx/PP-OCRv4/rec/japan_PP-OCRv4_rec_mobile.onnx`
- 9753335 bytes, SHA-256 `e1075a67dba758ecfc7ebc78a10ae61c95ac8fb66a9c86fab5541e33f085cb7a`

It is unmodified and fetched the same way. MeguLit reads options a game paints as pictures with it (`native/TextRead.cs`).
