import { angle, clamp, distance, rest, solve, wrap, type Point, type Pose } from './motion'
import type { Rig } from './rig'
import type { Key } from './tracking'

export type Feel = { weight: number; plant: boolean }
export const defaultFeel: Feel = { weight: 0.6, plant: true }
const delta = (target: number, current: number, i: number) =>
  i < 2 ? target - current : wrap(target - current)

// Keep contact hysteresis on the measurement clock. Rendering faster must
// never turn one noisy landmark into several frames of confirmed contact.
class Contact {
  private prev?: Point
  private since?: number
  private reference?: Point
  anchor?: Point
  bend = 1
  weight = 0
  locked = false
  measure(foot: Key, floor: number | undefined, scale: number, dt: number, time: number, visible: boolean) {
    const speed = this.prev ? distance(foot, this.prev) / scale / dt : Infinity
    this.prev = visible ? { ...foot } : undefined
    const lift = floor === undefined ? Infinity : (floor - foot.y) / scale
    if (
      !visible ||
      lift > 0.037 ||
      speed > 0.5 ||
      (this.reference && distance(foot, this.reference) > 0.042 * scale)
    ) {
      this.locked = false
      this.since = this.reference = undefined
    } else if (!this.locked) {
      if (lift < 0.019 && speed < 0.21) {
        this.since ??= time
        if (time - this.since >= 55) {
          this.locked = true
          this.reference = { ...foot }
          this.anchor = undefined
        }
      } else this.since = undefined
    }
  }
  advance(dt: number, enabled: boolean) {
    if (!enabled) {
      this.weight = 0
      this.anchor = undefined
      return
    }
    this.weight = clamp(this.weight + dt * (this.locked ? 13 : -26))
    if (!this.weight) this.anchor = undefined
  }
  // Solve the hip-knee-ankle chain analytically. Preserve the knee side on
  // near-straight legs and fade unreachable targets instead of stretching.
  solve(out: Pose, points: Point[], rig: Rig, i: number, ground: number) {
    if (!this.weight) return
    const r = rig.joints,
      hip = points[i - 2],
      knee = points[i - 1],
      ankle = points[i]
    const a = distance(hip, knee),
      b = distance(knee, ankle)
    if (Math.min(a, b) < 1e-4) return
    if (!this.anchor) {
      this.anchor = {
        x: ankle.x,
        y: clamp(ground, ankle.y - 0.045 * rig.height, ankle.y + 0.045 * rig.height),
      }
      this.bend = Math.sign(wrap(angle(knee, ankle) - angle(hip, knee))) || (i === 13 ? -1 : 1)
    }
    const t = this.anchor,
      d = distance(hip, t)
    if (d < 1e-5) return
    const k = this.weight * clamp((0.09 - distance(ankle, t) / rig.height) / 0.04)
    // The drawn shoe already has its own neutral pitch. Blend back to
    // that angle at contact so a foreshortened toe cannot tip it upward.
    out[i + 1] += wrap(-out[i + 1]) * this.weight * 0.97
    const phi = Math.acos(clamp((d * d - a * a - b * b) / (2 * a * b), -1, 1)) * this.bend
    const thigh = angle(hip, t) - Math.atan2(b * Math.sin(phi), a + b * Math.cos(phi))
    for (const j of [i - 1, i]) {
      const goal = thigh + (j === i ? phi : 0) - angle(r[j - 1], r[j]) - rig.offsets[j]
      out[j] += clamp(wrap(goal - out[j]), -0.24, 0.24) * k
    }
  }
}

export class Dynamics {
  private feet = [new Contact(), new Contact()]
  private goal?: Pose
  private velocity = rest()
  private rate = rest()
  private state = rest()
  private stamp = 0
  private last = 0
  private interval = 1 / 30
  private rig?: Rig

