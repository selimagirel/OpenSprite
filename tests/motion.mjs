// Run with npm test after installing the development dependencies.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createServer } from 'vite'
const server = await createServer({
  configFile: false,
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
})
try {
  const { MotionSolver, readPose } = await server.ssrLoadModule('/src/tracking.ts')
  const { Dynamics, defaultFeel } = await server.ssrLoadModule('/src/dynamics.ts')
  const { solve, parents, distance, between, makeClip, rest, wrap } =
    await server.ssrLoadModule('/src/motion.ts')
  const coordinates = [
    [0, 52],
    [0, 24],
    [0, 12],
    [-10, 24],
    [-26, 24],
    [-41, 24],
    [-46, 24],
    [10, 24],
    [26, 24],
    [41, 24],
    [46, 24],
    [-6, 52],
    [-9, 73],
    [-11, 93],
    [-15, 96],
    [6, 52],
    [9, 73],
    [11, 93],
    [15, 96],
  ]
  const marks = Array.from({ length: 33 }, (_, i) => ({ x: (i + 1) / 34, y: i / 36, visibility: 0.93 }))
  const left = readPose(marks, 1.7, false),
    right = readPose(marks, 1.7, true)
  assert.equal(left.landmarks.length, 33)
  assert.equal(right.points.length, 19)
  assert(Math.abs(left.points[3].x + right.points[7].x - 1.7) < 1e-9)
  for (const stance of ['T', 'A']) {
    const points = coordinates.map(([x, y], i) => {
      if (stance === 'A' && [4, 5, 6, 8, 9, 10].includes(i)) {
        const d = (Math.abs(x) - 10) * Math.SQRT1_2
        x = Math.sign(x) * (10 + d)
        y += d
      }
      return { x: x / 100 + 0.5, y: y / 100, score: 1 }
    })
    const rig = {
      height: 100,
      offsets: coordinates.map(() => 0),
      joints: coordinates.map(([x, y], i) => ({ x: x * 0.6, y: i === 2 ? -10 : y * 0.67 + 29 })),
    }
    const driver = new MotionSolver()
    driver.calibrate({ points }, stance)
    let jitter = 0,
      hold = 0
    for (let i = 0; i < 80; i++) {
      const sample = structuredClone(points)
      sample[5].y += i % 2 ? 0.002 : -0.002
      if (i === 60) {
        sample[5].score = 0.1
        sample[5].y = 0.94
      }
      const pose = driver.apply({ points: sample }, rig, 0.82, 0.5, 1000 + i * 33)
      assert(pose.every(Number.isFinite))
      if (i === 60) assert.equal(pose[5], hold)
      if (i > 15 && i < 60) jitter += Math.abs(pose[5] - hold)
      hold = pose[5]
      const target = solve(rig.joints, pose, rig.height)
      for (let k = 1; k < 19; k++) {
        const j = parents[k]
        assert(Math.abs(distance(target[j], target[k]) - distance(rig.joints[j], rig.joints[k])) < 1e-7)
      }
    }
    assert(jitter / 44 < 0.012)
    const roll = structuredClone(points)
    roll[3].y -= 0.025
    roll[7].y += 0.025
    roll[11].y += 0.01
    roll[15].y -= 0.01
    for (let k = 0; k < 25; k++) driver.apply({ points: roll }, rig, 0.55, 0.5, 4000 + k * 33)
    const rotated = solve(rig.joints, driver.pose, rig.height)
    assert(rotated[3].y < rotated[7].y && rotated[11].y > rotated[15].y)
    console.log(
      stance +
        '-pose passed mirror, confidence hold, opposing shoulder/hip roll, jitter and bone-length checks.',
    )

    const abrupt = new MotionSolver()
    abrupt.calibrate({ points }, stance)
    const reach = structuredClone(points)
    const arm = points[4],
      wrist = points[5]
    const a = Math.atan2(wrist.y - arm.y, wrist.x - arm.x) + 0.9
    const length = distance(arm, wrist)
    reach[5].x = arm.x + Math.cos(a) * length
    reach[5].y = arm.y + Math.sin(a) * length
    const base = abrupt.apply({ points }, rig, 0.55, 0.5, 1)[5]
    abrupt.dynamics.render(18, defaultFeel)
    const checkpoints = []
    for (let k = 1; k <= 8; k++) {
      const t = 1 + (k * 1000) / 30
      abrupt.apply({ points: reach }, rig, 0.55, 0.5, t)
      const pose = abrupt.dynamics.render(t + 17, defaultFeel)
      checkpoints.push(wrap(pose[5] - base))
      abrupt.dynamics.render(t + 33, defaultFeel)
    }
    assert(checkpoints[1] > 0.7, 'Fast turns should catch up within two measurement intervals')
    assert(Math.abs(checkpoints[7] - 0.9) < 0.03)
    assert(Math.max(...checkpoints) < 1.13)
    const lost = structuredClone(points)
    lost[0].score = 0
    abrupt.apply({ points: lost }, rig, 0.55, 0.5, 400)
    assert(Math.abs(wrap(abrupt.dynamics.render(500, defaultFeel)[5] - base) - 0.9) < 0.03)
    console.log('0.9 rad wrist turn at 30 Hz', checkpoints.map((a) => a.toFixed(2)).join(' '))

    const planted = new Dynamics()
    const basePose = rest()
    basePose[14] = 0.7
    for (let k = 1; k <= 12; k++) {
      const t = k * 33
      planted.measure(basePose, t, points, rig, 0.93, 1, 0.5)
      const stance = planted.render(t, defaultFeel, false)
      if (k > 8) assert(Math.abs(stance[14]) < 0.05)
    }
    const slide = basePose.slice()
    slide[0] = 0.012
    planted.measure(slide, 429, points, rig, 0.93, 1, 0.5)
    const fixed = planted.render(429, defaultFeel, false)
    const positions = solve(rig.joints, fixed, rig.height)
    for (const ankle of [13, 17])
      assert(
        distance(positions[ankle], rig.joints[ankle]) < 0.4,
        'Support foot should resist small lateral drift',
      )
    const jump = structuredClone(points)
    jump[13].y -= 0.1
    jump[17].y -= 0.1
    slide[1] = -0.1
    for (let k = 14; k <= 17; k++) {
      planted.measure(slide, k * 33, jump, rig, 0.93, 1, 0.5)
      const lifted = planted.render(k * 33, defaultFeel, false)
      if (k === 17) {
        assert(Math.abs(lifted[14] - 0.7) < 0.01)
        assert(Math.abs(lifted[1] + 0.1) < 0.001, 'Jump should release the planted stance')
      }
    }
    for (const fps of [12, 24, 30, 60, 120]) {
      const d = new Dynamics()
      for (let k = 0; k < 60; k++) {
        const t = (k * 1000) / fps
        const next = rest()
        next[4] = next[5] = next[6] = k < 6 ? 0 : 1
        d.measure(next, t, points, rig, 0.93, 1, 0.5)
        const weighted = d.render(t, { weight: 1, plant: false }, false)
        assert(weighted.every(Number.isFinite))
        if (k === 6 && fps >= 30) assert(weighted[4] > weighted[6], 'Hands must trail the upper arms')
        if (k === 59) assert(Math.abs(weighted[6] - 1) < 0.001)
        const target = solve(rig.joints, weighted, rig.height)
        for (let i = 1; i < 19; i++) {
          const j = parents[i]
          assert(Math.abs(distance(target[i], target[j]) - distance(rig.joints[i], rig.joints[j])) < 1e-6)
        }
      }
    }
    console.log('Contact, release, follow-through and settling passed at multiple rates.')
  }
  const frames = [3.0, 3.1, -3.1, -3].map((v, i) => {
    const p = rest()
    p[0] = i * 0.02
    p[4] = v
    return p
  })
  const c = makeClip('seam', 12, frames)
  const tween = between(c, 1, 0.5, false)
  assert(Math.abs(Math.abs(tween[4]) - Math.PI) < 0.001)
  assert(Math.abs(tween[0] - 0.03) < 1e-7)
  assert.deepEqual(between(c, 1, 0, true), frames[1])
  assert.deepEqual(between(c, 3, 0.9, false), frames[3])
  console.log('Playback interpolation passed key preservation, angle wrapping and endpoints.')
  const { parseGuide, guided } = await server.ssrLoadModule('/src/guide.ts')
  const raw = await readFile(new URL('../examples/Ruby.guide.json', import.meta.url), 'utf8')
  const walk = parseGuide(raw)
  assert.equal(walk.format, 'OpenSprite/curves-1')
  assert.deepEqual(parseGuide(raw.replace('OpenSprite/', 'SpriteRig/')).channels, walk.channels)
  assert.throws(() => parseGuide('{}'), /OpenSprite/)
  assert.throws(
    () =>
      parseGuide(
        JSON.stringify({
          ...walk,
          channels: {
            4: {
              keys: [
                [1, 40],
                [0, 60],
              ],
              allowance: 0,
            },
          },
        }),
      ),
    /keyframes/,
  )
  const locked = {
    format: walk.format,
    channels: {
      4: {
        keys: [
          [0, 0],
          [1, 90],
        ],
        allowance: 0,
      },
    },
  }
  const neutral = rest()
  assert.equal(guided(neutral, undefined, 0, null), neutral)
  assert(Math.abs(guided(neutral, locked, 0.5, null)[4] - Math.PI / 4) < 1e-8)
  assert.equal(neutral[4], 0)
  assert.equal(guided(neutral, locked, 1.5, null)[4], Math.PI / 2)
  console.log('Motion guide format, compatibility, input validation and interpolation passed.')

  const { examples, example, kai, frame, mix } = await server.ssrLoadModule('/src/motion.ts')
  const { animalExamples, animalPoints, animalRest, animalParents } =
    await server.ssrLoadModule('/src/animal.ts')
  const { changeRange, changePose, editable } = await server.ssrLoadModule('/src/frames.ts')
  const { newProject, current, switchBank, restore } = await server.ssrLoadModule('/src/characters.ts')
  const people = examples(),
    animals = animalExamples(),
    strideClip = makeClip(
      'Walk',
      24,
      Array.from({ length: 18 }, (_, k) => example('Walk', k, 18)),
    )
  const upgradedClips = await restore({ ...newProject(), clips: [strideClip] })
  assert.deepEqual(upgradedClips.clips[0], people[1])
  for (const [i, clip] of people.slice(0, 2).entries()) {
    assert.equal(clip.fps, 10)
    assert.equal(clip.frames.length, i ? 13 : 10)
    for (const [j, p] of clip.frames.entries()) {
      assert.equal(p[23] * 32, j + (i ? 10 : 0))
      assert.deepEqual(between(clip, j, 0.7, true), p)
    }
  }
  const r = kai.map(([x, y]) => ({ x, y }))
  for (const sample of [strideClip, ...people.slice(2), ...animals]) {
    assert.equal(sample.fps, 24)
    sample.frames.forEach((p, i) => {
      const next = sample.frames[(i + 1) % sample.frames.length]
      assert.ok(
        p.every((v, j) => Number.isFinite(v) && Math.abs(wrap(v - next[j])) < 1),
        sample.name,
      )
      assert.ok(between(sample, i, 0.5, true).every(Number.isFinite))
      if (p.length === 25) {
        const pts = animalPoints(animalRest, p)
        assert.equal(pts.length, 23)
        for (let j = 1; j < pts.length; j++) {
          const ref = j >= 19 ? 11 : distance(animalRest[animalParents[j]], animalRest[j])
          assert.ok(Math.abs(distance(pts[animalParents[j]], pts[j]) - ref) < 1e-6)
        }
      }
    })
  }
  for (const [i, p] of strideClip.frames.entries()) {
    const q = solve(r, p, 1200)
    const planted = i < strideClip.frames.length / 2 ? 17 : 13
    assert.ok(Math.abs(q[planted].y - 1102) < 2)
    if (i % 9) assert.ok(q[planted].x < solve(r, strideClip.frames[i - 1], 1200)[planted].x)
  }
  console.log('Preset seams, planted feet and animal link lengths passed.')
  const trim = { ...strideClip, start: 2, end: 12, blend: 3 }
  const baked = editable(trim)
  assert.equal(baked.blend, 0)
  for (let i = 2; i <= 12; i++) assert.deepEqual(frame(trim, i), baked.frames[i])
  const selection = { clip: baked, index: 5, anchor: 3 }
  const cut = changeRange(selection, 'delete')
  assert.equal(cut.clip.end, 9)
  assert.deepEqual(cut.clip.frames, [...baked.frames.slice(0, 3), ...baked.frames.slice(6)])
  const allFrames = { ...selection, index: 2, anchor: 12 }
  assert.equal(changeRange(allFrames, 'delete'), allFrames)
  const dup = changeRange(selection, 'duplicate')
  assert.equal(dup.clip.end, 15)
  assert.deepEqual(dup.clip.frames.slice(6, 9), baked.frames.slice(3, 6))
  const changed = changePose(dup, rest())
  assert.deepEqual(changed.clip.frames[8], rest())
  assert.equal(changed.clip.frames[5], strideClip.frames[5])
  assert.notEqual(changed.clip.frames, dup.clip.frames)
  const smoothed = changeRange(selection, 'smooth')
  assert.deepEqual(smoothed.clip.frames[4], mix(strideClip.frames[2], strideClip.frames[6], 0.5))
  assert.equal(smoothed.clip.frames[1], strideClip.frames[1])
  const project = newProject()
  project.clips[1] = changed.clip
  project.selected = 1
  for (const id of ['cat', 'fox', 'sky']) {
    const c = project.characters.find((c) => c.id === id)
    assert.equal(switchBank(project, c), id !== 'fox')
    project.active = id
    assert.equal(current(project).id, id)
    if (id === 'cat') project.clips[0].name = 'Blink'
    if (id === 'fox') assert.equal(project.clips[0].name, 'Blink')
  }
  assert.equal(project.selected, 1)
  assert.equal(project.clips[1], changed.clip)
  assert.deepEqual(
    project.characters.map((c) => c.name),
    ['Sky', 'Ruby', 'Onyx', 'Cat', 'Fox'],
  )
  const oldPreset = { ...project.characters[0], id: 'kai', name: 'Kai' }
  const custom = { ...oldPreset, id: 'custom', preview: 'data:image/png;base64,' }
  const upgraded = await restore({ ...project, active: 'kai', characters: [oldPreset, custom] })
  assert.equal(upgraded.active, 'sky')
  assert.equal(upgraded.characters.at(-1), custom)
  assert.equal(
    upgraded.characters.some((c) => c.id === 'kai'),
    false,
  )
  assert.equal(upgraded.clips[1], changed.clip)
  const migrated = await restore({
    ...project,
    characters: project.characters.filter((c) => !c.animal),
    clips: [{ ...strideClip, source: 'camera', fps: 12 }],
  })
  assert.equal(migrated.characters.filter((c) => c.animal).length, 2)
  assert.equal(migrated.clips[0].fps, 12)
  console.log('Frame edits, trim boundaries, isolation, migration and switching body plans passed.')
} finally {
  await server.close()
}
