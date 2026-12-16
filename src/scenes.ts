import { dollar as $ } from './ui'
import type { View } from './view'

const scenes = [
  { id: 'studio', name: 'Black studio', floor: 0 },
  { id: 'transparent', name: 'Transparent', floor: 0 },
  { id: 'crimson', name: 'Crimson Hollow', floor: 0.814 },
  { id: 'moss', name: 'Moss Vault', floor: 0.644 },
  { id: 'moon', name: 'Moonwater', floor: 0.809 },
  { id: 'garden', name: 'Still Garden', floor: 0.8 },
  { id: 'ruins', name: 'Sunlit Ruins', floor: 0.805 },
  { id: 'rooftop', name: 'Neon Rooftop', floor: 0.805 },
] as const
export type Scene = (typeof scenes)[number]['id']

// The backdrop sits below the transparent sprite layer. Each scene has its
// own floor height in the source art. Map it to the same game-space baseline.
export class Backdrop {
  canvas = $<HTMLCanvasElement>('backdrop')
  images = new Map<Scene, HTMLImageElement>()
  key = ''
  draw(id: Scene, w: number, h: number, unit: number, ground: number) {
    const surface = this.canvas
    const src = this.images.get(id)
    const key = [id, w, h, unit, ground].join('/')
    if (key === this.key) return
    if (!src || !src.naturalWidth) {
      surface.width = 1
      this.key = ''
      return
    }
    this.key = key
    const width = (surface.width = Math.ceil(w / unit)),
      height = (surface.height = Math.round(h / unit))
    const ctx = surface.getContext('2d')!
    const foot = src.height * scenes.find((s) => s.id === id)!.floor
    const baseline = Math.round(ground / unit)
    const sw = Math.min(src.width, ((src.height * width) / height) * 1.24)
    const topHeight = Math.min(foot, ((sw * baseline) / width) * 1.18)
    const depth = Math.min(src.height - foot, (topHeight * (height - baseline)) / baseline)
    // Keep the contact line exactly on a pixel boundary. Sample the sky
    // and the platform separately, so wider screens don't lose the floor.
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(src, (src.width - sw) / 2, foot - topHeight, sw, topHeight, 0, 0, width, baseline)
    ctx.drawImage(src, (src.width - sw) / 2, foot, sw, depth, 0, baseline, width, height - baseline)
    surface.style.width = width * unit + 'px'
    surface.style.height = height * unit + 'px'
  }
}
export function setupScenes(view: View, redraw: () => void) {
  const controls = $('scenes')
  const panel = $('scenePanel')
  const toggle = $('sceneToggle')
  const open = (on: boolean) => {
    panel.classList.toggle('expanded', on)
    toggle.setAttribute('aria-expanded', String(on))
  }
  toggle.onclick = () => open(!panel.classList.contains('expanded'))
  document.addEventListener('pointerdown', (e) => {
    if (!panel.contains(e.target as Node)) open(false)
  })
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && panel.classList.contains('expanded')) {
      open(false)
      toggle.focus()
      e.stopImmediatePropagation()
    }
  })
  const buttons = scenes.map(({ id, name, floor }) => {
    const b = document.createElement('button')
    b.type = 'button'
    b.className = 'sceneChoice'
    b.dataset.scene = id
    b.dataset.label = name
    b.setAttribute('aria-label', name)
    b.onclick = () => {
      select(id)
      open(false)
    }
    if (floor) {
      const image = new Image()
      image.onload = () => {
        if (id === view.scene) {
          view.backdrop.key = ''
          redraw()
        }
      }
      image.src = './' + id + '.png'
      view.backdrop.images.set(id, image)
      b.style.backgroundImage = 'url("./' + id + '.png")'
    }
    controls.append(b)
    return b
  })
  const grid = new Set<Scene>(['studio'])
  function showGrid() {
    view.grid = grid.has(view.scene)
    $('grid').classList.toggle('on', view.grid)
    $('grid').setAttribute('aria-pressed', String(view.grid))
    redraw()
  }
  function select(id: Scene, save = true) {
    view.scene = id
    $('backdrop').dataset.scene = id
    buttons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.scene === id)))
    const name = scenes.find((s) => s.id === id)!.name
    toggle.setAttribute('aria-label', 'Preview scene · ' + name)
    showGrid()
    if (save)
      try {
        localStorage.setItem('spriterig-scene', id)
      } catch {
        /* Session only */
      }
  }
  $('grid').onclick = () => {
    if (grid.has(view.scene)) grid.delete(view.scene)
    else grid.add(view.scene)
    showGrid()
  }
  let saved: string | null = null
  try {
    saved = localStorage.getItem('spriterig-scene')
  } catch {
    /* Session only */
  }
  select(scenes.find((s) => s.id === saved)?.id ?? 'crimson', false)
  return () => select(scenes[(scenes.findIndex((s) => s.id === view.scene) + 1) % scenes.length].id)
}