  measure(
    goal: Pose,
    time: number,
    points: Key[],
    rig: Rig,
    floor: number | undefined,
    scale: number,
    threshold: number,
  ) {
    const elapsed = (time - this.stamp) / 1000
    if (!this.goal || elapsed > 0.32 || elapsed <= 0 || this.rig !== rig) {
      this.state = goal.slice()
      this.velocity = rest()
      this.rate = rest()
      this.feet = [new Contact(), new Contact()]
      this.last = time
      this.rig = rig
    } else {
      this.interval = clamp(elapsed, 1 / 120, 1 / 10)
      for (let i = 0; i < 20; i++) {
        const v = delta(goal[i], this.goal[i], i) / elapsed
        const bound = i < 2 ? 1.5 : 10
        // A rejected landmark or a direction change cancels prediction.
        this.rate[i] =
          Math.abs(v) < 1e-6
            ? 0
            : clamp(this.rate[i] * v > 0 ? 0.3 * this.rate[i] + 0.7 * v : v, -bound, bound)
      }
    }
    this.goal = goal.slice()
    this.stamp = time
    this.feet.forEach((foot, side) => {
      const i = 13 + side * 4
      foot.measure(
        points[i],
        floor,
        scale,
        this.interval,
        time,
        Math.min(points[i].score, points[i - 1].score, points[i - 2].score) >= threshold,
      )
    })
  }

  // Exact damped spring step for each joint. The pelvis and upper limbs lead.
  // Head, forearms and hands settle progressively later. Short prediction
  // covers a portion of inference time, and expires if input stops arriving.
  render(now: number, feel: Feel, live = true) {
    const rig = this.rig,
      goal = this.goal
    if (!goal || !rig) return rest()
    const age = Math.max(0, (now - this.stamp) / 1000)
    const dt = clamp((now - this.last) / 1000, 0, 0.12)
    this.last = now
    const amount = feel.weight
    const fresh = clamp(2 - age / this.interval)
    const lead = live ? Math.min(0.042, age + 0.012) * fresh : 0
    for (let i = 0; i < 20; i++) {
      const tip = [6, 10, 14, 18].includes(i),
        distal = [2, 5, 9].includes(i)
      const z = 0.98 - amount * (tip ? 0.38 : distal ? 0.29 : 0.14)
      const omega = 2 * Math.PI * (tip ? 20 - amount * 14 : distal ? 22 - amount * 13 : 24 - amount * 10)
      const max = i < 2 ? 0.021 : tip ? 0.1 : 0.16
      // Wrist inertia opposes a forearm swing. When the motion stops,
      // spring velocity carries the hands through the last few degrees.
      const dragAngle =
        i === 6 || i === 10
          ? clamp(-this.rate[i - 1] * 0.026, -0.19, 0.19)
          : i === 2
            ? clamp(-this.rate[19] * 0.028, -0.1, 0.1)
            : 0
      const target = goal[i] + clamp(lead * this.rate[i], -max, max) + amount * fresh * dragAngle
      const x = -delta(target, this.state[i], i)
      const v = this.velocity[i],
        drag = z * omega,
        b = omega * Math.sqrt(1 - z * z)
      const decay = Math.exp(-drag * dt),
        c = Math.cos(b * dt),
        s = Math.sin(b * dt) / b
      const next = target + decay * (x * c + (v + drag * x) * s)
      this.velocity[i] = decay * (v * c - (drag * v + omega * omega * x) * s)
      this.state[i] = amount ? next : target
      if (!amount) this.velocity[i] = 0
    }
    const out = this.state.slice()
    out[20] = goal[20] + Math.min(age, 0.12) * 4
    for (const foot of this.feet) foot.advance(dt, feel.plant)
    if (this.feet.some((foot) => foot.weight > 0)) {
      const q = solve(
        rig.joints,
        out.map((v, i) => v + (rig.offsets[i] || 0)),
        rig.height,
      )
      // Let the pelvis absorb a small difference in stance height before
      // solving the legs. This also damps floor penetration on landing.
      const ground = (i: number) => rig.joints[i].y + (rig.ankleShift || 0)
      const support = Math.max(...this.feet.map((foot) => foot.weight))
      let correction = Infinity
      for (const i of [13, 17])
        if (this.feet[(i - 13) / 4].weight > 0) correction = Math.min(correction, ground(i) - q[i].y)
      const shift = clamp(correction / rig.height, -0.025, 0.025) * support
      out[1] += shift
      for (const point of q) point.y += shift * rig.height
      this.feet.forEach((foot, side) => {
        const i = 13 + side * 4
        foot.solve(out, q, rig, i, ground(i))
      })
    }
    return out
  }
}
