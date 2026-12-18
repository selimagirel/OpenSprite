import { angle, cycle, makeClip, parents, reach, rest, solve, type Point, type Pose } from './motion'

export type Species = 'cat' | 'fox'
export const animalJoints = [
  'Pelvis',
  'Chest',
  'Head',
  'Front shoulder · near',
  'Front elbow · near',
  'Front wrist · near',
  'Front paw · near',
  'Front shoulder · far',
  'Front elbow · far',
  'Front wrist · far',
  'Front paw · far',
  'Back hip · near',
  'Back knee · near',
  'Back hock · near',
  'Back paw · near',
  'Back hip · far',
  'Back knee · far',
  'Back hock · far',
  'Back paw · far',
  'Tail base',
  'Tail middle',
  'Tail bend',
  'Tail tip',
]
export const animalParents = [...parents, 0, 19, 20, 21]
export const animalRest = [
  [62, 66],
  [99, 65],
  [112, 58],
  [99, 66],
  [94, 78],
  [99, 90],
  [104, 91],
  [96, 66],
  [90, 78],
  [94, 90],
  [99, 91],
  [64, 66],
  [72, 78],
  [63, 90],
  [68, 91],
  [60, 66],
  [68, 78],
  [57, 90],
  [62, 91],
].map(([x, y]) => ({ x, y }))
export const span = 124
export function animalPoints(r: Point[], p: Pose) {
  const q = solve(r, p, span)
  for (let i = 19; i < 23; i++) {
    const a = q[animalParents[i]],
      t = p[i + 2] ?? 0
    q.push({ x: a.x - 11 * Math.cos(t), y: a.y - 11 * Math.sin(t) })
  }
  return q
}

export function animalPose(name: string, f: number): Pose {
  const t = f * 2 * Math.PI,
    p = rest()
  const run = name === 'Run',
    walk = name === 'Walk',
    jump = name === 'Jump',
    pounce = name === 'Pounce'
  const air = jump || pounce ? cycle(f, [0, 0, 0, 0.15, 0.63, 0.92, 1, 0.87, 0.51, 0.06, 0, 0]) : 0
  const coil = jump || pounce ? cycle(f, [0, 0.45, 1, 0, 0, 0, 0, 0, 0, 0.9, 0.5, 0]) : 0
  p[20] = t
  // Collected, push-off, extension, forepaw landing, gathering.
  const rise = run ? cycle(f, [1, 4, -2, -6, -5, -2, 1, 3]) : 0
  const tilt = run ? cycle(f, [0, -0.1, -0.12, 0, 0.13, 0.1, 0, -0.03]) : 0
  p[0] = (pounce ? cycle(f, [0, -3, -7, -3, 5, 13, 16, 14, 11, 8, 5, 2]) : 0) / span
  p[1] =
    (run ? rise : walk ? 1.35 + 1.2 * Math.sin(2 * t) : 2 + Math.sin(t) + 7 * coil - (jump ? 31 : 15) * air) /
    span
  p[19] =
    tilt +
    (walk ? 0.04 * Math.cos(2 * t) : 0.026 * Math.sin(t - 1.1)) +
    0.075 * coil -
    0.32 * Math.sin(t - Math.PI * 0.85) * air
  p[2] = 0.07 * Math.sin(t - 0.7) - 0.08 * air + 0.12 * coil
  const q = solve(animalRest, p, span)
  for (const [leg, i] of [4, 8, 12, 16].entries()) {
    const front = leg < 2,
      near = leg % 2 === 0
    let x = front ? 0 : -2,
      lift = 0,
      curl = 0
    if (walk) {
      // Four independent contacts. Hind paw follows the forepaw on its side.
      const s = f + (near ? 0 : 0.5) + (front ? 0 : 0.21)
      x += cycle(s, [10, 7, 3, -1, -5, -9, -11, -6, 3, 9])
      lift = cycle(s, [0, 0, 0, 0, 0, 0, 2, 7, 6, 2])
      curl = cycle(s, [0, 0, 0, 0, 0, 0, 0.45, 0.77, 0.15, 0])
    } else if (run) {
      const s = f + (near ? 0 : 0.09)
      x += cycle(s, front ? [-12, -7, 5, 16, 20, 11, 3, -6] : [13, 5, -7, -20, -23, -14, 0, 11])
      lift = cycle(s, front ? [7, 13, 15, 12, 3, 0, 0, 1] : [2, 0, 0, 6, 12, 13, 11, 8])
      curl = cycle(s, front ? [1.1, 1.4, 0.8, 0, 0, 0, 0, 0.2] : [0, 0, 0, 0.6, 1.2, 0.9, 0.5, 0.2])
    } else if (jump || pounce) {
      x += air * (front ? 18 : -17) * (near ? 1 : 0.62)
      lift = air * (front ? 10 : 6) + (near ? 0 : 2) * air
      curl = air * (front ? 0.25 : 0.75)
    }
    const ground = 90 - (jump ? 31 : 15) * air
    reach(animalRest, p, i, x, ground - q[i - 1].y - lift, front ? 1 : -1)
    p[i + 2] = curl
  }
  for (let i = 0; i < 4; i++) {
    p[21 + i] =
      (run
        ? 0.12 + 0.34 * Math.sin(t - 1.25 - i * 0.65)
        : 0.45 + 0.35 * Math.sin(t - i * 0.53) + 0.32 * Math.sin(i * 1.72 + 0.3 * t) * air) +
      (run ? 0 : 0.36 * Math.sin(i * 1.6)) +
      0.16 * coil
  }
  return p
}
export function animalExamples() {
  return ['Idle', 'Walk', 'Run', 'Jump', 'Pounce'].map((name, i) => {
    const count = [48, 24, 14, 28, 22][i]
    return makeClip(
      name,
      24,
      Array.from({ length: count }, (_, k) => animalPose(name, k / count)),
    )
  })
}

