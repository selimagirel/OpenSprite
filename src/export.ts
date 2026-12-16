import { zipSync, strToU8 } from 'fflate'
import { createCanvas, type Rig } from './rig'
import { frame, type Clip } from './motion'
export type Settings = {
  w: number
  h: number
  padding: number
  pixel: boolean
  columns: number
  layout: 'rows' | 'grid'
  type: 'all' | 'sheet' | 'frames'
}
export const safe = (name: string) => name.replace(/[^\p{L}\p{N}._-]+/gu, '_').replace(/^\.+/, '') || 'clip'
export const blob = (c: HTMLCanvasElement) =>
  new Promise<Blob>((res, rej) =>
    c.toBlob(
      (b) => (b ? res(b) : rej(Error('PNG encoding failed. Reduce the sheet dimensions.'))),
      'image/png',
    ),
  )
export function download(file: Blob, name: string) {
  const url = URL.createObjectURL(file),
    a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
export function measure(clips: Clip[], s: Settings) {
  const lengths = clips.map((c) => c.end - c.start + 1),
    count = lengths.reduce((a, b) => a + b, 0)
  const cols = s.layout === 'grid' ? Math.min(count, s.columns) : Math.max(...lengths)
  const rows = s.layout === 'grid' ? Math.ceil(count / cols) : clips.length
  return { count, cols, rows, width: (s.w + 2 * s.padding) * cols, height: (s.h + 2 * s.padding) * rows }
}
// Fit a common pivot and scale across clips, including vertical root motion.
// Scan alpha bounds of low resolution samples to account for swinging accessories.
export async function fit(rig: Rig, clips: Clip[], progress: (n: number) => void) {
  const probe = createCanvas(256),
    ctx = probe.getContext('2d', { willReadFrequently: true })!
  let l = 128,
    r = 128,
    t = 128,
    b = 128,
    n = 0
  const total = clips.reduce((a, c) => a + c.end - c.start + 1, 0)
  for (const c of clips)
    for (let i = c.start; i <= c.end; i++) {
      rig.render(probe, frame(c, i), 92 / rig.height, 128, 128)
      const src = ctx.getImageData(0, 0, 256, 256).data
      for (let j = 3; j < src.length; j += 4)
        if (src[j]) {
          const x = (j >> 2) % 256,
            y = j >> 10
          l = Math.min(l, x)
          r = Math.max(r, x)
          t = Math.min(t, y)
          b = Math.max(b, y)
        }
      if (++n % 16 === 0) {
        progress((n / total) * 0.2)
        await new Promise((r) => setTimeout(r, 0))
      }
    }
  return { l: l - 131, r: r - 125, t: t - 131, b: b - 125 }
}
export type FitBox = Awaited<ReturnType<typeof fit>>
// Cache the bounds by mesh and immutable frame array. A trim or blend change
// only invalidates that clip. Subset exports reuse the full project's bounds.
const boundsCache = new WeakMap<
  Rig['meshes'],
  WeakMap<Clip['frames'], { key: string; value: Promise<FitBox> }>
>()
export async function projectFit(rig: Rig, clips: Clip[], progress: (n: number) => void = () => {}) {
  const mesh = rig.meshes
  let cache = boundsCache.get(mesh)
  if (!cache) {
    cache = new WeakMap()
    boundsCache.set(mesh, cache)
  }
  const bounds = { l: Infinity, r: -Infinity, t: Infinity, b: -Infinity }
  for (let i = 0; i < clips.length; i++) {
    const clip = clips[i]
    const key = [clip.start, clip.end, clip.blend].join('/')
    let entry = cache.get(clip.frames)
    if (entry?.key !== key) {
      entry = { key, value: fit(rig, [{ ...clip }], (n) => progress((i + n) / clips.length)) }
      cache.set(clip.frames, entry)
    }
    const box = await entry.value
    bounds.l = Math.min(bounds.l, box.l)
    bounds.t = Math.min(bounds.t, box.t)
    bounds.r = Math.max(bounds.r, box.r)
    bounds.b = Math.max(bounds.b, box.b)
    if (mesh !== rig.meshes) break
  }
  return bounds
}
export function geometry(s: { w: number; h: number }, fitBox: FitBox, rig: Rig) {
  const ratio = Math.min(s.w / (fitBox.r - fitBox.l), s.h / (fitBox.b - fitBox.t))
  const ox = Math.round((s.w - (fitBox.l + fitBox.r) * ratio) * 0.5),
    oy = Math.round((s.h - (fitBox.t + fitBox.b) * ratio) * 0.5)
  return { ox, oy, scale: (ratio * 92) / rig.height }
}
export function drawFrame(s: Settings, fitBox: FitBox, rig: Rig) {
  const { ox, oy, scale } = geometry(s, fitBox, rig)
  const mult = s.pixel ? 1 : 2
  const frameCanvas = createCanvas(s.w, s.h),
    target = frameCanvas.getContext('2d')!
  const scratch = mult === 1 ? frameCanvas : createCanvas(s.w * mult, s.h * mult)

  return {
    canvas: frameCanvas,
    ox,
    oy,
    render: (pose: number[]) => {
      rig.render(scratch, pose, scale * mult, ox * mult, oy * mult)
      if (mult > 1) {
        target.clearRect(0, 0, s.w, s.h)
        target.drawImage(scratch, 0, 0, s.w, s.h)
      }
    },
  }
}
export async function pack(
  rig: Rig,
  clips: Clip[],
  project: string,
  s: Settings,
  progress: (n: number) => void,
  pngOnly = false,
  allClips = clips,
) {
  const { width, height, cols, count } = measure(clips, s)
  if (s.type !== 'frames' && (width > 16384 || height > 16384 || width * height > 50000000))
    throw Error('Sheet too large. Reduce dimensions, change the grid or export individual frames.')
  if (s.type !== 'sheet' && count * s.w * s.h > 180000000)
    throw Error('Reduce the frame dimensions or select fewer clips for this ZIP.')
  const fitBox = await projectFit(rig, allClips, progress)
  const { canvas: frameCanvas, ox, oy, render } = drawFrame(s, fitBox, rig)
  const sheet = s.type === 'frames' ? null : createCanvas(width, height)
  const sheetCtx = sheet?.getContext('2d')
  const files: Record<string, Uint8Array> = {},
    frames: any[] = [],
    tags: any[] = []
  let index = 0
  for (const [row, c] of clips.entries()) {
    const from = index
    for (let i = c.start; i <= c.end; i++, index++) {
      const pos = s.layout === 'rows' ? i - c.start : index % cols
      const line = s.layout === 'rows' ? row : Math.floor(index / cols)
      const x = pos * (s.w + 2 * s.padding) + s.padding,
        y = line * (s.h + 2 * s.padding) + s.padding
      render(frame(c, i))
      sheetCtx?.drawImage(frameCanvas, x, y)
      const filename =
        'frames/' +
        String(row + 1).padStart(2, '0') +
        '_' +
        safe(c.name) +
        '/' +
        String(i - c.start + 1).padStart(4, '0') +
        '.png'
      if (s.type !== 'sheet') files[filename] = new Uint8Array(await (await blob(frameCanvas)).arrayBuffer())
      frames.push({
        filename,
        frame: { x: sheet ? x : 0, y: sheet ? y : 0, w: s.w, h: s.h },
        duration: Math.round(1000 / c.fps),
        tag: c.name,
      })
      if (index % 5 === 0) {
        progress(0.2 + (0.78 * index) / count)
        await new Promise((r) => setTimeout(r, 0))
      }
    }
    tags.push({ name: c.name, from, to: index - 1, fps: c.fps, direction: 'forward' })
  }
  if (sheet && pngOnly) {
    download(await blob(sheet), safe(project) + '.png')
    progress(1)
    return
  }
  const png = sheet ? await blob(sheet) : null
  if (png) files['spritesheet.png'] = new Uint8Array(await png.arrayBuffer())
  const meta = {
    app: 'OpenSprite',
    frameSize: { w: s.w, h: s.h },
    character: rig.source.name,
    image: sheet ? 'spritesheet.png' : null,
    size: sheet ? { w: width, h: height } : { w: s.w, h: s.h },
    pivot: { x: ox, y: oy },
    padding: sheet ? s.padding : 0,
    frameTags: tags,
  }
  files['atlas.json'] = strToU8(JSON.stringify({ frames, meta }, null, 2))
  download(
    new Blob([zipSync(files, { level: 0 }) as BlobPart], { type: 'application/zip' }),
    safe(project) + '.zip',
  )
  progress(1)
  if (sheet && png)
    return {
      sheet,
      png,
      frames,
      meta,
      name: safe(project) + '.zip',
      json: new Blob([files['atlas.json'] as BlobPart], { type: 'application/json' }),
    }
}
