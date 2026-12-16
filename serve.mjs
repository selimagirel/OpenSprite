import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { extname, resolve, sep } from 'node:path'
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { execFile } from 'node:child_process'

const root = resolve(fileURLToPath(new URL('./dist/', import.meta.url)))
try {
  await stat(resolve(root, 'index.html'))
} catch {
  console.error('Run npm run build before starting the local preview.')
  process.exit(1)
}
const port = Number(process.env.PORT || 5190)
const url = 'http://127.0.0.1:' + port
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.mjs': 'text/javascript',
  '.txt': 'text/plain; charset=utf-8',
  '.onnx': 'application/octet-stream',
  '.task': 'application/octet-stream',
}

const server = createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, url).pathname)
    const file = resolve(root, path === '/' ? 'index.html' : '.' + path)
    if (!file.startsWith(root + sep) || file.includes('\0')) throw Error()
    const info = await stat(file)
    if (!info.isFile()) throw Error()
    res.writeHead(200, {
      'content-type': mime[extname(file)] || 'application/octet-stream',
      'content-length': info.size,
      'cache-control': 'no-cache',
      'permissions-policy': 'camera=(self), microphone=()',
    })
    if (req.method === 'HEAD') res.end()
    else
      createReadStream(file)
        .on('error', () => res.destroy())
        .pipe(res)
  } catch {
    res.writeHead(404)
    res.end('File unavailable')
  }
})
server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') console.error('Port in use. Check ' + url + ' or run PORT=5191 npm start.')
  else console.error(e.message)
  process.exitCode = 1
})
server.listen(port, '127.0.0.1', () => {
  console.log('OpenSprite is running at ' + url + '\nPress Ctrl+C to stop.')
  if (process.argv.includes('--open') && process.platform === 'darwin') execFile('open', [url])
})
