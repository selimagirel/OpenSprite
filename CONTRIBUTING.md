# Contributing to OpenSprite

Thanks for helping improve OpenSprite. For a bug report, include the browser, OS, steps to reproduce, expected result and actual result. If an import fails, include the file type, frame dimensions and duration. The bundled [walk clip](examples/Ruby-walk.webm) is a useful way to demonstrate a problem without sharing personal footage.

## Local development

Use Node.js 22.12 or newer. From the repository root, run `npm ci` followed by `npm run dev`. The first launch needs network access to prepare the models. Setup checks the files against the hashes in [scripts/assets.mjs](scripts/assets.mjs). If a download fails, the error gives the exact source URL and destination. Save that file and run `npm run setup` again.

## Find your way around

| Area | Files |
| --- | --- |
| Project state, recording and timeline | `src/main.ts`, `src/characters.ts`, `src/motion.ts` |
| Cutout, rigging and drawing | `src/cleanup.ts`, `src/rig.ts`, `src/view.ts`, `src/scenes.ts` |
| Camera and calibration | `src/camera.ts`, `src/pose.worker.ts`, `src/detector.ts`, `src/calibration.ts` |
| Tracking and motion filters | `src/tracking.ts`, `src/dynamics.ts`, `src/flow.ts` |
| Video import and motion guides | `src/video.ts`, `src/guide.ts` |
| Interface and dialogs | `src/ui.ts`, `src/studio.ts`, `src/style.css`, `src/studio.css` |
| Sprite packing and preview | `src/export.ts`, `src/receipt.ts` |

## Before opening a pull request

1. Keep the change focused. Explain the problem, what changed and how you tested it.
2. Run `npm test` and `npm run build`. Add a regression check for changes to the solver or clip math.
3. For a visual change, include a screenshot and try a narrow window. For tracking changes, check the bundled video and describe the camera setup if you tested one.
4. For an export change, try more than one motion and compare a PNG frame with the matching atlas rectangle.
5. Keep build output, dependencies, local model files, private recordings and credentials out of commits. Include source and license details for new third-party material.
