// Sheet coordinates are in source pixels. The supplied artwork uses an
// 8-pixel grid. Sample the center of each cell to keep hard alpha edges.
export const heroes = [
  {
    name: 'Sky',
    left: -136,
    face: [176, 480, 496],
    joints: [
      [440, 1144],
      [432, 860],
      [440, 712],
      [352, 916],
      [304, 1024],
      [264, 1144],
      [248, 1184],
      [512, 924],
      [584, 1032],
      [616, 1144],
      [632, 1184],
      [384, 1168],
      [332, 1312],
      [264, 1480],
      [296, 1560],
      [504, 1168],
      [512, 1312],
      [520, 1480],
      [600, 1560],
    ],
  },
  {
    name: 'Ruby',
    left: 504,
    face: [808, 464, 504],
    joints: [
      [1072, 1144],
      [1064, 860],
      [1072, 712],
      [984, 920],
      [928, 1032],
      [896, 1144],
      [880, 1184],
      [1144, 928],
      [1208, 1032],
      [1256, 1144],
      [1272, 1184],
      [1016, 1168],
      [968, 1312],
      [904, 1480],
      [936, 1560],
      [1144, 1168],
      [1152, 1312],
      [1160, 1480],
      [1232, 1560],
    ],
  },
  {
    name: 'Onyx',
    left: 1080,
    face: [1400, 488, 520],
    joints: [
      [1664, 1080],
      [1656, 848],
      [1672, 712],
      [1584, 888],
      [1536, 968],
      [1488, 1040],
      [1464, 1072],
      [1720, 896],
      [1760, 996],
      [1792, 1080],
      [1832, 1112],
      [1608, 1104],
      [1560, 1296],
      [1512, 1496],
      [1536, 1576],
      [1712, 1104],
      [1736, 1296],
      [1760, 1496],
      [1832, 1576],
    ],
  },
]
export const top = 464
const tiles = new Map<number, Promise<HTMLCanvasElement>>()
export function heroTile(cell: number) {
  if (!tiles.has(cell)) tiles.set(cell, readTile(cell))
  return tiles.get(cell)!
}
let sheet: HTMLImageElement | undefined
async function readTile(cell: number) {
  if (!sheet) {
    sheet = new Image()
    sheet.src = './heroes.png'
  }
  await sheet.decode()
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 144
  const ctx = canvas.getContext('2d')!
  const left = heroes[cell].left
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(sheet, -left / 8, -top / 8, 256, 256)
  const image = ctx.getImageData(0, 0, 144, 144)
  for (let i = 0; i < 144 * 144; i++) {
    const x = left + (i % 144) * 8 + 4,
      y = top + Math.floor(i / 144) * 8 + 4
    // Ruby's cuff extends under the left edge of Onyx's hair.
    const owner = x < 668 ? 0 : x < (y < 944 ? 1248 : 1344) ? 1 : 2
    image.data[i * 4 + 3] = owner === cell && image.data[i * 4 + 3] >= 128 ? 255 : 0
  }
  ctx.putImageData(image, 0, 0)
  return canvas
}

// Split long hair behind the torso and keep the blade on the far hand.
export function heroRegion(cell: number, u: number, v: number) {
  const x = heroes[cell].left + 8 * u + 4,
    y = top + 8 * v + 4
  if (cell === 2) {
    if (y < 856 || (y < 936 && (x < 1496 || x > 1768))) return 2
    if (x > 1792 && y >= 1080 && y < 1240 && x > 1792 + (y - 1136) * 1.2) return 4
    if (y < 1100 && x > 1712 + Math.max(0, y - 928) * 0.34) return 4
    if (y < 1104 && x < 1616 - Math.max(0, y - 904) * 0.43) return 3
    // The cord crosses the wrist and waist in the source. Rebuild that
    // span between the two moving anchors instead of slicing it in two.
    if (v >= 72 && v <= 93 && u < (v < 79 ? 43 : v < 88 ? 52 : 50)) return 0
    if (v >= 79 && v <= 81 && u < 59) return 3
    // Keep both the outer tail and center lining on the belt. Only the
    // visible thigh, shin and boot travel with the near leg.
    if (v >= 82 && u < 59 - Math.max(0, v - 94) * 0.39 && (v < 121 || u < 48)) return 7
    if (v >= 91 && v < 124 && u >= 71 - (v - 91) * 0.35 && u < 74 + (v - 91) * 0.2) return 7

    if (y < 1104) return 1
    return x < 1664 ? 5 : 6
  }
  const ruby = cell === 1
  const X = x - (ruby ? 640 : 0)
  if (y < 864) return 2
  // Follow the diagonal outside edge of each sleeve down to the cuff.
  const hairline = ruby ? Math.max(210, 339 - (y - 864) * 0.58) : Math.max(182, 344 - (y - 864) * 0.68)
  if (y < (ruby ? 1264 : 1152) && X < hairline) return 7
  if (y < 1216 && X < Math.max(320, 399 - (y - 904) * 0.31)) return 3
  if (y < 1216 && X > Math.min(563, 493 + (y - 904) * 0.36)) return 4
  if (y < 1144) return 1
  return X < 448 ? 5 : 6
}

// Complete the hidden lining up to the belt. The side flap must have a
// continuous attachment even when the thigh swings completely forward.
export function coatLining(data: Uint32Array, w: number) {
  for (let y = 77; y <= 118; y++) {
    const edge = Math.round(61 - 0.6 * (y - 77))
    const end = Math.round(79 + 0.07 * (y - 77))
    for (let x = edge; x < end; x++) {
      const i = y * w + x
      if (!data[i])
        data[i] = x === edge || x === end - 1 || y === 118 ? 0xff251727 : x < 54 ? 0xff39205a : 0xff30163c
    }
  }
}

type Anchor = { x: number; y: number }
// Rasterize at export resolution, with sub-pixel curve steps so even a
// one-pixel cord stays continuous at the lowest sprite sizes.
export function drawCord(
  buf: Uint32Array,
  w: number,
  h: number,
  a: Anchor,
  b: Anchor,
  scale: number,
  phase: number,
) {
  const sag = scale * (18 + 2 * Math.sin(phase))
  const count = Math.ceil(3 * (Math.hypot(b.x - a.x, b.y - a.y) + 4 * sag))
  const radius = Math.max(0, Math.floor(scale * 0.7))
  for (let k = 0; k <= count; k++) {
    const t = k / count,
      arc = 4 * t * (1 - t)
    const x = Math.round(a.x + (b.x - a.x) * t - arc * sag * 0.32)
    const y = Math.round(a.y + (b.y - a.y) * t + arc * sag)
    for (let j = y - radius; j <= y + radius; j++)
      for (let i = x - radius; i <= x + radius; i++) {
        if (i >= 0 && j >= 0 && i < w && j < h) buf[j * w + i] = t < 0.4 || t > 0.8 ? 0xff338bde : 0xff65c7ff
      }
  }
}
