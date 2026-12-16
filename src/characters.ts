import { createCanvas, demo, loadImage, type Character, type Rig, type Source } from './rig'
import { examples, type Clip } from './motion'

export type Entry = Character & { id: string; preview?: string }
type DocumentState = { name: string; clips: Clip[]; selected: number }
export type Project = DocumentState & { characters: Entry[]; active: string; size: number }
export type Legacy = DocumentState & { char: Character }

// The three equally sized cells in cast.png each have their own bind pose.
// Coordinates here are in the local 724 x 724 frame, before retargeting.
function cast(name: string, cell: number, coords: number[][]): Entry {
  return {
    id: name.toLowerCase(),
    name,
    sources: [
      { name: name + '.png', part: 0, url: './cast.png', cell, pivots: coords.map(([x, y]) => ({ x, y })) },
    ],
    rig: [],
  }
}
export function starters(): Entry[] {
  return [
    { ...demo, id: 'kai', name: 'Kai' },
    cast('Nova', 0, [
      [399, 401],
      [395, 227],
      [395, 122],
      [321, 268],
      [278, 342],
      [246, 405],
      [238, 444],
      [471, 268],
      [507, 342],
      [539, 404],
      [544, 444],
      [349, 409],
      [299, 553],
      [271, 629],
      [222, 685],
      [442, 409],
      [475, 554],
      [485, 628],
      [550, 684],
    ]),
    cast('Bolt', 1, [
      [354, 408],
      [354, 235],
      [350, 145],
      [264, 274],
      [225, 347],
      [198, 420],
      [184, 460],
      [442, 274],
      [477, 347],
      [504, 420],
      [525, 460],
      [311, 421],
      [260, 522],
      [227, 633],
      [171, 683],
      [401, 421],
      [452, 522],
      [482, 631],
      [536, 683],
    ]),
    cast('Fern', 2, [
      [338, 411],
      [340, 236],
      [333, 142],
      [266, 279],
      [215, 365],
      [184, 411],
      [169, 448],
      [407, 279],
      [452, 364],
      [469, 412],
      [478, 449],
      [299, 423],
      [249, 547],
      [211, 632],
      [159, 681],
      [385, 423],
      [420, 544],
      [442, 633],
      [496, 681],
    ]),
  ]
}
export const newProject = (): Project => ({
  name: 'Untitled project',
  characters: starters(),
  active: 'kai',
  size: 128,
  clips: examples(),
  selected: 0,
})
export function current(project: Project) {
  return project.characters.find((c) => c.id === project.active) || project.characters[0]
}
export function uniqueName(project: Project, label: string, except?: Entry) {
  let i = 2,
    name = label
  while (project.characters.some((c) => c !== except && c.name.toLowerCase() === name.toLowerCase()))
    name = label + ' ' + i++
  return name
}

// Large immutable images stay as Blobs. Undo, clip edits and IndexedDB saves can
// share their underlying data instead of copying entire base64 strings.
export async function uploaded(project: Project, sources: Source[], original?: Character): Promise<Entry> {
  const label = original?.name ?? (sources.length === 1 ? sources[0].name : sources.length + ' layers')
  const images = await Promise.all(
    sources.map(async (source) => {
      if (!source.url.startsWith('data:')) return source
      const image = await (await fetch(source.url)).blob()
      return { ...source, url: '', image }
    }),
  )
  return {
    ...original,
    id: crypto.randomUUID(),
    sources: images,
    rig: original?.rig ?? [],
    name: uniqueName(project, label.replace(/\.(png|webp|jpe?g)$/i, '') || 'Character'),
  }
}
export async function restore(data?: Project | Legacy): Promise<Project> {
  if (!data) return newProject()
  if ('characters' in data) return { ...data, size: data.size || 128 }
  const project: Project = {
    name: data.name,
    selected: data.selected,
    clips: data.clips,
    characters: starters(),
    active: 'kai',
    size: 128,
  }
  if (data.char.sources[0].url === demo.sources[0].url) {
    Object.assign(project.characters[0], { rig: data.char.rig, strokes: data.char.strokes })
  } else {
    const entry = await uploaded(project, data.char.sources, data.char)
    project.characters.push(entry)
    project.active = entry.id
  }
  return project
}

export function makePreview(rig: Rig) {
  const canvas = createCanvas(224),
    ctx = canvas.getContext('2d')!
  const { l, r, t, b } = rig.box
  const w = r - l + 1,
    h = b - t + 1
  const scale = 208 / Math.max(w, h)
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(rig.image, l, t, w, h, 112 - (w * scale) / 2, 112 - (h * scale) / 2, w * scale, h * scale)
  return canvas.toDataURL()
}

// Small portrait crops keep faces legible in the sidebar. The library shows
// the entire frame, including the extent of layered uploads.
const portraits: Record<string, number[]> = {
  kai: [398, -36, 520],
  nova: [192, -14, 400],
  bolt: [157, -14, 392],
  fern: [130, -6, 402],
}
export function characterArt(c: Entry, large = false) {
  const source = c.sources[0]
  const card = document.createElement('span')
  card.className = 'characterArt'
  if (c.preview) {
    card.classList.add('checker')
    const img = new Image()
    img.alt = ''
    img.src = c.preview
    card.append(img)
    return card
  }
  const canvas = createCanvas(large ? 300 : 152)
  card.dataset.hero = c.id
  card.append(canvas)
  loadImage(source.url)
    .then((image) => {
      const size = image.height
      const [x, y, w] = large ? [0, 0, size] : portraits[c.id]
      const ctx = canvas.getContext('2d')!
      ctx.imageSmoothingEnabled = true
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(image, (source.cell ?? 0) * size + x, y, w, w, 0, 0, canvas.width, canvas.height)
    })
    .catch(() => {
      card.textContent = 'Preview unavailable'
    })
  return card
}
