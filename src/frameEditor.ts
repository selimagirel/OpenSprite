import { animalJoints, animalParents } from './animal'
import { angle, clamp, distance, joints, wrap, type Clip, type Point, type Pose } from './motion'
import { changePose, changeRange, editable, type Selection, type Operation } from './frames'
import { createCanvas, type Rig } from './rig'
import { field, num, disable, studio } from './studio'
import { button, dollar as $, icon, slider, toggle } from './ui'
import './frames.css'

export function editFrames(
  rig: Rig,
  source: Clip,
  start: number,
  size: number,
  apply: (c: Clip, i: number) => void,
) {
  const labels = rig.source.animal ? animalJoints : joints
  const ui = studio(
    'Edit frames',
    source.name,
    `
 <div class="frameTitle"><h4>Pose</h4>${button('poseUndo', 'Undo2', 'Undo edit', 16)}${button('poseRedo', 'Redo2', 'Redo edit', 16)}</div>
 <p>Drag a joint to rotate its bone. Drag the pelvis to move the whole sprite.</p>
 <select id="poseJoint" aria-label="Joint">${labels.map((s, i) => `<option value="${i}">${s}</option>`).join('')}</select>
 <div id="turn">${slider('rotation', 'Rotation', 0, -180, 180)}</div>
 <div id="shift">${slider('offsetX', 'Horizontal', 0, -50, 50)}${slider('offsetY', 'Vertical', 0, -50, 50)}</div>
 <div class="frameView">${toggle('poseBones', 'Joints', true)}${toggle('poseOnion', 'Onion skin', false)}</div>
 <hr>
 <div class="frameTitle"><h4 id="rangeLabel">Selection</h4></div>
 <div class="rangeActions"><button class="secondary" id="poseDuplicate">${icon('Copy', 15)}Duplicate</button>
 <button class="secondary" id="poseSmooth" title="Replace the selection with evenly spaced poses between its neighbors">${icon('WandSparkles', 15)}Smooth</button>
 <button class="secondary" id="poseDelete">${icon('Trash2', 15)}Delete frames</button></div>
 <small>Shift-click to select a range. Smooth replaces it with poses between the two neighboring frames.${source.blend ? ' Applying edits keeps the blended poses and resets loop blend to zero.' : ''}</small>
 `,
    'Apply edits',
    `<div class="frameNav">${button('posePrev', 'StepBack', 'Previous frame')}${button('posePlay', 'Play', 'Preview clip', 16, 'primary')}${button('poseNext', 'StepForward', 'Next frame')}<strong id="poseNumber"></strong><input type="range" id="poseSeek" aria-label="Frame" step="1"></div><div id="poseStrip"></div>`,
  )
  ui.dialog.classList.add('frameEditor')
  $('workArea').classList.add('mask')
  const initial = editable(source)
  let state: Selection = { clip: initial, index: start, anchor: start }
  const history: Selection[] = [],
    future: Selection[] = []
  let joint = 0,
    points: Point[] = [],
    hover = -1
  let drag: { origin: Point; parent: Point; before: Selection } | undefined
  let sliding: Selection | undefined
  let raf = 0,
    clock = 0
  const res = clamp(size, 96, 320)
  const layer = createCanvas(res * 2, res * 2)
  const scale = (res * 0.74) / rig.height
  const ox = res * (rig.source.animal ? 0.94 : 1),
    oy = res * 1.05
  const channel = () => (joint === 1 ? 19 : joint >= 19 ? joint + 2 : joint)
  const seek = field('poseSeek')
  const active = () => state.clip.frames[state.index]
  const selected = () => Math.abs(state.index - state.anchor) + 1
  const shown = new WeakMap<HTMLCanvasElement, Pose>()
  const strip = $('poseStrip')
  function filmstrip() {
    const { clip: c, index, anchor } = state
    const n = Math.min(c.end - c.start + 1, Math.max(3, Math.floor(strip.clientWidth / 58)))
    const first = clamp(index - Math.floor(n / 2), c.start, c.end - n + 1)
    // Reuse the visible thumbnail canvases, even for long camera takes.
    for (const tile of Array.from(strip.children)) {
      const i = Number((tile as HTMLElement).dataset.index)
      if (i < first || i >= first + n) tile.remove()
    }
    for (let i = first; i < first + n; i++) {
      const at = strip.children[i - first] as HTMLButtonElement | undefined
      let b = at
      if (!b || Number(b.dataset.index) !== i) {
        b = document.createElement('button')
        b.dataset.index = String(i)
        b.title = 'Frame ' + (i + 1)
        b.setAttribute('aria-label', b.title)
        b.append(createCanvas(76), String(i + 1))
        b.onclick = (e) => go(i, e.shiftKey)
        strip.insertBefore(b, at || null)
      }
      b.setAttribute('aria-pressed', String(i >= Math.min(index, anchor) && i <= Math.max(index, anchor)))
      b.classList.toggle('current', i === index)
      const canvas = b.firstElementChild as HTMLCanvasElement
      if (shown.get(canvas) !== c.frames[i]) {
        rig.render(canvas, c.frames[i], 53 / rig.height, rig.source.animal ? 34 : 39, 41)
        shown.set(canvas, c.frames[i])
      }
    }
  }
  function draw(ctx: CanvasRenderingContext2D, z: number) {
    const { index, clip: c } = state
    ctx.imageSmoothingEnabled = false
    const render = (i: number, alpha: number) => {
      const pts = rig.render(layer, c.frames[i], scale, ox, oy)
      ctx.globalAlpha = alpha
      ctx.drawImage(layer, -res / 2, -res / 2)
      return pts.map((p) => ({ x: p.x - res / 2, y: p.y - res / 2 }))
    }
    if (field('poseOnion').checked && c.end > c.start) {
      render(index === c.start ? c.end : index - 1, 0.21)
      if (c.end - c.start > 1) render(index === c.end ? c.start : index + 1, 0.15)
    }
    points = render(index, 1)
    if (!field('poseBones').checked) return
    ctx.lineCap = 'round'
    ctx.beginPath()
    for (let i = 1; i < points.length; i++) {
      const a = points[animalParents[i]],
        b = points[i]
      ctx.moveTo(a.x, a.y)
      ctx.lineTo(b.x, b.y)
    }
    ctx.lineWidth = 4 / z
    ctx.strokeStyle = '#081b24bc'
    ctx.stroke()
    ctx.lineWidth = 1.75 / z
    ctx.strokeStyle = '#64e9c9'
    ctx.stroke()
    for (const [i, a] of points.entries()) {
      ctx.fillStyle = i === joint ? '#ffce70' : i === hover ? 'white' : '#6dfbd9'
      ctx.strokeStyle = '#092825'
      ctx.beginPath()
      ctx.arc(a.x, a.y, (i === joint || i === hover ? 6 : 4.5) / z, 0, 2 * Math.PI)
      ctx.fill()
      ctx.stroke()
    }
  }
  function show(id: string, value: number, unit: string) {
    const el = field(id)
    el.value = String(Math.round(value))
    $(id + 'Val').textContent = el.value + unit
    el.style.setProperty('--fill', (100 * (+el.value - +el.min)) / (+el.max - +el.min) + '%')
  }
  function controls() {
    $('turn').hidden = !joint
    $('shift').hidden = !!joint
    field('poseJoint').value = String(joint)
    if (joint) show('rotation', (wrap(active()[channel()]) * 180) / Math.PI, '°')
    else {
      show('offsetX', active()[0] * 100, '%')
      show('offsetY', active()[1] * 100, '%')
    }
    $('workTag').hidden = !field('poseBones').checked
    $('workTag').textContent = labels[hover >= 0 ? hover : joint]
    ui.draw()
  }
  function refresh() {
    const { clip: c, index, anchor } = state
    const n = selected(),
      count = c.end - c.start + 1
    seek.min = String(c.start)
    seek.max = String(c.end)
    seek.value = String(index)
    seek.style.setProperty('--fill', (100 * (index - c.start)) / Math.max(count - 1, 1) + '%')
    $('poseNumber').textContent = index + 1 + ' / ' + c.frames.length
    $('rangeLabel').textContent =
      n === 1
        ? 'Frame ' + (index + 1)
        : 'Frames ' + (Math.min(index, anchor) + 1) + ' – ' + (Math.max(index, anchor) + 1)
    $('poseDelete').innerHTML = icon('Trash2', 15) + (n === 1 ? 'Delete frame' : 'Delete ' + n + ' frames')
    disable('poseDelete', n === count)
    disable('poseDuplicate', n + c.frames.length > 3600)
    disable('poseSmooth', count - n < 2)
    disable('poseUndo', !history.length)
    disable('poseRedo', !future.length)
    disable('studioApply', c === initial)
    ui.status(
      count +
        ' exported frame' +
        (count === 1 ? '' : 's') +
        ' · ' +
        c.fps +
        ' FPS · ' +
        (count / c.fps).toFixed(2) +
        's',
    )
    filmstrip()
    controls()
  }
  function pause() {
    cancelAnimationFrame(raf)
    raf = 0
    $('posePlay').innerHTML = icon('Play', 16)
  }
  function go(i: number, extend = false) {
    pause()
    const c = state.clip
    const index = clamp(i, c.start, c.end)
    state = { clip: c, index, anchor: extend ? state.anchor : index }
    refresh()
  }
  function step(n: number, extend = false) {
    const { index, clip: c } = state
    const i = index + n
    go(extend ? i : i > c.end ? c.start : i < c.start ? c.end : i, extend)
  }
  function record(before: Selection) {
    if (before.clip !== state.clip) {
      history.push(before)
      if (history.length > 80) history.shift()
      future.length = 0
    }
    refresh()
  }
  function edit(op: Operation) {
    pause()
    const before = state
    state = changeRange(state, op)
    record(before)
  }
  function undo(redo = false) {
    pause()
    const prior = (redo ? future : history).pop()
    if (!prior) return
    ;(redo ? history : future).push(state)
    state = prior
    refresh()
  }
  function hit(q: Point) {
    let best = 12 / ui.factor,
      k = -1
    if (field('poseBones').checked)
      points.forEach((p, i) => {
        const d = distance(p, q)
        if (d < best) {
          best = d
          k = i
        }
      })
    return k
  }
  ui.start = (q) => {
    pause()
    const i = hit(q)
    if (i < 0) return
    joint = i
    hover = i
    drag = { before: state, origin: q, parent: points[animalParents[i]] }
    controls()
  }
  ui.move = (q, down) => {
    if (down && drag) {
      const { before, origin, parent } = drag
      const pose = before.clip.frames[before.index].slice()
      if (!joint) {
        pose[0] = clamp(pose[0] + (q.x - origin.x) / (scale * rig.height), -0.5, 0.5)
        pose[1] = clamp(pose[1] + (q.y - origin.y) / (scale * rig.height), -0.5, 0.5)
      } else if (distance(parent, q) > 1 / ui.factor) {
        const i = channel()
        pose[i] = wrap(pose[i] + angle(parent, q) - angle(parent, origin))
      }
      state = changePose(before, pose)
      controls()
    } else if (!down) {
      const i = hit(q)
      if (i === hover) return
      hover = i
      ui.canvas.style.cursor = i < 0 ? 'crosshair' : i === 0 ? 'move' : 'grab'
      controls()
    }
  }
  ui.end = () => {
    if (drag) record(drag.before)
    drag = undefined
  }
  for (const [k, id] of ['offsetX', 'offsetY', 'rotation'].entries()) {
    field(id).oninput = () => {
      pause()
      sliding ??= state
      const pose = active().slice()
      if (k === 2) pose[channel()] = (num(id) * Math.PI) / 180
      else pose[k] = num(id) / 100
      state = changePose(state, pose)
      controls()
    }
    field(id).onchange = () => {
      if (sliding) record(sliding)
      sliding = undefined
    }
  }
  field('poseJoint').onchange = () => {
    pause()
    joint = num('poseJoint')
    hover = -1
    controls()
  }
  for (const id of ['poseBones', 'poseOnion']) field(id).onchange = controls
  $('poseUndo').onclick = () => undo()
  $('poseRedo').onclick = () => undo(true)
  $('poseDuplicate').onclick = () => edit('duplicate')
  $('poseDelete').onclick = () => edit('delete')
  $('poseSmooth').onclick = () => edit('smooth')
  $('poseNext').onclick = (e) => step(1, e.shiftKey)
  $('posePrev').onclick = (e) => step(-1, e.shiftKey)
  seek.oninput = () => go(num('poseSeek'))
  function play(now: number) {
    if (!ui.active) return
    const c = state.clip,
      ms = 1000 / c.fps,
      n = Math.floor((now - clock) / ms)
    if (n > 0) {
      clock += n * ms
      const i = c.start + ((state.index - c.start + n) % (c.end - c.start + 1))
      state = { clip: c, index: i, anchor: i }
      refresh()
    }
    raf = requestAnimationFrame(play)
  }
  $('posePlay').onclick = () => {
    if (raf) return pause()
    $('posePlay').innerHTML = icon('Pause', 16)
    clock = performance.now()
    raf = requestAnimationFrame(play)
  }
  ui.dialog.addEventListener('keydown', (e) => {
    if (drag || sliding) return
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') undo(e.shiftKey)
    else if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight')
      step(e.key === 'ArrowRight' ? 1 : -1, e.shiftKey)
    else if (e.key === 'Delete' || e.key === 'Backspace') edit('delete')
    else return
    e.preventDefault()
  })
  $('studioApply').onclick = () => {
    apply(state.clip, state.index)
    ui.close()
  }
  const observer = new ResizeObserver(filmstrip)
  observer.observe(strip)
  ui.dialog.addEventListener(
    'close',
    () => {
      cancelAnimationFrame(raf)
      observer.disconnect()
    },
    { once: true },
  )
  ui.ondraw = draw
  ui.setSize(res, res)
  refresh()
}
