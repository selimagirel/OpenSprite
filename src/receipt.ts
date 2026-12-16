import type { pack } from './export'
import { download } from './export'
import { button, dollar as $, icon } from './ui'

type Receipt = NonNullable<Awaited<ReturnType<typeof pack>>>

export function showReceipt(dialog: HTMLDialogElement, data: Receipt) {
  const { sheet, frames, meta, name } = data
  const tags = meta.frameTags
  const { w, h } = meta.frameSize
  dialog.className = 'receipt'
  dialog.oninput = null
  dialog.innerHTML = `
  <div class="dialoghead"><i>${icon('Check', 18)}</i><h3>Export complete</h3><em id="resultName"></em>
  <b>${frames.length} frame${frames.length === 1 ? '' : 's'} &nbsp; · &nbsp; ${tags.length} clip${tags.length === 1 ? '' : 's'}</b>
  ${button('close', 'X', 'Close')}</div>
  <div id="artifacts">
  <section><h4><button id="saveSheet" title="Download sheet">spritesheet.png ${icon('Download', 14)}</button><small>${sheet.width} × ${sheet.height} px &nbsp; · &nbsp; Transparent</small></h4>
    <div id="packedArt" class="checker"></div>
  </section>
  <section><h4>Frame preview <small>${w} × ${h} px</small></h4>
  <button id="pauseFrame" class="checker" aria-label="Pause frame preview"><canvas width="${w}" height="${h}"></canvas></button>
  <div class="frameInfo"><select aria-label="Preview clip" id="previewClip"></select><span id="resultCount"></span></div>
  <h4><button id="saveAtlas" title="Download atlas">atlas.json ${icon('Download', 14)}</button><small>Animation data</small></h4>
  <pre id="clipCode"></pre></section>
  </div>`
  $('resultName').textContent = name
  $('packedArt').append(sheet)
  const select = $<HTMLSelectElement>('previewClip')
  tags.forEach((tag, i) => select.add(new Option(tag.name, String(i))))
  const frame = $('pauseFrame').querySelector('canvas')!
  const ctx = frame.getContext('2d')!
  let raf = 0,
    origin = 0,
    prev = -1,
    running = true
  const draw = (now: number) => {
    const tag = tags[select.selectedIndex]
    const length = tag.to - tag.from + 1
    // The first animation timestamp may precede the start of this callback.
    const local = Math.floor((Math.max(0, now - origin) * tag.fps) / 1000) % length
    const i = tag.from + local
    if (i !== prev) {
      const f = frames[i].frame
      ctx.clearRect(0, 0, w, h)
      ctx.drawImage(sheet, f.x, f.y, f.w, f.h, 0, 0, w, h)
      $('resultCount').textContent = 'Frame ' + (local + 1) + ' / ' + length
      prev = i
    }
    if (running) raf = requestAnimationFrame(draw)
  }
  function restart() {
    const { name, from, to, fps } = tags[select.selectedIndex]
    $('clipCode').textContent = JSON.stringify({ name, from, to, fps }, null, 2)
    cancelAnimationFrame(raf)
    origin = performance.now()
    draw(origin)
  }
  select.onchange = restart
  $('pauseFrame').onclick = () => {
    running = !running
    $('pauseFrame').setAttribute('aria-label', (running ? 'Pause' : 'Play') + ' frame preview')
    if (!running) {
      cancelAnimationFrame(raf)
      return
    }
    const tag = tags[select.selectedIndex]
    origin = performance.now() - ((prev - tag.from) * 1000) / tag.fps
    raf = requestAnimationFrame(draw)
  }
  $('saveSheet').onclick = () => download(data.png, 'spritesheet.png')
  $('saveAtlas').onclick = () => download(data.json, 'atlas.json')
  $('close').onclick = () => dialog.close()
  dialog.onclose = () => {
    cancelAnimationFrame(raf)
    sheet.width = sheet.height = 0
    dialog.replaceChildren()
    dialog.className = ''
    dialog.onclose = null
  }
  dialog.scrollTop = 0
  $('close').focus({ preventScroll: true })
  restart()
}
