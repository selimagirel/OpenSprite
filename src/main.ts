import { editFrames } from './frameEditor'
import { showReceipt } from './receipt'
import { cleanup } from './cleanup'
import { calibrate } from './calibration'
import { importMotion } from './video'
import './style.css'
import {
  current,
  switchBank,
  makePreview,
  characterArt,
  restore,
  uploaded,
  newProject,
  uniqueName,
  type Entry,
  type Project,
} from './characters'
import { setupScenes } from './scenes'
import {
  layout,
  icon,
  button,
  dollar as $,
  toggle,
  select,
  attribution,
  escapeText as esc,
  frameSizes,
  framePicker,
  type Icon,
} from './ui'
import { Rig, colorCodes, type Stroke, parts, type Source } from './rig'
import { View, thumbnail } from './view'
import type { Quality } from './detector'
import { Tracker } from './tracking'
import { type Clip, type Pose, clamp, frame, between, mix, makeClip, distance } from './motion'
import { measure, pack, drawFrame, fit, projectFit, blob, download, safe, type Settings } from './export'

$('app').innerHTML = layout
const input = (id: string) => $<HTMLInputElement>(id)
const val = (id: string) => Number(input(id).value)
const act = (id: string, fn: (e: MouseEvent) => void) => ($(id).onclick = fn)
const content = (id: string, s: string) => ($(id).innerHTML = s)
const text = (id: string, s: string) => ($(id).textContent = s)
const setIcon = (id: string, i: Icon, size = 17) => content(id, icon(i, size))
const disabled = (id: string, b: boolean) => ($<HTMLButtonElement>(id).disabled = b)
const on = (id: string, b: boolean) => {
  $(id).classList.toggle('on', b)
  $(id).setAttribute('aria-pressed', String(b))
}
const dialog = $<HTMLDialogElement>('dialog'),
  view = new View(),
  tracker = new Tracker()
let project = newProject()
const character = () => current(project)
let rig: Rig,
  idx = 0,
  play = false,
  loop = true,
  dirty = true,
  live = false,
  opening = false,
  following = false,
  lock = false
let rec: { list: Pose[]; previous: Pose; last: number; start: number; fps: number; name: string } | null =
  null
let savedPoses: Pose[] = [],
  lastTick = 0,
  toastTimer = 0

const clip = () => project.clips[project.selected]
const history: Project[] = [],
  future: Project[] = []
const clone = () => structuredClone(project)
let db: IDBDatabase | undefined
function storage<T>(req: IDBRequest<T>) {
  return new Promise<T>((ok, no) => {
    req.onsuccess = () => ok(req.result)
    req.onerror = () => no(req.error)
  })
}
function historyIcons() {
  disabled('undo', !history.length || !!rec || view.editing || lock || opening)
  disabled('redo', !future.length || !!rec || view.editing || lock || opening)
}
function snapshot() {
  history.push(clone())
  if (history.length > 20) history.shift()
  future.length = 0
  historyIcons()
}
function save() {
  if (!db) {
    text('saved', 'Session only')
    return
  }
  const tr = db.transaction('state', 'readwrite')
  tr.objectStore('state').put(project, 'project')
  tr.oncomplete = () => content('saved', icon('CheckCheck', 17) + ' Saved locally')
  tr.onabort = () => {
    text('saved', 'Session only')
    toast('Local save failed. Check your browser storage before closing this tab.')
  }
}
function toast(s: string) {
  text('toast', s)
  $('toast').hidden = false
  clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => ($('toast').hidden = true), 3400)
}
function modal(title: string, html: string, actions = '', wide = false) {
  dialog.className = wide ? 'large' : ''
  dialog.innerHTML = `<div class="dialoghead"><h3>${esc(title)}</h3>${button('close', 'X', 'Close')}</div><div class="body">${html}</div>${actions ? '<div class="actions">' + actions + '</div>' : ''}`
  act('close', () => dialog.close())
  if ($('cancel')) act('cancel', () => dialog.close())
  if (!dialog.open) dialog.showModal()
}
const cancel = '<button id="cancel">Cancel</button>'
function ask(
  title: string,
  label: string,
  initial: string,
  action: string,
  confirm: (s: string) => void,
  extra = '',
) {
  modal(
    title,
    `<label class="field">${esc(label)}<input id="name" type="text" maxlength="50" value="${esc(initial)}"></label>${extra}`,
    cancel + `<button class="primary" id="confirm">${action}</button>`,
  )
  const n = input('name')
  n.focus()
  n.select()
  n.oninput = () => disabled('confirm', !n.value.trim())
  n.onkeydown = (e) => {
    if (e.key === 'Enter') $('confirm').click()
  }
  act('confirm', () => {
    if (n.value.trim()) {
      dialog.close()
      confirm(n.value.trim())
    }
  })
}
function unique(name: string) {
  let candidate = name,
    i = 2
  while (project.clips.some((c) => c.name === candidate)) candidate = name + ' ' + i++
  return candidate
}
function revealStage() {
  if (innerWidth <= 750 && $('stage').getBoundingClientRect().top < 0)
    $('stage').scrollIntoView({ block: 'start' })
}
function pickerCard(c: Entry, large = false) {
  const btn = document.createElement('button')
  btn.className = 'characterChoice'
  btn.title = c.name + (large ? (c.animal ? ' · 23 joints' : ' · 19 joints') : ' · Switch character')
  btn.setAttribute('aria-label', 'Switch to ' + c.name)
  btn.setAttribute('aria-pressed', String(c.id === project.active))
  btn.append(characterArt(c, large))
  const label = document.createElement('span')
  label.className = 'avatarLabel'
  label.textContent = c.name
  btn.append(label)
  if (c.id === project.active) {
    const badge = document.createElement('i')
    badge.innerHTML = icon('Check', 11, 3)
    btn.firstElementChild!.append(badge)
  }
  btn.disabled = !!rec || view.editing || opening
  btn.onclick = async () => {
    if (large) dialog.close()
    if (c.id === project.active || lock || rec || view.editing || opening) return
    const keyboard = btn.matches(':focus-visible')
    if (await changeCharacter(c)) {
      revealStage()
      if (keyboard)
        document
          .querySelector<HTMLButtonElement>('#character [aria-pressed="true"]')
          ?.focus({ preventScroll: true })
    }
  }
  return btn
}

