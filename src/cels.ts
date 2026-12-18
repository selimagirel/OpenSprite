import { type Point } from './motion'

// The 640 x 360 GIF is decoded into a five-column atlas. It contains ten
// idle exposures followed by one full gait (source frames 12 through 24).
let atlas: Promise<HTMLImageElement> | undefined
export function loadCels() {
  if (!atlas) {
    const img = new Image()
    img.src = './cycles.png'
    atlas = img
      .decode()
      .then(() => img)
      .catch((error) => {
        atlas = undefined
        throw error
      })
  }
  return atlas
}

const edges = [0, 212, 411, 640]
const centers = [127, 320, 515]
const heights = [298, 286, 270]
// Landmarks in the reference walk. Each row stores near knee and ankle,
// far knee and ankle, then the near and far hand horizontal positions.
const steps = [
  [134, 254, 107, 303, 138, 258, 132, 310, 89, 166],
  [142, 250, 124, 304, 129, 254, 121, 309, 82, 173],
  [141, 256, 142, 307, 125, 256, 111, 310, 77, 179],
  [142, 260, 158, 310, 118, 259, 101, 310, 74, 182],
  [139, 263, 152, 313, 115, 259, 99, 305, 75, 179],
  [134, 264, 142, 312, 123, 257, 112, 297, 80, 171],
  [125, 258, 129, 311, 147, 254, 121, 293, 89, 159],
  [115, 258, 114, 312, 156, 250, 132, 294, 102, 146],
  [111, 260, 105, 313, 157, 250, 145, 296, 116, 140],
  [104, 262, 91, 312, 153, 258, 161, 310, 128, 136],
  [102, 263, 82, 313, 157, 262, 168, 312, 131, 130],
  [109, 263, 86, 306, 153, 262, 161, 312, 125, 137],
  [117, 259, 95, 299, 148, 260, 151, 311, 106, 151],
]
function handles(cell: number, id: number, ground: number): Point[] {
  const x = centers[cell] - edges[cell],
    s = heights[cell] / 298
  const walk = id >= 10
  const [kx, ky, ax, ay, fx, fy, bx, by, l, r] = steps[Math.max(0, id - 10)]
  const offset = walk
    ? [0, -2, -1, 0, 3, 2, 0, -2, -1, 0, 3, 2, 0][id - 10]
    : -2 * Math.sin((id * Math.PI) / 5)
  const pt = (u: number, v: number) => ({ x: x + (u - 127) * s, y: ground + (v - 338) * s })
  const hand = walk ? l : cell === 2 ? 71 : 81,
    far = walk ? r : 174
  const result = [pt(126, 211 + offset), pt(129, 133 + offset), pt(130, 96 + offset)]
  for (const [shoulder, h] of [
    [walk ? 111 : 100, hand],
    [walk ? 142 : 151, far],
  ]) {
    const dy = cell === 2 ? -6 : 0
    result.push(
      pt(shoulder, 148 + offset),
      pt((shoulder + h) / 2 - 4, 179 + offset + dy),
      pt(h, 210 + offset + dy),
      pt(h, 222 + offset + dy),
    )
  }
  result.push(
    pt(walk ? 120 : 107, 217 + offset),
    pt(walk ? kx : 98, walk ? ky : 264),
    pt(walk ? ax : 86, walk ? ay : 312),
    pt(walk ? ax + 17 : 94, walk ? ay + 18 : 330),
    pt(walk ? 134 : 145, 217 + offset),
    pt(walk ? fx : 150, walk ? fy : 264),
    pt(walk ? bx : 157, walk ? by : 312),
    pt(walk ? bx + 17 : 175, walk ? by + 18 : 330),
  )
  return result
}

// Flood only the exterior matte, preserving dark outlines, boots and
// enclosed costume details. Reject isolated background compression noise.
function cutout(im: ImageData) {
  const { width: w, height: h, data } = im,
    n = w * h
  const state = new Uint8Array(n),
    queue = new Int32Array(n)
  let count = 0
  const visit = (i: number) => {
    if (i < 0 || i >= n || state[i]) return
    const k = i * 4
    if (Math.max(Math.abs(data[k] - 22), Math.abs(data[k + 1] - 24), Math.abs(data[k + 2] - 28)) <= 6) {
      state[i] = 1
      queue[count++] = i
    }
  }
  for (let i = 0; i < n; i++) if (i < w || i >= n - w || i % w === 0 || i % w === w - 1) visit(i)
  for (let j = 0; j < count; j++) {
    const i = queue[j]
    visit(i - 1)
    visit(i + 1)
    visit(i - w)
    visit(i + w)
  }
  let ground = 0
  for (let k = 0; k < n; k++) {
    if (state[k]) continue
    count = 1
    queue[0] = k
    state[k] = 2
    for (let j = 0; j < count; j++) {
      const i = queue[j]
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const q = i + dy * w + dx
          if (state[q] === 0) {
            state[q] = 2
            queue[count++] = q
          }
        }
    }
    if (count < 80) {
      for (let j = 0; j < count; j++) state[queue[j]] = 1
    } else for (let j = 0; j < count; j++) ground = Math.max(ground, Math.floor(queue[j] / w))
  }
  // Dark footwear can share the exact GIF palette index of the matte.
  // Restore only short interior spans between two opaque boundaries.
  for (const stride of [w, 1]) {
    const limit = stride === w ? 10 : 6
    for (let i = stride; i < n; i++) {
      if (state[i] !== 1 || state[i - stride] !== 2) continue
      let j = 1
      while (j <= limit && state[i + j * stride] === 1) j++
      if (j > limit || state[i + j * stride] !== 2) continue
      for (let k = 0; k < j; k++) state[i + k * stride] = 2
    }
  }
  for (let i = 0; i < n; i++) if (state[i] === 1) data[i * 4 + 3] = 0
  return ground
}
export function readCel(img: HTMLImageElement, cell: number, id: number) {
  const canvas = document.createElement('canvas')
  const w = (canvas.width = edges[cell + 1] - edges[cell])
  canvas.height = 360
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(img, (id % 5) * 640 + edges[cell], Math.floor(id / 5) * 360, w, 360, 0, 0, w, 360)
  const data = ctx.getImageData(0, 0, w, 360)
  const ground = cutout(data)
  ctx.putImageData(data, 0, 0)
  return {
    canvas,
    ground,
    joints: handles(cell, id, ground),
    height: heights[cell],
    center: centers[cell] - edges[cell],
  }
}
