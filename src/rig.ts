import { loadCels, readCel } from './cels'
import { celPose } from './motion'
import { heroTile, heroRegion, coatLining, drawCord } from './heroes'
import { animalRest, animalPoints, paintAnimal, span, type Species } from './animal'
import { drawAccessory } from './guide'
import {
  strideView,
  kai,
  angle,
  clamp,
  distance,
  midpoint,
  parents,
  solve,
  type Point,
  type Pose,
} from './motion'

export const parts = [
  'Auto',
  'Head',
  'Torso',
  'Left arm',
  'Right arm',
  'Left leg',
  'Right leg',
  'Left upper arm',
  'Left forearm',
  'Left hand',
  'Right upper arm',
  'Right forearm',
  'Right hand',
  'Left thigh',
  'Left shin',
  'Left foot',
  'Right thigh',
  'Right shin',
  'Right foot',
  'Back accessory',
]
const assigned = [0, 2, 1, 4, 8, 12, 16, 4, 5, 6, 8, 9, 10, 12, 13, 14, 16, 17, 18, 1]
const groups = [0, 2, 1, 3, 4, 5, 6, 3, 3, 3, 4, 4, 4, 5, 5, 5, 6, 6, 6, 7]
export type Source = {
  name: string
  url: string
  part: number
  estimate?: Point[]
  frameSize?: number
  image?: Blob
  cell?: number
  pivots?: Point[]
}
export type Stroke = { part: number; radius: number; points: Point[] }
export type Character = {
  animal?: Species
  strokes?: Stroke[]
  name: string
  sources: Source[]
  rig: Point[]
}
type Layer = { data: ImageData; part: number }
export const createCanvas = (w: number, h = w) => {
  const c = document.createElement('canvas')
  c.width = Math.ceil(w)
  c.height = Math.ceil(h)
  return c
}
export function loadImage(url: string) {
  return new Promise<HTMLImageElement>((res, rej) => {
    const i = new Image()
    i.onload = () => res(i)
    i.onerror = () => rej(Error('The image could not be opened.'))
    i.src = url
  })
}
const pt = (x: number, y: number) => ({ x, y })
const dot = (x: number, y: number, a: Point, b: Point) =>
  clamp(
    ((x - a.x) * (b.x - a.x) + (y - a.y) * (b.y - a.y)) / Math.max(1, (b.x - a.x) ** 2 + (b.y - a.y) ** 2),
  )
