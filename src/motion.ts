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
  return a.map((v, i) =>
    a.length === 24 && i === 23 ? (t < 0.5 ? v : b[i]) : v + (i < 2 ? b[i] - v : wrap(b[i] - v)) * t,
  )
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
  // The reference animation is exposed on whole frames.
  if (c.frames[i]?.length === 24) return frame(c, i)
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
// In a side view the two hip sockets overlap in projection. Narrow only
// those transverse spans, keeping the actual arm and leg segments rigid.
// 22-channel poses carry a prop. 23-channel poses carry stride projection.
// Animal poses have four tail links at 21–24 and use neither extension.
export const strideView = (p: Pose) => (p.length === 23 ? clamp(p[22]) : 0)
export function solve(r: Point[], p: Pose, h: number): Point[] {
  const profile = strideView(p)
  const xy = [{ x: r[0].x + p[0] * h, y: r[0].y + p[1] * h }]
  for (let i = 1; i < r.length; i++) {
    const j = parents[i],
      width = i === 11 || i === 15 ? 1 - profile : i === 3 || i === 7 ? 1 - profile * 0.5 : 1,
      a = (r[i].x - r[j].x) * width,
      b = r[i].y - r[j].y
    const t = i === 1 ? p[19] : [3, 7, 11, 15].includes(i) ? p[19] + p[i] : p[i]
    xy.push({
      x: xy[j].x + a * Math.cos(t) - b * Math.sin(t),
      y: xy[j].y + a * Math.sin(t) + b * Math.cos(t),
    })
  }
  return xy
}
export const kai = [
  [680, 638],
  [664, 298],
  [669, 155],
  [533, 375],
  [449, 524],
  [418, 653],
  [419, 711],
  [805, 380],
  [854, 532],
  [906, 652],
  [913, 711],
  [592, 656],
  [521, 888],
  [448, 1107],
  [399, 1210],
  [754, 656],
  [781, 894],
  [816, 1110],
  [893, 1214],
]
const stance = kai.map(([x, y]) => ({ x, y }))

// Two-link inverse kinematics. The pole picks which way the knee or elbow
// folds. Reach is clamped so impossible targets never stretch a limb.
export function reach(r: Point[], p: Pose, i: number, x: number, y: number, pole: number) {
  const a = distance(r[i - 1], r[i]),
    b = distance(r[i], r[i + 1])
  if (!a || !b) return
  const d = clamp(Math.hypot(x, y), Math.abs(a - b) + 1e-5, a + b - 1e-5)
  const dir = Math.atan2(y, x)
  const upper = dir + pole * Math.acos(clamp((d * d + a * a - b * b) / (2 * d * a), -1, 1))
  const lower = dir - pole * Math.acos(clamp((d * d + b * b - a * a) / (2 * d * b), -1, 1))
  p[i] = wrap(upper - angle(r[i - 1], r[i]))
  p[i + 1] = wrap(lower - angle(r[i], r[i + 1]))
}

