import { heroes, heroTile, top } from './heroes'
import { createCanvas, type Character, type Rig, type Source } from './rig'
import { animalExamples, animalPoints, animalRest, paintAnimal } from './animal'
import { examples, type Clip } from './motion'

export type Entry = Character & { id: string; preview?: string }
type DocumentState = { name: string; clips: Clip[]; selected: number }
export type Project = DocumentState & {
  characters: Entry[]
  active: string
  size: number
  other?: Pick<DocumentState, 'clips' | 'selected'>
}
export type Legacy = DocumentState & { char: Character }

function animals(): Entry[] {
  return (['cat', 'fox'] as const).map((animal) => ({
    id: animal,
    animal,
    name: animal === 'cat' ? 'Cat' : 'Fox',
    rig: [],
    sources: [{ name: animal, part: 0, url: '' }],
  }))
}
// Share animations within a body plan. Keep the other collection in the
// project so switching between people and animals never overwrites a take.
export function switchBank(project: Project, next: Entry) {
  if (!!current(project).animal === !!next.animal) return false
  const previous = { clips: project.clips, selected: project.selected }
  const bank = project.other ?? { clips: next.animal ? animalExamples() : examples(), selected: 0 }
  project.other = previous
  project.clips = bank.clips
  project.selected = bank.selected
  return true
}
export function starters(): Entry[] {
  const people = heroes.map(({ name, left, joints }, cell) => ({
    id: name.toLowerCase(),
    name,
    rig: [],
    sources: [
      {
        name: name + '.png',
        url: './heroes.png',
        part: 0,
        cell,
        pivots: joints.map(([x, y]) => ({ x: (x - left) / 8, y: (y - top) / 8 })),
      },
    ],
  }))
  return [...people, ...animals()]
}
export const newProject = (): Project => ({
  name: 'Untitled project',
  characters: starters(),
  active: 'sky',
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
  // Upgrade only untouched sample clips, including the inactive bank.
  const samples = examples()
  const upgrade = (clips: Clip[]) =>
    clips.map((c) => {
      if (c.source || c.start || c.end !== c.frames.length - 1 || c.blend) return c
      const hashes =
        c.fps === 12
          ? [1904087568, 1961301574, -136547085, 958173587, 605911133]
          : c.fps === 24
            ? [1609223472, -1503203833]
            : []
      if (!hashes.length) return c
      let h = 0
      for (const p of c.frames) for (const v of p) h = (Math.imul(h, 31) + Math.round(v * 100000)) | 0
      const i = hashes.indexOf(h)
      return i >= 0 && samples[i].name === c.name ? samples[i] : c
    })
  if ('characters' in data && current(data).animal) {
    if (data.other) data.other.clips = upgrade(data.other.clips)
  } else data.clips = upgrade(data.clips)
  if ('characters' in data) {
    const characters = starters().map((c) => {
      const saved = data.characters.find((old) => old.id === c.id)
      return saved ? { ...c, rig: saved.rig, strokes: saved.strokes } : c
    })
    characters.push(...data.characters.filter((c) => !!c.preview || !!c.sources[0]?.image))
    const active = characters.some((c) => c.id === data.active) ? data.active : 'sky'
    return { ...data, characters, active, size: data.size || 128 }
  }
  const project: Project = {
    name: data.name,
    selected: data.selected,
    clips: data.clips,
    characters: starters(),
    active: 'sky',
    size: 128,
  }
  if (data.char.sources[0].url !== './kai.png') {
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
  if (c.animal) {
    const q = animalPoints(animalRest, Array(21).fill(0).concat(0.58, 0.73, 0.4, 0.06))
    const scale = canvas.width / (large ? 130 : 43)
    paintAnimal(
      canvas.getContext('2d')!,
      c.animal,
      q,
      0,
      scale,
      canvas.width / 2 - (large ? 74 : 110) * scale,
      canvas.height / 2 - (large ? 67 : 57) * scale,
    )
    return card
  }
  const cell = source.cell!
  heroTile(cell)
    .then((image) => {
      const {
        left,
        face: [x, y, w],
      } = heroes[cell]
      const ctx = canvas.getContext('2d')!
      ctx.imageSmoothingEnabled = false
      const center = [344, 992, 1636][cell]
      if (large)
        ctx.drawImage(image, (center - left) / 8 - 72, 0, 144, 144, 0, 0, canvas.width, canvas.height)
      else
        ctx.drawImage(image, (x - left) / 8, (y - top) / 8, w / 8, w / 8, 0, 0, canvas.width, canvas.height)
    })
    .catch(() => {
      card.textContent = 'Preview unavailable'
    })
  return card
}