const dist = (x: number, y: number, a: Point, b: Point) => {
  const t = dot(x, y, a, b)
  return (x - a.x - t * (b.x - a.x)) ** 2 + (y - a.y - t * (b.y - a.y)) ** 2
}
function bounds(data: ImageData) {
  const w = data.width,
    h = data.height
  let l = w,
    r = 0,
    t = h,
    b = 0
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (data.data[4 * (y * w + x) + 3] > 72) {
        l = Math.min(l, x)
        r = Math.max(r, x)
        t = Math.min(t, y)
        b = Math.max(b, y)
      }
  return { l, r, t, b, cx: (l + r) / 2, cy: (t + b) / 2 }
}
// Analyze the occupied horizontal runs. A persistent central gap locates the crotch.
// Outlying runs let arms and feet follow an A pose or a T pose.
export function infer(source: ImageData, layers: Layer[] = []): Point[] {
  const { l, r, t, b, cx } = bounds(source),
    w = r - l + 1,
    h = b - t + 1
  if (w < 3 || h < 4) throw Error('Choose a visible character on a transparent background.')
  const at = (y: number) => Math.round(t + y * (h - 1))
  function runs(y: number) {
    const row: { l: number; r: number; c: number; w: number }[] = []
    for (let x = l; x <= r; ) {
      if (source.data[(y * source.width + x) * 4 + 3] < 80) {
        x++
        continue
      }
      const st = x++
      while (x <= r && source.data[(y * source.width + x) * 4 + 3] >= 80) x++
      if (x - st >= Math.max(1, h * 0.009)) row.push({ l: st, r: x - 1, c: (st + x - 1) / 2, w: x - st })
    }
    return row
  }
  let center = cx
  const mid = runs(at(0.49)).sort((a, b) => b.w - a.w)[0]
  if (mid && mid.w > w * 0.17) center = mid.c
  let neck = 0.225,
    span = Infinity,
    tee = -1
  for (let i = 13; i < 35; i++) {
    const a = runs(at(i / 100)).find((a) => a.l <= center && a.r >= center)
    if (a && a.w > h * 0.7) tee = i / 100
    if (a && a.w < span) {
      neck = i / 100
      span = a.w
    }
  }
  let split = 0.56
  for (let i = 43; i < 72; i++) {
    const n = runs(at(i / 100))
    if (
      n.some((v) => v.c < center) &&
      n.some((v) => v.c > center) &&
      !n.some((v) => center >= v.l && center <= v.r)
    ) {
      split = i / 100
      break
    }
  }
  const hip = split - 0.057,
    sh = tee > 0 ? tee - 0.02 : Math.min(hip - 0.07, neck + 0.08)
  const body = clamp(mid?.w || h * 0.19, Math.min(h * 0.13, w * 0.48), Math.min(w * 0.61, h * 0.29))
  const rig = [pt(center, at(hip)), pt(center, at(neck)), pt(center, at(neck * 0.49))]
  for (const sign of [-1, 1]) {
    const arm = (d: number) =>
      runs(at(d))
        .filter((s) => (s.c - center) * sign > body * 0.48)
        .sort((a, b) => sign * (b.c - a.c))[0]
    let tip = hip + 0.06,
      hand = center + sign * Math.min(w * 0.42, h * 0.22)
    for (let i = Math.round(sh * 100); i <= Math.min(72, Math.round(hip * 100 + 18)); i++) {
      const a = arm(i / 100)
      if (a && (a.c - center) * sign > body * 0.63) {
        tip = i / 100
        hand = a.c
      }
    }
    const shoulder = pt(center + sign * body * 0.49, at(sh))
    if (tee > 0) {
      tip = sh
      hand = sign < 0 ? l + w * 0.04 : r - w * 0.04
    }
    const palm = pt(hand, at(tip - 0.016))
    const elbow = midpoint(shoulder, palm)
    const side = arm((sh + tip) * 0.5)
    if (side && Math.abs(side.c - elbow.x) < h * 0.093 && tip - sh > 0.14) elbow.x = side.c
    rig.push(shoulder, elbow, pt(0.72 * palm.x + 0.28 * elbow.x, 0.72 * palm.y + 0.28 * elbow.y), palm)
  }
  for (const sign of [-1, 1]) {
    const side = (d: number) =>
      runs(at(d)).find((a) => (a.c - center) * sign > 0)?.c ?? center + sign * Math.min(w * 0.25, h * 0.124)
    const knee = (split + 0.932) * 0.5
    rig.push(
      pt(center + sign * body * 0.26, at(hip)),
      pt(side(knee), at(knee)),
      pt(side(0.918), at(0.918)),
      pt(side(0.97) + sign * 0.022 * h, at(0.97)),
    )
  }
  for (const { data, part } of layers) {
    const { l, r, t, b, cx, cy } = bounds(data),
      i = assigned[part]
    if (!part || part === 19 || r < l) continue
    if (part === 1) {
      rig[2] = pt(cx, cy)
      rig[1] = pt(cx, b)
    } else if (part === 2) {
      rig[0] = pt(cx, b)
      rig[1] = pt(cx, t)
    } else if (part <= 6) {
      const horizontal = r - l > b - t,
        sign = cx < center ? -1 : 1
      for (let j = 0; j < 4; j++) {
        const a = [0.1, 0.49, 0.84, 0.95][j]
        rig[i - 1 + j] = horizontal
          ? pt(sign > 0 ? l + a * (r - l) : r - a * (r - l), cy)
          : pt(cx, t + a * (b - t))
      }
    } else if (i % 4 === 2) rig[i] = pt(cx, cy)
    else {
      const horizontal = r - l > b - t,
        sign = cx < center ? -1 : 1
      rig[i - 1] = horizontal ? pt(sign > 0 ? l : r, cy) : pt(cx, t)
      rig[i] = horizontal ? pt(sign > 0 ? r : l, cy) : pt(cx, b)
    }
  }
  return rig
}
// Single-image segmentation can leave a small patch of clothing assigned to
// a nearby hand across a transparent gap. Reconnect islands to their strongest
// shared boundary, keeping disconnected accessories with no neighbors intact.
function reconnect(labels: Uint8Array, w: number) {
  const ids = new Int32Array(labels.length),
    queue = new Int32Array(labels.length)
  const sizes = [0],
    largest = new Int32Array(8),
    neighbors: number[][] = [[]]
  const steps = [-1, 1, -w, w]
  for (let k = 0; k < labels.length; k++) {
    if (!labels[k] || ids[k]) continue
    const g = labels[k],
      id = sizes.length,
      touch = Array(8).fill(0)
    let start = 0,
      end = 1
    queue[0] = k
    ids[k] = id
    while (start < end) {
      const pos = queue[start++]
      for (let i = 0; i < 4; i++) {
        if ((i === 0 && pos % w === 0) || (i === 1 && pos % w === w - 1)) continue
        const v = pos + steps[i],
          value = labels[v]
        if (value && value !== g) touch[value]++
        if (value === g && !ids[v]) {
          ids[v] = id
          queue[end++] = v
        }
      }
    }
    sizes.push(end)
    neighbors.push(touch)
    if (sizes[largest[g]] < end) largest[g] = id
  }
  const relabel = neighbors.map((row, id) => row.indexOf(Math.max(...row)))
  for (let k = 0; k < labels.length; k++) {
    const g = labels[k],
      id = ids[k],
      to = relabel[id]
    if (g && id !== largest[g] && to > 0 && sizes[id] < sizes[largest[g]] * 0.42) labels[k] = to
  }
}
export const colorCodes = ['', '#4ee6c2', '#ffd46d', '#ef8eb2', '#94a6ff', '#ff9068', '#65caff', '#b385f8']
type Node = { x: number; y: number; u: number; v: number; i: number; j: number; t: number }
type Triangle = [Node, Node, Node]
type Mesh = { profileArt?: Uint32Array; data: Uint32Array; group: number; nodes: Node[]; tri: Triangle[] }
export class Rig {
  source: Character
  w: number
  h: number
  height: number
  footLine = 0
  upright = 0
  ankleShift = 0
  base: Point[]
  joints: Point[]
  image: HTMLCanvasElement
  layers: Layer[]
  meshes: Mesh[] = []
  strokes: Stroke[] = []
  mask = createCanvas(1)
  box: ReturnType<typeof bounds>
  labels = new Uint8Array(0)
  offsets: number[] = []
  private buffer?: ImageData
  constructor(source: Character, layers: Layer[], composite: HTMLCanvasElement) {
    this.w = composite.width
    this.h = composite.height
    this.source = source
    this.layers = layers
    this.image = composite
    const flat = composite.getContext('2d')!.getImageData(0, 0, this.w, this.h)
    const box = (this.box = bounds(flat))
    this.strokes = structuredClone(source.strokes || [])
    if (source.animal) {
      this.height = span
      this.base = structuredClone(animalRest)
      this.joints = structuredClone(source.rig.length ? source.rig : this.base)
      this.bind()
      return
    }
    this.height = box.b - box.t + 1
    this.base =
      source.sources[0].pivots ??
      source.sources[0].estimate?.map((p) => pt(p.x * this.w, p.y * this.h)) ??
      infer(flat, layers)
    this.joints = structuredClone(source.rig.length ? source.rig : this.base)
    this.bind()
  }
  static async create(char: Character) {
    if (char.animal) {
      const canvas = createCanvas(160, 132)
      const ctx = canvas.getContext('2d')!
      const pose = Array(21).fill(0).concat(0.58, 0.73, 0.4, 0.06)
      paintAnimal(ctx, char.animal, animalPoints(animalRest, pose), 0, 1, 0, 0)
      return new Rig(char, [{ data: ctx.getImageData(0, 0, 160, 132), part: 0 }], canvas)
    }
    const cell = char.sources[0].cell
    if (cell !== undefined) {
      const [canvas, atlas] = await Promise.all([heroTile(cell), loadCels()])
      const hero = new Rig(
        char,
        [{ data: canvas.getContext('2d')!.getImageData(0, 0, 144, 144), part: 0 }],
        canvas,
      )
      hero.atlas = atlas
      return hero
    }
    const images = await Promise.all(
      char.sources.map(async (s) => {
        if (!s.image) return loadImage(s.url)
        const url = URL.createObjectURL(s.image)
        try {
          return await loadImage(url)
        } finally {
          URL.revokeObjectURL(url)
        }
      }),
    )
    const img = images[0],
      width = img.width,
      s = Math.min(1, 1024 / Math.max(width, img.height))
    if (images.some((i) => i.width !== img.width || i.height !== img.height))
      throw Error('All layers must share the same canvas size and alignment.')
    const canvas = createCanvas(width * s, img.height * s),
      w = canvas.width,
      h = canvas.height
    const ctx = canvas.getContext('2d')!,
      temp = createCanvas(w, h).getContext('2d', { willReadFrequently: true })!
    const layers = images.map((im, k) => {
      temp.clearRect(0, 0, w, h)
      temp.drawImage(im, 0, 0, width, im.height, 0, 0, w, h)
      ctx.drawImage(temp.canvas, 0, 0)
      return { data: temp.getImageData(0, 0, w, h), part: char.sources[k].part }
    })
    return new Rig(char, layers, canvas)
  }
  private segment(x: number, y: number) {
    const r = this.joints
    const cell = this.source.sources[0].cell
    if (cell !== undefined) return heroRegion(cell, x, y)
    if (this.source.sources[0].estimate) {
      // A photographed person may be leaning or have their arms above their
      // head. Rank distances to bones without assuming a vertical stance.
      let d = dist(x, y, r[0], r[1]) * 0.5,
        g = 1
      const head = dist(x, y, r[2], { x: (r[2].x + r[1].x) / 2, y: (r[2].y + r[1].y) / 2 })
      if (head < d) {
        d = head
        g = 2
      }
      for (const start of [4, 8, 12, 16])
        for (let i = start; i < start + 3; i++) {
          const cost = dist(x, y, r[i - 1], r[i])
          if (cost < d) {
            d = cost
            g = 2 + start / 4
          }
        }
      return g
    }
    const upper = y < Math.min(r[4].y, r[8].y) + this.height * 0.06
    for (const [arm, sign] of [
      [3, -1],
      [7, 1],
    ]) {
      const a = r[arm],
        el = r[arm + 1],
        hand = r[arm + 3]
      if (upper && hand.y - a.y > this.height * 0.18 && sign * (x - el.x) > 0.1 * this.height) return 7
    }
    if (y < r[1].y && Math.abs(x - r[2].x) < Math.max(this.height * 0.15, distance(r[1], r[2]) * 1.27))
      return 2
    let best = dist(x, y, r[0], r[1]) * 0.74,
      part = 1
    if (y >= r[1].y && y < r[0].y && x >= r[3].x && x <= r[7].x) best *= 0.39
    if (y > r[0].y + this.height * 0.046) best = Infinity
    for (let j = 4; j <= 16; j += 4) {
      if (j < 12 && y > Math.max(r[j - 1].y, r[j].y, r[j + 1].y, r[j + 2].y) + this.height * 0.075) continue
      if (j >= 12 && y < r[0].y - this.height * 0.035) continue
      let d = Infinity
      for (let k = j; k <= j + 2; k++) d = Math.min(d, dist(x, y, r[k - 1], r[k]))
      if (d < best) {
        best = d
        part = 2 + j / 4
      }
    }
    return part
  }
  paint(labels: Uint8Array, stroke: Stroke) {
    const w = this.w,
      h = this.h,
      r = stroke.radius
    for (const q of stroke.points)
      for (let y = Math.max(0, Math.floor(q.y - r)); y <= Math.min(h - 1, q.y + r); y++)
        for (let x = Math.max(0, Math.floor(q.x - r)); x <= Math.min(w - 1, q.x + r); x++) {
          if (labels[y * w + x] && (x - q.x) ** 2 + (y - q.y) ** 2 <= r * r) labels[y * w + x] = stroke.part
        }
  }
  overlay() {
    const ctx = this.mask.getContext('2d')!
    this.mask.width = this.w
    this.mask.height = this.h
    const tile = ctx.createImageData(this.w, this.h),
      buf = new Uint32Array(tile.data.buffer)
    for (const [i, c] of colorCodes.entries()) {
      const v = parseInt(c.slice(1), 16)
      const rgba = (v >> 16) | (v & 65280) | ((v & 255) << 16) | 0xff000000
      if (i) for (let j = 0; j < buf.length; j++) if (this.labels[j] === i) buf[j] = rgba
    }
    ctx.putImageData(tile, 0, 0)
  }
  bind() {
    const w = this.w,
      h = this.h,
      r = this.joints,
      height = this.height,
      step = Math.max(1, Math.floor(this.height / 55))
    this.meshes = []
    if (this.source.animal) {
      this.footLine = Math.max(r[6].y, r[10].y, r[14].y, r[18].y) + 2 - r[0].y
      this.upright = 2 * this.footLine
      this.offsets = r.map(() => 0)
      return
    }
    this.offsets = this.joints.map((q, i) => {
      if (![4, 5, 6, 8, 9, 10, 12, 13, 16, 17].includes(i)) return 0
      const j = parents[i],
        a = kai[i],
        b = kai[j]
      return Math.atan2(a[1] - b[1], a[0] - b[0]) - angle(r[j], q)
    })
    const stance = solve(r, this.offsets.concat(0, 0), height)
    this.ankleShift = Math.max(stance[13].y - r[13].y, stance[17].y - r[17].y)
    this.footLine = this.box.b - r[0].y + this.ankleShift
    this.upright = Math.max(0.65 * height, r[0].y - this.box.t + this.footLine)
    for (const layer of this.layers) {
      const group = groups[layer.part],
        fixed = layer.part >= 7 && layer.part !== 19 ? assigned[layer.part] : 0
      const maps = new Map<number, Uint32Array>(),
        pixels = new Uint32Array(layer.data.data.buffer)
      const labels = new Uint8Array(w * h)
      for (let i = 0; i < pixels.length; i++) {
        if (pixels[i] >>> 24 < (this.source.sources[0].pivots ? 110 : 14)) continue
        labels[i] = group || this.segment(i % w, Math.floor(i / w))
      }
      if (!group && this.source.sources[0].cell === undefined) reconnect(labels, w)
      if (this.layers.length === 1) {
        for (const stroke of this.strokes) this.paint(labels, stroke)
        this.labels = labels
      }
      for (let i = 0; i < pixels.length; i++) {
        const g = labels[i]
        if (!g) continue
        if (!maps.has(g)) maps.set(g, new Uint32Array(w * h))
        maps.get(g)![i] = pixels[i]
      }
      for (const [g, data] of maps) {
        if (this.source.sources[0].cell === 2 && g === 7) coatLining(data, w)
        // In the starter art the near boot points out of the A stance.
        // Mirror its toe below the ankle for the side-facing gait only.
        let profileArt: Uint32Array | undefined
        if (g === 5 && this.source.sources[0].pivots && r[14].x < r[13].x) {
          const axis = Math.round(2 * r[13].x),
            seam = clamp(Math.round(r[13].y), 0, h)
          profileArt = data.slice()
          for (let y = seam; y < h; y++)
            for (let x = 0; x < w; x++) {
              const u = axis - x
              profileArt[y * w + x] = u < 0 || u >= w ? 0 : data[y * w + u]
            }
        }
        const tri: Triangle[] = [],
          nodes: Node[] = [],
          map = new Map<number, Node>()
        const heroCell = this.source.sources[0].cell
        function vertex(x: number, y: number) {
          const idx = y * (w + 1) + x
          if (map.has(idx)) return map.get(idx)!
          let i = fixed || (g <= 2 ? g : g === 7 ? 1 : (g - 2) * 4),
            j = i,
            t = 0
          // Let the spine twist between the pelvis and collarbone. Their
          // transforms coincide with the spine when relative roll is zero.
          if (g === 1 && !fixed) {
            i = 11
            j = 3
            t = clamp((dot(x, y, r[0], r[1]) - 0.12) / 0.7)
          }
          if (g === 2 && !fixed) {
            i = 1
            j = 2
            t = clamp((r[1].y - y) / Math.max(1, height * 0.063))
          }
          if (g === 3 && heroCell === 2 && (x < 48 || y > 76)) {
            i = j = 6
          } else if (g === 4 && heroCell === 2 && x > 89 && y > 78) {
            i = j = 10
          } else if (g >= 3 && g <= 6 && !fixed) {
            const near = dot(x, y, r[i - 1], r[i]),
              far = dot(x, y, r[i], r[i + 1])
            // Spread shoulder and hip load, keeping the shaft rigid. Let
            // the knee or elbow share rotation across its local joint cap.
            const rootBlend = g >= 5 ? 0.44 : 0.39
            if (near < rootBlend) {
              j = i
              t = near / rootBlend
              i--
            } else if (far > 0.7) {
              i++
              j = i + 1
              t = clamp((far - 0.7) / 0.3)
            } else {
              j = i + 1
              t = clamp(0.5 + (g >= 5 ? 1.85 : 2.05) * (far + near - 1))
            }
          }
          const n = { x, y, u: x, v: y, i, j, t: t * t * (3 - 2 * t) }
          map.set(idx, n)
          nodes.push(n)
          return n
        }
        for (let y = 0; y < h; y += step)
          for (let x = 0; x < w; x += step) {
            const x2 = Math.min(x + step, w),
              y2 = Math.min(y + step, h)
            let used = false
            for (let v = y; v < y2 && !used; v++)
              for (let u = x; u < x2; u++)
                if (data[v * w + u] || profileArt?.[v * w + u]) {
                  used = true
                  break
                }
            if (!used) continue
            const a = vertex(x, y),
              b = vertex(x2, y),
              c = vertex(x, y2),
              d = vertex(x2, y2)
            tri.push([a, b, c], [c, b, d])
          }
        this.meshes.push({ group: g, data, profileArt, nodes, tri })
      }
    }
    const order = [7, 4, 6, 5, 1, 3, 2]
    if (this.layers.length === 1) this.meshes.sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group))
  }
  private atlas?: HTMLImageElement
  private cels = new Map<number, ReturnType<typeof readCel>>()
  private editedCel?: { id: number; rig: Rig }
  private renderCel(canvas: HTMLCanvasElement, p: Pose, scale: number, cx: number, cy: number): Point[] {
    const id = Math.round(p[23] * 32)
    let cel = this.cels.get(id)
    if (!cel) {
      cel = readCel(this.atlas!, this.source.sources[0].cell!, id)
      this.cels.set(id, cel)
    }
    const ref = celPose(id),
      delta = p.slice(0, 21).map((v, i) => v - ref[i])
    const z = (scale * this.height) / cel.height
    const x = cx - cel.center * z,
      y = cy + this.footLine * scale - (cel.ground + 1) * z
    if (delta.slice(2, 20).some((v) => Math.abs(v) > 1e-7)) {
      // Bind only the cel being edited. The untouched frames use the
      // actual reference pixels, with a shared ground line and scale.
      if (this.editedCel?.id !== id) {
        const art = cel.canvas
        const data = art.getContext('2d')!.getImageData(0, 0, art.width, art.height)
        const rig = new Rig(
          { name: 'Frame', rig: [], sources: [{ url: '', name: 'Frame', part: 0, pivots: cel.joints }] },
          [{ data, part: 0 }],
          art,
        )
        rig.offsets.fill(0)
        this.editedCel = { id, rig }
      }
      return this.editedCel.rig.render(canvas, delta, z, x + cel.joints[0].x * z, y + cel.joints[0].y * z)
    }
    const ctx = canvas.getContext('2d')!
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.imageSmoothingEnabled = false
    const dx = x + delta[0] * this.height * scale,
      dy = y + delta[1] * this.height * scale
    ctx.drawImage(cel.canvas, dx, dy, cel.canvas.width * z, cel.canvas.height * z)
    return cel.joints.map((q) => ({ x: dx + q.x * z, y: dy + q.y * z }))
  }
  // Apply two-bone linear blend skinning, then rasterize the textured mesh using
  // inverse affine coordinates. The same renderer serves preview and PNG output.
  render(canvas: HTMLCanvasElement, p: Pose, scale: number, cx: number, cy: number) {
    if (p.length === 24) {
      if (this.atlas) return this.renderCel(canvas, p, scale, cx, cy)
      p = p.slice(0, p[22] ? 23 : 21)
    }
    if (this.source.animal) {
      const ctx = canvas.getContext('2d')!
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      const q = animalPoints(this.joints, p),
        x = cx - this.joints[0].x * scale,
        y = cy - this.joints[0].y * scale
      paintAnimal(ctx, this.source.animal, q, p[20], scale, x, y)
      return q.map((a) => ({ x: x + a.x * scale, y: y + a.y * scale }))
    }
    const ctx = canvas.getContext('2d')!,
      w = canvas.width,
      h = canvas.height,
      cached = this.buffer?.width === w && this.buffer.height === h,
      im = cached ? this.buffer! : (this.buffer = ctx.createImageData(w, h)),
      buf = new Uint32Array(im.data.buffer)
    if (cached) buf.fill(0)
    const r = this.joints,
      points = solve(
        r,
        p.map(
          (v, i) =>
            v + (this.source.sources[0].pivots && i < 11 && !strideView(p) ? 0 : this.offsets[i] || 0),
        ),
        this.height,
      )
    const profile = strideView(p)
    const m = r.map((q, i) => {
      // Keep artwork at the shoulder seam and pelvis attached to the
      // torso while the limb axes turn into the side-on walking stance.
      if (profile && [3, 7, 11, 15].includes(i)) {
        const j = parents[i],
          a = p[19] + p[i],
          c = Math.cos(a) * scale,
          s = Math.sin(a) * scale
        q = r[j]
        return {
          c,
          s,
          tx: cx + (points[j].x - r[0].x) * scale - c * q.x + s * q.y,
          ty: cy + (points[j].y - r[0].y) * scale - s * q.x - c * q.y,
        }
      }
      const j = parents[i],
        a = angle(points[j], points[i]) - angle(r[j], q),
        c = Math.cos(a) * scale,
        s = Math.sin(a) * scale
      return {
        c,
        s,
        tx: cx + (points[i].x - r[0].x) * scale - c * q.x + s * q.y,
        ty: cy + (points[i].y - r[0].y) * scale - s * q.x - c * q.y,
      }
    })
    // Reuse the exact transform for unrolled joints, including old clips.
    for (const i of [3, 7, 11, 15]) if (!p[i]) m[i] = m[1]
    if (this.source.sources[0].cell === 2) {
      const anchor = (index: number, u: number, v: number) => {
        const { c, s, tx, ty } = m[index]
        return { x: c * u - s * v + tx, y: s * u + c * v + ty }
      }
      drawCord(buf, w, h, anchor(6, 41, 69), anchor(1, 63, 80), scale, p[20])
    }
    for (const { nodes, tri, data, profileArt, group } of this.meshes) {
      const pixels = profile && profileArt ? profileArt : data
      if (profile && profileArt) {
        const toe = points[14],
          t = p[14]
        const dx = 2 * (r[13].x - r[14].x)
        toe.x += dx * Math.cos(t)
        toe.y += dx * Math.sin(t)
      }
      for (const n of nodes) {
        const a = m[n.i],
          b = m[n.j],
          v = n.v,
          u = n.u,
          t = n.t
        n.x = (a.c * u - a.s * v + a.tx) * (1 - t) + (b.c * u - b.s * v + b.tx) * t
        n.y = (a.s * u + a.c * v + a.ty) * (1 - t) + (b.s * u + b.c * v + b.ty) * t
        if (group === 7 && this.source.sources[0].cell === 2)
          n.x += scale * 2.7 * Math.sin(p[20] - v / 19) * clamp((v - r[0].y) / 42)
        else if (group === 7 && this.source.sources[0].cell !== undefined)
          n.y +=
            scale *
            this.height *
            0.032 *
            Math.sin(p[20] + (6 * u) / this.w) *
            clamp((v - r[1].y) / (this.height * 0.4))
      }
      for (const [a, b, c] of tri) raster(a, b, c, pixels, this.w, buf, w, h)
    }
    // The starter designs have no floating particles. Remove isolated
    // texels at mesh seams, but preserve thin lines and tiny icon details.
    if (this.source.sources[0].cell !== undefined && scale * this.height >= 64) {
      for (let y = 1; y < h - 1; y++)
        for (let i = y * w + 1; i < (y + 1) * w - 1; i++) {
          if (
            buf[i] &&
            !buf[i - 1] &&
            !buf[i + 1] &&
            !buf[i - w] &&
            !buf[i + w] &&
            !buf[i - w - 1] &&
            !buf[i - w + 1] &&
            !buf[i + w - 1] &&
            !buf[i + w + 1]
          )
            buf[i] = 0
        }
    }
    ctx.putImageData(im, 0, 0)
    if (p.length === 22 && Number.isFinite(p[21])) {
      const grip = { x: points[5].x * 0.32 + points[6].x * 0.68, y: points[5].y * 0.32 + points[6].y * 0.68 }
      drawAccessory(
        ctx,
        cx + (grip.x - r[0].x) * scale,
        cy + (grip.y - r[0].y) * scale,
        p[21],
        scale * this.height,
      )
    }
    return points.map((q) => pt(cx + (q.x - r[0].x) * scale, cy + (q.y - r[0].y) * scale))
  }
}
function raster(
  a: Node,
  b: Node,
  c: Node,
  src: Uint32Array,
  sw: number,
  out: Uint32Array,
  w: number,
  h: number,
) {
  const lx = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x))),
    hx = Math.min(w, Math.ceil(Math.max(a.x, b.x, c.x)))
  const ly = Math.max(0, Math.floor(Math.min(a.y, b.y, c.y))),
    hy = Math.min(h, Math.ceil(Math.max(a.y, b.y, c.y)))
  const x1 = b.x - a.x,
    y1 = b.y - a.y,
    x2 = c.x - a.x,
    y2 = c.y - a.y,
    det = x1 * y2 - x2 * y1
  if (Math.abs(det) < 0.00001) return
  const ux = y2 / det,
    uy = -x2 / det,
    vx = -y1 / det,
    vy = x1 / det
  for (let y = ly; y < hy; y++) {
    let u = (lx + 0.5 - a.x) * ux + (y + 0.5 - a.y) * uy,
      v = (lx + 0.5 - a.x) * vx + (y + 0.5 - a.y) * vy
    for (let x = lx; x < hx; x++, u += ux, v += vx) {
      if (u < -0.00001 || v < -0.00001 || v + u > 1.00001) continue
      const sx = Math.floor(a.u + u * (b.u - a.u) + v * (c.u - a.u)),
        sy = Math.floor(a.v + u * (b.v - a.v) + v * (c.v - a.v))
      const color = src[sy * sw + sx]
      if (color) out[y * w + x] = color
    }
  }
}
