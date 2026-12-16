import { type Calibration, type Key, type Sample, type Tracker } from './tracking'
import { studio, disable } from './studio'
import { dollar as $ } from './ui'
import { clamp, distance } from './motion'
export function drawLandmarks(
  c: CanvasRenderingContext2D,
  marks: Key[],
  height: number,
  threshold: number,
  r: number,
  x = 0,
  y = 0,
) {
  c.save()
  for (const [a, b] of [
    [0, 1],
    [1, 2],
    [2, 3],
    [3, 7],
    [0, 4],
    [4, 5],
    [5, 6],
    [6, 8],
    [9, 10],
    [11, 12],
    [11, 13],
    [13, 15],
    [15, 17],
    [15, 19],
    [15, 21],
    [17, 19],
    [12, 14],
    [14, 16],
    [16, 18],
    [16, 20],
    [16, 22],
    [18, 20],
    [11, 23],
    [12, 24],
    [23, 24],
    [23, 25],
    [25, 27],
    [27, 29],
    [27, 31],
    [29, 31],
    [24, 26],
    [26, 28],
    [28, 30],
    [28, 32],
    [30, 32],
  ]) {
    const u = marks[a],
      v = marks[b]
    c.strokeStyle = Math.min(u.score, v.score) >= threshold ? '#68ffcf' : '#ffac7280'
    c.lineWidth = r * 0.68
    c.beginPath()
    c.moveTo(x + u.x * height, y + u.y * height)
    c.lineTo(x + v.x * height, y + v.y * height)
    c.stroke()
  }
  for (const [i, p] of marks.entries()) {
    c.beginPath()
    c.arc(x + p.x * height, y + p.y * height, i < 11 ? r * 0.62 : r, 0, 2 * Math.PI)
    c.fillStyle = p.score >= threshold ? '#defff4' : '#ffa572'
    c.fill()
    c.strokeStyle = '#083e35'
    c.lineWidth = r * 0.3
    c.stroke()
  }
  c.restore()
}
export function calibrate(tracker: Tracker, mirror: boolean, threshold: number, done: () => void) {
  const v = tracker.video,
    s = studio(
      'Rest-pose calibration',
      '33 landmarks',
      `
  <h4>Choose your stance</h4>
  <div class="pills"><button id="tee" class="on">T-pose</button><button id="ape">A-pose</button></div>
  <svg id="calPose" viewBox="0 0 128 112" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><circle cx="64" cy="12" r="9"/><path d="M64 21V60M53 60H75M53 60L47 104H40M75 60L81 104H88"/><path id="arms" d="M9 30H119"/></svg>
  <p id="calTip"></p>
  <progress id="still" max="1" value="0"></progress>
  <p>Keep both feet in view. OpenSprite measures your torso, arm and leg lengths while you hold still, then maps rotations onto your character’s own bones.</p>
  <button id="clearCal" class="secondary">Clear calibration</button>`,
      'Calibrate',
    )
  $('magnify').hidden = true
  let mode: Calibration = 'T',
    samples: Sample[] = [],
    last = 0,
    start = 0
  function select(next: Calibration) {
    mode = next
    samples = []
    start = 0
    $('tee').classList.toggle('on', mode === 'T')
    $('ape').classList.toggle('on', mode === 'A')
    $('arms').setAttribute('d', mode === 'T' ? 'M9 30H119' : 'M19 63L51 30H77L109 63')
    $('calTip').textContent =
      'Face the camera and stand upright. ' +
      (mode === 'T' ? 'Extend both arms at shoulder height.' : 'Extend both arms down and out at 45°.')
  }
  select('T')
  $('tee').onclick = () => select('T')
  $('ape').onclick = () => select('A')
  $('clearCal').onclick = () => {
    tracker.reset()
    s.close()
    done()
  }
  s.setSize(v.videoWidth, v.videoHeight)
  s.ondraw = (ctx, f) => {
    ctx.save()
    if (mirror) {
      ctx.translate(s.width, 0)
      ctx.scale(-1, 1)
    }
    if (v.readyState >= 2) ctx.drawImage(v, 0, 0, s.width, s.height)
    ctx.restore()
    if (tracker.sample?.landmarks) drawLandmarks(ctx, tracker.sample.landmarks, s.height, threshold, 4 / f)
  }
  function guidance(q?: Key[]) {
    if (
      !q ||
      [0, 1, 2, 3, 4, 5, 7, 8, 9, 11, 12, 13, 15, 16, 17].some(
        (i) =>
          q[i].score < threshold || q[i].y > 1 || q[i].y < 0 || q[i].x < 0 || q[i].x > s.width / s.height,
      )
    )
      return 'Step back until your entire body is visible.'
    for (const i of [5, 9]) {
      const a = q[i - 2],
        b = q[i],
        dy = (b.y - a.y) / Math.max(0.001, distance(a, b))
      if (
        (mode === 'T' ? Math.abs(dy) > 0.31 : dy < 0.38 || dy > 0.92) ||
        Math.abs(b.x - a.x) < 0.05 ||
        (b.x - a.x) * (i === 5 ? -1 : 1) < 0
      )
        return mode === 'T'
          ? 'Bring your wrists level with your shoulders.'
          : 'Lower your arms diagonally, away from your body.'
    }
    if (
      samples.length &&
      [0, 1, 4, 5, 8, 9, 13, 17].some((i) => distance(q[i], samples[0].points[i]) > 0.045)
    )
      return 'Hold still for a moment.'
    return ''
  }
  function loop() {
    if (!s.active) return
    if (!tracker.stream) {
      s.close()
      return
    }
    s.draw()
    const pose = tracker.sample,
      msg = guidance(pose?.points)
    if (msg || !pose) {
      samples = []
      start = 0
    } else if (last !== tracker.last) {
      last = tracker.last
      start ||= last
      samples.push(pose)
      if (samples.length > 24) samples.shift()
    }
    const amount = start ? clamp(Math.min((last - start) / 650, samples.length / 6)) : 0
    $<HTMLProgressElement>('still').value = amount
    disable('studioApply', amount < 1)
    const count = pose?.landmarks?.filter((m) => m.score >= threshold).length || 0
    s.status(
      count + ' / 33 landmarks · ' + (msg || (amount === 1 ? 'Ready to calibrate.' : 'Hold this pose…')),
    )
    requestAnimationFrame(loop)
  }
  $('studioApply').onclick = () => {
    if (!samples.length) return
    const avg = (fn: (a: Sample) => number) => samples.reduce((v, a) => v + fn(a), 0) / samples.length
    const points = samples[0].points.map((_, i) => ({
      x: avg((a) => a.points[i].x),
      y: avg((a) => a.points[i].y),
      score: avg((a) => a.points[i].score),
    }))
    tracker.driver.calibrate({ points, tilt: avg((a) => a.tilt || 0) }, mode)
    s.close()
    done()
  }
  loop()
}
