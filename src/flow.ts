import { angle, clamp, distance, parents, type Point } from './motion'
import { createCanvas } from './rig'
import type { Key, Sample } from './tracking'

// A small image pyramid for point tracking when the pose model misses a
// joint, or when a drawn character falls outside the human detector's domain.
type Plane = { w: number; h: number; values: Uint8Array }
export function pyramid(frame: HTMLCanvasElement) {
  const s = Math.min(1, 512 / Math.max(frame.width, frame.height))
  const w = Math.max(32, Math.round(frame.width * s)),
    h = Math.max(32, Math.round(frame.height * s))
  const c = createCanvas(w, h).getContext('2d', { willReadFrequently: true })!
  c.drawImage(frame, 0, 0, w, h)
  const rgb = c.getImageData(0, 0, w, h).data,
    values = new Uint8Array(w * h)
  for (let k = 0; k < values.length; k++)
    values[k] = (rgb[k * 4] * 3 + rgb[k * 4 + 1] * 4 + rgb[k * 4 + 2]) / 8
  const levels: Plane[] = [{ w, h, values }]
  while (levels.length < 4) {
    const prev = levels.at(-1)!,
      w = prev.w >> 1,
      h = prev.h >> 1
    if (w < 23 || h < 23) break
    const v = new Uint8Array(w * h),
      p = prev.values
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const k = 2 * x + 2 * y * prev.w
        v[y * w + x] = (p[k] + p[k + 1] + p[k + prev.w] + p[k + prev.w + 1]) / 4
      }
    levels.push({ w, h, values: v })
  }
  return levels
}
function match(a: Plane[], b: Plane[], p: Point, guess: Point) {
  const unit = a[0].h
  let dx = guess.x * unit,
    dy = guess.y * unit,
    score = 0
  for (let l = a.length - 1; l >= 0; l--) {
    const stride = 1 << l,
      { w, h, values: u } = a[l],
      v = b[l].values
    const radius = l === 0 ? 7 : 5
    const x = clamp(Math.round((p.x * unit) / stride), radius, w - radius - 1)
    const y = clamp(Math.round((p.y * unit) / stride), radius, h - radius - 1)
    const ox = Math.round(dx / stride),
      oy = Math.round(dy / stride)
    const span = l === a.length - 1 ? 5 : 2
    let best = Infinity,
      bx = ox,
      by = oy,
      low = 255,
      high = 0
    for (let j = -radius; j <= radius; j++)
      for (let i = -radius; i <= radius; i++) {
        const val = u[(y + j) * w + x + i]
        low = Math.min(low, val)
        high = Math.max(high, val)
      }
    if (high - low < 6) continue
    for (let ry = oy - span; ry <= oy + span; ry++)
      for (let rx = ox - span; rx <= ox + span; rx++) {
        if (x + rx < radius || x + rx >= w - radius || y + ry < radius || y + ry >= h - radius) continue
        const delta = ry * w + rx
        let cost = 2 * ((rx - ox) ** 2 + (ry - oy) ** 2)
        for (let j = -radius; j <= radius && cost < best; j++) {
          const row = (y + j) * w + x
          for (let k = row - radius; k <= row + radius; k++) cost += Math.abs(u[k] - v[k + delta])
        }
        if (cost < best) {
          best = cost
          bx = rx
          by = ry
        }
      }
    if (!Number.isFinite(best)) continue
    dx = bx * stride
    dy = by * stride
    score = clamp(1 - best / ((2 * radius + 1) ** 2 * 58), 0, 0.99)
  }
  return { x: dx / unit, y: dy / unit, score }
}
export function warpPoints(before: Plane[], after: Plane[], previous: Key[], ref: Key[]) {
  const result: Key[] = [],
    delta: Key[] = []
  for (let i = 0; i < previous.length; i++) {
    const j = parents[i],
      a = previous[i],
      prior = delta[j] || { x: 0, y: 0, score: 0.55 }
    let m = match(before, after, a, prior)
    if (m.score < 0.42) m = { ...prior, score: Math.min(prior.score, 0.52) }
    const q = { x: a.x + m.x, y: a.y + m.y, score: m.score }
    if (i) {
      const parent = result[j],
        len = distance(q, parent),
        bind = distance(ref[j], ref[i])
      if (bind > 0.002 && len > 0.001) {
        const target = clamp(len, bind * 0.68, bind * 1.25)
        q.x = parent.x + ((q.x - parent.x) * target) / len
        q.y = parent.y + ((q.y - parent.y) * target) / len
      }
    }
    result.push(q)
    delta.push({ x: q.x - a.x, y: q.y - a.y, score: m.score })
  }
  return result
}
// Express user corrections in the reference segment's rotating coordinate
// system. This keeps a moved handle attached when the performer turns a limb.
export function guide(
  detected: Sample,
  reference: Sample,
  confirmed: Key[],
  flow: Key[],
  threshold: number,
): Sample {
  const points = detected.points.map((q, i) => {
    const j = parents[i],
      base = reference.points[i]
    if (q.score < threshold || base.score < 0.23) return flow[i]
    const diff = i ? angle(detected.points[j], q) - angle(reference.points[j], base) : 0
    const x = confirmed[i].x - base.x,
      y = confirmed[i].y - base.y
    const corrected = {
      x: q.x + x * Math.cos(diff) - y * Math.sin(diff),
      y: q.y + x * Math.sin(diff) + y * Math.cos(diff),
    }
    const weight = clamp((q.score - threshold) * 2.6, 0.45, 1)
    return {
      x: corrected.x * weight + flow[i].x * (1 - weight),
      y: corrected.y * weight + flow[i].y * (1 - weight),
      score: q.score,
    }
  })
  return { points, tilt: distance(confirmed[2], reference.points[2]) > 0.005 ? undefined : detected.tilt }
}
export function snapPoint(q: Point, points: Point[], frame: ImageData, tolerance: number) {
  const near = points.slice().sort((a, b) => distance(q, a) - distance(q, b))[0]
  if (near && distance(near, q) < tolerance) return near
  const { data, w, h } = { data: frame.data, w: frame.width, h: frame.height }
  const x0 = Math.round(q.x * h),
    y0 = Math.round(q.y * h),
    r = clamp(Math.floor(tolerance * h * 0.65), 2, 22)
  let best = 38,
    chosen = q
  for (let y = Math.max(1, y0 - r); y <= Math.min(h - 2, y0 + r); y++)
    for (let x = Math.max(1, x0 - r); x <= Math.min(w - 2, x0 + r); x++) {
      const k = (y * w + x) * 4
      let g = 0
      for (let c = k; c < k + 3; c++)
        g += Math.abs(data[c + 4] - data[c - 4]) + Math.abs(data[c + 4 * w] - data[c - 4 * w])
      const score = (g / 3) * (1 - Math.hypot(x - x0, y - y0) / r)
      if (score > best) {
        best = score
        chosen = { x: x / h, y: y / h }
      }
    }
  return chosen
}
