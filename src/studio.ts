import { dollar as $, button, icon, escapeText } from './ui'
import { clamp, type Point } from './motion'
import './studio.css'

export const field = (id: string) => $<HTMLInputElement>(id)
export const num = (id: string) => Number(field(id).value)
export const disable = (id: string, b: boolean) => (field(id).disabled = b)
export function range(id: string, suffix: string, fn: () => void = () => {}) {
  const el = field(id)
  el.oninput = () => {
    el.style.setProperty('--fill', (100 * (+el.value - +el.min)) / (+el.max - +el.min) + '%')
    if ($(id + 'Val')) $(id + 'Val').textContent = el.value + suffix
    fn()
  }
  el.dispatchEvent(new Event('input'))
}
export function studio(title: string, filename: string, tools: string, label: string, extra = '', foot = '') {
  const dialog = document.createElement('dialog')
  dialog.className = 'studio'
  dialog.innerHTML = `<div class="dialoghead"><h3>${escapeText(title)}</h3><small>${escapeText(filename)}</small>${button('studioClose', 'X', 'Close')}</div>
   <div class="desk"><div class="workspace"><div id="workArea"><canvas id="workCanvas"></canvas>
    <div class="tools" id="magnify">${button('less', 'Minus', 'Zoom out', 14)}<button id="scale" title="Fit to view">100%</button>${button('more', 'Plus', 'Zoom in', 14)}${button('pan', 'Hand', 'Pan • hold Space and drag', 15)}</div>
    <span id="workTag" hidden></span></div>${extra}</div>
    <div class="options">${tools}</div></div>
    <div class="actions"><span id="studioStatus" role="status"></span>${foot}<button id="studioCancel">Cancel</button><button class="primary" id="studioApply">${label}${icon('ChevronRight', 16)}</button></div>`
  document.body.append(dialog)
  const close = () => dialog.close()
  $('studioClose').onclick = close
  $('studioCancel').onclick = close
  let space = false,
    hand = false,
    down = false
  const canvas = $<HTMLCanvasElement>('workCanvas'),
    ctx = canvas.getContext('2d')!
  let w = 1,
    h = 1,
    z = 1,
    px = 0,
    py = 0,
    last: Point | undefined,
    dragging = false
  function convert(e: PointerEvent | WheelEvent) {
    const b = canvas.getBoundingClientRect()
    return {
      x: (e.clientX - b.x - px - canvas.clientWidth / 2) / api.factor + w / 2,
      y: (e.clientY - b.y - py - canvas.clientHeight / 2) / api.factor + h / 2,
    }
  }
  const api = {
    dialog,
    canvas,
    ctx,
    close,
    status(s: string, bad = false) {
      $('studioStatus').textContent = s
      $('studioStatus').classList.toggle('bad', bad)
    },
    setSize(width: number, height: number) {
      w = width
      h = height
      z = 1
      px = py = 0
      draw()
    },
    get factor() {
      return Math.min(canvas.clientWidth / w, canvas.clientHeight / h) * z
    },
    get width() {
      return w
    },
    get height() {
      return h
    },
    get active() {
      return dialog.open
    },
    ondraw: (_ctx: CanvasRenderingContext2D, _scale: number) => {},
    start: (_p: Point) => {},
    move: (_p: Point, _down: boolean) => {},
    end: () => {},
    draw,
  }
  function draw() {
    if (!dialog.open || !canvas.clientWidth) return
    const d = Math.min(2, devicePixelRatio),
      W = canvas.clientWidth,
      H = canvas.clientHeight
    if (canvas.width !== Math.round(W * d) || canvas.height !== Math.round(H * d)) {
      canvas.width = Math.round(W * d)
      canvas.height = Math.round(H * d)
    }
    const s = api.factor
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.setTransform(d * s, 0, 0, d * s, (W / 2 + px - (w * s) / 2) * d, (H / 2 + py - (h * s) / 2) * d)
    ctx.save()
    api.ondraw(ctx, s)
    ctx.restore()
    $('scale').textContent = Math.round(z * 100) + '%'
  }
  function zoom(k: number, q: Point = { x: w / 2 - px / api.factor, y: h / 2 - py / api.factor }) {
    const old = api.factor
    z = clamp(z * k, 1, Math.max(24, Math.max(w, h) * 0.025))
    px += (q.x - w / 2) * (old - api.factor)
    py += (q.y - h / 2) * (old - api.factor)
    if (z === 1) px = py = 0
    draw()
  }
  $('less').onclick = () => zoom(1 / 1.5)
  $('more').onclick = () => zoom(1.5)
  $('scale').onclick = () => zoom(0)
  $('pan').onclick = () => {
    hand = !hand
    $('pan').classList.toggle('on', hand)
    canvas.style.cursor = hand ? 'grab' : 'crosshair'
  }
  canvas.onwheel = (e) => {
    e.preventDefault()
    zoom(Math.exp(-e.deltaY * 0.002), convert(e))
  }
  dialog.onkeydown = (e) => {
    if (e.code === 'Space' && !(e.target instanceof HTMLInputElement)) {
      space = true
      e.preventDefault()
    }
  }
  dialog.onkeyup = (e) => {
    if (e.code === 'Space') space = false
  }
  canvas.onpointerdown = (e) => {
    if (down) return
    canvas.setPointerCapture(e.pointerId)
    down = true
    dragging = hand || space || e.button === 1
    last = { x: e.clientX, y: e.clientY }
    if (!dragging) api.start(convert(e))
  }
  canvas.onpointermove = (e) => {
    if (dragging && last) {
      px = clamp(px + e.clientX - last.x, (-w * api.factor) / 2, (w * api.factor) / 2)
      py = clamp(py + e.clientY - last.y, (-h * api.factor) / 2, (h * api.factor) / 2)
      last = { x: e.clientX, y: e.clientY }
      draw()
    } else if (!hand && !space) api.move(convert(e), down)
  }
  canvas.onlostpointercapture = () => {
    if (down && !dragging) api.end()
    dragging = down = false
    last = undefined
  }
  canvas.onpointerleave = () => {
    if (!down) api.move({ x: -999, y: -999 }, false)
  }
  const ro = new ResizeObserver(draw)
  ro.observe(canvas)
  dialog.addEventListener(
    'close',
    () => {
      ro.disconnect()
      dialog.remove()
    },
    { once: true },
  )
  dialog.showModal()
  return api
}
