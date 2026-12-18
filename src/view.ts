import { animalPoints, animalJoints, animalParents } from './animal'
import { Backdrop, type Scene } from './scenes'
import { geometry, type FitBox } from './export'
import { drawLandmarks } from './calibration'
import { type Point, type Pose, solve, clamp, joints } from './motion'
import { createCanvas, type Rig } from './rig'
import type { Tracker } from './tracking'
import { dollar as $ } from './ui'

const mint = '#60ebc6'
function circle(ctx: CanvasRenderingContext2D, q: Point, r: number, color: string, stroke = '', lw = 1) {
  ctx.beginPath()
  ctx.arc(q.x, q.y, r, 0, Math.PI * 2)
  if (color) {
    ctx.fillStyle = color
    ctx.fill()
  }
  if (stroke) {
    ctx.strokeStyle = stroke
    ctx.lineWidth = lw
    ctx.stroke()
  }
}
function line(ctx: CanvasRenderingContext2D, a: Point, b: Point, c: string, w: number) {
  ctx.beginPath()
  ctx.moveTo(a.x, a.y)
  ctx.lineTo(b.x, b.y)
  ctx.strokeStyle = c
  ctx.lineWidth = w
  ctx.stroke()
}
function prepare(el: HTMLCanvasElement) {
  const d = Math.min(2, devicePixelRatio),
    w = el.clientWidth,
    h = el.clientHeight
  if (el.width !== Math.round(d * w) || el.height !== Math.round(h * d)) {
    el.width = Math.round(w * d)
    el.height = Math.round(h * d)
  }
  const ctx = el.getContext('2d')!
  ctx.setTransform(d, 0, 0, d, 0, 0)
  ctx.clearRect(0, 0, w, h)
  return { ctx, w, h, d }
}
function skeleton(
  ctx: CanvasRenderingContext2D,
  q: Point[],
  edit: boolean,
  hover: number,
  monitor = false,
  scores?: number[],
  threshold = 0,
) {
  ctx.save()
  ctx.lineCap = 'round'
  if (monitor) {
    ctx.shadowColor = '#45f6ce66'
    ctx.shadowBlur = 7
  }
  for (let i = 1; i < q.length; i++) {
    const a = q[animalParents[i]],
      b = q[i]
    if (!monitor) line(ctx, a, b, '#0c1a24bb', 5.5)
    const col = scores && scores[i] < threshold ? '#99a5ad7a' : monitor ? '#5ddcbe' : mint
    line(ctx, a, b, col, monitor ? 2.2 : 2.6)
  }
  for (let i = 0; i < q.length; i++) {
    const a = q[i],
      highlight = i === hover
    if (monitor && i === 2) {
      circle(ctx, a, Math.max(5, Math.abs(q[1].y - a.y) * 0.63), '#173635', mint, 2.1)
      continue
    }
    if (highlight) circle(ctx, a, 12, '#60ebc663')
    circle(
      ctx,
      a,
      monitor ? 3.1 : edit ? 5.8 : 4.3,
      scores && scores[i] < threshold ? '#87939d' : edit ? (highlight ? 'white' : mint) : '#e4fff9',
      monitor ? '#166254' : '#183a3c',
      monitor ? 1.1 : 1.8,
    )
    if (edit) circle(ctx, a, 2, '#23554f')
  }
  ctx.restore()
}
function grid(ctx: CanvasRenderingContext2D, w: number, h: number, cx: number, ground: number, gap: number) {
  const x0 = (((Math.round(cx) % gap) + gap) % gap) + 0.5,
    y0 = (((Math.round(ground) % gap) + gap) % gap) + 0.5
  ctx.beginPath()
  for (let x = x0; x < w; x += gap) {
    ctx.moveTo(x, 0)
    ctx.lineTo(x, h)
  }
  for (let y = y0; y < h; y += gap) {
    ctx.moveTo(0, y)
    ctx.lineTo(w, y)
  }
  ctx.strokeStyle = '#ffffff10'
  ctx.lineWidth = 1
  ctx.stroke()
  ctx.beginPath()
  for (let x = x0; x < w; x += gap)
    for (let y = y0; y < h; y += gap) {
      if (Math.round((x - cx) / gap) % 4 === 0 && Math.round((y - ground) / gap) % 4 === 0) {
        ctx.moveTo(x - 3.5, y)
        ctx.lineTo(x + 3.5, y)
        ctx.moveTo(x, y - 3.5)
        ctx.lineTo(x, y + 3.5)
      }
    }
  ctx.strokeStyle = '#ffffff42'
  ctx.stroke()
  const y = Math.floor(ground) + 0.5
  const grad = ctx.createLinearGradient(0, 0, w, 0)
  grad.addColorStop(0, '#9eafca0d')
  grad.addColorStop(0.5, '#96a8c260')
  grad.addColorStop(1, '#9eafca0d')
  ctx.fillStyle = grad
  ctx.fillRect(0, Math.floor(y), w, 1)
}
export class View {
  el = $<HTMLCanvasElement>('art')
  feed = $<HTMLCanvasElement>('feed')
  scratch = createCanvas(1)
  scene: Scene = 'crimson'
  backdrop = new Backdrop()
  box?: { rig: Rig; bounds: FitBox }
  frameSize = 128
  zoom = 1
  pan = { x: 0, y: 0 }
  grid = true
  onion = false
  bones = false
  editing = false
  painting = false
  hover = -1
  brush = { x: -1000, y: 0, r: 1 }
  points: Point[] = []
  scale = 1
  cx = 0
  cy = 0
  draw(rig: Rig, pose: Pose, prev: Pose | null, next: Pose | null, live: boolean) {
    const { ctx, w, h } = prepare(this.el)
    if (!w || !h) return
    const r = rig.joints,
      A = rig.height,
      full = (rig.box.r - rig.box.l + 1) / rig.height
    const scenic = !this.editing && this.scene !== 'studio' && this.scene !== 'transparent'
    const n = this.frameSize
    const layout =
      !live && this.box?.rig === rig
        ? geometry({ w: n, h: n }, this.box.bounds, rig)
        : { ox: Math.round(n / 2), oy: Math.round(n / 2), scale: (n * 0.745) / A }
    // A small sprite occupies fewer world pixels on the same platform.
    // For the two inspection modes, fit the sprite to the viewport.
    const worldHeight = Math.max(180, Math.round(n * 1.41))
    const unit = h / worldHeight
    const inspection = Math.min(
      (h * ((live ? 0.56 : 0.648) * A)) / rig.upright,
      (w * 0.81) / Math.max(0.98, full),
    )
    const step = (scenic ? unit : inspection / (layout.scale * A)) * this.zoom
    const size = this.editing
      ? Math.min(h * 0.69, (w * 0.81) / Math.max(0.98, full)) * this.zoom
      : step * layout.scale * A
    const scale = size / A
    const center = 0.5
    const cx = w * center + this.pan.x
    const level = Math.round(worldHeight * 0.805) * unit
    const cy =
      this.pan.y +
      (scenic
        ? level - Math.round(layout.scale * rig.footLine) * step
        : h * (this.editing ? 0.495 : 0.492) +
          (this.editing ? 0 : ((rig.upright / 2 - rig.footLine) / A) * size))
    const ground = scenic ? level + this.pan.y : cy + scale * rig.footLine
    if (scenic) this.backdrop.draw(this.scene, w, h, unit, level)
    else if (this.backdrop.key) {
      this.backdrop.canvas.width = 1
      this.backdrop.canvas.removeAttribute('style')
      this.backdrop.key = ''
    }
    this.cx = cx
    this.cy = cy
    this.scale = scale
    if (this.grid) grid(ctx, w, h, cx, ground, Math.round(32 * clamp(this.zoom, 0.6, 1.5)))
    if (!this.editing && this.scene !== 'transparent') {
      ctx.save()
      if (this.scene === 'garden') ctx.globalAlpha = 0.22
      ctx.translate(cx, ground)
      ctx.scale(1, 0.112)
      const shadow = ctx.createRadialGradient(0, 0, 0, 0, 0, size * 0.32)
      shadow.addColorStop(0, '#000000b0')
      shadow.addColorStop(0.64, '#00000069')
      shadow.addColorStop(1, '#00000000')
      circle(ctx, { x: 0, y: 0 }, size * 0.32, '')
      ctx.fillStyle = shadow
      ctx.fill()
      ctx.restore()
    }
    ctx.imageSmoothingEnabled = false
    if (this.editing) {
      const x = cx - rig.box.cx * scale,
        y = cy - rig.box.cy * scale
      ctx.drawImage(rig.image, x, y, rig.w * scale, rig.h * scale)
      if (this.painting) {
        ctx.globalAlpha = 0.62
        ctx.drawImage(rig.mask, x, y, rig.w * scale, rig.h * scale)
        ctx.globalAlpha = 1
        circle(ctx, this.brush, this.brush.r, '#ffffff18', '#ffffffdf', 1.4)
      }
      this.points = r.map((a) => ({ x: x + a.x * scale, y: y + a.y * scale }))
    } else {
      // Use the very same sample spacing, integer pivot and frame crop as
      // the PNG renderer. Give unrecorded live input extra room to move.
      const extent = live || !this.box ? n : 0
      const side = n + extent * 2,
        ox = layout.ox + extent,
        oy = layout.oy + extent
      const s = this.scratch
      if (s.width !== side) {
        s.width = side
        s.height = side
      }
      const x0 = scenic ? Math.round(cx / unit) * unit : cx
      const render = (p: Pose, opacity: number) => {
        const points = rig.render(s, p, layout.scale, ox, oy)
        if (this.scene === 'garden' && opacity === 1) {
          ctx.save()
          ctx.beginPath()
          ctx.rect(0, level, w, h - level)
          ctx.clip()
          ctx.globalAlpha = 0.18
          ctx.translate(0, level * 2)
          ctx.scale(1, -1)
          ctx.drawImage(s, x0 - ox * step, cy - oy * step, side * step, side * step)
          ctx.restore()
        }
        ctx.globalAlpha = opacity
        ctx.drawImage(s, x0 - ox * step, cy - oy * step, side * step, side * step)
        return points.map((a) => ({
          x: x0 + (a.x - ox) * step,
          y: cy + (a.y - oy) * step,
        }))
      }
      if (this.onion) {
        if (prev) render(prev, 0.19)
        if (next) render(next, 0.12)
      }
      this.points = render(pose, 1)
    }
    if (!this.painting && (this.editing || this.bones)) skeleton(ctx, this.points, this.editing, this.hover)
    $('jointLabel').hidden = !this.editing || this.hover < 0
    if (this.editing && this.hover >= 0) {
      const q = this.points[this.hover]
      Object.assign($('jointLabel').style, { left: q.x + 'px', top: q.y - 15 + 'px' })
      $('jointLabel').textContent = (rig.source.animal ? animalJoints : joints)[this.hover]
    }
  }
  monitor(tracker: Tracker, live: boolean, mirror: boolean, threshold: number, pose: Pose, rig: Rig) {
    const { ctx, w, h } = prepare(this.feed)
    if (!w || !h) return
    if (live) {
      const v = tracker.video
      if (v.readyState < 2) return
      const scale = Math.min(w / v.videoWidth, h / v.videoHeight)
      const W = v.videoWidth * scale,
        H = v.videoHeight * scale,
        x = (w - W) / 2,
        y = (h - H) / 2
      ctx.save()
      if (mirror) {
        ctx.translate(w, 0)
        ctx.scale(-1, 1)
      }
      ctx.drawImage(v, x, y, W, H)
      ctx.restore()
      if (tracker.sample?.landmarks) drawLandmarks(ctx, tracker.sample.landmarks, H, threshold, 2.25, x, y)
      return
    }
    if (rig.source.animal) {
      const scale = Math.min(w / 148, h / 112)
      const q = animalPoints(rig.joints, pose).map((p) => ({
        x: w / 2 + (p.x - rig.joints[0].x - 10) * scale,
        y: h / 2 + (p.y - rig.joints[0].y + 6) * scale,
      }))
      skeleton(ctx, q, false, -1, true)
      return
    }
    const pts = [
      [0, 0],
      [0, -35],
      [0, -48],
      [-16, -33],
      [-23, -12],
      [-30, 4],
      [-33, 10],
      [16, -33],
      [23, -12],
      [30, 4],
      [33, 10],
      [-11, 0],
      [-16, 27],
      [-22, 52],
      [-29, 54],
      [11, 0],
      [16, 27],
      [22, 52],
      [29, 54],
    ].map(([x, y]) => ({ x, y }))
    const scale = Math.min(h / 141, w / 162)
    const q = solve(pts, pose, 107).map((a) => ({
      x: w * 0.5 + (mirror ? 1 : -1) * a.x * scale,
      y: h * 0.51 + a.y * scale,
    }))
    skeleton(ctx, q, false, -1, true)
  }
}
export function thumbnail(rig: Rig, p: Pose, side = 140, scale = 0.88) {
  const canvas = createCanvas(side)
  rig.render(
    canvas,
    p,
    (side * scale) / rig.height,
    side * (rig.source.animal ? 0.42 : 0.5),
    side * (0.5 + clamp(-p[1] * 0.55, -0.08, 0.13)),
  )
  return canvas
}