function updateProfile() {
  input('frameSize').value = String(project.size)
  view.frameSize = project.size
  text('projectName', project.name)
  text('file', character().name)
  const animal = !!character().animal
  if (animal && live) void camera()
  $('right').classList.toggle('animal', animal)
  $('animalTip').hidden = !animal
  text('captureTitle', animal ? 'Animal motion' : 'Motion capture')
  $('record').title = animal
    ? 'Record animal playback'
    : live
      ? 'Record your movement'
      : 'Record playback. Turn on Camera to record your own movements.'
  $('file').title = character().name + ' · Rigged · ' + (animal ? 23 : 19) + ' joints'
  $('file').setAttribute('aria-live', 'polite')
  const starter = project.characters.filter((c) => !c.preview)
  const mine = project.characters.filter((c) => c.preview)
  $('starters').replaceChildren(...starter.map((c) => pickerCard(c)))
  $('myRow').hidden = !mine.length
  text('uploadCount', String(mine.length))
  $('uploaded').replaceChildren(...mine.map((c) => pickerCard(c)))
  const active = $('uploaded').querySelector<HTMLElement>('[aria-pressed="true"]')
  if (active) {
    const list = $('uploaded')
    const dx = active.getBoundingClientRect().left - list.getBoundingClientRect().left
    if (dx < 0 || dx + active.offsetWidth > list.clientWidth) list.scrollLeft += dx
  }
}
function gallery() {
  if (lock || rec || opening || view.editing) return
  const mine = project.characters.filter((c) => c.preview)
  modal(
    'Character library',
    '<p>Characters share motion clips within their group. Switching groups keeps your edits.</p>' +
      '<h4>Starter characters</h4><div class="galleryGrid" id="presets"></div>' +
      '<h4>Animals</h4><div class="galleryGrid" id="animals"></div>' +
      '<h4>My uploads</h4>' +
      (mine.length
        ? '<div class="galleryGrid" id="myCharacters"></div>'
        : '<button id="emptyUpload">' +
          icon('Upload', 20) +
          '<strong>Upload your first character</strong><small>PNG, JPG, WebP or aligned layers</small></button>'),
    '<span class="storageHint">' +
      esc($('saved').textContent?.trim() || '') +
      '</span><span class="spacer"></span><button id="addCharacter" class="primary">' +
      icon('Upload', 16) +
      ' Upload character</button>',
    true,
  )
  dialog.classList.add('gallery')
  const openUpload = () => {
    dialog.close()
    input('files').click()
  }
  act('addCharacter', openUpload)
  if (!mine.length) act('emptyUpload', openUpload)
  for (const c of project.characters) {
    const card = document.createElement('div')
    card.append(pickerCard(c, true))
    $(c.preview ? 'myCharacters' : c.animal ? 'animals' : 'presets').append(card)
    if (!c.preview) continue
    const options = document.createElement('div')
    options.className = 'manage'
    options.innerHTML =
      button('rename-' + c.id, 'Pencil', 'Rename ' + esc(c.name), 15) +
      button('remove-' + c.id, 'Trash2', 'Remove ' + esc(c.name), 15)
    card.append(options)
    act('rename-' + c.id, () =>
      ask('Rename character', 'Character name', c.name, 'Save', (s) => {
        snapshot()
        c.name = uniqueName(project, s, c)
        updateProfile()
        save()
        gallery()
      }),
    )
    act('remove-' + c.id, () => {
      modal(
        'Remove character?',
        '<p>Remove <strong>' +
          esc(c.name) +
          '</strong> and its rig from this browser? Your motion clips will stay in the project.</p>',
        cancel + '<button class="destructive" id="doRemove">Remove character</button>',
      )
      act('cancel', gallery)
      act('doRemove', async () => {
        dialog.close()
        if (project.active === c.id) {
          if (!(await changeCharacter(project.characters[0], true))) return
        } else {
          snapshot()
          project.characters = project.characters.filter((other) => other.id !== c.id)
          updateProfile()
          save()
        }
        toast('Character removed. Use Undo to restore it.')
      })
    })
  }
}
async function changeCharacter(c: Entry, removePrevious = false) {
  if (lock || opening || rec || view.editing) return false
  lock = true
  busy()
  try {
    const next = await Rig.create(c)
    if (removePrevious) {
      snapshot()
      project.characters = project.characters.filter((other) => other.id !== project.active)
    }
    if (switchBank(project, c)) {
      idx = clip().start
      lastTick = performance.now()
      zoom(1, true)
    }
    project.active = c.id
    rig = next
    savedPoses = []
    updateProfile()
    library()
    timeline()
    position(false)
    save()
    return true
  } catch (e) {
    toast((e as Error).message)
    return false
  } finally {
    lock = false
    busy()
  }
}
let fitToken = 0
function library() {
  const token = ++fitToken
  const previous = view.box
  if (previous?.rig !== rig) view.box = undefined
  projectFit(rig, project.clips)
    .then((bounds) => {
      if (token === fitToken) {
        view.box = { rig, bounds }
        dirty = true
      }
    })
    .catch(() => {
      if (token === fitToken) toast('Could not fit preview. Try a shorter clip.')
    })
  text('count', String(project.clips.length))
  $('clips').replaceChildren()
  for (const [i, c] of project.clips.entries()) {
    const count = c.end - c.start + 1
    const card = document.createElement('div')
    card.className = 'clip' + (i === project.selected ? ' active' : '')
    card.tabIndex = 0
    card.setAttribute('aria-pressed', String(i === project.selected))
    card.setAttribute('role', 'button')
    card.setAttribute('aria-label', c.name + ' clip')
    card.innerHTML = `<div class="desc"><strong>${esc(c.name)}</strong><small>${count} frames <b>·</b> ${(count / c.fps).toFixed(2).replace(/(\.\d)0$/, '$1')}s</small></div>${button('more' + i, 'Ellipsis', 'Options for ' + esc(c.name), 17)}`
    const canvas = thumbnail(
      rig,
      frame(
        c,
        c.start +
          Math.floor(
            (count - 1) *
              ([0, 0.03, 0.45, 0.57, 0.52][['Idle', 'Walk', 'Run', 'Jump', 'Attack'].indexOf(c.name)] || 0),
          ),
      ),
      104,
      0.8,
    )
    canvas.className = 'thumb'
    const visual = document.createElement('span')
    visual.className = 'thumbWrap'
    visual.innerHTML = icon('Play', 15) + icon('Pause', 15)
    visual.prepend(canvas)
    card.prepend(visual)
    $('clips').append(card)
    card.onclick = () => {
      if (rec || view.editing || opening || lock) return
      if (i === project.selected && !following) playing(!play)
      else {
        choose(i)
        playing(true)
      }
      revealStage()
    }
    card.onkeydown = (e) => {
      if (e.key === 'Enter' && e.target === card) card.click()
    }
    act('more' + i, (e) => {
      e.stopPropagation()
      clipMenu(i, e.currentTarget as HTMLElement)
    })
  }
}
let generation = 0,
  renderObserver: IntersectionObserver | undefined
