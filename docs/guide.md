# OpenSprite user guide

[Back to the project](../README.md) · [Watch the preset demo](OpenSprite-Presets.mp4) · [Built by Selim.py](https://x.com/SelimPy)

![OpenSprite editor showing Sky in Crimson Hollow with the character library, motion controls and timeline](editor.png)

## Pick a character and a stage

Choose **Sky**, **Ruby** or **Onyx** in Characters. Click a motion clip to play it. Click the active clip again to pause. You can switch between human portraits during playback without restarting the motion. Each character has an independent rig.

Open **View all** for the full character library. **My uploads** shows your characters with a full-body thumbnail. Use the pencil to rename an upload or the trash icon to remove one. Undo can restore a removed upload during the same session.

Select a thumbnail at the bottom of the canvas or open **Scene** for the larger picker. Press **S** to cycle. Crimson Hollow, Moss Vault, Moonwater and Still Garden are four atmospheric stages. Sunlit Ruins and Neon Rooftop are brighter alternatives. Black studio and Transparent enlarge the sprite for inspection. The checkerboard indicates transparency. Scene art, the contact shadow and reflections are preview-only.

### Human Idle and Walk

Sky, Ruby and Onyx use the supplied animation frames for Idle and Walk. Playback holds each drawing for 100 ms at the default 10 FPS. The editor skips tweening between these drawings so the preview matches the export. Choose **Edit frames** to adjust an individual drawing or remove a frame. The joint handles on these drawings approximate the original poses. Large edits can distort overlapping limbs.

Run, Jump, Attack and captured motion use the base rig. Uploaded characters use the skeletal versions of Idle and Walk. Existing edited or recorded clips stay in your project when the built-in samples update.

## Animate Cat and Fox

![The Cat preset running in Crimson Hollow with the animal motion library open](animal.png)

Select **Cat** or **Fox** to open **Idle**, **Walk**, **Run**, **Jump** and **Pounce**. The two animals share these clips. Your human characters and uploads keep a separate set. OpenSprite remembers the selected clip in each group and exports the active group.

Choose **Edit rig** to adjust the body and leg pivots for the character. Choose **Edit frames** to pose the body, paws and four tail segments on one frame. In the joint list, “near” means the side closest to the viewer. Duplicate a clip from its menu to keep a copy before editing.

Camera and video tracking work with human rigs. Switching to an animal stops the camera. **Record clip** captures playback of the animal at the chosen FPS. Uploading a new image starts the human rig workflow.

## Set game dimensions

Use **Frame** on the canvas or **Frame size** during import. Square presets are 16, 24, 32, 48, 64, 96, 128, 256 and 512 pixels per side. The setting applies to all characters in the project and defaults to 128. It controls the output frame, including space for movement. The editor retains the detailed rig source so you can change sizes without resizing an already reduced sprite.

At 100% zoom on a platform, small frames occupy fewer pixels in the same scene. The character and stage share the same pixel spacing. Above 128 the stage shows more world pixels so the larger artwork still fits. Drag to reposition the character, or use Fit to recenter. Zoom changes only the view. Use the smallest preset that still keeps the details you care about. At 16 × 16, tiny features and thin limbs can disappear.

**Export** starts with the project size. Choose a different preset for a single export or enter custom width and height. Padding defaults to zero for contiguous game tiles. If you set padding, each sheet cell includes that many extra pixels on every side. For example a 32 × 32 frame with 2 px padding occupies 36 × 36 pixels. Use the JSON coordinates for the inner rectangle.

## Try a motion without a camera

Choose **Import video** and open the included [Ruby walk clip](../examples/Ruby-walk.webm). Position the reference handles on the sprite, then click **Extract motion**. Play the result, pause to correct a joint, and select **Add clip**. The motion appears in the library and plays on the current character. Uploading another character keeps your clips.

## Prepare a character

1. Use **Upload** or drop a PNG, JPG or WebP onto the editor. Front-facing artwork with visible hands, feet and gaps between limbs gives the best results.
2. For a complex background, run **Auto cutout** and adjust the threshold. **Crisp AI edges** uses a binary mask. Turning it off gives a short transition for hair and photographic edges.
3. For flat backgrounds, **Magic wand** removes the connected region at a clicked pixel. **Color key** removes all matching pixels, including disconnected patches. Adjust tolerance before clicking. Both tools have hard edges.
4. Use **Eraser** to hide and **Restore** to recover original pixels. Set the brush to 1 px for precise edits. Scroll to zoom, use the hand tool or hold Space while dragging to pan, and click the zoom percentage to fit. Original toggles a comparison view. Undo and redo operate on cleanup edits. **Full size** saves the cleaned PNG at the editing resolution. The adjacent dimensions button saves it centered inside the selected square using nearest-neighbor scaling. This cutout retains your source framing. The rigged export also reserves room for animation.
5. Click **Continue to rig**. Check the 19 estimated joints, drag handles onto their pivots and choose **Apply rig**. In **Paint parts**, brush over misassigned limbs or accessories. A back accessory moves with the torso. A flat image cannot reconstruct hidden surfaces.
6. When selecting several images together, choose **Separate characters** to clean and add each in turn. Completed imports stay in My uploads if you stop partway through. Click **Edit rig** to refine one. Choose **One layered character** for body parts that share an aligned canvas. Order them from back to front and assign regions. Use the eraser icon to clean individual layers before import. Left and right refer to the image as seen on screen.

## Webcam capture and calibration

Choose **Camera**, grant access and step back so your whole body is in view. Choose **Mirror input** before calibration. Click **Calibrate rest pose** and select T-pose or A-pose. Extend both arms horizontally for T or down and out at 45° for A. Keep still until the progress bar fills, then click **Calibrate**.

The camera tracks 33 landmarks. The solver uses eye and face orientation, shoulders, hips, arms, finger landmarks, legs, heels and toes to drive the 19 character joints. Calibration estimates segment lengths, floor level, shoulder and hip angles, foot pitch and neutral tilt. Motion is transferred through angles and normalized pelvis travel, so even a short-limbed sprite keeps its bone lengths. Recenter, changing mirror mode or stopping the camera clears calibration.

### Tune motion feel

Start with **Motion feel → Natural**, **Fast** tracking and **30 FPS** capture. These are the defaults. Each preset adjusts smoothing, follow-through and foot planting. You can fine-tune the controls afterward. Tracking and playback preferences are saved in this browser.

- **Direct** favors immediate response for fast, precise gestures. It turns off follow-through and planting.
- **Natural** balances quick tracking with a small amount of inertia. Shoulders and hips can tilt independently. The head and hands follow through, then settle with damped springs.
- **Fluid** lengthens the settling motion for flowing gestures. Reduce **Follow-through** if the wrists seem to trail too much.
- **Plant feet** uses stable ankle positions to hold the feet in place and keep the soles level. The knee bends to keep the leg length fixed. Lift a foot to release it. Turn this off for sliding motions, tiptoe work or a moving camera.

**Fast** runs the lighter 33-landmark model. **Detailed** uses the larger model and can be slower. Switch between them during preview. The readout above the camera shows the processing rate and average time from submitting a camera frame to receiving its result. Total camera-to-screen latency also includes the camera, animation and display. If you see **Fallback**, the browser is processing frames on the main thread. Use a current Chrome or Edge browser with hardware acceleration available.

The tracker processes one frame at a time in a local worker and skips incoming frames while busy. The canvas advances the rig between detections. A short, capped estimate of movement compensates for processing delay and fades when measurements stop. New camera and video clips save the resulting motion. Existing clips keep their original poses. These effects simulate joint inertia and foot contact in 2D. Scene art has no collision geometry.

Smoothing adjusts the One-Euro filter. It stabilizes small changes and allows faster movements through. Higher confidence thresholds reject more uncertain measurements. The previous reliable angle is held when a joint falls below the threshold. A lost body can freeze the last pose. Strong foreshortening, motion blur and overlapping people can still cause tracking errors.

Choose capture FPS and press **R** or **Record clip** to start and stop. The plus button beside Motion clips lets you name a take first. Select a clip to watch it, then use **Return to live** to resume preview. With the camera off, recording captures playback. Capture FPS controls how many poses are saved per second. When the capture rate exceeds the tracking rate, the extra frames come from interpolation.

## Guided video import

![The reference video importer with a paused walk frame, adjustable handles and motion guide](video-guide.png)

1. Choose **Import video** or drop an MP4, MOV or WebM. This switches off the webcam. Actual codec support depends on your browser and operating system. H.264 MP4 and VP9 WebM are useful alternatives for unsupported MOV codecs.
2. The video pauses on a candidate frame. Scrub to a better pose or step through samples. A new reference frame resets the handles. Set the clip name, time range and output FPS. Keep the reference inside the chosen interval.
3. Check each joint and drag misplaced handles. Snapping attracts them to nearby landmarks and strong image edges. Turn snapping off for exact placement. If the human detector misses the subject, the app tries its silhouette and offers editable handles.
4. **Auto** combines body landmarks and multiscale optical flow. **Optical flow only** follows image detail near the confirmed handles. It can help with stylized sprites that the body model misreads. Stable framing, clear outlines and one visible subject give the best results. Set smoothing, confidence and Motion feel in the main editor before opening the video. The camera tracker selector only affects live capture.
5. **Extract motion** samples each output frame at the chosen FPS, tracking in both directions from the reference and filtering in time order. The review player shows the reference and retargeted sprite together. Pause and drag a joint to correct it. The edit blends over a few neighboring frames. Undo correction backs out the latest change. Adjust reference starts the fitting step again.
6. **Add clip** saves the resulting joint animation directly. You can then preview, record, duplicate, trim, reorder and export it. The reference video is released on closing the importer. To fit a new reference, open the video again.

### Optional motion guides

For side views and overlapping limbs, choose **Load motion guide** before extraction. Click the loaded filename to remove it. Guide keyframes constrain the measured motion over time. They can also animate a held accessory. They are specific to the original video's timing and remain optional. The resulting poses are saved in your clip.

To follow the [demo](OpenSprite-Presets.mp4), choose Sky and import [Ruby-walk.webm](../examples/Ruby-walk.webm) at 24 FPS and select [Ruby.guide.json](../examples/Ruby.guide.json). Switch portraits during playback to preview the walk on each character. For other videos, start without this guide. It follows the exact timing of the sample clip.

The guide format is `OpenSprite/curves-1`. Each channel contains increasing `[sourceSeconds, value]` pairs and an `allowance` for variation from tracking. Zero locks that channel to the guide. Channels 0 and 1 use fractions of character height. Channels 2–19 use degrees relative to the rig and channel 21 controls the prop's absolute angle in degrees. Set `ground` to true to align the lower foot with the floor.

## Edit individual frames

![Frame editor with the joint handles, pose settings, onion skin and thumbnail strip](frame-editor.png)

1. Select a preset, recording or imported clip. Choose **Edit frames**, press **E**, or double-click the timeline. The editor works inside the current trim range.
2. Click a thumbnail or move the scrubber. The left and right arrow keys step through poses. Toggle **Onion skin** to compare the previous and next frames. The preview plays the actual saved poses at the clip FPS.
3. Drag the pelvis to move the sprite or drag a joint to rotate a bone. You can also select the joint by name and use its slider. A pose change affects only the current frame.
4. Shift-click another thumbnail or hold Shift with the arrow keys to select a range. **Delete** removes it, **Duplicate** inserts a copy after it, and **Smooth** rebuilds it between its neighbors. Smooth wraps across the loop boundary and needs two unselected frames. At least one frame must remain.
5. Use the editor undo and redo buttons or Cmd/Ctrl+Z and Cmd/Ctrl+Shift+Z. **Cancel** discards the session. **Apply edits** commits the result to the timeline as one undoable change.

Frames outside the trim range stay in the clip. When loop blending is enabled, applying an edit saves the visible blended poses and resets the blend setting to zero so the blend is applied only once. **Trim** can still change the in and out points. Use the clip menu to duplicate an original take before deleting frames if you want to keep both versions.

## Timeline and game assets

**Smooth playback** in Motion feel previews intermediate poses at display speed. Pause, scrub, or disable it to see the exact saved sprites. A regular export uses the stored frames and clip FPS. To make a new clip with the interpolated motion, enable Smooth playback, set Capture FPS, turn the camera off and record playback at 1×.

Scrub frames or use the arrow keys. Drag the mint handles or open **Trim** for exact in/out frames, playback FPS and loop blending. The original frames remain available. The clip menu supports rename, duplicate, move and delete.

**Export** offers dimensions, per-side padding, pixel-art nearest-neighbor sampling, per-motion rows or a grid, and clip selection. Complete includes a transparent sheet, individual PNGs and atlas.json. The two other ZIP options include JSON with the chosen PNGs. **Sheet PNG** saves just the packed image. **Current PNG** saves one pose. The scale and pivot cover the character's entire project motion range. Exporting only the current clip keeps its alignment with other clips at the same frame size. Preview overlays, shadows, zoom and background are excluded.

After downloading a ZIP that includes a sheet, **Export complete** shows the packed sheet and plays the exported frames. Choose a clip below the preview, click the animation to pause or resume, or click a filename to download the PNG or JSON separately.

![Preview of the exported sheet, a frame and the matching JSON tag](export-preview.jpg)

The JSON frames array contains rectangle coordinates from the top left, durations in milliseconds, file identifiers and clip tags. Padding lies outside the rectangles. The meta.frameTags ranges are inclusive and zero-based. The meta.pivot values indicate the shared rest-pelvis origin within a frame. Root displacement remains in the animation. Frames-only exports use zero origins in the individual images.

## Storage and limits

- Images and motion are processed locally. Characters, rigs, frame size and clips save in IndexedDB in this browser at this origin. The preview scene saves as a separate browser preference. No raw webcam or reference video is stored. Clearing site data removes the project.
- Select up to 24 images totaling 32 MB per upload. Cleanup scales very large inputs to 4,096 pixels on the longest side or 12 megapixels. The rig uses at most 1,024 pixels on the longest edge. Use the cleanup PNG download for a larger cutout.
- Capture or extract up to 120 seconds and 3,600 output frames per clip. For a long video choose a shorter range. Large exports may require grid mode, smaller frames or separate batches.
- Optical flow is sensitive to cuts, fast jumps, repeated textures and occlusion. Review and correct the motion before adding the clip. This is single-subject 2D tracking.
- Space plays or pauses. E opens the frame editor. R records. B toggles the rig, O onion skin, G grid, F expanded canvas and L looping. Press ? for help.


## Troubleshooting

| Symptom | Try this |
| --- | --- |
| The editor opens with an empty project | Return to the same browser profile and site address, including the port, that you used to create it. |
| The camera is unavailable | Check site permissions, close other camera apps and use localhost or HTTPS. |
| A video will not open | Try an H.264 MP4 or VP9 WebM in the same browser. |
| Feet slide during a walk | Start with Natural, calibrate with both feet visible, then try Plant feet. Reduce smoothing if the motion trails the video. |
| Joints drift when arms cross | Pick a clearer reference frame, check the handles, and correct the problem frames during review. |
| The sheet is too wide | Change the layout to Grid, select fewer clips or choose smaller dimensions. |
