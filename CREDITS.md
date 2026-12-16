# Credits

OpenSprite is built by [Selim.py](https://x.com/SelimPy). The original application code is released under the [MIT License](LICENSE).

## Artwork and examples

The four starter characters and six illustrated stages were created for OpenSprite with OpenAI image generation. The editor uses [Kai](public/kai.png) and the [Nova, Bolt and Fern atlas](public/cast.png). Stage art is used only for previews.

The [walk reference](examples/Kai-walk.webm) is a 12 FPS render of Kai's built-in walk cycle. The matching [guide](examples/Walk.guide.json) contains hand-timed corrections. The [demo](docs/OpenSprite-Presets.mp4) shows this example in the editor with cursor animation, camera framing and shortened processing time. The source material for this walkthrough is included in the repository.

## Libraries and models

The [setup script](scripts/assets.mjs) copies the WebAssembly files from installed packages and verifies model downloads. The source tree does not redistribute the third-party model weights. Review the upstream terms for your intended distribution, including when sharing a built site.

| Component | Use | Source |
| --- | --- | --- |
| MediaPipe Tasks Vision | Pose detection and tracking | [MediaPipe](https://github.com/google-ai-edge/mediapipe) |
| Pose Landmarker, float16, version 1 | Fast and detailed tracking | Google [Lite](https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task) and [Full](https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task) |
| U²-NetP | Foreground segmentation | [Qin et al.](https://github.com/xuebinqin/U-2-Net) and the [rembg ONNX conversion](https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx) |
| ONNX Runtime Web | Runs the foreground model | [Microsoft](https://github.com/microsoft/onnxruntime/tree/v1.20.1/js/web) |
| Inter | Interface typeface | [Inter](https://github.com/rsms/inter) via [Fontsource](https://fontsource.org/fonts/inter) |
| Lucide | Interface icons | [Lucide](https://lucide.dev/) |
| fflate | ZIP export | [fflate](https://github.com/101arrowz/fflate) |

See [third-party notices](THIRD-PARTY-NOTICES.txt) for library and font licenses.