function timeline() {
  const c = clip(),
    n = c.frames.length
  text('selected', c.name)
  const seq = ++generation
  $('timeline').style.minWidth = n * 49 + 'px'
  content(
    'ruler',
    Array.from({ length: n }, (_, i) => `<div class="tick">${String(i + 1).padStart(2, '0')}</div>`).join(''),
  )
  const cells = Array.from({ length: n }, () => {
    const d = document.createElement('div')
    d.className = 'cell'
    return d
  })
  $('strip').replaceChildren(...cells)
  renderObserver?.disconnect()
  if (n > 80) {
    renderObserver = new IntersectionObserver(
      (entries) => {
        if (seq !== generation) return
        for (const entry of entries) {
          const cell = entry.target as HTMLElement,
            i = Number(cell.dataset.frame)
          if (entry.isIntersecting && !cell.firstChild) cell.append(thumbnail(rig, frame(c, i), 132, 0.86))
          if (!entry.isIntersecting) cell.replaceChildren()
        }
      },
      { root: $('scroll'), rootMargin: '300px' },
    )
    cells.forEach((e, i) => {
      e.dataset.frame = String(i)
      renderObserver!.observe(e)
    })
    updateRange()
    position(false)
    return
  }
  let i = 0
  function populate() {
    if (seq !== generation) return
    const start = performance.now()
    while (i < n && performance.now() - start < 12) {
      cells[i].append(thumbnail(rig, frame(c, i), 146, 0.86))
      i++
    }
    if (i < n) requestAnimationFrame(populate)
  }
  populate()
  updateRange()
  position(false)
}
function updateRange() {
  const c = clip(),
    n = c.frames.length
  Object.assign($('range').style, {
    left: (c.start * 100) / n + '%',
    right: ((n - c.end - 1) * 100) / n + '%',
  })
  Array.from($('strip').children).forEach((e, i) => e.classList.toggle('muted', i < c.start || i > c.end))
}
function position(scroll = true) {
  const c = clip(),
    n = c.frames.length
  $('head').style.left = (idx * 100) / n + '%'
  document.querySelector('.cell.current')?.classList.remove('current')
  $('strip').children[idx]?.classList.add('current')
  content(
    'position',
    '<b>' + String(idx + 1).padStart(2, '0') + '</b> / ' + String(n).padStart(2, '0') + ' frames',
  )
  if (scroll) {
    const sc = $('scroll'),
      size = $('timeline').clientWidth / n,
      x = idx * size
    if (x < sc.scrollLeft || x + size > sc.clientWidth + sc.scrollLeft - 10)
      sc.scrollLeft = Math.max(0, x - sc.clientWidth / 3)
  }
  dirty = true
}
function playing(b: boolean) {
  dirty = true
  play = b
  $('clips').classList.toggle('playing', b)
  lastTick = performance.now()
  setIcon('play', b ? 'Pause' : 'Play', 18)
  $('play').title = (b ? 'Pause' : 'Play') + ' (Space)'
  $('play').setAttribute('aria-label', $('play').title)
  if (b) {
    follow(false)
    if (idx >= clip().end) idx = clip().start
    position()
  }
}
function follow(b: boolean) {
  if (following !== !!(live && b)) savedPoses = []
  following = live && b
  $('notice').hidden = !live && !rec
  if (live && !rec) {
    $('notice').innerHTML = following
      ? 'Live preview'
      : '<button id="backLive">' + icon('Video', 15) + ' Return to live</button>'
    if (!following)
      act('backLive', () => {
        playing(false)
        follow(true)
      })
  }
  dirty = true
}
function choose(i: number) {
  if (rec || view.editing || lock || opening) return
  playing(false)
  follow(false)
  project.selected = i
  idx = clip().start
  library()
  timeline()
  position()
  save()
}
function seek(i: number) {
  if (rec || view.editing) return
  playing(false)
  follow(false)
  idx = clamp(i, clip().start, clip().end)
  position()
}
function refresh() {
  idx = clip().start
  updateProfile()
  historyIcons()
  library()
  timeline()
  position()
}
async function revert(undo: boolean) {
  if (rec || view.editing || lock) return
  const from = undo ? history : future,
    to = undo ? future : history,
    prior = from.pop()
  if (!prior) return
  playing(false)
  lock = true
  busy()
  try {
    const next = await Rig.create(current(prior))
    to.push(clone())
    rig = next
    project = prior
    refresh()
    save()
  } finally {
    lock = false
    busy()
  }
}
function clipMenu(i: number, target: HTMLElement) {
  if (rec || view.editing || lock || opening) return
  const m = $('menu'),
    c = project.clips[i],
    items: [Icon, string, () => void, boolean?][] = [
      [
        'Pencil',
        'Rename',
        () =>
          ask('Rename clip', 'Clip name', c.name, 'Rename', (s) => {
            snapshot()
            c.name = s === c.name ? s : unique(s)
            library()
            text('selected', clip().name)
            save()
          }),
      ],
      [
        'Copy',
        'Duplicate',
        () => {
          snapshot()
          project.clips.splice(i + 1, 0, { ...structuredClone(c), name: unique(c.name + ' copy') })
          choose(i + 1)
        },
      ],
      ['ArrowUp', 'Move up', () => move(-1), i === 0],
      ['ArrowDown', 'Move down', () => move(1), i === project.clips.length - 1],
      [
        'Trash2',
        'Delete',
        () => {
          snapshot()
          const sel = clip()
          project.clips.splice(i, 1)
          choose(sel === c ? Math.min(i, project.clips.length - 1) : project.clips.indexOf(sel))
          toast('Clip deleted. Use Undo to restore it.')
        },
        project.clips.length === 1,
      ],
    ]
  function move(d: number) {
    snapshot()
    const sel = clip()
    project.clips.splice(i, 1)
    project.clips.splice(i + d, 0, c)
    choose(project.clips.indexOf(sel))
  }
  m.replaceChildren()
  items.forEach(([ic, label, f, off]) => {
    const b = document.createElement('button')
    b.innerHTML = icon(ic, 15) + label
    b.disabled = !!off
    b.onclick = () => {
      m.hidden = true
      f()
    }
    m.append(b)
  })
  m.hidden = false
  const box = target.getBoundingClientRect()
  Object.assign(m.style, {
    left: Math.min(innerWidth - m.offsetWidth - 8, box.left) + 'px',
    top: Math.min(innerHeight - m.offsetHeight - 8, box.bottom) + 'px',
  })
}
function trim() {
  playing(false)
  follow(false)
  const c = clip(),
    n = c.frames.length
  const field = (id: string, label: string, v: number, min: number, max: number) =>
    `<label class="field">${label}<input type="number" min="${min}" max="${max}" id="${id}" value="${v}"></label>`
  modal(
    'Trim & loop',
    `<p>${esc(c.name)} · ${n} original frames</p><div class="row">${field('start', 'First frame', c.start + 1, 1, n)}${field('end', 'Last frame', c.end + 1, 1, n)}</div><div class="row">${field('clipFps', 'Playback FPS', c.fps, 1, 60)}${field('blend', 'Loop blend frames', c.blend, 0, Math.floor(n / 2))}</div><p>Blend the final frames toward the opening pose for a smoother loop. Trimming keeps the original frames available.</p><div id="trimMsg"></div>`,
    '<button id="reset">' +
      icon('RotateCcw', 14) +
      ' Reset</button><span class="spacer"></span>' +
      cancel +
      '<button class="primary" id="applyTrim">Apply</button>',
  )
  act('reset', () => {
    input('start').value = '1'
    input('end').value = String(n)
    input('blend').value = '0'
  })
  act('applyTrim', () => {
    if (
      ['start', 'end', 'clipFps', 'blend'].some((id) => !input(id).value || !input(id).checkValidity()) ||
      val('end') < val('start') ||
      val('blend') > (val('end') - val('start') + 1) / 2
    ) {
      text('trimMsg', 'Choose a valid range and blend at most half of it.')
      return
    }
    snapshot()
    c.start = val('start') - 1
    c.end = val('end') - 1
    c.fps = val('clipFps')
    c.blend = val('blend')
    dialog.close()
    choose(project.selected)
  })
}
function bindTimeline() {
  let drag = '',
    changed = false
  const el = $('timeline')
  function scrub(e: PointerEvent) {
    const c = clip(),
      rect = el.getBoundingClientRect(),
      n = c.frames.length,
      x = ((e.clientX - rect.left) / rect.width) * n
    let f = clamp(Math.floor(x), 0, n - 1)
    if (drag === 'in' || drag === 'out') {
      if (!changed) {
        snapshot()
        changed = true
      }
      if (drag === 'in') c.start = f = clamp(Math.round(x), 0, c.end)
      else c.end = f = clamp(Math.round(x) - 1, c.start, n - 1)
      c.blend = Math.min(c.blend, Math.floor((c.end - c.start + 1) / 2))
      updateRange()
    }
    seek(f)
  }
  el.onpointerdown = (e) => {
    if (rec || view.editing) return
    drag = (e.target as HTMLElement).id || 'scrub'
    el.setPointerCapture(e.pointerId)
    if (drag !== 'in' && drag !== 'out') scrub(e)
  }
  el.onpointermove = (e) => {
    if (drag) scrub(e)
  }
  el.onlostpointercapture = () => {
    drag = ''
    if (changed) {
      library()
      timeline()
      save()
      changed = false
    }
  }
}
let quality: Quality = 'Fast'
function motionControls() {
  const names = ['smooth', 'confidence', 'weight', 'plant', 'tween', 'fps', 'quality']
  const presets = { direct: [25, 0, false], natural: [55, 60, true], fluid: [72, 92, true] } as const
  const key = 'spriterig.capture.v1'
  try {
    const saved = JSON.parse(localStorage.getItem(key) || '{}')
    for (const id of names) {
      const el = input(id),
        value = saved[id]
      if (el.type === 'checkbox' && typeof value === 'boolean') el.checked = value
      if (el.type === 'range' && typeof value === 'string' && Number.isFinite(Number(value))) el.value = value
      if (
        el instanceof HTMLSelectElement &&
        Array.from((el as HTMLSelectElement).options).some((o) => o.value === value)
      )
        el.value = value
    }
  } catch {}
  quality = input('quality').value as Quality
  const update = () => {
    tracker.feel = { weight: val('weight') / 100, plant: input('plant').checked }
    for (const [id, [smooth, weight, plant]] of Object.entries(presets))
      on(id, smooth === val('smooth') && weight === val('weight') && plant === tracker.feel.plant)
    const prefs = Object.fromEntries(
      names.map((id) => [id, input(id).type === 'checkbox' ? input(id).checked : input(id).value]),
    )
    try {
      localStorage.setItem(key, JSON.stringify(prefs))
    } catch {}
    dirty = true
  }
  for (const id of ['smooth', 'confidence', 'weight']) {
    const el = input(id)
    el.oninput = () => {
      text(id + 'Val', el.value + '%')
      el.style.setProperty('--fill', (100 * (+el.value - +el.min)) / (+el.max - +el.min) + '%')
      update()
    }
    el.dispatchEvent(new Event('input'))
  }
  for (const id of ['plant', 'tween', 'fps']) input(id).onchange = update
  for (const [id, [smooth, weight, plant]] of Object.entries(presets)) {
    act(id, () => {
      input('plant').checked = plant
      input('smooth').value = String(smooth)
      input('weight').value = String(weight)
      for (const name of ['smooth', 'weight']) input(name).dispatchEvent(new Event('input'))
    })
  }
  input('quality').onchange = async () => {
    const next = input('quality').value as Quality
    if (live) {
      opening = true
      busy()
      try {
        await tracker.switchQuality(next)
      } catch {
        input('quality').value = quality
        toast('Could not switch trackers. The previous tracker is still running.')
        return
      } finally {
        opening = false
        busy()
      }
    }
    quality = next
    update()
  }
}
function controls() {
  bindTimeline()
  act('play', () => playing(!play))
  act('next', () => seek(idx + 1))
  act('prev', () => seek(idx - 1))
  act('first', () => seek(clip().start))
  act('last', () => seek(clip().end))
  act('loop', () => on('loop', (loop = !loop)))
  const nextScene = setupScenes(view, () => {
    dirty = true
  })
  input('frameSize').onchange = () => {
    snapshot()
    project.size = view.frameSize = val('frameSize')
    zoom(1, true)
    save()
  }
  act('browse', gallery)
  act('myLabel', gallery)
  act('bones', () => {
    on('bones', (view.bones = !view.bones))
    dirty = true
  })
  act('onion', () => {
    on('onion', (view.onion = !view.onion))
    dirty = true
  })
  act('expand', () => {
    const full = $('app').classList.toggle('full')
    setIcon('expand', full ? 'Minimize' : 'Maximize', 16)
    dirty = true
  })
  act('trim', trim)
  act('editFrames', () => {
    if (lock || opening || rec || view.editing) return
    playing(false)
    follow(false)
    editFrames(rig, clip(), idx, project.size, (c, i) => {
      snapshot()
      project.clips[project.selected] = c
      idx = i
      library()
      timeline()
      position()
      save()
    })
  })
  $('timeline').ondblclick = () => $('editFrames').click()
  act('poseAnimal', () => $('editFrames').click())
  act('project', () =>
    ask('Rename project', 'Project name', project.name, 'Save', (s) => {
      snapshot()
      project.name = s
      text('projectName', s)
      save()
    }),
  )
  act('undo', () => revert(true))
  act('redo', () => revert(false))
  act('add', () =>
    ask(
      'New motion clip',
      'Clip name',
      unique('Motion'),
      'Start recording',
      startRecording,
      '<p>' +
        (live
          ? 'Record the current camera input.'
          : character().animal
            ? 'Record playback of your selected animal clip.'
            : 'Record playback of your selected clip. To capture your own movement, turn on Camera first.') +
        '</p>',
    ),
  )
  $('upload').title = 'Add characters or aligned layers from PNG, JPG or WebP images'
  $('record').title = 'Record playback. Turn on Camera to record your own movements.'
  act('record', () => {
    if (rec) finishRecording()
    else startRecording(unique('Motion ' + (project.clips.length + 1)))
  })
  act('camera', camera)
  $('camera').title = 'Enable camera'
  act('videoImport', () => input('movie').click())
  input('movie').onchange = () => {
    const movie = input('movie').files?.[0]
    input('movie').value = ''
    if (movie) openVideo(movie)
  }
  act('calibrate', () => {
    playing(false)
    follow(true)
    calibrate(tracker, input('mirror').checked, val('confidence') / 100, () => {
      syncCalibration()
      toast(tracker.driver.calibration ? 'Calibrated for your current stance' : 'Calibration cleared')
    })
  })
  act('recenter', () => {
    tracker.reset()
    syncCalibration()
    follow(true)
    playing(false)
  })
  act('upload', () => input('files').click())
  input('files').onchange = () => {
    upload(Array.from(input('files').files || []))
    input('files').value = ''
  }
  act('editRig', () => editing(true))
  act('applyRig', () => editing(false, true))
  act('cancelRig', () => editing(false))
  act('auto', () => {
    rig.joints = structuredClone(rig.base)
    rig.strokes = []
    if (view.painting) {
      rig.bind()
      rig.overlay()
    }
    dirty = true
  })
  act('handles', () => paintMode(false))
  act('regions', () => paintMode(true))
  act('erase', () => {
    rig.strokes.pop()
    rig.bind()
    rig.overlay()
    dirty = true
  })
  input('region').onchange = () =>
    ($('swatch').style.background = colorCodes[$<HTMLSelectElement>('region').selectedIndex + 1])
  act('export', exportModal)
  act('help', help)
  act('captureInfo', help)
  motionControls()
  input('mirror').onchange = () => {
    tracker.reset()
    syncCalibration()
    dirty = true
  }
  document.addEventListener('pointerdown', (e) => {
    if (!$('menu').contains(e.target as Node)) $('menu').hidden = true
  })
  document.addEventListener('keydown', (e) => {
    if (
      document.querySelector('dialog[open]') ||
      $('tune').matches(':popover-open') ||
      e.target instanceof HTMLInputElement ||
      e.target instanceof HTMLSelectElement ||
      opening ||
      lock
    )
      return
    if (e.key === 'Escape') {
      $('menu').hidden = true
      if (view.editing) editing(false)
      else if (rec) finishRecording()
      else if ($('app').classList.contains('full')) $('expand').click()
      return
    }
    if (
      e.key === ' ' &&
      e.target instanceof HTMLButtonElement &&
      e.target.matches(':focus-visible') &&
      e.target !== $('play')
    )
      return
    if (e.metaKey || e.ctrlKey) {
      if (e.key.toLowerCase() === 'z') {
        e.preventDefault()
        revert(!e.shiftKey)
      }
      return
    }
    if (!e.altKey && e.key.toLowerCase() === 's' && !e.repeat && !view.editing) {
      nextScene()
      return
    }
    const id = (
      {
        ' ': 'play',
        arrowleft: 'prev',
        arrowright: 'next',
        home: 'first',
        end: 'last',
        l: 'loop',
        e: 'editFrames',
        o: 'onion',
        b: 'bones',
        g: 'grid',
        f: 'expand',
        r: 'record',
        '?': 'help',
        '+': 'plus',
        '=': 'plus',
        '-': 'minus',
      } as Record<string, string>
    )[e.key.toLowerCase()]
    if (id && !e.repeat) {
      e.preventDefault()
      $(id).click()
    }
  })
  document.ondragover = (e) => e.preventDefault()
  document.ondrop = (e) => {
    e.preventDefault()
    if (document.querySelector('dialog[open]') || rec || view.editing || lock || opening) return
    const files = Array.from(e.dataTransfer?.files || [])
    if (files.length === 1 && /\.(mp4|mov|webm)$/i.test(files[0].name)) openVideo(files[0])
    else upload(files)
  }
  new ResizeObserver(() => (dirty = true)).observe($('stage'))
  window.addEventListener('pagehide', () => tracker.stop())
  stageControls()
}
function zoom(scale = 1, reset = false) {
  view.zoom = clamp(scale, 0.25, 4)
  if (reset) view.pan = { x: 0, y: 0 }
  text('zoomValue', Math.round(view.zoom * 100) + '%')
  dirty = true
}
function stageControls() {
  act('minus', () => zoom(view.zoom - 0.25))
  act('plus', () => zoom(view.zoom + 0.25))
  act('fit', () => zoom(1, true))
  act('zoomValue', () => zoom(1, true))
  const el = view.el
  el.onwheel = (e) => {
    e.preventDefault()
    zoom(view.zoom + (e.deltaY > 0 ? -0.1 : 0.1))
  }
  let held = -1,
    down = false,
    x = 0,
    y = 0,
    stroke: Stroke | undefined
  function brush(e: PointerEvent) {
    const q = at(e),
      radius = (val('radius') * rig.height) / 100
    view.brush = { ...q, r: radius * view.scale }
    if (stroke) {
      const u = (q.x - view.cx) / view.scale + rig.box.cx,
        v = (q.y - view.cy) / view.scale + rig.box.cy
      const pts = stroke.points,
        prev = pts.at(-1) || { x: u, y: v },
        n = Math.max(1, Math.ceil(distance(prev, { x: u, y: v }) / Math.max(1, radius * 0.4)))
      const points = Array.from({ length: n }, (_, i) => ({
        x: prev.x + ((u - prev.x) * (i + 1)) / n,
        y: prev.y + ((v - prev.y) * (i + 1)) / n,
      }))
      pts.push(...points)
      rig.paint(rig.labels, { ...stroke, points })
      rig.overlay()
    }
    dirty = true
  }
  function at(e: PointerEvent) {
    const b = el.getBoundingClientRect()
    return { x: e.clientX - b.left, y: e.clientY - b.top }
  }
  function detect(e: PointerEvent) {
    let best = 17,
      n = -1
    if (view.editing)
      view.points.forEach((q, i) => {
        const d = distance(at(e), q)
        if (d < best) {
          best = d
          n = i
        }
      })
    if (n !== view.hover) {
      view.hover = n
      dirty = true
    }
    return n
  }
  el.onpointerdown = (e) => {
    if (view.painting) {
      el.setPointerCapture(e.pointerId)
      stroke = {
        part: $<HTMLSelectElement>('region').selectedIndex + 1,
        radius: (val('radius') * rig.height) / 100,
        points: [],
      }
      rig.strokes.push(stroke)
      brush(e)
      return
    }
    held = detect(e)
    down = true
    el.setPointerCapture(e.pointerId)
    x = e.clientX
    y = e.clientY
  }
  el.onpointermove = (e) => {
    if (view.painting) {
      el.style.cursor = 'crosshair'
      brush(e)
      return
    }
    if (!down) {
      el.style.cursor = detect(e) >= 0 ? 'move' : 'grab'
      return
    }
    if (held >= 0) {
      const q = at(e)
      rig.joints[held] = {
        x: clamp((q.x - view.cx) / view.scale + rig.box.cx, 0, rig.w),
        y: clamp((q.y - view.cy) / view.scale + rig.box.cy, 0, rig.h),
      }
    } else {
      view.pan.x += e.clientX - x
      view.pan.y += e.clientY - y
      x = e.clientX
      y = e.clientY
      el.style.cursor = 'grabbing'
    }
    dirty = true
  }
  el.onlostpointercapture = () => {
    stroke = undefined
    held = -1
    down = false
    el.style.cursor = 'grab'
  }
  el.onpointerleave = () => {
    if (!down) {
      view.hover = -1
      view.brush.x = -1000
      dirty = true
    }
  }
  el.ondblclick = () => zoom(1, true)
}
function busy() {
  for (const id of [
    'upload',
    'browse',
    'frameSize',
    'myLabel',
    'editRig',
    'camera',
    'videoImport',
    'calibrate',
    'recenter',
    'fps',
    'quality',
    'export',
    'add',
    'project',
    'play',
    'first',
    'last',
    'next',
    'prev',
    'trim',
    'editFrames',
    'poseAnimal',
    'speed',
  ])
    disabled(id, !!rec || view.editing || opening || lock)
  for (const b of document.querySelectorAll<HTMLButtonElement>('#character .characterChoice'))
    b.disabled = !!rec || view.editing || opening || lock
  for (const id of ['record', 'bones', 'onion']) disabled(id, view.editing || opening || lock)
  disabled('mirror', !!rec)
  historyIcons()
}
function paintMode(b: boolean) {
  view.painting = b
  view.hover = -1
  on('regions', b)
  on('handles', !b)
  $('brushTools').hidden = !b
  $('rigTools').firstElementChild!.textContent = b ? 'Brush radius in %' : 'Drag joints to align'
  if (b) {
    rig.bind()
    rig.overlay()
    input('region').dispatchEvent(new Event('change'))
  }
  dirty = true
}
function editing(start: boolean, apply = false) {
  playing(false)
  if (start) {
    follow(false)
    view.editing = true
    revealStage()
    zoom(1, true)
  } else {
    if (
      apply &&
      (JSON.stringify(rig.joints) !== JSON.stringify(character().rig.length ? character().rig : rig.base) ||
        JSON.stringify(rig.strokes) !== JSON.stringify(character().strokes || []))
    ) {
      snapshot()
      character().strokes = structuredClone(rig.strokes)
      character().rig = structuredClone(rig.joints)
      rig.bind()
      updateProfile()
      library()
      timeline()
      save()
    } else {
      rig.joints = structuredClone(character().rig.length ? character().rig : rig.base)
      rig.strokes = structuredClone(character().strokes || [])
      rig.bind()
    }
    view.editing = false
    view.hover = -1
    follow(live)
    zoom(1, true)
  }
  paintMode(false)
  $('editMode').hidden = !start || rig.layers.length !== 1 || !!character().animal
  $('rigTools').hidden = !start
  $('stage').classList.toggle('editing', start)
  busy()
  dirty = true
}
function readFile(file: File) {
  return new Promise<string>((ok, fail) => {
    const f = new FileReader()
    f.onload = () => ok(f.result as string)
    f.onerror = () => fail(Error('Cannot read image.'))
    f.readAsDataURL(file)
  })
}
async function upload(files: File[]) {
  if (!files.length || opening || lock || rec || view.editing) return
  if (
    files.length > 24 ||
    files.some((f) => !/\.(png|jpe?g|webp)$/i.test(f.name)) ||
    files.reduce((s, f) => s + f.size, 0) > 32000000
  ) {
    toast('Choose up to 24 PNG, JPG or WebP images totaling under 32 MB.')
    return
  }
  try {
    playing(false)
    const sources: Source[] = await Promise.all(
      files.map(async (f) => {
        const name = f.name
          .replace(/\.(png|jpe?g|webp)$/i, '')
          .toLowerCase()
          .replaceAll(/[_-]/g, ' ')
        const part = parts.findIndex((p, i) => i > 0 && name.includes(p.toLowerCase()))
        return { name: f.name, url: await readFile(f), part: Math.max(0, part) }
      }),
    )
    if (sources.length === 1) {
      sources[0].part = 0
      const next = await cleanup(sources[0], 'Continue to rig', project.size)
      if (next) await setCharacter([next])
      return
    }
    let layerSize = project.size
    function layers() {
      modal(
        'Import character layers',
        '<p>Arrange aligned layers from back to front. Left and right refer to the image as you see it. Use Auto to segment a layer by its position.</p><div id="layers">' +
          sources
            .map(
              (s, i) =>
                `<div><img src="${s.url}" alt=""><span>${esc(s.name)}</span>${select('part' + i, parts, parts[s.part], '', 'Layer assignment')}${button('clean' + i, 'Eraser', 'Clean up layer', 14)}${button('up' + i, 'ArrowUp', 'Move layer back', 14)}${button('down' + i, 'ArrowDown', 'Move layer forward', 14)}</div>`,
            )
            .join('') +
          '</div><label class="setting">Frame size' +
          framePicker('layerSize', layerSize) +
          '</label>',
        cancel + '<button class="primary" id="import">Import & rig</button>',
        true,
      )
      input('layerSize').onchange = () => {
        layerSize = val('layerSize')
      }
      sources.forEach((s, i) => {
        input('part' + i).onchange = () => (s.part = parts.indexOf(input('part' + i).value))
        function move(d: number) {
          sources.splice(i, 1)
          sources.splice(i + d, 0, s)
          layers()
        }
        act('clean' + i, async () => {
          const edited = await cleanup(s, 'Use layer')
          if (edited) {
            sources[i] = edited
            layers()
          }
        })
        act('up' + i, () => move(-1))
        act('down' + i, () => move(1))
        disabled('up' + i, !i)
        disabled('down' + i, i === sources.length - 1)
      })
      act('import', async () => {
        dialog.close()
        await setCharacter(sources, true, layerSize)
      })
    }
    modal(
      'Import ' + sources.length + ' images',
      '<div class="importPreview">' +
        sources
          .slice(0, 6)
          .map((s) => '<img alt="" src="' + s.url + '" class="checker">')
          .join('') +
        '</div>' +
        '<button class="importChoice" id="separate">' +
        icon('UsersRound', 23) +
        '<span><strong>Separate characters</strong><small>Review each image and add it to My uploads.</small></span>' +
        icon('ChevronRight', 16) +
        '</button>' +
        '<button class="importChoice" id="layerChoice">' +
        icon('Layers2', 23) +
        '<span><strong>One layered character</strong><small>Combine aligned parts into a single rig.</small></span>' +
        icon('ChevronRight', 16) +
        '</button>',
    )
    act('layerChoice', layers)
    act('separate', async () => {
      dialog.close()
      let added = 0
      try {
        for (const [index, src] of sources.entries()) {
          const next = await cleanup(
            { ...src, part: 0 },
            'Add ' + (index + 1) + ' of ' + sources.length,
            project.size,
          )
          if (!next) break
          if (!(await setCharacter([next], false))) return
          added++
        }
        if (added) {
          revealStage()
          toast(added + ' added to My uploads. Select a character to edit its rig.')
        }
      } catch (e) {
        toast((e as Error).message)
      }
    })
  } catch (e) {
    toast((e as Error).message)
  }
}
async function setCharacter(sources: Source[], review = true, size = sources[0].frameSize ?? project.size) {
  if (lock) return
  lock = true
  busy()
  try {
    const char = await uploaded(project, sources)
    const result = await Rig.create(char)
    char.preview = makePreview(result)
    snapshot()
    const firstUpload = project.characters.findIndex((c) => !!c.preview)
    project.characters.splice(firstUpload < 0 ? project.characters.length : firstUpload, 0, char)
    switchBank(project, char)
    project.active = char.id
    project.size = size
    rig = result
    savedPoses = []
    zoom(1, true)
    refresh()
    save()
    if (review) {
      editing(true)
      toast('Added to My uploads. Check the joints and choose Apply rig.')
    }
    return true
  } catch (e) {
    toast((e as Error).message)
  } finally {
    lock = false
    busy()
  }
}

