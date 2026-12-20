# Text erase model

`aot.onnx` in this folder is the AOT-GAN inpainting model trained by zyddnys for
[manga-image-translator](https://github.com/zyddnys/manga-image-translator), in the jit-traced ONNX export published by ogkalu
on Hugging Face, whose model card gives the MIT licence (see `LICENSE`):

- Hugging Face `ogkalu/aot-inpainting` revision `42ffc84ff1bd46dd95f1c5a41e83ee7e98f39189`, `aot.onnx`
- 23068213 bytes, SHA-256 `ffd39ed8e2a275869d3b49180d030f0d8b8b9c2c20ed0e099ecd207201f0eada`

The file is unmodified. It is not in the repository; `tools/package-text-erase.ps1` fetches and checks it when a release is packaged.
MeguLit's cover mode runs it with Windows ML, on a GPU only, to fill in a textured dialogue box where the game's own text was taken
off (`native/TextErase.cs`).
