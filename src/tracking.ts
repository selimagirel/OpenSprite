import { angle, clamp, distance, parents, solve, rest, wrap, type Point, type Pose } from './motion'
import { Dynamics, defaultFeel, type Feel } from './dynamics'
import { CameraFrames } from './camera'
import type { Quality } from './detector'
import type { NormalizedLandmark } from '@mediapipe/tasks-vision'
import type { Rig } from './rig'

export type Key = Point & { score: number }
export type Sample = { points: Key[]; tilt?: number; landmarks?: Key[] }
export type Calibration = 'T' | 'A'
export const bones = [4, 5, 6, 8, 9, 10, 12, 13, 14, 16, 17, 18]
export async function makeDetector(mode: 'VIDEO' | 'IMAGE') {
  const { detector } = await import('./detector')
  return detector(mode, 'Detailed', new URL('.', document.baseURI).href)
}
export function readPose(marks: NormalizedLandmark[], aspect: number, mirror = false): Sample {
  // Solve in units of picture height to avoid skew from the video aspect ratio.
  const landmarks = marks.map((l) => ({
    x: (mirror ? 1 - l.x : l.x) * aspect,
    y: l.y,
    score: l.visibility ?? 1,
  }))
  const side = (index: number) => landmarks[mirror ? index : index % 2 ? index + 1 : index - 1]
  const mean = (...items: Key[]): Key => ({
    x: items.reduce((sum, q) => sum + q.x, 0) / items.length,
    y: items.reduce((sum, q) => sum + q.y, 0) / items.length,
    score: items.reduce((sum, q) => sum + q.score, 0) / items.length,
  })
  function center(a: Key, b: Key) {
    return { ...mean(a, b), score: Math.min(a.score, b.score) }
  }
  // The eye indices are consecutive per side, unlike the body pairs.
  const leftEye = mean(...landmarks.slice(mirror ? 1 : 4, mirror ? 4 : 7))
  const rightEye = mean(...landmarks.slice(mirror ? 4 : 1, mirror ? 7 : 4))
  const face = mean(landmarks[0], leftEye, rightEye, side(7), side(8), side(9), side(10))
  const tilt =
    distance(leftEye, rightEye) > 0.008 && Math.min(leftEye.score, rightEye.score) > 0.4
      ? clamp(wrap(angle(leftEye, rightEye) * 2) / 2, -1, 1)
      : undefined
  const hand = (i: number) => mean(side(i), side(i + 2), side(i + 4))
  const foot = (i: number) => mean(side(i), side(i), side(i + 2))
  return {
    landmarks,
    tilt,
    points: [
      center(side(23), side(24)),
      center(side(11), side(12)),
      face,
      side(11),
      side(13),
      side(15),
      hand(17),
      side(12),
      side(14),
      side(16),
      hand(18),
      side(23),
      side(25),
      foot(27),
      side(31),
      side(24),
      side(26),
      foot(28),
      side(32),
    ],
  }
}

