// Prepare a self-contained public directory. Nothing is fetched at editor runtime.
import { createHash } from 'node:crypto'
import { copyFile, mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const root = fileURLToPath(new URL('../', import.meta.url))
const assets = join(root, 'public')
const storage = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/'
const models = [
  {
    file: 'lite.task',
    url: storage + 'pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
    sha256: '59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a',
  },
  {
    file: 'full.task',
    url: storage + 'pose_landmarker_full/float16/1/pose_landmarker_full.task',
    sha256: '5134a3aad27a58b93da0088d431f366da362b44e3ccfbe3462b3827a839011b1',
  },
  {
    file: 'cutout.onnx',
    url: 'https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx',
    sha256: '309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8',
  },
]

function digest(bytes) {
  return createHash('sha256').update(bytes).digest('hex')
}

async function ensureModel({ file, url, sha256 }) {
  const target = join(assets, file)
  try {
    const bytes = await readFile(target)
    if (digest(bytes) === sha256) return
    throw new Error('Unexpected checksum for public/' + file + '. Move it aside before retrying.')
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  console.log('Downloading', file)
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(120_000) })
    if (!response.ok) throw new Error('HTTP ' + response.status)
    const bytes = new Uint8Array(await response.arrayBuffer())
    if (digest(bytes) !== sha256) throw new Error('SHA-256 mismatch')
    const tmp = target + '.' + process.pid + '.part'
    await writeFile(tmp, bytes)
    await rename(tmp, target)
  } catch (error) {
    throw new Error(
      [
        file,
        error.cause?.message || error.message,
        'Check your connection, or save the original file from ' + url + ' as public/' + file,
        'Then run npm run setup again.',
      ].join('\n'),
    )
  }
}

async function prepare() {
  const wasm = join(assets, 'wasm')
  await mkdir(wasm, { recursive: true })
  for (const [dir, names] of [
    [
      '@mediapipe/tasks-vision/wasm',
      [
        'vision_wasm_internal.js',
        'vision_wasm_internal.wasm',
        'vision_wasm_nosimd_internal.js',
        'vision_wasm_nosimd_internal.wasm',
      ],
    ],
    ['onnxruntime-web/dist', ['ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm']],
  ]) {
    for (const name of names) await copyFile(join(root, 'node_modules', dir, name), join(wasm, name))
  }
  for (const name of ['LICENSE', 'THIRD-PARTY-NOTICES.txt']) {
    await copyFile(join(root, name), join(assets, name))
  }
  await Promise.all(models.map(ensureModel))
  console.log('OpenSprite models verified and WebAssembly runtimes ready.')
}
prepare().catch((error) => {
  console.error(error.message)
  process.exitCode = 1
})
