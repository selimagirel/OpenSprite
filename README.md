<h1 align="center"><img src="public/mark.svg" width="34" alt=""> OpenSprite</h1>

<p align="center">
  Turn a webcam performance or reference video into a transparent 2D sprite sheet.<br>
  <strong>Built by <a href="https://x.com/SelimPy">Selim.py</a></strong> · <a href="LICENSE">MIT license</a>
</p>

<p align="center">
  <a href="docs/OpenSprite-Presets.mp4"><img src="docs/preview.gif" width="960" alt="Sky, Ruby and Onyx walk on pixel-art stages, followed by Cat and Fox running in OpenSprite"></a>
</p>

<p align="center">
  <a href="docs/OpenSprite-Presets.mp4"><strong>Watch the OpenSprite walkthrough</strong></a> · 47 seconds · 1080p60 · Silent<br>
  <a href="docs/guide.md">User guide</a> · <a href="examples/Ruby-walk.webm">Sample walk video</a> · <a href="CONTRIBUTING.md">Contribute</a>
</p>

OpenSprite is a browser-based animation editor for 2D games. Rig your own artwork or start with Sky, Ruby, Onyx, Cat or Fox. Record a movement once, try it on different characters, and export the frames with timing and coordinates for your game.

![Sky, Ruby and Onyx with the Cat and Fox presets](docs/library.png)

## Run locally

Install [Node.js](https://nodejs.org/) 22.12 or newer. Open a terminal in the project folder and run

```sh
npm ci
npm run dev
```

Open [127.0.0.1:5190](http://127.0.0.1:5190/) or the address Vite prints if that port is busy. A recent desktop Chrome or Edge browser works best.

The first run downloads three model files, about 20 MB total, and verifies their SHA-256 checksums. Subsequent runs reuse them. No account or API key is required.

## Make your first animation

1. **Pick a character.** Choose Sky, then play **Walk**. Switch to Ruby while the timeline is running to see the same poses on a different rig.
2. **Try video tracking.** Choose **Import video** and open [Ruby-walk.webm](examples/Ruby-walk.webm). Set capture to 24 FPS with Sky selected. Scrub to a clear frame and drag the joints onto the subject.
3. **Review the result.** To reproduce the demo, use **Load motion guide** and select [Ruby.guide.json](examples/Ruby.guide.json) before choosing **Extract motion**. The optional guide uses the joint rotations from Ruby’s Walk preset to stabilize this particular clip. Pause the preview to refine a joint, then choose **Add clip**.
4. **Set the game size.** Try 64 × 64 and 128 × 128 in **Frame**. Switch stages or choose **Transparent**. Use **Trim** to set the loop.
5. **Clean up the walk.** In **Edit frames**, select frame 4 and enable **Onion skin**. Click **Smooth**, step forward once, delete frame 5, and apply the edits. The sample now has 31 frames.
6. **Export.** Choose **Export → Complete**, select your clips, choose rows or a grid, then **Download ZIP**. The preview lets you inspect the actual packed frames and download the sheet or atlas separately.

## Edit a walk or animate an animal

![A comparison of three separate OpenSprite exports showing Sky, Ruby and Onyx standing and walking together on the Crimson Hollow stage](docs/motion-loops.gif)

Sky, Ruby and Onyx play **Idle** and **Walk** from the supplied animation at 10 FPS. Idle has 10 frames and Walk has 13. Run, Jump and Attack use the character rig.

Press **E** on the timeline to [edit frames](docs/guide.md#edit-individual-frames). Drag a joint to fix one pose. Shift-click a range to delete, duplicate or smooth it. Preview the loop, then choose **Apply edits** to update the clip and its export.

Choose **Cat** or **Fox** to open the animal clips. Both have four legs and a tail with four controls. Try **Run** or **Pounce**, then adjust a paw or the tail tip. Your human clips return when you switch back. The comparison above combines three exports. The editor works on one character at a time.

## Other ways to animate

| Start with | What to do |
| --- | --- |
| A character image | Upload PNG, JPG or WebP artwork. Remove the background with Auto cutout, Magic wand or Color key. Touch up edges, adjust the 19 joint handles and apply the rig. |
| Separate layers | Import aligned body parts together, choose **One layered character**, then assign the parts and their drawing order. |
| A webcam | Enable **Camera**, calibrate in a T-pose or A-pose, and press **R** to record. The tracker uses 33 body landmarks. Try **Motion feel** to adjust smoothing, follow-through and foot planting. |
| Existing clips | Switch characters during playback, enable onion skin, trim or blend a loop, then record a new take from playback. |

## What the game receives

The **Complete** ZIP contains three things.

| File | Contents |
| --- | --- |
| `spritesheet.png` | Transparent RGBA sheet with a row per motion or a fixed-column grid |
| `frames/` | Individual transparent PNGs grouped by clip |
| `atlas.json` | Frame rectangles, durations in milliseconds, clip names, FPS and a shared pivot |

Coordinates start at the top left. `meta.frameTags` uses inclusive, zero-based frame indices. When padding is enabled, each rectangle describes the inner image. Scenes and overlays stay out of the PNGs. See the [export guide](docs/guide.md#timeline-and-game-assets) for more detail.

## Privacy and limitations

- Camera frames, reference videos and artwork are processed in the browser. OpenSprite makes no upload requests for your media.
- One project is saved locally in this browser at this site address. Changing ports or browsers opens a different storage area. Clearing site data erases the saved project. Export the assets you want to keep.
- Camera and video tracking use a human pose model. Animals use the built-in rigs, editable clips and playback recording.
- Tracking follows one subject in 2D. Overlapping limbs, fast turns and cuts can require corrections. Video support depends on browser codecs. Webcam access requires localhost or HTTPS.
- The demo is presented at 60 FPS with shortened processing waits. Exported animation timing follows the chosen clip FPS.

## Build and test

| Command | Purpose |
| --- | --- |
| `npm run setup` | Prepare model files and WebAssembly runtimes. Runs automatically before development and production builds. |
| `npm test` | Check calibration, motion filtering, bone lengths, foot contact, playback, sample guides, frame editing and animal rigs. |
| `npm run build` | Type-check and create the static site in `dist/`. |
| `npm start` | Serve the built site on the local machine. Stop the dev server first if it uses port 5190. |

For hosting, serve the contents of `dist/` over HTTPS with WebAssembly and JavaScript MIME types enabled. The site includes its runtime assets. No application server is required.

## License and credits

OpenSprite's original code is available under the [MIT License](LICENSE). The [credits](CREDITS.md) describe the artwork, sample files and external models. Dependencies retain their [third-party notices](THIRD-PARTY-NOTICES.txt).

Built by [Selim.py on X](https://x.com/SelimPy).
