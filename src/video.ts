import { guided, parseGuide } from './guide'
import { button, dollar as $, icon, select, toggle, escapeText } from './ui'
import { createCanvas, infer, type Rig } from './rig'
import { type Point, type Clip, clamp, distance, parents, joints, makeClip } from './motion'
import { readPose, MotionSolver, makeDetector, type Sample, type Key } from './tracking'
import { defaultFeel, type Feel } from './dynamics'
import { guide, pyramid, warpPoints, snapPoint } from './flow'
import { segment } from './cleanup'
import { studio, num, field, disable } from './studio'

function waitMedia(v: HTMLVideoElement, event: string, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => finish(false), 12000)
    function finish(ok: boolean) {
      v.removeEventListener(event, success)
      v.removeEventListener('error', fail)
      signal.removeEventListener('abort', fail)
      clearTimeout(timeout)
      if (ok) resolve()
      else reject(Error('Unable to decode this video. Try an H.264 MP4 or a VP9 WebM.'))
    }
    function success() {
      finish(true)
    }
    function fail() {
      finish(false)
    }
    v.addEventListener(event, success, { once: true })
    v.addEventListener('error', fail, { once: true })
    signal.addEventListener('abort', fail, { once: true })
  })
}
function confidence(sample?: Sample) {
  if (!sample) return 0
  return sample.points.reduce((sum, q) => sum + q.score * (q.y > 0 && q.y < 1 ? 1 : 0.2), 0) / 19
}
async function fitSilhouette(c: HTMLCanvasElement) {
  const w = c.width,
    h = c.height,
    ctx = c.getContext('2d')!,
    im = ctx.getImageData(0, 0, w, h)
  const mask = await segment(c)
  for (let i = 0; i < mask.length; i++) im.data[4 * i + 3] = mask[i] > 130 ? 255 : 0
  return infer(im).map((p) => ({ x: p.x / h, y: p.y / h, score: 1 }))
}
function template(aspect: number) {
  const scale = Math.min(1, aspect * 2)
  return [
    [0, 0.55],
    [0, 0.27],
    [0, 0.15],
    [-0.105, 0.28],
    [-0.15, 0.42],
    [-0.19, 0.53],
    [-0.2, 0.58],
    [0.105, 0.28],
    [0.15, 0.42],
    [0.19, 0.53],
    [0.2, 0.58],
    [-0.066, 0.55],
    [-0.081, 0.73],
    [-0.097, 0.9],
    [-0.13, 0.94],
    [0.066, 0.55],
    [0.081, 0.73],
    [0.097, 0.9],
    [0.13, 0.94],
  ].map(([x, y]) => ({ x: aspect / 2 + x * scale, y, score: 1 }))
}
const pause = () => new Promise((resolve) => setTimeout(resolve, 0))
export async function importMotion(
  file: File,
  rig: Rig,
  fps: number,
  smoothing: number,
  threshold: number,
  feel: Feel = defaultFeel,
): Promise<Clip | null> {
  if (!/\.(mp4|webm|mov)$/i.test(file.name)) throw Error('Choose an MP4, WebM or MOV video.')
  const s = studio(
    'Reference video',
    file.name,
    `
  <div id="referenceTools">
   <label class="field">Motion name<input id="vidName" maxlength="50" value="${escapeText(file.name.replace(/\.[^.]+$/, '').slice(0, 50))}"></label>
   <div class="row"><label class="field">Start (s)<input id="fromSec" type="number" value="0" min="0" step=".01"></label><label class="field">End (s)<input id="toSec" type="number" min="0" step=".01"></label></div>
   <label class="setting">Capture FPS${select('vidFps', [6, 8, 10, 12, 15, 20, 24, 25, 30, 48, 60], fps, ' FPS', 'Video capture FPS')}</label>
   <label class="field">Tracking method${select('trackingMode', ['Auto · pose + optical flow', 'Optical flow only'], 'Auto · pose + optical flow', '', 'Tracking method')}</label>
   ${toggle('snap', 'Snap to landmarks & edges', true)}
   <input type="file" hidden id="motionCurves" accept=".json,application/json">
   <button class="secondary" title="Load optional OpenSprite correction curves and accessory animation" id="loadCurves">${icon('FileJson', 15)} Load motion guide</button>
   <p>Drag joints to fit the subject. Choosing a new frame resets the handles.</p>
   <button id="resetPoints" class="secondary">${icon('RotateCcw', 14)} Reset joints</button>
  </div>
  <div id="videoProgress" hidden>
    <h4 id="videoStep">Tracking motion</h4>
    <canvas id="clipPreview" width="380" height="320"></canvas>
    <progress id="progressVid" max="1" value="0"></progress>
    <p id="trackInfo"></p>
    <button id="playReview" class="on" hidden>Play preview</button>
    <button id="undoFix" hidden>${icon('Undo2', 15)} Undo correction</button>
    <button id="trackAgain" class="secondary" hidden>${icon('ArrowLeft', 14)} Adjust reference</button>
  </div>`,
    'Extract motion',
    `
   <div id="seekBar">${button('videoPrev', 'StepBack', 'Previous sample', 15)}<input id="videoTime" type="range" min="0" max="1" step=".001" value="0" aria-label="Reference frame">${button('videoNext', 'StepForward', 'Next sample', 15)}<output id="timecode">0.00 s</output></div>`,
  )
  let curves: ReturnType<typeof parseGuide> | undefined
  const loader = field('motionCurves')
  $('loadCurves').onclick = () => {
    if (curves) {
      curves = undefined
      $('loadCurves').textContent = 'Load motion guide'
      $('loadCurves').classList.remove('on')
      return
    }
    loader.click()
  }
  loader.onchange = async () => {
    const f = loader.files?.[0]
    loader.value = ''
    if (!f) return
    try {
      if (f.size > 2000000) throw Error('Motion guides can be up to 2 MB.')
      const data = parseGuide(await f.text())
      if (!s.active || processing || review) return
      curves = data
      $('loadCurves').textContent = f.name.slice(0, 26) + '  ×'
      $('loadCurves').classList.add('on')
    } catch (e) {
      s.status((e as Error).message, true)
    }
  }
  const video = document.createElement('video'),
    controller = new AbortController()
  const { signal } = controller
  video.muted = true
  video.playsInline = true
  video.preload = 'auto'
  let url = URL.createObjectURL(file)
  let detector: Awaited<ReturnType<typeof makeDetector>> | undefined
  let frame = createCanvas(1),
    referenceImage = createCanvas(1),
    sourcePixels: ImageData
  let aspect = 1,
    duration = 0,
    referenceTime = 0,
    pose: Sample | undefined,
    points: Key[] = [],
    initial: Key[] = [],
    held = -1,
    hover = -1
  let processing = false,
    review = false,
    ready = false,
    seekTimer = 0,
    generation = 0,
    current = 0,
    origin = 'Pose detected'
  type Fix = { at: number; joint: number; q: Key }
  let fixes: Fix[] = [],
    raw: Sample[] = [],
    reviewIndex = 0,
    reference: Sample
  let samples: Sample[] = [],
    clip: Clip | undefined,
    result: Clip | null = null
  const hint = $('workTag'),
    bar = $<HTMLProgressElement>('progressVid')
  const vid = field('videoTime')
  const complete = new Promise<Clip | null>((resolve) => {
    s.dialog.addEventListener(
      'close',
      () => {
        generation++
        clearTimeout(seekTimer)
        controller.abort()
        video.pause()
        video.removeAttribute('src')
        video.load()
        detector?.close()
        detector = undefined
        URL.revokeObjectURL(url)
        resolve(result)
      },
      { once: true },
    )
  })
  function setBusy(b: boolean) {
    processing = b
    for (const el of s.dialog.querySelectorAll<HTMLInputElement>(
      '#referenceTools input,#referenceTools button,#referenceTools select,#seekBar input,#seekBar button,#studioApply',
    ))
      el.disabled = b
  }
  function setTag(str: string) {
    hint.hidden = !str
    hint.textContent = str
  }
  function updateTime(t: number) {
    vid.value = String(t)
    vid.style.setProperty(
      '--fill',
      100 * clamp((t - Number(vid.min)) / (Number(vid.max) - Number(vid.min) || 1)) + '%',
    )
    $('timecode').textContent = t.toFixed(2) + ' s'
  }
  function info() {
    const count = Math.ceil((num('toSec') - num('fromSec')) * num('vidFps') - 1e-6)
    return Math.max(1, count)
  }
  function limits() {
    if (!ready || processing || review) return
    const a = num('fromSec'),
      b = num('toSec')
    const err =
      a < 0 || !field('fromSec').value || !field('toSec').value || a >= b || b > duration + 0.001
        ? 'Choose start and end times inside the video.'
        : b - a > 120 || info() > 3600
          ? 'Select up to 120 seconds and 3,600 frames.'
          : referenceTime < a - 0.0001 || referenceTime >= b
            ? 'Scrub to a reference frame within the selected range.'
            : distance(points[0], points[1]) < 0.025
              ? 'Separate the neck and pelvis handles.'
              : ''
    disable('studioApply', !!err)
    s.status(
      err ||
        info() +
          ' frames · ' +
          (b - a).toFixed(2) +
          ' s · ' +
          (points.some((q, i) => distance(q, initial[i]) > 0.001) ? 'Custom rig' : origin),
      !!err,
    )
  }
  async function seek(t: number, token = generation) {
    if (signal.aborted || token !== generation) throw Error('Cancelled')
    t = clamp(t, 0, Math.max(0, duration - 0.001))
    if (video.seeking || Math.abs(video.currentTime - t) > 0.00025) {
      const loaded = waitMedia(video, 'seeked', signal)
      video.currentTime = t
      await loaded
    }
    if (signal.aborted || token !== generation) throw Error('Cancelled')
    frame.getContext('2d')!.drawImage(video, 0, 0, frame.width, frame.height)
    updateTime(t)
  }
  function detect() {
    if (!detector) return
    const data = detector.detect(frame).landmarks[0]
    if (data?.length === 33) return readPose(data, aspect)
  }
  function toPoint(q: Point) {
    return { x: q.x * frame.height, y: q.y * frame.height }
  }
  function near(p: Point) {
    let min = 16 / s.factor,
      idx = -1
    points.forEach((q, i) => {
      const d = distance(p, toPoint(q))
      if (d < min) {
        min = d
        idx = i
      }
    })
    return idx
  }
  s.ondraw = (c, scale) => {
    c.drawImage(frame, 0, 0)
    if (!points.length) return
    const pts = points.map(toPoint)
    c.lineJoin = c.lineCap = 'round'
    for (const [width, color] of [
      [5, '#081117ce'],
      [2.5, '#6bf5cc'],
    ] as const) {
      c.lineWidth = width / scale
      c.strokeStyle = color
      c.beginPath()
      pts.forEach((p, i) => {
        if (!i) return
        const a = pts[parents[i]]
        c.moveTo(a.x, a.y)
        c.lineTo(p.x, p.y)
      })
      c.stroke()
    }
    pts.forEach((p, i) => {
      c.beginPath()
      c.arc(p.x, p.y, (i === hover ? 8 : processing || review ? 3.4 : 5.4) / scale, 0, Math.PI * 2)
      c.fillStyle = i === hover ? '#fff' : points[i].score < threshold ? '#ffb38c' : '#67efc9'
      c.fill()
      c.strokeStyle = '#12262d'
      c.lineWidth = 1.8 / scale
      c.stroke()
    })
  }
  function canMove() {
    return !processing && ready && !watching
  }
  s.start = (p) => {
    if (canMove()) {
      held = near(p)
      hover = held
      s.draw()
    }
  }
  s.move = (p, down) => {
    if (!canMove()) return
    if (down && held !== -1) {
      let q = { x: clamp(p.x / frame.height, 0, aspect), y: clamp(p.y / frame.height) }
      if (!review && field('snap').checked)
        q = snapPoint(
          q,
          [...initial, ...(pose?.landmarks || [])],
          sourcePixels,
          10 / (frame.height * s.factor),
        )
      points[held] = { ...q, score: 1 }
    } else hover = near(p)
    setTag(
      hover < 0
        ? review
          ? 'Frame ' + (reviewIndex + 1) + ' / ' + samples.length
          : 'Drag joints to align'
        : joints[hover],
    )
    s.canvas.style.cursor = hover < 0 ? 'default' : 'move'
    s.draw()
  }

  s.end = () => {
    if (review && held >= 0 && clip) {
      fixes.push({ at: reviewIndex, joint: held, q: { ...points[held] } })
      recompute()
    }
    held = hover = -1
    limits()
  }
  function recompute() {
    if (!clip) return
    // Rebuild from the unedited measurements each time. At a corrected
    // frame the user's position is exact. Nearby offsets fade to zero.
    samples = raw.map((s) => ({ points: s.points.map((q) => ({ ...q })), tilt: s.tilt }))
    const radius = clamp(Math.round(clip.fps * 0.18), 2, 8)
    const touched = new Map<number, Map<number, Key>>()
    for (const f of fixes) {
      if (!touched.has(f.joint)) touched.set(f.joint, new Map())
      touched.get(f.joint)!.set(f.at, f.q)
    }
    for (const [joint, keys] of touched) {
      const ordered = Array.from(keys.keys()).sort((a, b) => a - b)
      let next = 0
      for (let i = 0; i < samples.length; i++) {
        while (next < ordered.length && ordered[next] < i) next++
        const left = ordered[next - 1],
          right = ordered[next],
          point = samples[i].points[joint]
        let amount = 0
        for (const f of [left, right]) {
          if (f === undefined) continue
          const span = right - left <= radius * 2 ? right - left : radius
          const t = clamp(1 - Math.abs(f - i) / span),
            w = t * t * (3 - 2 * t)
          const a = keys.get(f)!,
            before = raw[f].points[joint]
          amount += w
          point.x += (a.x - before.x) * w
          point.y += (a.y - before.y) * w
        }
        if (amount > 0.05) {
          point.score = 1
          if (joint === 2) samples[i].tilt = undefined
        }
      }
    }
    clip.frames = retarget(reference, clip.fps)
    disable('undoFix', !fixes.length)
    showSample(reviewIndex)
    s.status(
      fixes.length
        ? fixes.length +
            (fixes.length === 1 ? ' joint edit' : ' joint edits') +
            ' · blended across nearby frames'
        : 'Original motion restored',
    )
  }
  $('undoFix').onclick = () => {
    stopPreview()
    fixes.pop()
    recompute()
  }
  function retarget(ref: Sample, fps: number) {
    const solver = new MotionSolver()
    solver.calibrate(ref)
    const floors = samples
      .flatMap((sample) =>
        sample.points.filter((q, k) => (k === 13 || k === 17) && q.score >= threshold).map((q) => q.y),
      )
      .sort((a, b) => a - b)
    if (floors.length) solver.floor = floors[Math.floor(floors.length * 0.94)]
    return samples.map((q, i) => {
      const t = 1 + (i * 1000) / fps
      solver.apply(q, rig, smoothing, threshold, t)
      return guided(solver.dynamics.render(t, feel, false), curves, num('fromSec') + i / fps, rig)
    })
  }
  $('resetPoints').onclick = () => {
    points = structuredClone(initial)
    limits()
    s.draw()
  }
  for (const name of ['fromSec', 'toSec', 'vidFps']) field(name).oninput = limits
  async function referenceAt(t: number, auto = false) {
    const token = ++generation
    ready = false
    disable('studioApply', true)
    disable('resetPoints', true)
    points = []
    s.status('Locating the subject…')
    setTag('Detecting joints…')
    try {
      let best = -1,
        chosen = t,
        det: Sample | undefined
      const end = Math.min(duration, num('toSec'))
      for (const candidate of auto ? [0, end * 0.22, end * 0.45, end * 0.68, end * 0.86] : [t]) {
        await seek(candidate, token)
        s.draw()
        const sample = detect(),
          pointsScore = confidence(sample)
        if (pointsScore > best) {
          best = pointsScore
          chosen = candidate
          det = sample
        }
        if (!detector || best > 0.94) break
        await pause()
      }
      await seek(chosen, token)
      referenceTime = chosen
      pose = best > 0.4 ? det : undefined
      if (pose) {
        initial = pose.points.map((p) => ({ x: clamp(p.x, 0, aspect), y: clamp(p.y), score: p.score }))
        origin = 'Pose detected'
      } else {
        setTag('Estimating silhouette…')
        s.draw()
        try {
          const guess = await fitSilhouette(frame)
          if (token !== generation) return
          initial = guess
          origin = 'Silhouette estimate · check joints'
        } catch {
          initial = template(aspect)
          origin = 'Manual fit · align all joints'
        }
      }
      if (token !== generation || !s.active) return
      points = structuredClone(initial)
      hover = held = -1
      ready = true
      referenceImage.getContext('2d')!.drawImage(frame, 0, 0)
      sourcePixels = frame.getContext('2d')!.getImageData(0, 0, frame.width, frame.height)
      disable('resetPoints', false)
      setTag('Drag joints to align')
      s.draw()
      limits()
    } catch (e) {
      if (token === generation && s.active) s.status((e as Error).message, true)
    }
  }
  function showSample(i: number) {
    if (!clip) return
    const canvas = $<HTMLCanvasElement>('clipPreview')
    rig.render(canvas, clip.frames[i], 211 / rig.height, 190, 165)
    reviewIndex = i
    points = samples[i].points.map((q) => ({ ...q }))
    s.draw()
  }
  let watching = false
  function stopPreview() {
    if (!watching) return
    watching = false
    video.pause()
    $('playReview').innerHTML = icon('Play', 15) + ' Play preview'
  }
  $('playReview').onclick = async () => {
    if (watching) {
      stopPreview()
      return
    }
    const activeClip = clip
    if (!activeClip || !review) return
    const start = num('fromSec'),
      end = num('toSec')
    if (video.currentTime >= end - 1 / activeClip.fps) video.currentTime = start
    watching = true
    hover = held = -1
    $('playReview').innerHTML = icon('Pause', 15) + ' Pause preview'
    try {
      await video.play()
    } catch {
      stopPreview()
      return
    }
    let last = -1
    const sync = () => {
      if (!watching || !s.active) return
      if (video.currentTime >= end || video.ended) {
        stopPreview()
        return
      }
      const i = clamp(
        Math.floor((video.currentTime - start) * activeClip.fps),
        0,
        activeClip.frames.length - 1,
      )
      if (last !== i) {
        last = i
        frame.getContext('2d')!.drawImage(video, 0, 0, frame.width, frame.height)
        showSample(i)
        updateTime(start + i / activeClip.fps)
        setTag('Frame ' + (i + 1) + ' / ' + activeClip.frames.length)
      }
      requestAnimationFrame(sync)
    }
    sync()
  }
  async function scrub() {
    stopPreview()
    if (processing) return
    const time = Number(vid.value)
    updateTime(time)
    clearTimeout(seekTimer)
    generation++
    if (review && clip) {
      const i = clamp(Math.round((time - num('fromSec')) * clip.fps), 0, clip.frames.length - 1)
      try {
        await seek(num('fromSec') + i / clip.fps)
        showSample(i)
        setTag('Frame ' + (i + 1) + ' / ' + clip.frames.length)
      } catch {}
    } else {
      ready = false
      disable('studioApply', true)
      disable('resetPoints', true)
      seekTimer = window.setTimeout(() => referenceAt(time), 130)
    }
  }
  function step(n: number) {
    vid.value = String(Number(vid.value) + n / num('vidFps'))
    scrub()
  }
  $('videoPrev').onclick = () => step(-1)
  $('videoNext').onclick = () => step(1)
  vid.oninput = scrub
  let confirmed: Key[] = []
  function reset() {
    stopPreview()
    $('playReview').hidden = true
    $('undoFix').hidden = true
    generation++
    review = false
    setBusy(false)
    s.setSize(frame.width, frame.height)
    points = structuredClone(confirmed)
    frame.getContext('2d')!.drawImage(referenceImage, 0, 0)
    $('referenceTools').hidden = false
    $('videoProgress').hidden = true
    $('trackAgain').hidden = true
    $('studioApply').innerHTML = 'Extract motion ' + icon('ChevronRight', 16)
    vid.min = '0'
    vid.max = String(duration - 0.001)
    updateTime(referenceTime)
    limits()
    setTag('Drag joints to align')
    s.draw()
  }
  $('trackAgain').onclick = reset
  async function extract() {
    const fps = num('vidFps'),
      start = num('fromSec'),
      n = info(),
      anchor = clamp(Math.round((referenceTime - start) * fps), 0, n - 1)
    confirmed = points.map((q) => ({ ...q, score: 1 }))
    const ref: Sample = {
      points: confirmed,
      tilt: pose && distance(confirmed[2], pose.points[2]) < 0.005 ? pose.tilt : undefined,
    }
    const auto = !!pose && field('trackingMode').value.startsWith('Auto')
    hover = held = -1
    setBusy(true)
    s.setSize(frame.width, frame.height)
    $('referenceTools').hidden = true
    $('videoProgress').hidden = false
    $('videoStep').textContent = 'Tracking motion'
    $('studioApply').textContent = 'Extracting…'
    $('trackInfo').textContent = 'Tracking outward from the confirmed reference. You can cancel at any time.'
    samples = Array(n)
    current = 0
    bar.value = 0
    let flowFrames = 0
    const preview = new MotionSolver()
    preview.calibrate(ref)
    const refPyramid = pyramid(referenceImage)
    for (const direction of [1, -1]) {
      let prior = confirmed,
        pyr = refPyramid
      for (let i = direction === 1 ? anchor : anchor - 1; i >= 0 && i < n; i += direction) {
        if (!s.active) throw Error('Cancelled')
        await seek(start + i / fps)
        const next = pyramid(frame)
        const found = auto ? detect() : undefined
        if (i === anchor && Math.abs(start + i / fps - referenceTime) < 0.0005) samples[i] = ref
        else {
          const flow = warpPoints(pyr, next, prior, confirmed)
          if (pose && found && confidence(found) > 0.35)
            samples[i] = guide(found, pose, confirmed, flow, threshold)
          else {
            samples[i] = { points: flow }
            flowFrames++
          }
        }
        points = prior = samples[i].points
        pyr = next
        current++
        bar.value = current / n
        if (current % 2 === 1 || current === n) {
          const rendered = preview.apply(samples[i], rig, smoothing, threshold, (current * 1000) / fps)
          rig.render(
            $<HTMLCanvasElement>('clipPreview'),
            guided(rendered, curves, start + i / fps, rig),
            211 / rig.height,
            190,
            165,
          )
          s.status('Analyzing ' + current + ' of ' + n + ' frames')
          setTag('Tracking · ' + Math.round((100 * current) / n) + '%')
          s.draw()
          await pause()
        }
      }
    }
    if (!s.active) return
    raw = samples
    fixes = []
    reference = ref
    // Filter chronologically even though tracking starts in the middle.
    const frames = retarget(ref, fps)
    clip = makeClip(field('vidName').value.trim() || 'Video motion', fps, frames)
    vid.min = String(start)
    vid.max = String(start + (n - 1) / fps)
    await seek(start)
    setBusy(false)
    review = true
    $('playReview').hidden = false
    $('playReview').innerHTML = icon('Play', 15) + ' Play preview'
    $('undoFix').hidden = false
    disable('undoFix', true)
    $('trackAgain').hidden = false
    $('videoStep').textContent = 'Review motion'
    $('trackInfo').textContent =
      'Pause and drag a joint to correct it. Changes blend into nearby frames. Adjust reference starts a new extraction.'
    $('studioApply').innerHTML = icon('Plus', 16) + ' Add clip'
    showSample(0)
    setTag('Frame 1 / ' + n)
    s.status(
      n +
        ' frames · ' +
        fps +
        ' FPS · ' +
        (auto
          ? flowFrames
            ? flowFrames + ' frames used optical flow only'
            : 'Pose tracking throughout'
          : 'Optical flow tracking'),
    )
  }
  $('studioApply').onclick = async () => {
    if (review && clip) {
      result = clip
      s.close()
      return
    }
    if (!canMove()) return
    try {
      await extract()
    } catch (e) {
      if (s.active) {
        reset()
        s.status((e as Error).message, true)
      }
    }
  }
  setBusy(true)
  s.status('Opening local video…')
  async function init() {
    const load = async () => {
      const ok = waitMedia(video, 'loadeddata', signal)
      video.src = url
      await ok
    }
    try {
      await load()
    } catch (e) {
      if (!/\.mov$/i.test(file.name) || !s.active) throw e
      URL.revokeObjectURL(url)
      url = URL.createObjectURL(file.slice(0, file.size, 'video/mp4'))
      await load()
    }
    if (!isFinite(video.duration)) {
      const done = waitMedia(video, 'seeked', signal)
      video.currentTime = 1e7
      await done
    }
    if (!Number.isFinite(video.duration) || video.duration < 0.02)
      throw Error('The browser could not read the video duration.')
    duration = video.duration
    vid.max = String(duration - 0.001)
    const scale = Math.min(1, 1024 / Math.max(video.videoWidth, video.videoHeight))
    frame = createCanvas(video.videoWidth * scale, video.videoHeight * scale)
    frame.getContext('2d', { willReadFrequently: true })!.drawImage(video, 0, 0, frame.width, frame.height)
    referenceImage = createCanvas(frame.width, frame.height)
    aspect = frame.width / frame.height
    s.setSize(frame.width, frame.height)
    field('toSec').value = String(Math.min(Math.floor(duration * 1000) / 1000, 120, 3600 / fps))
    s.status('Loading local pose model…')
    try {
      detector = await makeDetector('IMAGE')
    } catch {
      field('trackingMode').value = 'Optical flow only'
    }
    if (!s.active) {
      detector?.close()
      return
    }
    setBusy(false)
    await referenceAt(0, true)
  }
  init().catch((e) => {
    if (s.active) s.status((e as Error).message, true)
  })
  return complete
}
