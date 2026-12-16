import { createCanvas, loadImage, type Source } from './rig'
import { type Point, clamp, distance } from './motion'
import { icon, button, dollar as $, slider, toggle, framePicker } from './ui'
import { studio, field, num, disable, range } from './studio'
import { blob, download } from './export'
import { makeDetector, readPose } from './tracking'
import type { InferenceSession } from 'onnxruntime-web'

let session: Promise<InferenceSession> | undefined
// U²-NetP accepts a 320px RGB tensor. Keep its continuous probability map
// separate from the editable alpha plane, so confidence changes are reversible.
export async function segment(image: HTMLCanvasElement) {
  const ort = await import('onnxruntime-web/wasm')
  ort.env.wasm.wasmPaths = new URL('./wasm/', document.baseURI).href
  ort.env.wasm.numThreads = 1
  session ??= ort.InferenceSession.create('./cutout.onnx', {
    executionProviders: ['wasm'],
    graphOptimizationLevel: 'all',
  }).catch((e) => {
    session = undefined
    throw e
  })
  const net = await session
  const size = 320,
    n = size * size
  const ctx = createCanvas(size).getContext('2d')!
  ctx.fillStyle = '#808080'
  ctx.fillRect(0, 0, size, size)
  ctx.drawImage(image, 0, 0, size, size)
  const data = ctx.getImageData(0, 0, size, size).data,
    input = new Float32Array(3 * n)
  const means = [0.485, 0.456, 0.406],
    sigma = [0.229, 0.224, 0.225]
  let max = 1
  for (let i = 0; i < n; i++) max = Math.max(max, data[i * 4], data[i * 4 + 1], data[i * 4 + 2])
  for (let c = 0; c < 3; c++)
    for (let i = 0; i < n; i++) input[c * n + i] = (data[i * 4 + c] / max - means[c]) / sigma[c]
  const output = await net.run(
    { [net.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, size, size]) },
    [net.outputNames[0]],
  )
  const prob = output[net.outputNames[0]].data as Float32Array
  let lo = Infinity,
    hi = -Infinity
  for (const x of prob) {
    lo = Math.min(x, lo)
    hi = Math.max(x, hi)
  }
  const small = ctx.createImageData(size, size)
  for (let i = 0; i < n; i++) small.data[4 * i + 3] = 255 * clamp((prob[i] - lo) / Math.max(1e-6, hi - lo))
  ctx.putImageData(small, 0, 0)
  const big = createCanvas(image.width, image.height).getContext('2d')!
  big.drawImage(ctx.canvas, 0, 0, image.width, image.height)
  return alphaOf(big.getImageData(0, 0, image.width, image.height))
}
const alphaOf = (im: ImageData) => {
  const a = new Uint8Array(im.width * im.height)
  for (let i = 0; i < a.length; i++) a[i] = im.data[4 * i + 3]
  return a
}
function keyColor(raw: ImageData, alpha: Uint8Array, start: number, tolerance: number, connected: boolean) {
  const w = raw.width,
    c = raw.data,
    r = c[4 * start],
    g = c[4 * start + 1],
    b = c[4 * start + 2]
  const d = (tolerance * 2.55) ** 2 * 3
  const matches = (k: number) =>
    alpha[k] && (c[4 * k] - r) ** 2 + (c[4 * k + 1] - g) ** 2 + (c[4 * k + 2] - b) ** 2 <= d
  if (!connected) {
    for (let i = 0; i < alpha.length; i++) if (matches(i)) alpha[i] = 0
    return
  }
  const queue = new Int32Array(alpha.length)
  let read = 0,
    end = 0
  function add(i: number) {
    if (matches(i)) {
      queue[end++] = i
      alpha[i] = 0
    }
  }
  add(start)
  while (read < end) {
    const k = queue[read++]
    if (k % w) add(k - 1)
    if ((k + 1) % w) add(k + 1)
    add(k + w)
    add(k - w)
  }
}
export async function cleanup(source: Source, label = 'Continue to rig', size = 128): Promise<Source | null> {
  const image = await loadImage(source.url)
  const ratio = Math.min(
    1,
    4096 / Math.max(image.width, image.height),
    Math.sqrt(12000000 / (image.width * image.height)),
  )
  const w = Math.max(1, Math.round(image.width * ratio)),
    h = Math.max(1, Math.round(image.height * ratio))
  const src = createCanvas(w, h),
    ctx = src.getContext('2d')!
  ctx.drawImage(image, 0, 0, w, h)
  const raw = ctx.getImageData(0, 0, w, h),
    original = alphaOf(raw),
    cache = createCanvas(w, h),
    out = cache.getContext('2d')!,
    im = new ImageData(raw.data.slice(), w, h)
  let alpha: Uint8Array = original.slice(),
    tool = 'wand',
    busy = false,
    ai: Uint8Array | undefined,
    aiBase: Uint8Array | undefined
  let hover: Point | undefined,
    prev: Point | undefined,
    compare = false
  const undo: Uint8Array[] = [],
    redo: Uint8Array[] = []
  const s = studio(
    'Clean up character',
    source.name,
    `
  <button id="cutAI">${icon('WandSparkles')} Auto cutout</button>
  <div id="aiOpts" hidden>${slider('cutLevel', 'Cutout threshold', 50, 1, 99)}</div>
  <div class="maskTools">
    <button class="on" id="wand">${icon('Pipette', 15)} Magic wand</button>
    <button id="key">${icon('Pipette', 15)} Color key</button>
    <button id="eraser">${icon('Eraser', 15)} Eraser</button>
    <button id="restore">${icon('Paintbrush', 15)} Restore</button>
  </div>
  <div id="keyOpts">${slider('tolerance', 'Tolerance', 12)}</div>
  <div id="brushOpts" hidden>${slider('sizePx', 'Brush size', clamp(Math.round(w * 0.023), 1, 70), 1, 180)}</div>
  <p id="cutHelp"></p>
  ${toggle('hardEdges', 'Crisp AI edges', true)}
  <hr>
  <div class="row tight">${button('cutUndo', 'Undo2', 'Undo', 16)}${button('cutRedo', 'Redo2', 'Redo', 16)}
    <button id="original">${icon('Eye', 15)} Original</button><button id="cutReset">Reset</button>
  </div>
  ${label === 'Use layer' ? '' : `<label class="setting">Frame size${framePicker('assetSize', size)}</label><small class="frameInfo">Applies to every character in this project. Save a transparent cutout at either size.</small>`}
  <div class="cutDownloads">
  <button id="saveCut" title="Save transparent PNG at the editing resolution" class="secondary">${icon('Download', 15)} ${label === 'Use layer' ? 'Save transparent PNG' : 'Full size'}</button>
  ${label === 'Use layer' ? '' : '<button id="saveFitted" class="secondary" title="Save a transparent PNG at the selected frame size"></button>'}</div>
 `,
    label,
  )
  $('workArea').classList.add('mask')
  const hints: Record<string, string> = {
    wand: 'Click a color to erase connected pixels within the tolerance.',
    key: 'Click a color to erase every match, including isolated areas.',
    eraser: 'Drag to hide pixels. Zoom in to erase a single pixel with a 1 px brush.',
    restore: 'Paint back the original pixels. Hold Space and drag to pan.',
  }
  const brush = () => tool === 'restore' || tool === 'eraser'
  const inside = (q: Point) => q.x >= 0 && q.y >= 0 && q.x < w && q.y < h
  const stats = () => {
    s.status(
      w +
        ' × ' +
        h +
        ' px' +
        (ratio < 1 ? ' · scaled for editing' : '') +
        ' · ' +
        Math.round((alpha.reduce((n, v) => n + (v === 0 ? 1 : 0), 0) * 100) / alpha.length) +
        '% transparent',
    )
  }
  function refresh() {
    for (let i = 0; i < alpha.length; i++) im.data[i * 4 + 3] = alpha[i]
    out.putImageData(im, 0, 0)
    disable('cutUndo', !undo.length || busy)
    disable('cutRedo', !redo.length || busy)
    s.draw()
  }
  function clearAI() {
    aiBase = undefined
    $('aiOpts').hidden = true
  }
  function saveState() {
    undo.push(alpha.slice())
    if (undo.length > clamp(Math.floor(64000000 / (w * h)), 3, 32)) undo.shift()
    redo.length = 0
    clearAI()
  }
  function step(back: boolean) {
    if (busy) return
    const before = (back ? undo : redo).pop()
    if (!before) return
    ;(back ? redo : undo).push(alpha)
    alpha = before
    clearAI()
    refresh()
    stats()
  }
  function setTool(id: string) {
    tool = id
    for (const name in hints) $(name).classList.toggle('on', name === tool)
    $('keyOpts').hidden = brush()
    $('brushOpts').hidden = !brush()
    $('cutHelp').textContent = hints[id]
    s.draw()
  }
  for (const id in hints) $(id).onclick = () => setTool(id)
  function paint(q: Point) {
    const width = num('sizePx'),
      radius = width * 0.5
    const a = prev || q,
      n = Math.max(1, Math.ceil(distance(q, a) / Math.max(0.45, radius * 0.5)))
    for (let j = 1; j <= n; j++) {
      const x0 = Math.floor(a.x + ((q.x - a.x) * j) / n),
        y0 = Math.floor(a.y + ((q.y - a.y) * j) / n)
      const offset = width % 2 === 0 ? 0.5 : 0
      for (let y = Math.max(0, Math.floor(y0 - radius)); y <= Math.min(h - 1, y0 + radius); y++)
        for (let x = Math.max(0, Math.floor(x0 - radius)); x <= Math.min(w - 1, x0 + radius); x++) {
          if ((x - x0 + offset) ** 2 + (y - y0 + offset) ** 2 <= radius ** 2)
            alpha[y * w + x] = tool === 'restore' ? original[y * w + x] : 0
        }
    }
    prev = q
    refresh()
  }
  s.ondraw = (c, f) => {
    c.imageSmoothingEnabled = false
    c.drawImage(compare ? src : cache, 0, 0)
    c.strokeStyle = '#a0afc344'
    c.lineWidth = 1 / f
    c.strokeRect(0, 0, w, h)
    if (hover && inside(hover) && brush()) {
      const v = num('sizePx')
      c.beginPath()
      c.arc(Math.floor(hover.x) + (v % 2) / 2, Math.floor(hover.y) + (v % 2) / 2, v / 2, 0, Math.PI * 2)
      c.lineWidth = 3 / f
      c.strokeStyle = '#12151c'
      c.stroke()
      c.lineWidth = 1.5 / f
      c.strokeStyle = tool === 'restore' ? '#65f3bf' : '#fff'
      c.stroke()
    }
  }
  s.start = (q) => {
    if (!inside(q) || busy || compare) return
    const k = Math.floor(q.y) * w + Math.floor(q.x)
    if (!brush() && !alpha[k]) {
      s.status('Click a visible pixel to sample its color.')
      return
    }
    saveState()
    if (brush()) paint(q)
    else {
      keyColor(raw, alpha, k, num('tolerance'), tool === 'wand')
      refresh()
      stats()
    }
  }
  s.move = (q, down) => {
    hover = q
    if (prev && down && !busy) paint(q)
    else s.draw()
  }
  s.end = () => {
    if (prev) stats()
    prev = undefined
  }
  function applyAI() {
    if (!ai || !aiBase) return
    const threshold = num('cutLevel') * 2.55
    for (let k = 0, crisp = field('hardEdges').checked; k < alpha.length; k++) {
      const a = ai[k] - threshold
      alpha[k] = aiBase[k] * (crisp ? Number(a >= 0) : clamp(0.5 + a / 80))
    }
    refresh()
    stats()
  }
  $('cutAI').onclick = async () => {
    if (busy) return
    busy = true
    s.status('Finding the foreground on this device…')
    const controls = s.dialog.querySelectorAll<HTMLInputElement>(
      '.options input,.options button,#studioApply',
    )
    controls.forEach((el) => (el.disabled = true))
    try {
      await new Promise((r) => setTimeout(r, 20))
      ai ??= await segment(src)
      if (!s.active) return
      if (!aiBase) {
        saveState()
        aiBase = alpha.slice()
      }
      $('aiOpts').hidden = false
      applyAI()
    } catch (e) {
      if (s.active) s.status('Cutout failed. ' + (e as Error).message, true)
    } finally {
      busy = false
      if (s.active) {
        controls.forEach((el) => (el.disabled = false))
        refresh()
      }
    }
  }
  range('tolerance', '%')
  range('sizePx', ' px')
  range('cutLevel', '%', applyAI)
  field('hardEdges').onchange = applyAI
  $('cutUndo').onclick = () => step(true)
  $('cutRedo').onclick = () => step(false)
  $('cutReset').onclick = () => {
    saveState()
    alpha = original.slice()
    refresh()
    stats()
  }
  $('original').onclick = () => {
    compare = !compare
    $('original').classList.toggle('on', compare)
    $('workTag').hidden = !compare
    $('workTag').textContent = 'Original · edits paused'
    s.draw()
  }
  if ($('saveFitted')) {
    const updateLabel = () => {
      $('saveFitted').innerHTML = icon('Download', 14) + ' ' + num('assetSize') + ' × ' + num('assetSize')
    }
    field('assetSize').onchange = updateLabel
    updateLabel()
    $('saveFitted').onclick = async () => {
      const n = num('assetSize'),
        fit = createCanvas(n),
        target = fit.getContext('2d')!
      const factor = n / Math.max(cache.width, cache.height)
      const width = Math.max(1, Math.round(cache.width * factor)),
        height = Math.max(1, Math.round(cache.height * factor))
      target.imageSmoothingEnabled = false
      target.drawImage(cache, Math.floor((n - width) / 2), Math.floor((n - height) / 2), width, height)
      download(await blob(fit), source.name.replace(/\.[^.]+$/, '') + '-' + n + 'x' + n + '.png')
    }
  }
  $('saveCut').onclick = async () =>
    download(await blob(cache), source.name.replace(/\.[^.]+$/, '') + '-cutout.png')
  s.dialog.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault()
      step(!e.shiftKey)
    }
  })
  setTool(tool)
  s.setSize(w, h)
  refresh()
  stats()
  return new Promise((resolve) => {
    let result: Source | null = null
    $('studioApply').onclick = async () => {
      if (!alpha.some((a) => a > 72)) {
        s.status('The mask is empty. Restore part of the character first.', true)
        return
      }

      const url = cache.toDataURL('image/png')
      let estimate: Point[] | undefined
      if (ai && label !== 'Use layer') {
        busy = true
        disable('studioApply', true)
        s.dialog
          .querySelectorAll<HTMLInputElement>('.options input,.options button')
          .forEach((n) => (n.disabled = true))
        s.status('Checking body landmarks…')
        let detector: Awaited<ReturnType<typeof makeDetector>> | undefined
        try {
          detector = await makeDetector('IMAGE')
          if (!s.active) return
          const marks = detector.detect(src).landmarks[0]
          if (marks?.length === 33) {
            const q = readPose(marks, w / h).points
            if (
              q.every((a) => a.score > 0.48 && a.y >= 0 && a.y < 1 && a.x >= 0 && a.x < w / h) &&
              q[3].x < q[7].x
            ) {
              const valid = q.filter((p) => {
                const x = Math.round(p.x * h),
                  y = Math.round(p.y * h),
                  r = Math.ceil(0.025 * h)
                for (let j = Math.max(0, y - r); j < Math.min(h, y + r); j++)
                  for (let i = Math.max(0, x - r); i < Math.min(w, x + r); i++)
                    if (alpha[j * w + i] > 72) return true
                return false
              })
              if (valid.length >= 17) estimate = q.map((p) => ({ x: (p.x * h) / w, y: p.y }))
            }
          }
        } catch {
          /* The silhouette estimator also supports nonhuman artwork. */
        } finally {
          detector?.close()
        }
      }
      if (!s.active) return
      result = { ...source, url, estimate, frameSize: label === 'Use layer' ? undefined : num('assetSize') }
      s.close()
    }
    s.dialog.addEventListener('close', () => resolve(result), { once: true })
  })
}
