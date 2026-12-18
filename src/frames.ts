import { frame, mix, type Clip, type Pose } from './motion'

export type Operation = 'delete' | 'duplicate' | 'smooth'
export type Selection = { clip: Clip; index: number; anchor: number }

// Edit the keys seen in the preview, including any end blend. Bake only on
// Apply. A cancelled session leaves both the keys and blend setting intact.
export function editable(clip: Clip): Clip {
  if (!clip.blend) return clip
  return {
    ...clip,
    blend: 0,
    frames: clip.frames.map((p, i) => (i < clip.start || i > clip.end ? p : frame(clip, i))),
  }
}
export function changePose(state: Selection, pose: Pose): Selection {
  const { clip, index } = state
  const frames = clip.frames.slice()
  frames[index] = pose
  return { clip: { ...clip, frames }, index, anchor: index }
}
export function changeRange(state: Selection, op: Operation): Selection {
  const { clip, index, anchor } = state,
    { start, end } = clip
  const a = Math.min(index, anchor),
    b = Math.max(index, anchor),
    n = b - a + 1
  if (a < start || b > end) return state
  const frames = clip.frames.slice()
  if (op === 'delete') {
    if (n >= end - start + 1) return state
    frames.splice(a, n)
    const i = Math.min(a, end - n)
    return { clip: { ...clip, frames, end: end - n }, index: i, anchor: i }
  }
  if (op === 'duplicate') {
    if (n + frames.length > 3600) return state
    frames.splice(b + 1, 0, ...frames.slice(a, b + 1))
    return { clip: { ...clip, frames, end: end + n }, index: b + n, anchor: b + 1 }
  }
  if (n + 2 > end - start + 1) return state
  const previous = frames[a === start ? end : a - 1],
    next = frames[b === end ? start : b + 1]
  for (let i = 0; i < n; i++) frames[a + i] = mix(previous, next, (i + 1) / (n + 1))
  return { ...state, clip: { ...clip, frames } }
}
