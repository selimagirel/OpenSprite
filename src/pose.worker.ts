// Keep this a classic worker so MediaPipe can load its WASM bindings with importScripts.
import type { PoseLandmarker } from '@mediapipe/tasks-vision'

let model: PoseLandmarker
self.onmessage = async ({ data }) => {
  const { bitmap, stamp, root, quality, generation } = data
  try {
    if (root) {
      const { detector } = await import('./detector')
      model = await detector('VIDEO', quality, root)
      self.postMessage({ ready: true })
      return
    }
    const marks = model.detectForVideo(bitmap, stamp).landmarks[0]
    self.postMessage({ marks, stamp, generation })
  } catch (e) {
    self.postMessage({ error: String(e) })
  } finally {
    bitmap?.close()
  }
}
