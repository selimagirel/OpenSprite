// Optional animation curves for a difficult performance. Positions are fractions
// of character height, angles in degrees relative to OpenSprite's bind pose.
import { clamp, solve, wrap, type Pose } from './motion'
import type { Rig } from './rig'
type Curve = { keys: number[][]; allowance: number }
type Guide = { format: string; channels: Record<string, Curve>; ground?: boolean }
export function parseGuide(raw: string): Guide {
  const data = JSON.parse(raw) as Guide
  if (
    !['OpenSprite/curves-1', 'SpriteRig/curves-1'].includes(data.format) ||
    !data.channels ||
    !Object.keys(data.channels).length
  )
    throw Error('Choose an OpenSprite motion guide.')
  for (const [id, c] of Object.entries(data.channels)) {
    if (
      !/^([0-9]|1[0-9]|21)$/.test(id) ||
      !Array.isArray(c.keys) ||
      !c.keys.length ||
      !Number.isFinite(c.allowance) ||
      c.allowance < 0 ||
      c.allowance > 180 ||
      !c.keys.every(
        (q, i) =>
          Array.isArray(q) &&
          q.length === 2 &&
          q.every(Number.isFinite) &&
          q[0] >= 0 &&
          q[0] <= 86400 &&
          Math.abs(q[1]) <= (+id < 2 ? 1 : 1080) &&
          (!i || q[0] > c.keys[i - 1][0]),
      )
    )
      throw Error('Invalid motion guide keyframes.')
  }
  return data
}
function curveValue(keys: number[][], t: number) {
  let next = keys.findIndex((row) => row[0] > t)
  if (next === -1) return keys[keys.length - 1][1]
  if (!next) return keys[0][1]
  const k = next - 1,
    a = keys[k],
    b = keys[k + 1],
    dur = b[0] - a[0],
    x = clamp((t - a[0]) / dur)
  const slope = (j: number) => {
    if (j < 1 || j === keys.length - 1) return 0
    const l = (keys[j][1] - keys[j - 1][1]) / (keys[j][0] - keys[j - 1][0]),
      r = (keys[j + 1][1] - keys[j][1]) / (keys[j + 1][0] - keys[j][0])
    return l * r > 0 ? (2 * l * r) / (l + r) : 0
  }
  return (
    a[1] + (b[1] - a[1]) * x * x * (3 - 2 * x) + dur * x * (1 - x) * ((1 - x) * slope(k) - x * slope(k + 1))
  )
}
export function guided(p: Pose, g: Guide | undefined, t: number, rig: Rig) {
  if (!g) return p
  const out = p.slice()
  for (const [channel, c] of Object.entries(g.channels)) {
    const id = +channel,
      unit = id < 2 ? 1 : Math.PI / 180,
      center = curveValue(c.keys, t) * unit
    const limit = c.allowance * unit
    const error = id < 2 ? p[id] - center : wrap((p[id] ?? center) - center)
    out[id] = center + (limit ? limit * Math.tanh(error / limit) : 0)
  }
  if (g.ground) {
    const r = rig.joints
    out[1] = 0
    const q = solve(
      r,
      out.map((v, i) => v + (rig.offsets[i] || 0)),
      rig.height,
    )
    out[1] = (rig.ankleShift - Math.max(q[13].y - r[13].y, q[17].y - r[17].y)) / rig.height
  }
  return out
}
// Original pixel-art accessory. The extra channel is its screen-space
// orientation. Clips without that channel continue to use the normal mesh.
let art: HTMLCanvasElement | undefined
export function drawAccessory(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  height: number,
) {
  if (!art) {
    const sprite = (art = document.createElement('canvas'))
    sprite.width = 67
    sprite.height = 20
    const pen = sprite.getContext('2d')!
    const ink = '#100f1e'
    const block = (x: number, y: number, w: number, h: number, c: string) => {
      pen.fillStyle = c
      pen.fillRect(x, y, w, h)
    }
    block(1, 7, 17, 6, ink)
    block(2, 8, 14, 4, '#673338')
    block(3, 8, 11, 1, '#e47951')
    block(0, 6, 5, 8, ink)
    block(1, 7, 3, 6, '#b84b35')
    block(1, 7, 2, 3, '#ffcd78')
    for (let i = 17; i < 67; i++) {
      const b = i < 53 ? 4 : i < 57 ? 3 : i < 61 ? 2 : i < 65 ? 1 : 0
      block(i, 9 - b, 1, 2 * b + 2, ink)
      if (b) {
        block(i, 10 - b, 1, b, '#f2fcff')
        block(i, 10, 1, b, '#7782a2')
      }
      if (b >= 3) {
        block(i, 11 - b, 1, b - 1, '#c8def4')
        block(i, 10, 1, 1, '#a9c5de')
      }
      if (b === 4 && i < 42) block(i, 9, 1, 1, '#fafbff')
    }
    for (let j = 0; j < 20; j++) {
      const xx = 13 + Math.floor(Math.abs(9.5 - j) / 3)
      block(xx, j, 6, 1, ink)
      if (j > 0 && j < 19) {
        block(xx + 1, j, 4, 1, '#a04a22')
        block(xx + 1, j, 2, 1, '#ffbf54')
        block(xx + 1, j, 1, 1, '#ffeb93')
      }
    }
    block(13, 7, 6, 6, ink)
    block(14, 8, 4, 4, '#ef342c')
    block(14, 8, 3, 1, '#ffce8e')
    block(5, 6, 7, 8, ink)
    block(6, 7, 5, 6, '#586175')
    block(6, 7, 5, 2, '#c6d3e4')
  }
  ctx.save()
  ctx.imageSmoothingEnabled = false
  ctx.translate(x, y)
  ctx.rotate(angle)
  const sc = height / 141
  ctx.scale(sc, sc)
  ctx.drawImage(art, -8, -10)
  ctx.restore()
}