// Per-foot contact, down, passing, heel lift, recovery and next contact.
// Each track is periodic, including its tangent at the seam.
export function cycle(f: number, keys: number[]) {
  const n = keys.length,
    x = (f - Math.floor(f)) * n,
    i = Math.floor(x),
    u = x - i
  const a = keys[(i + n - 1) % n],
    b = keys[i],
    c = keys[(i + 1) % n],
    d = keys[(i + 2) % n]
  const slope = (l: number, r: number) => (l * r <= 0 ? 0 : (2 * l * r) / (l + r))
  return (
    b +
    (c - b) * u * u * (3 - 2 * u) +
    u * (1 - u) * ((1 - u) * slope(b - a, c - b) - u * slope(c - b, d - c))
  )
}
function stride(f: number, run: boolean) {
  const t = f * 2 * Math.PI,
    p = rest()
  p[20] = t
  p.push(0, 0.78)
  // The pelvis drops after contact, then rises over the support foot.
  p[0] = 0.009 * Math.sin(t - 0.2)
  p[1] = cycle(2 * f, run ? [15, 49, 51, 16, -26, -21] : [58, 60, 39, 16, 15, 39]) / 1200
  p[19] = (run ? 0.23 : 0.064) + 0.022 * Math.sin(2 * t - 0.6) + 0.015 * Math.cos(t)
  p[2] = (run ? 0.1 : 0.016) + 0.025 * Math.sin(2 * t - 1.1)
  for (const side of [0, 1]) {
    const i = 4 + side * 4,
      s = f + side * 0.5,
      phase = s * 2 * Math.PI
    const swing = Math.cos(phase - 0.24)
    // The upper arms counter the thighs. The forearm trails the reversal.
    const upper = Math.PI / 2 + (run ? 0.86 : 0.64) * swing + (side ? -0.04 : 0.04)
    const lower = upper - (run ? 1.06 : 0.43) + 0.13 * Math.cos(phase - 1.06)
    p[i] = upper - angle(stance[i - 1], stance[i])
    p[i + 1] = lower - angle(stance[i], stance[i + 1])
    p[i + 2] = p[i + 1] + 0.07 * Math.sin(phase)
    p[i - 1] = -p[19] + 0.055 * Math.sin(t + 0.42)
    p[i + 7] = -p[19] - 0.045 * Math.sin(t)
  }
  const hips = solve(stance, p, 1200)
  for (const side of [0, 1]) {
    const i = 12 + side * 4,
      s = f + side * 0.5
    const dx = cycle(
      s,
      run
        ? [185, 95, -16, -127, -232, -290, -287, -231, -135, -5, 119, 188]
        : [199, 154, 86, 17, -52, -121, -186, -205, -148, -41, 86, 178],
    )
    const lift = cycle(
      s,
      run ? [0, 0, 0, 0, 20, 88, 176, 242, 245, 186, 100, 38] : [0, 0, 0, 0, 0, 0, 9, 53, 92, 86, 46, 15],
    )
    reach(stance, p, i, dx + stance[0].x - hips[i - 1].x, 1102 - lift - hips[i - 1].y, -1)
    // Both boots roll from heel to toe along the direction of travel.
    p[i + 2] = cycle(s, [-0.12, 0, 0, 0.24, run ? 0.7 : 0.38, 0.05])
  }
  return p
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
    p[11] = p[15] = -p[19]
    for (const i of [12, 16]) {
      reach(
        stance,
        p,
        i,
        stance[i + 1].x - stance[i - 1].x,
        stance[i + 1].y - stance[i - 1].y - 12 - p[1] * 1200,
        i === 12 ? 1 : -1,
      )
    }
  } else if (kind === 'Walk' || kind === 'Run') {
    return stride(f + 0.5, kind === 'Run')
  } else if (kind === 'Jump') {
    const air = cycle(f, [0, 0, 0.23, 0.67, 0.92, 1, 0.91, 0.65, 0.22, 0, 0]),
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
// Channel 23 identifies the source cel. Retain the underlying motion
// channels so the same clip still drives an uploaded human character.
export function celPose(id: number) {
  const walk = id >= 10
  const p = example(walk ? 'Walk' : 'Idle', walk ? id - 10 - 3 : id, walk ? 13 : 10)
  while (p.length < 23) p.push(0)
  p.push(id / 32)
  return p
}
export function examples() {
  return ['Idle', 'Walk', 'Run', 'Jump', 'Attack'].map((m, i) => {
    if (i < 2)
      return makeClip(
        m,
        10,
        Array.from({ length: i ? 13 : 10 }, (_, k) => celPose(k + (i ? 10 : 0))),
      )
    const n = [0, 0, 14, 30, 22][i]
    return makeClip(
      m,
      24,
      Array.from({ length: n }, (_, k) => example(m, k, n)),
    )
  })
}