// Original pixel artwork. Rasterize hard-edged stamps at one resolution,
// then scale the complete silhouette on the same grid as the other sprites.
let tile: HTMLCanvasElement | undefined
export function paintAnimal(
  ctx: CanvasRenderingContext2D,
  species: Species,
  q: Point[],
  phase: number,
  scale: number,
  ox: number,
  oy: number,
) {
  if (!tile) {
    tile = document.createElement('canvas')
    tile.width = tile.height = 160
  }
  const c = tile.getContext('2d')!
  c.clearRect(0, 0, 160, 160)
  const fox = species === 'fox'
  const [ink, shade, body, light, rim, mask, eye] = fox
    ? ['#271b32', '#8d392d', '#e36229', '#ff993c', '#ffcc64', '#ffe2af', '#30203c']
    : ['#100e22', '#231d3e', '#352d55', '#4c517f', '#7196b3', '#86c9cf', '#61ffdb']
  const a = q[0],
    b = q[1],
    head = q[2]
  const rotate = angle(b, head) - angle(animalRest[1], animalRest[2])
  const point = (x: number, y: number) => ({
    x: head.x + x * Math.cos(rotate) - y * Math.sin(rotate),
    y: head.y + x * Math.sin(rotate) + y * Math.cos(rotate),
  })
  // Anchor the texture grid at the root so root translation stays continuous.
  const gx = Math.round(a.x) - 80,
    gy = Math.round(a.y) - 80
  const box = (x: number, y: number, w: number, h: number, color: string) => {
    c.fillStyle = color
    c.fillRect(Math.round(x - gx), Math.round(y - gy), w, h)
  }
  function oval(p: Point, rx: number, ry: number, col: string) {
    for (let j = -ry; j <= ry; j++) {
      const k = Math.round(rx * Math.sqrt(1 - (j * j) / (ry + 0.35) ** 2))
      box(p.x - k, p.y + j, k * 2 + 1, 1, col)
    }
  }
  function stroke(a: Point, b: Point, r: number, s: number, col: string) {
    const n = Math.max(1, Math.ceil(Math.hypot(a.x - b.x, a.y - b.y)))
    for (let j = 0; j <= n; j++) {
      const t = j / n,
        w = Math.round(r + (s - r) * t)
      box(a.x + (b.x - a.x) * t - w, a.y + (b.y - a.y) * t - w, 2 * w + 1, 2 * w + 1, col)
    }
  }
  function leg(i: number, near: boolean) {
    const k = q[i],
      ankle = q[i + 1],
      toe = q[i + 2],
      start = q[i - 1]
    const fur = near ? body : shade
    stroke(start, k, i >= 12 ? 7 : 5, 3, ink)
    stroke(k, ankle, 3, 2, ink)
    stroke(ankle, toe, 2, 2, ink)
    stroke(start, k, i >= 12 ? 6 : 4, 2, fur)
    stroke(k, ankle, 2, 1, fox ? ink : fur)
    stroke(ankle, toe, 1, 1, fox ? shade : near ? light : body)
    if (near) box(toe.x, toe.y - 1, 2, 2, fox ? mask : rim)
  }
  leg(8, false)
  leg(16, false)
  const widths = fox ? [3, 6, 7, 5, 1] : [3, 2, 2, 2, 1]
  for (const outline of [1, 0]) {
    for (let i = 19; i < 23; i++) {
      stroke(
        q[animalParents[i]],
        q[i],
        widths[i - 19] + outline,
        widths[i - 18] + outline,
        outline ? ink : fox && i === 22 ? mask : i === 21 ? light : body,
      )
    }
  }
  if (!fox) box(q[22].x - 1, q[22].y - 1, 3, 3, mask)
  const spine = (t: number) => ({
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t - 3.5 * Math.sin(Math.PI * t),
  })
  for (const o of [1, 0]) {
    for (let j = 0; j <= 9; j++) {
      const t = j / 9
      oval(spine(t), 10 + o, Math.round(10 - 2 * Math.sin(Math.PI * t) + Math.cos(t * 6)) + o, o ? ink : body)
    }
    stroke(b, head, 8 + o, 7 + o, o ? ink : body)
  }
  leg(12, true)
  leg(4, true)
  oval(a, 9, 9, body)
  oval(b, 8, 9, body)
  for (let i = 0; i < 7; i++) {
    const p = spine(i / 7)
    box(p.x - 2, p.y - 9, 6, 2, light)
    if (i % 2 === 0) box(p.x + 1, p.y - 8, 3, 4, fox ? light : rim)
  }
  box(a.x - 7, a.y - 8, 5, 2, rim)
  oval({ x: b.x + 4, y: b.y + 1 }, 3, 5, fox ? mask : light)
  // Profile with triangular ears, a bright eye, and a contrasting muzzle.
  for (const side of [-1, 1]) {
    const start = point(side * 5, -5),
      tip = point(side * 7 - 1, fox ? -17 : -14)
    stroke(start, tip, 5, 0, ink)
    stroke(start, point(side * 7 - 1, fox ? -14 : -11), 4, 0, body)
    stroke(point(side * 5, -6), point(side * 7 - 1, fox ? -12 : -10), 2, 0, fox ? shade : rim)
  }
  oval(head, 11, 9, ink)
  oval(head, 10, 8, body)
  oval(point(fox ? 9 : 7, 3), fox ? 7 : 4, 3, ink)
  oval(point(fox ? 9 : 7, 3), fox ? 6 : 4, 2, fox ? mask : light)
  oval(point(fox ? 15 : 11, 1), 1, 1, ink)
  oval(point(-3, -5), 5, 1, light)
  oval(point(-5, 2), 2, 1, fox ? mask : rim)
  const e = point(5, -1)
  box(e.x - 2, e.y - 2, 5, 5, ink)
  if (Math.cos(phase - 4.5) < 0.995) {
    box(e.x - 1, e.y - 2, 3, 4, eye)
    box(e.x - 1, e.y - 2, 2, 1, '#efffff')
  } else box(e.x - 2, e.y - 1, 5, 2, body)
  const x = Math.round(ox + gx * scale),
    y = Math.round(oy + gy * scale)
  ctx.save()
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(tile, x, y, 160 * scale, 160 * scale)
  ctx.restore()
}
