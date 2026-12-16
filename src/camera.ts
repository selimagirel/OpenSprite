import type { NormalizedLandmark, PoseLandmarker } from '@mediapipe/tasks-vision'
import type { Quality } from './detector'

type Detection = { stamp: number; generation: number; marks?: NormalizedLandmark[] }

// A single in-flight frame bounds latency even on a slow device. The camera
// supplies the clock, independent of display refresh and the recording FPS.
export class CameraFrames {
  private worker?: Worker
  private model?: PoseLandmarker
  private busySince = 0
  private cb = 0
  private generation = 0
  private lastTime = -1
  private stopped = false
  private error?: Error
  private resized?: OffscreenCanvas
  private local = document.createElement('canvas')
  private windowStart = 0
  private count = 0
  private total = 0
  private stall = 0
  latest?: Detection
  stats = ''
  constructor(
    private video: HTMLVideoElement,
    private quality: Quality,
  ) {}

  async start() {
    if (typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined') {
      try {
        await new Promise<void>((resolve, reject) => {
          const worker = (this.worker = new Worker(new URL('./pose.worker.ts', import.meta.url)))
          const timer = setTimeout(() => reject(Error('Pose worker startup timed out')), 12000)
          let ready = false
          const problem = (e: Error) => {
            clearTimeout(timer)
            if (worker !== this.worker) return
            if (ready) void this.fallback(e)
            else reject(e)
          }
          worker.onerror = (e) => {
            e.preventDefault()
            problem(Error(e.message))
          }
          worker.onmessageerror = () => problem(Error('Cannot read pose worker result'))
          worker.onmessage = ({ data }) => {
            if (worker !== this.worker) return
            if (data.error) return problem(Error(data.error))
            if (data.ready) {
              ready = true
              clearTimeout(timer)
              resolve()
              return
            }
            this.receive(data)
          }
          worker.postMessage({ root: new URL('.', document.baseURI).href, quality: this.quality })
        })
      } catch (e) {
        await this.fallback(e)
      }
    } else await this.fallback()
    if (this.error) throw this.error
    if (!this.stopped && this.video.requestVideoFrameCallback)
      this.cb = this.video.requestVideoFrameCallback(this.frame)
  }
  private async fallback(reason?: unknown) {
    if (this.stopped) return
    if (reason) console.warn('Using local camera processing.', reason)
    this.worker?.terminate()
    this.worker = undefined
    this.busySince = 0
    this.stats = 'Switching tracker…'
    try {
      const { detector } = await import('./detector')
      const model = await detector('VIDEO', this.quality, new URL('.', document.baseURI).href)
      if (this.stopped) model.close()
      else this.model = model
    } catch (e) {
      this.error = e as Error
    }
  }
  private receive(d: Detection) {
    this.busySince = 0
    if (this.stopped || d.generation !== this.generation) return
    const now = performance.now()
    this.latest = d
    // Count intervals, not the leading sample, in each rate window.
    if (!this.windowStart) {
      this.windowStart = now
      return
    }
    this.total += now - d.stamp
    this.count++
    const span = now - this.windowStart
    if (span >= 650) {
      this.stats =
        (this.worker ? this.quality : 'Fallback') +
        ' · ' +
        Math.round((this.count * 1000) / span) +
        ' fps · ' +
        Math.round(this.total / this.count) +
        ' ms'
      this.count = this.total = 0
      this.windowStart = now
    }
  }
  private frame = () => {
    if (this.stopped) return
    this.cb = this.video.requestVideoFrameCallback(this.frame)
    this.capture()
  }
  private capture() {
    const v = this.video
    if (this.busySince || v.readyState < 2 || !v.videoWidth || (!this.worker && !this.model)) return
    const stamp = performance.now()
    if (this.model && stamp - this.stall < 38) return
    const scale = Math.min(1, (this.quality === 'Fast' ? 640 : 960) / Math.max(v.videoWidth, v.videoHeight))
    const w = Math.round(v.videoWidth * scale),
      h = Math.round(v.videoHeight * scale)
    const generation = this.generation
    try {
      if (this.worker) {
        if (this.resized?.width !== w || this.resized.height !== h) this.resized = new OffscreenCanvas(w, h)
        this.resized.getContext('2d', { alpha: false })!.drawImage(v, 0, 0, w, h)
        const bitmap = this.resized.transferToImageBitmap()
        this.busySince = stamp
        try {
          this.worker.postMessage({ bitmap, stamp, generation }, [bitmap])
        } catch (e) {
          bitmap.close()
          throw e
        }
      } else if (this.model) {
        this.stall = stamp
        if (this.local.width !== w || this.local.height !== h) {
          this.local.width = w
          this.local.height = h
        }
        this.local.getContext('2d', { alpha: false })!.drawImage(v, 0, 0, w, h)
        this.receive({ stamp, generation, marks: this.model.detectForVideo(this.local, stamp).landmarks[0] })
      }
    } catch (e) {
      if (this.worker) void this.fallback(e)
      else this.error = e as Error
    }
  }
  take() {
    if (this.error) throw this.error
    if (this.busySince && performance.now() - this.busySince > 2500)
      void this.fallback(Error('Pose worker stopped responding'))
    if (!this.video.requestVideoFrameCallback && this.video.currentTime !== this.lastTime) {
      this.lastTime = this.video.currentTime
      this.capture()
    }
    const result = this.latest
    this.latest = undefined
    if (result && performance.now() - result.stamp > 400) return
    return result
  }
  reset() {
    this.generation++
    this.latest = undefined
  }
  close() {
    this.stopped = true
    this.video.cancelVideoFrameCallback?.(this.cb)
    this.worker?.terminate()
    this.worker = undefined
    this.model?.close()
    this.reset()
  }
}