function syncCalibration() {
  const mode = tracker.driver.calibration
  $('calibrate').hidden = !live
  content(
    'calibrate',
    icon(mode ? 'Check' : 'PersonStanding', 16) +
      (mode ? ' ' + mode + '-pose calibrated' : ' Calibrate rest pose'),
  )
  $('calibrate').classList.toggle('on', !!mode)
}
async function openVideo(file: File) {
  if (opening || lock || view.editing || rec) return
  playing(false)
  if (live) await camera()
  try {
    const data = await importMotion(
      file,
      rig,
      val('fps'),
      val('smooth') / 100,
      val('confidence') / 100,
      tracker.feel,
    )
    if (!data) return
    snapshot()
    data.name = unique(data.name)
    data.source = 'video'
    project.clips.push(data)
    choose(project.clips.length - 1)
    $('clips').lastElementChild?.scrollIntoView({ block: 'nearest' })
    playing(true)
    revealStage()
    toast('Imported ' + data.name + ' · ' + data.frames.length + ' frames')
  } catch (e) {
    toast((e as Error).message)
  }
}
async function camera() {
  if (opening && !live) return
  if (live) {
    live = false
    tracker.stop()
    follow(false)
    $('record').title = 'Record playback. Turn on Camera to record your own movements.'
    $('monitor').classList.remove('live')
    text('trackStats', '')
    content('camera', icon('Video', 16) + ' Camera')
    $('camera').title = 'Enable camera'
    syncCalibration()
    $('feedBadge').lastElementChild!.textContent = 'Demo'
    dirty = true
    return
  }
  opening = true
  busy()
  playing(false)
  content('camera', 'Connecting…')
  try {
    await tracker.start(quality)
    live = true
    $('record').title = 'Record your movement'
    $('monitor').classList.add('live')
    content('camera', icon('VideoOff', 16) + ' Stop')
    $('camera').title = 'Disable camera'
    syncCalibration()
    tracker.stream!.getVideoTracks()[0].onended = () => {
      if (rec) finishRecording()
      if (live) camera()
    }
    follow(true)
  } catch (e) {
    tracker.stop()
    content('camera', icon('Video', 16) + ' Camera')
    syncCalibration()
    const err = e as Error
    const msg =
      err.name === 'NotAllowedError'
        ? 'Allow camera access in this site’s browser settings and in your device privacy settings, then try again.'
        : err.name === 'NotFoundError'
          ? 'Connect a webcam, then try again.'
          : err.message
    modal(
      'Camera unavailable',
      '<p>' + esc(msg) + '</p><p>You can keep working with the demo clips.</p>',
      '<button id="cancel" class="primary">Continue</button>',
    )
  } finally {
    opening = false
    busy()
    dirty = true
  }
}
function startRecording(name: string) {
  if (rec || opening || view.editing) return
  if (live && (!tracker.seen || performance.now() - tracker.seen > 500)) {
    toast('Step into view so both shoulders and hips are visible.')
    return
  }
  if (live) {
    playing(false)
    follow(true)
  } else {
    idx = clip().start
    playing(true)
  }
  savedPoses = []
  rec = {
    list: [],
    previous: live ? tracker.pose : frame(clip(), idx),
    last: 0,
    start: performance.now(),
    fps: val('fps'),
    name: unique(name),
  }
  content('record', icon('Square', 14) + ' Stop recording <kbd>R</kbd>')
  $('record').classList.add('recording')
  $('notice').hidden = false
  busy()
  dirty = true
}
function finishRecording() {
  const data = rec
  if (!data) return
  rec = null
  playing(false)
  busy()
  content('record', '<i class="recDot"></i> Record clip <kbd>R</kbd>')
  $('record').classList.remove('recording')
  if (data.list.length) {
    snapshot()
    project.clips.push({ ...makeClip(data.name, data.fps, data.list), source: live ? 'camera' : 'recorded' })
    choose(project.clips.length - 1)
    $('clips').lastElementChild?.scrollIntoView({ block: 'nearest' })
    toast('Saved ' + data.name + ' · ' + data.list.length + ' frames')
  } else follow(live)
}
function tick(now: number) {
  requestAnimationFrame(tick)
  const c = clip(),
    step = 1000 / c.fps / val('speed')
  if (play && now - lastTick >= step) {
    const d = Math.floor((now - lastTick) / step)
    lastTick += d * step
    idx += d
    if (idx > c.end) {
      if (loop || rec) idx = c.start + ((idx - c.start) % (c.end - c.start + 1))
      else {
        idx = c.end
        playing(false)
      }
    }
    position()
  }
  const mirror = input('mirror').checked,
    th = val('confidence') / 100
  if (live) {
    try {
      tracker.update(rig, mirror, val('smooth') / 100, th)
    } catch (e) {
      if (rec) finishRecording()
      camera()
      toast('Pose tracker stopped. ' + (e as Error).message)
      return
    }
    const seen = tracker.seen && performance.now() - tracker.seen < 600
    const status = seen ? 'Live' : 'Searching'
    if ($('feedBadge').lastElementChild!.textContent !== status)
      $('feedBadge').lastElementChild!.textContent = status
    const stats = tracker.frames?.stats || ''
    if ($('trackStats').textContent !== stats) text('trackStats', stats)
    const msg = seen ? 'Live preview' : 'Step back to show your full body'
    if (following && !rec && $('notice').textContent !== msg) text('notice', msg)
  }
  const smoothPlay = play && input('tween').checked
  if (smoothPlay) dirty = true
  const p = following
    ? tracker.pose
    : smoothPlay
      ? between(c, idx, (now - lastTick) / step, loop || !!rec)
      : frame(c, idx)
  if (rec) {
    const time = Math.max(0, (now - rec.start) / 1000)
    while (rec.list.length <= Math.floor(time * rec.fps) && rec.list.length < 3600) {
      const progress = clamp((rec.list.length / rec.fps - rec.last) / Math.max(0.0001, time - rec.last))
      if (live) rec.list.push(mix(rec.previous, p, progress))
      else {
        const position = (rec.list.length * 1000) / (rec.fps * step)
        const key = c.start + (Math.floor(position) % (c.end - c.start + 1))
        rec.list.push(smoothPlay ? between(c, key, position % 1, true).slice() : frame(c, key).slice())
      }
    }
    rec.previous = p
    rec.last = time
    text(
      'notice',
      (live ? 'Recording' : 'Recording playback') +
        ' · ' +
        time.toFixed(1) +
        's · ' +
        rec.list.length +
        ' frames',
    )
    if (time >= 120 || rec.list.length >= 3600) {
      finishRecording()
      return
    }
  }
  if (!live && dirty) {
    $('feedBadge').lastElementChild!.textContent =
      c.source === 'video' ? 'Video clip' : c.source ? 'Clip' : 'Demo'
  }
  if (dirty || live) {
    if (!view.editing || dirty) {
      const before = following ? savedPoses[0] || null : frame(c, idx === c.start ? c.end : idx - 1)
      const after = following ? null : frame(c, idx === c.end ? c.start : idx + 1)
      if (following) {
        savedPoses.push(p)
        if (savedPoses.length > 5) savedPoses.shift()
      }
      if (dirty || following) view.draw(rig, p, before, after, following)
    }
    view.monitor(tracker, live, mirror, th, p, rig)
    dirty = false
  }
}
function help() {
  modal(
    'Using OpenSprite',
    `<div class="guide">
  ${attribution}
  <h4>Try a character</h4><p>Pick a portrait and select a motion clip to see it play. Switch characters or scenes at any time during playback. Choose View all to browse, rename or remove your uploads. Scene backgrounds stay out of the exported PNGs.</p>
  <h4>Choose a game size</h4><p>Frame sets the pixel dimensions for the whole project. Try 32 × 32 on a stage, then choose Transparent to see the pixels up close. Changing zoom leaves exports unchanged.</p>
  <h4>Prepare the character</h4><p>Upload PNG, JPG or WebP artwork. Use Auto cutout, click a color with Magic wand, or paint with Eraser and Restore. Continue to rig, drag the handles and apply. Multiple aligned layers can be assigned to body parts.</p>
  <h4>Capture a performance</h4><p>Choose Camera, then Calibrate rest pose. Hold a T-pose or A-pose with your whole body in view. Open Motion feel to choose Direct, Natural or Fluid. Natural balances responsiveness with follow-through. Plant feet steadies ankles at rest. The camera readout shows frames analyzed per second and processing time. Higher smoothing reduces jitter. Low-confidence joints hold their last reliable angle.</p>
  <p>Record clip saves up to two minutes or 3,600 frames. With the camera off, recording samples playback. No raw camera or reference video is saved.</p>
  <h4>Use a reference video</h4><p>Import an MP4, WebM or MOV. Scrub to a clear frame and adjust the handles. Extract motion, review the result and select Add clip. For stylized animation you can track visual details with optical flow only.</p>
  <h4>Refine and export</h4><p>Choose Edit frames (E) to pose joints, delete frames or smooth a range. Use Trim to set the range and blend the loop. Export preserves transparency and excludes the preview overlays.</p>
  <div class="shortcuts">${[
    ['Space', 'Play / pause'],
    ['← →', 'Step frame'],
    ['R', 'Record / stop'],
    ['B', 'Skeleton'],
    ['O', 'Onion skin'],
    ['G', 'Grid'],
    ['S', 'Next scene'],
    ['F', 'Expand canvas'],
    ['L', 'Loop'],
  ]
    .map(([k, a]) => '<span><kbd>' + k + '</kbd>' + a + '</span>')
    .join('')}</div></div>`,
    '<button id="cancel" class="primary">Got it</button>',
    true,
  )
}
function exportModal() {
  playing(false)
  const num = (id: string, label: string, v: number, min: number, max: number) =>
    `<label class="field">${label}<input id="${id}" type="number" value="${v}" min="${min}" max="${max}" required></label>`
  modal(
    'Export sprites',
    `<div id="formats"><button data-value="all" class="on">${icon('Package', 18)}Complete</button><button data-value="sheet">${icon('Grid2X2', 18)}Sprite sheet</button><button data-value="frames">${icon('Image', 18)}Frames</button></div>
  <p id="details"></p><div class="exportCharacter">${icon('UserRound', 16)} <strong>${esc(character().name)}</strong> <span>Transparent background</span></div>
  <div class="row exportSize"><label class="field">Frame preset${framePicker('exportSize', project.size, true)}</label>${num('width', 'Width (px)', project.size, 8, 2048)}${num('height', 'Height (px)', project.size, 8, 2048)}${num('pad', 'Padding (px)', 0, 0, 128)}</div>
  <div class="row"><label class="field">Layout${select('layout', ['Row per motion', 'Grid'], 'Row per motion')}</label>${num('columns', 'Grid columns', 8, 1, 128)}</div>
  ${toggle('pixel', 'Pixel art · nearest neighbor', true)}
  <div id="clipPick"><b>Include motions</b><button id="all">All</button><button id="current">Current</button></div>
  <div class="choices">${project.clips.map((c, i) => `<label><input type="checkbox" id="pick${i}" checked>${esc(c.name)}<small>${c.end - c.start + 1} frames</small></label>`).join('')}</div>
  <div id="summary"></div><progress max="1" value="0" id="progress" hidden></progress>`,
    '<button id="one">' +
      icon('Image', 15) +
      ' Current PNG</button><button id="sheetPng">Sheet PNG</button><span class="spacer"></span><button class="primary" id="pack">' +
      icon('Download', 16) +
      ' Download ZIP</button>',
    true,
  )
  let type: Settings['type'] = 'all'
  if (project.clips.some((c) => (c.end - c.start + 1) * project.size > 16384)) input('layout').value = 'Grid'
  const choices = () => project.clips.filter((_, i) => input('pick' + i).checked)
  const settings = (): Settings => ({
    w: val('width'),
    h: val('height'),
    padding: val('pad'),
    pixel: input('pixel').checked,
    columns: val('columns'),
    layout: input('layout').value === 'Grid' ? 'grid' : 'rows',
    type,
  })
  function update() {
    const s = settings(),
      clips = choices(),
      sheet = type !== 'frames'
    text(
      'details',
      type === 'all'
        ? 'Packed PNG sheet, individual frame PNGs and a JSON atlas.'
        : sheet
          ? 'Packed PNG sheet and JSON atlas with frame coordinates and clip tags.'
          : 'Individual frame PNGs by motion and JSON timing data.',
    )
    disabled('columns', !sheet || s.layout !== 'grid')
    disabled('layout', !sheet)
    disabled('pad', !sheet)
    const valid = ['width', 'height', 'pad', 'columns'].every((id) => input(id).checkValidity())
    disabled('pack', !valid || !clips.length)
    disabled('one', !valid)
    $('sheetPng').hidden = !sheet
    disabled('sheetPng', !valid || !clips.length)
    const m = measure(clips, s)
    text(
      'summary',
      !valid
        ? 'Check the numeric fields.'
        : !clips.length
          ? 'Select at least one motion.'
          : m.count +
            ' frames · ' +
            clips.length +
            ' motion' +
            (clips.length > 1 ? 's' : '') +
            (sheet ? ' · ' + m.width + ' × ' + m.height + ' px sheet' : ''),
    )
  }
  const formats = Array.from(document.querySelectorAll<HTMLButtonElement>('#formats button'))
  formats.forEach(
    (b) =>
      (b.onclick = () => {
        type = b.dataset.value as Settings['type']
        formats.forEach((el) => el.classList.toggle('on', el === b))
        update()
      }),
  )
  for (const id of ['all', 'current'])
    act(id, () => {
      project.clips.forEach((_, i) => (input('pick' + i).checked = id === 'all' || i === project.selected))
      update()
    })
  input('exportSize').oninput = () => {
    const size = input('exportSize').value
    if (size === 'custom') {
      input('width').focus()
      input('width').select()
      return
    }
    input('width').value = input('height').value = size
    if (project.clips.some((c) => (c.end - c.start + 1) * (Number(size) + val('pad') * 2) > 16384))
      input('layout').value = 'Grid'
  }
  dialog.oninput = (e) => {
    if (e.target === input('width') || e.target === input('height')) {
      input('exportSize').value =
        val('width') === val('height') && frameSizes.includes(val('width')) ? input('width').value : 'custom'
    }
    update()
  }
  dialog.onclose = () => {
    dialog.oninput = null
    dialog.onclose = null
  }
  act('one', async () => {
    const s = settings(),
      c = clip(),
      active = following ? makeClip('Live', 1, [tracker.pose]) : c
    const box = following ? await fit(rig, [active], () => {}) : await projectFit(rig, project.clips)
    const { canvas, render } = drawFrame(s, box, rig)
    render(frame(active, following ? 0 : idx))
    download(await blob(canvas), safe(active.name) + '-' + (following ? 1 : idx + 1) + '.png')
  })
  act('pack', () => run(false))
  act('sheetPng', () => run(true))
  async function run(pngOnly: boolean) {
    const progress = $<HTMLProgressElement>('progress')
    progress.hidden = false
    progress.value = 0
    const clips = choices(),
      s = settings()
    if (pngOnly) s.type = 'sheet'
    dialog.oncancel = (e) => e.preventDefault()
    dialog.querySelectorAll('button,input,select').forEach((b) => ((b as HTMLInputElement).disabled = true))
    let result: Awaited<ReturnType<typeof pack>>
    try {
      result = await pack(rig, clips, project.name, s, (v) => (progress.value = v), pngOnly, project.clips)
      if (!result) {
        dialog.close()
        toast(pngOnly ? 'PNG exported' : 'ZIP exported')
      }
    } catch (e) {
      text('summary', (e as Error).message)
    } finally {
      dialog.oncancel = null
      progress.hidden = true
      dialog
        .querySelectorAll('button,input,select')
        .forEach((b) => ((b as HTMLInputElement).disabled = false))
      disabled('columns', s.type === 'frames' || s.layout !== 'grid')
      disabled('layout', type === 'frames')
      disabled('pad', type === 'frames')
    }
    if (result) showReceipt(dialog, result)
  }
  update()
}
async function init() {
  try {
    // Keep the original database name so existing projects open in place.
    const open = indexedDB.open('spriterig-1', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('state')
    db = await storage(open)
    const last = await storage(db.transaction('state').objectStore('state').get('project'))
    project = await restore(last)
  } catch {
    db = undefined
    text('saved', 'Session only')
  }
  rig = await Rig.create(character())
  if (!character().preview && character().sources[0].image) character().preview = makePreview(rig)
  controls()
  refresh()
  tick(performance.now())
}
init().catch((e) => {
  console.error(e)
  toast('Unable to start OpenSprite. ' + e.message)
})
