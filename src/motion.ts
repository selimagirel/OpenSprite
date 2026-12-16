export type Point = { x: number; y: number }
// Root x/y are fractions of character height. Entries 2–18 rotate each
// incoming bone relative to the canonical stance. The torso is at 19 and
// the sample scarf's cycle phase is at 20. All angles are in radians.
export type Pose = number[]
export type Clip = {
  source?: 'video' | 'camera' | 'recorded'
  name: string
  fps: number
  frames: Pose[]
  start: number
  end: number
  blend: number
}
export const joints = [
  'Pelvis',
  'Neck',
  'Head',
  'Left shoulder',
  'Left elbow',
  'Left wrist',
  'Left hand',
  'Right shoulder',
  'Right elbow',
  'Right wrist',
  'Right hand',
  'Left hip',
  'Left knee',
  'Left ankle',
  'Left foot',
  'Right hip',
  'Right knee',
  'Right ankle',
  'Right foot',
]
export const parents = [0, 0, 1, 1, 3, 4, 5, 1, 7, 8, 9, 0, 11, 12, 13, 0, 15, 16, 17]
export const rest = (): Pose => Array(21).fill(0)
export const clamp = (n: number, l = 0, h = 1) => Math.max(l, Math.min(h, n))
export const angle = (a: Point, b: Point) => Math.atan2(b.y - a.y, b.x - a.x)
export const wrap = (x: number) => Math.atan2(Math.sin(x), Math.cos(x))
export const distance = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y)
export const midpoint = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
export function mix(a: Pose, b: Pose, t: number) {
  return a.map((v, i) => v + (i < 2 ? b[i] - v : wrap(b[i] - v)) * t)
}
export function frame(c: Clip, i: number): Pose {
  const n = c.end - c.start + 1
  i = clamp(i, 0, c.frames.length - 1)
  const l = Math.min(c.blend, Math.floor(n / 2))
  const t = l && i <= c.end ? clamp(1 - (c.end - i + 1) / (l + 1)) : 0
  return t ? mix(c.frames[i], c.frames[c.start], t * t * (3 - 2 * t)) : c.frames[i]
}
// Monotone Hermite interpolation eases through turns without overshooting
// measured extrema. Saved keys are exact at each integer playhead position.
export function between(c: Clip, i: number, progress: number, loop: boolean) {
  if (progress <= 0 || i < c.start || i > c.end || c.start === c.end || (i === c.end && !loop))
    return frame(c, i)
  const n = c.end - c.start + 1
  const at = (j: number) => frame(c, loop ? c.start + ((j - c.start + n) % n) : clamp(j, c.start, c.end))
  const a = at(i - 1),
    b = at(i),
    d = at(i + 1),
    e = at(i + 2),
    t = clamp(progress)
  const slope = (x: number, y: number) => (x * y > 0 ? (2 * x * y) / (x + y) : 0)
  return b.map((v, k) => {
    const delta = (x: number) => (k < 2 ? x : wrap(x))
    const gap = delta(d[k] - v)
    const m0 = slope(delta(v - a[k]), gap),
      m1 = slope(gap, delta(e[k] - d[k]))
    return v + t * t * (3 - 2 * t) * gap + t * (1 - t) * ((1 - t) * m0 - t * m1)
  })
}
export function solve(r: Point[], p: Pose, h: number): Point[] {
  const xy = [{ x: r[0].x + p[0] * h, y: r[0].y + p[1] * h }]
  for (let i = 1; i < r.length; i++) {
    const j = parents[i],
      a = r[i].x - r[j].x,
      b = r[i].y - r[j].y
    const t = i === 1 ? p[19] : [3, 7, 11, 15].includes(i) ? p[19] + p[i] : p[i]
    xy.push({
      x: xy[j].x + a * Math.cos(t) - b * Math.sin(t),
      y: xy[j].y + a * Math.sin(t) + b * Math.cos(t),
    })
  }
  return xy
}
export function example(kind: string, k: number, n: number): Pose {
  const f = k / n,
    t = f * 2 * Math.PI,
    s = Math.sin(t),
    c = Math.cos(t)
  const p = rest()
  p[20] = t
  if (kind === 'Idle') {
    p[1] = 0.006 * s
    p[19] = 0.016 * s
    p[2] = -0.03 * c
    p[4] = 0.046 * s
    p[5] = 0.055 * s
    p[8] = -0.05 * s
    p[9] = -0.05 * s
    p[12] = 0.026 * s
    p[16] = -0.026 * s
    p[13] = -0.07 * s
    p[17] = 0.07 * s
  } else if (kind === 'Walk' || kind === 'Run') {
    const run = kind === 'Run',
      power = run ? 1.45 : 1
    p[19] = (run ? 0.28 : 0.055) + 0.03 * c
    p[2] = run ? 0.14 : 0.025 * c
    p[1] = (run ? 0.03 : 0.016) * Math.cos(2 * t) - (run ? 0.031 : 0.004)
    for (let side = 0; side < 2; side++) {
      const a = side ? 8 : 4,
        b = a + 8,
        z = side ? c : -c,
        u = side ? s : -s
      const lift = Math.max(0, -u)
      p[a] = power * 0.58 * z + (side ? 0.2 : -0.25)
      p[a + 1] = power * (0.68 * z - 0.51) + (side ? 0.33 : -0.26)
      p[b] = -power * (0.4 * z + 0.43 * lift) + (side ? 0.18 : -0.21)
      p[b + 1] = power * (-0.41 * z + 0.81 * lift) + (side ? 0.2 : -0.23)
      p[b + 2] = 0.35 * lift - 0.085 * z
    }
  } else if (kind === 'Jump') {
    const air = Math.max(0, Math.sin(((f - 0.15) * Math.PI) / 0.66)),
      squat = Math.exp(-(((f - 0.12) / 0.07) ** 2)) + Math.exp(-(((f - 0.84) / 0.065) ** 2))
    p[1] = 0.063 * squat - 0.208 * air
    p[19] = 0.23 * squat - 0.1 * air
    p[2] = -0.15 * air + 0.09 * squat
    p[4] = 1.44 * air + 0.24 * squat
    p[5] = 2.15 * air + 0.6 * squat
    p[8] = -1.56 * air
    p[9] = -2.34 * air - 0.3 * squat
    p[12] = 0.43 * air + 0.42 * squat
    p[13] = 0.7 * air - 0.35 * squat
    p[16] = -0.85 * air - 0.55 * squat
    p[17] = 0.58 * air + 0.33 * squat
    p[14] = 0.25 * air
    p[18] = 0.2 * air
  } else {
    const strike = Math.exp(-(((f - 0.47) / 0.16) ** 2)),
      prep = Math.exp(-(((f - 0.22) / 0.14) ** 2))
    p[0] = 0.072 * strike - 0.03 * prep
    p[1] = 0.023 * strike
    p[19] = 0.43 * strike - 0.24 * prep
    p[2] = 0.09 * strike
    p[4] = 0.66 * strike + 0.39 * prep
    p[5] = -1.6 * strike - 0.72 * prep
    p[8] = -1.16 * strike + 0.43 * prep
    p[9] = -1.2 * strike - 1.65 * prep
    p[12] = 0.14 * strike
    p[13] = 0.15 * strike
    p[16] = -0.38 * strike
    p[17] = 0.62 * strike
  }
  p[6] = p[5]
  p[10] = p[9]
  return p
}
export const makeClip = (name: string, fps: number, frames: Pose[]): Clip => ({
  name,
  frames,
  fps,
  start: 0,
  end: frames.length - 1,
  blend: 0,
})
export function examples() {
  return ['Idle', 'Walk', 'Run', 'Jump', 'Attack'].map((m, i) => {
    const n = [16, 16, 12, 18, 10][i]
    return makeClip(
      m,
      12,
      Array.from({ length: n }, (_, k) => example(m, k, n)),
    )
  })
}
