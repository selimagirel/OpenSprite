# Credits

OpenSprite is built by [Selim.py](https://x.com/SelimPy). The original application code is released under the [MIT License](LICENSE).

## Artwork and examples

Sky, Ruby and Onyx use the [supplied transparent character artwork](public/heroes.png). The [Idle and Walk atlas](public/cycles.png) contains frames from the supplied GIF. The editor reads the original pixel grid and applies individual joint placements and region maps in [heroes.ts](src/heroes.ts). The six illustrated preview stages were created with OpenAI image generation. The older tutorial and walk reference show an earlier cast.

Cat and Fox are drawn and animated in [animal.ts](src/animal.ts). Their pixel artwork is generated locally from the rig. The motion comparison in the README combines three exported clips on a preview stage.

The [walk reference](examples/Kai-walk.webm) is a 12 FPS render of Kai’s earlier walk cycle. The matching [guide](examples/Walk.guide.json) contains hand-timed corrections. The [demo](docs/OpenSprite-Presets.mp4) shows this example in the editor with cursor animation, camera framing and shortened processing time. The sample video and motion guide are included in the repository. The walkthrough uses an original synthesized pixel-game score and synchronized sound effects.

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