// One-Euro filter on each angular degree of freedom and root coordinate.
// Unwrap angles around the preceding sample before estimating speed.
class OneEuro {
  value?: number
  raw = 0
  pending?: number
  velocity = 0
  time = 0
  filter(v: number, t: number, strength: number, angular: boolean, limit: number) {
    if (this.value === undefined) {
      this.raw = this.value = v
      this.time = t
      return v
    }
    const dt = clamp((t - this.time) / 1000, 1 / 240, 0.1)
    const alpha = (hz: number) => 1 / (1 + 1 / (2 * Math.PI * hz * dt))
    const delta = (a: number, b: number) => (angular ? wrap(a - b) : a - b)
    // A one-frame reversal is usually a swapped or lost landmark. Require
    // corroboration on the next sample before accepting a large discontinuity.
    if (angular && strength > 0 && Math.abs(delta(v, this.raw)) > 1.4) {
      if (this.pending === undefined || Math.abs(delta(v, this.pending)) > 0.85) {
        this.pending = v
        this.time = t
        return this.value
      }
    }
    this.pending = undefined
    const change = delta(v, this.value)
    const speed = clamp(delta(v, this.raw) / dt, -limit, limit)
    this.velocity += alpha(3.5) * (speed - this.velocity)
    // Maintain a low cutoff around rest. Open it on sustained travel or
    // a large residual. Limit the resulting step only once, after smoothing.
    const noise = angular ? 0.032 : 0.006
    const travel = Math.max(0, Math.abs(change) - noise)
    const cutoff =
      0.85 +
      14 * (1 - strength) ** 3 +
      (1.3 - strength * 0.7) *
        ((angular ? 2.9 : 14) * Math.abs(this.velocity) + (angular ? 30 : 100) * travel)
    this.value += clamp(change * (strength === 0 ? 1 : alpha(cutoff)), -limit * dt, limit * dt)
    this.raw = v
    this.time = t
    return this.value
  }
}
// Inclination of a pair, independent of which side faces the camera.
const slope = (a: Key, b: Key) => wrap(2 * angle(a, b)) / 2
export class MotionSolver {
  dynamics = new Dynamics()
  shoulders = 0
  hips = 0
  footAngle: number[] = []
  pose: Pose = rest()
  seen = 0
  origin?: Point
  scale = 1
  floor?: number
  lengths: number[] = []
  filters = Array.from({ length: 21 }, () => new OneEuro())
  calibration?: Calibration
  lean = 0
  tilt = 0
  calibrate(s: Sample, mode?: Calibration) {
    const q = s.points
    this.origin = { ...q[0] }
    this.calibration = mode
    this.lengths = q.map((a, i) => distance(a, q[parents[i]]))
    const torso = this.lengths[1],
      legs = (this.lengths[12] + this.lengths[13] + this.lengths[16] + this.lengths[17]) / 2
    this.scale = mode
      ? Math.max(0.08, torso + legs + distance(q[1], q[2]) * 1.6)
      : Math.max(0.08, torso / 0.29)
    this.floor = Math.min(q[13].score, q[17].score) > 0.45 ? Math.max(q[13].y, q[17].y) : undefined
    this.dynamics = new Dynamics()
    this.shoulders = mode ? slope(q[3], q[7]) : 0
    this.hips = mode ? slope(q[11], q[15]) : 0
    this.footAngle = []
    for (const i of [14, 18]) {
      const grounded = this.floor !== undefined && Math.abs(this.floor - q[i - 1].y) < 0.028 * this.scale
      if ((mode || grounded) && q[i].score >= 0.5 && this.lengths[i] > 0.008)
        this.footAngle[i] = angle(q[i - 1], q[i])
    }
    this.lean = mode ? clamp(wrap(angle(q[0], q[1]) + Math.PI / 2), -0.22, 0.22) : 0
    this.tilt = mode ? s.tilt || 0 : 0
    this.filters = Array.from({ length: 21 }, () => new OneEuro())
  }
  apply(sample: Sample, rig: Rig, smooth: number, threshold: number, t: number) {
    const q = sample.points,
      r = rig.joints,
      base = q[0],
      neck = q[1]
    if (Math.min(neck.score, base.score) < threshold || distance(neck, base) < 0.023) return this.pose.slice()
    if (!this.origin) this.calibrate(sample)
    const p = this.pose.slice()
    const filtered = (i: number, v: number, speed = 14) => this.filters[i].filter(v, t, smooth, i >= 2, speed)
    p[0] = filtered(0, clamp((base.x - this.origin!.x) / this.scale, -0.29, 0.29), 1.7)
    p[19] = filtered(19, clamp(wrap(angle(base, neck) + Math.PI / 2) - this.lean, -1.3, 1.3), 6)
    // Shoulder and pelvic roll move independently of spine lean. The
    // stored angles are relative to the spine so legacy clips stay intact.
    for (const i of [3, 11]) {
      const a = q[i],
        b = q[i + 4]
      if (Math.min(a.score, b.score) < threshold || distance(a, b) < 0.053 * this.scale) continue
      const roll = slope(a, b) - (i === 3 ? this.shoulders : this.hips)
      const offset = clamp(wrap(2 * (roll - p[19])) / 2, i === 3 ? -0.53 : -0.42, i === 3 ? 0.53 : 0.42)
      p[i] = p[i + 4] = filtered(i, offset * 0.88, 5)
    }
    if (q[2].score >= threshold) {
      const head = wrap(angle(neck, q[2]) + Math.PI / 2)
      p[2] = filtered(
        2,
        clamp(sample.tilt === undefined ? head : 0.7 * (sample.tilt - this.tilt) + 0.3 * head, -1, 1),
        7,
      )
    }
    for (const i of bones) {
      const j = parents[i],
        len = distance(q[i], q[j])
      if (Math.min(q[i].score, q[j].score) < threshold || len < 0.004) continue
      // A calibrated bone that has all but disappeared in projection is
      // foreshortened or occluded. Hold it until its direction is reliable.
      if (this.calibration && (len < this.lengths[i] * 0.17 || len > this.lengths[i] * 2.65)) continue
      const turn = wrap(angle(q[j], q[i]) - angle(r[j], r[i]))
      const parent = p[j] + (rig.offsets[j] || 0)
      const target =
        i === 14 || i === 18
          ? clamp(
              this.footAngle[i] === undefined ? turn : wrap(angle(q[j], q[i]) - this.footAngle[i]),
              -0.85,
              0.85,
            )
          : i === 6 || i === 10
            ? parent + clamp(wrap(turn - parent), -0.8, 0.8)
            : turn
      p[i] = filtered(i, wrap(target - rig.offsets[i]), i % 4 === 2 ? 9 : 15)
    }
    // Rotation-only FK keeps every sprite bone at its bind length even for
    // extreme proportions. Use calibrated ankle travel for airborne poses.
    let height = (base.y - this.origin!.y) / this.scale
    if (Math.min(q[13].score, q[17].score) >= threshold) {
      const feet = Math.max(q[13].y, q[17].y)
      this.floor ??= feet
      p[1] = 0
      const bent = solve(
        r,
        p.map((v, i) => v + (rig.offsets[i] || 0)),
        rig.height,
      )
      height =
        ((rig.ankleShift || 0) - Math.max(bent[13].y - r[13].y, bent[17].y - r[17].y)) / rig.height +
        Math.min(0, (feet - this.floor + 0.012) / this.scale)
    }
    p[1] = filtered(1, clamp(height, -0.32, 0.22), 2.3)
    p[20] = t * 0.004
    this.dynamics.measure(p, t, q, rig, this.floor, this.scale, threshold)
    this.seen = t
    this.pose = p
    return p
  }
}
export class Tracker {
  video = document.createElement('video')
  stream?: MediaStream
  frames?: CameraFrames
  driver = new MotionSolver()
  points: Key[] = []
  sample?: Sample
  last = 0
  pose = rest()
  feel: Feel = { ...defaultFeel }
  get seen() {
    return this.driver.seen
  }
  constructor() {
    this.video.muted = true
    this.video.playsInline = true
  }
  async start(quality: Quality = 'Fast') {
    if (!navigator.mediaDevices?.getUserMedia) throw Error('Camera access needs localhost or HTTPS.')
    this.stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 960 }, height: { ideal: 540 }, frameRate: { ideal: 30 }, facingMode: 'user' },
      audio: false,
    })
    this.video.srcObject = this.stream
    await this.video.play()
    this.frames = new CameraFrames(this.video, quality)
    await this.frames.start()
    this.reset()
  }
  async switchQuality(quality: Quality) {
    const old = this.frames
    if (!old) return
    const next = new CameraFrames(this.video, quality)
    try {
      await next.start()
    } catch (e) {
      next.close()
      throw e
    }
    if (this.frames !== old) {
      next.close()
      return
    }
    this.frames = next
    old.close()
  }
  reset() {
    this.frames?.reset()
    this.driver = new MotionSolver()
    this.sample = undefined
    this.points = []
    this.last = 0
    this.pose = rest()
  }
  stop() {
    this.frames?.close()
    this.frames = undefined
    this.stream?.getTracks().forEach((t) => t.stop())
    this.stream = undefined
    this.video.srcObject = null
    this.reset()
  }
  update(rig: Rig, mirror: boolean, smooth: number, threshold: number) {
    const v = this.video,
      result = this.frames?.take()
    if (result) {
      const { stamp: t, marks } = result
      this.last = t
      if (!marks) {
        this.points = []
        this.sample = undefined
      } else {
        const aspect = v.videoWidth / v.videoHeight
        this.sample = readPose(marks, aspect, mirror)
        this.points = this.sample.points.map((a) => ({ ...a, x: a.x / aspect }))
        this.driver.apply(this.sample, rig, smooth, threshold, t)
      }
    }
    if (this.seen) this.pose = this.driver.dynamics.render(performance.now(), this.feel)
  }
}
