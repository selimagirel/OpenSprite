import {
  WandSparkles,
  Paintbrush,
  Eraser,
  Pipette,
  Eye,
  Hand,
  Magnet,
  FileVideo,
  UsersRound,
  UserRound,
  Upload,
  Bone,
  Clapperboard,
  Plus,
  Ellipsis,
  Video,
  ScanLine,
  ChevronDown,
  Minus,
  Maximize,
  Minimize,
  Scan,
  Grid2X2,
  Layers2,
  CheckCheck,
  Undo2,
  Redo2,
  CircleHelp,
  Download,
  Pencil,
  Repeat2,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  ChevronFirst,
  ChevronLast,
  StepBack,
  StepForward,
  GalleryHorizontalEnd,
  Scissors,
  Trash2,
  Copy,
  ArrowUp,
  ArrowDown,
  RotateCcw,
  Check,
  X,
  FolderOpen,
  Film,
  Image,
  VideoOff,
  Focus,
  Square,
  Save,
  Keyboard,
  SlidersHorizontal,
  ChevronRight,
  ArrowLeft,
  RefreshCcw,
  PersonStanding,
  ScanFace,
  Monitor,
  TriangleAlert,
  FileJson,
  Package,
  MoreHorizontal,
  Move,
  ZoomIn,
  Clock3,
  type IconNode,
} from 'lucide'
const icons = {
  WandSparkles,
  Paintbrush,
  Eraser,
  Pipette,
  Eye,
  Hand,
  Magnet,
  FileVideo,
  UsersRound,
  UserRound,
  Upload,
  Bone,
  Clapperboard,
  Plus,
  Ellipsis,
  Video,
  ScanLine,
  ChevronDown,
  Minus,
  Maximize,
  Minimize,
  Scan,
  Grid2X2,
  Layers2,
  CheckCheck,
  Undo2,
  Redo2,
  CircleHelp,
  Download,
  Pencil,
  Repeat2,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  ChevronFirst,
  ChevronLast,
  StepBack,
  StepForward,
  GalleryHorizontalEnd,
  Scissors,
  Trash2,
  Copy,
  ArrowUp,
  ArrowDown,
  RotateCcw,
  Check,
  X,
  FolderOpen,
  Film,
  Image,
  VideoOff,
  Focus,
  Square,
  Save,
  Keyboard,
  SlidersHorizontal,
  ChevronRight,
  ArrowLeft,
  RefreshCcw,
  PersonStanding,
  ScanFace,
  Monitor,
  TriangleAlert,
  FileJson,
  Package,
  MoreHorizontal,
  Move,
  ZoomIn,
  Clock3,
}
export type Icon = keyof typeof icons
function contents(nodes: IconNode) {
  return (nodes[2] || [])
    .map(
      ([tag, attrs]) =>
        '<' +
        tag +
        ' ' +
        Object.entries(attrs)
          .filter(([k]) => k !== 'key')
          .map(([k, v]) => k + '="' + v + '"')
          .join(' ') +
        '/>',
    )
    .join('')
}
export const icon = (name: Icon, size = 17, stroke = 1.85) =>
  `<svg class="i ${name}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${contents(icons[name])}</svg>`
export const button = (id: string, i: Icon, title: string, size = 17, classes = '') =>
  `<button type="button" class="icon ${classes}" id="${id}" aria-label="${title}" title="${title}">${icon(i, size)}</button>`
export const escapeText = (s: string) =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
export const dollar = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
export const toggle = (id: string, text: string, on: boolean) =>
  `<label class="setting">${text}<input id="${id}" role="switch" type="checkbox" ${on ? 'checked' : ''}><i class="switch"></i></label>`
export const select = (
  id: string,
  values: (number | string)[],
  current: string | number,
  suffix = '',
  label = '',
) =>
  `<span class="select"><select id="${id}" aria-label="${label || id}">${values.map((v) => `<option value="${v}" ${v === current ? 'selected' : ''}>${v}${suffix}</option>`).join('')}</select>${icon('ChevronDown', 14)}</span>`
export const slider = (id: string, label: string, val: number, min = 0, max = 100) =>
  `<label class="slider" for="${id}"><span>${label}<output id="${id}Val">${val}%</output></span><input type="range" id="${id}" min="${min}" max="${max}" value="${val}" style="--fill:${val}%"></label>`
export const frameSizes = [16, 24, 32, 48, 64, 96, 128, 256, 512]
export function framePicker(id: string, current: number, custom = false) {
  return `<span class="select framePicker"><select id="${id}" aria-label="${custom ? 'Export frame preset' : 'Frame size'}" title="Sprite frame size in pixels">${frameSizes.map((n) => `<option value="${n}" ${n === current ? 'selected' : ''}>${n} × ${n} px</option>`).join('')}${custom ? '<option value="custom">Custom</option>' : ''}</select>${icon('ChevronDown', 14)}</span>`
}
export const attribution = `<a class="creator" href="https://x.com/SelimPy" target="_blank" rel="noopener noreferrer" title="Selim.py on X (opens a new tab)" aria-label="Built by Selim.py on X, opens in a new tab">Built by <b>Selim.py</b><svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true"><path d="M3 9L9 3M3.7 3H9v5.3" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" stroke-linecap="round"/></svg></a>`
export const layout = `
<header>
 <div class="brand"><img src="./mark.svg" alt=""><div>OpenSprite${attribution}</div></div>
 <i class="sep"></i>
 <button id="project" title="Rename project"><span id="projectName">Untitled project</span>${icon('Pencil', 14)}</button>
 <div class="spacer"></div>
 <span id="saved">${icon('CheckCheck', 17)} Saved locally</span>
 <i class="sep"></i>
 ${button('undo', 'Undo2', 'Undo (⌘ Z)', 18)}${button('redo', 'Redo2', 'Redo (⌘ ⇧ Z)', 18)}
 ${button('help', 'CircleHelp', 'Guide & keyboard shortcuts (?)', 19)}
 <button class="primary" id="export">${icon('Download', 17, 2.1)} Export</button>
</header>
<main>
<aside id="left">
 <section id="character">
 <h2>${icon('UsersRound', 18)}Characters<span class="spacer"></span><button id="browse" title="Open character library">View all ${icon('ChevronRight', 14)}</button></h2>
 <div id="starters" class="avatars" role="group" aria-label="Starter characters"></div>
 <div id="myRow" hidden>
   <button id="myLabel">My uploads <span id="uploadCount"></span>${icon('ChevronRight', 13)}</button>
   <div id="uploaded" class="avatars" role="group" aria-label="My uploads"></div>
 </div>
 <div class="pair"><button class="secondary" id="upload">${icon('Upload', 15)} Upload</button><button class="secondary" id="editRig">${icon('Bone', 15)} Edit rig</button></div>
 </section>
 <section id="library">
 <h2>${icon('Clapperboard', 18)}Motion clips <small id="count">5</small><span class="spacer"></span>${button('add', 'Plus', 'New motion clip', 19)}</h2>
 <div id="clips"></div>
 </section>
</aside>
<div id="stage">
 <canvas id="backdrop" aria-hidden="true"></canvas>
 <canvas id="art" aria-label="Character animation preview"></canvas>
 <div id="viewTop">
  <div class="tools"><button id="bones" aria-label="Skeleton" title="Show skeleton (B)">${icon('Bone', 16)}<span>Skeleton</span></button><i class="sep"></i><button id="onion" aria-label="Onion skin" title="Onion skin (O)">${icon('Layers2', 17)}<span>Onion skin</span></button></div>
  <div class="tools" id="frameTools"><label for="frameSize">Frame</label>${framePicker('frameSize', 128)}<i class="sep"></i>${button('grid', 'Grid2X2', 'Grid (G)', 16)}<i class="sep"></i>${button('expand', 'Maximize', 'Expand canvas (F)', 16)}</div>
 </div>
 <div id="viewBottom">
  <div class="tools" id="zoomTools">${button('minus', 'Minus', 'Zoom out', 16)}<button id="zoomValue" title="Reset zoom">100%</button>${button('plus', 'Plus', 'Zoom in', 16)}<i class="sep"></i>${button('fit', 'Scan', 'Fit character', 16)}</div>
  <div id="notice" hidden></div>
  <div id="scenePanel" class="tools"><button id="sceneToggle" aria-controls="scenes" aria-expanded="false" title="Choose preview scene (S)">Scene ${icon('ChevronDown', 13)}</button><div id="scenes" role="group" aria-label="Preview scene"></div></div>
 </div>
 <div id="editMode" class="tools" hidden><button id="handles" class="on">Joints</button><button id="regions">Paint parts</button></div>
 <div id="brushTools" class="tools" hidden><i id="swatch"></i>${select('region', ['Torso', 'Head', 'Left arm', 'Right arm', 'Left leg', 'Right leg', 'Back accessory'], 'Torso', '', 'Paint region')}${select('radius', [1, 2, 4, 8, 12], 4, '%', 'Brush radius')}${button('erase', 'Undo2', 'Undo paint stroke', 15)}</div>
 <div id="rigTools" class="tools" hidden><span>Drag joints to align</span><button id="auto" title="Auto-rig from original image">${icon('RotateCcw', 15)} Reset</button><button id="cancelRig">Cancel</button><button class="primary" id="applyRig">${icon('Check', 15)} Apply rig</button></div>
 <span id="jointLabel" hidden></span>
</div>
<aside id="right">
 <section id="capture">
 <h2>${icon('ScanLine', 19)}<span id="captureTitle">Motion capture</span><span id="trackStats" title="Camera frames analyzed per second and average frame processing time"></span><span class="spacer"></span>${button('captureInfo', 'CircleHelp', 'How to capture motion', 16)}</h2>
 <div id="monitor"><canvas id="feed"></canvas><div id="feedBadge"><i class="dot"></i><span>Demo</span></div><div class="corners"></div><div class="corners lower"></div>${button('recenter', 'Focus', 'Recenter on current pose', 16)}</div>
 <div id="animalTip" hidden><p>Drag paws and tail joints in the frame editor. Choose a human character for camera and video tracking.</p><button class="secondary" id="poseAnimal">${icon('Pencil', 15)} Edit frames</button></div>
 <div class="sourceRow"><button class="secondary" id="camera">${icon('Video', 16)} Camera</button><button class="secondary" id="videoImport" title="Import a reference video">${icon('FileVideo', 16)} Import video</button></div>
 <button id="calibrate" hidden>${icon('PersonStanding', 16)} Calibrate rest pose</button>
 </section>
 <section id="settings">
 <div id="motionTools"><button id="motionFeel" popovertarget="tune" title="Tune tracking and follow-through">${icon('SlidersHorizontal', 15)} Motion feel</button>${toggle('mirror', 'Mirror input', true)}</div>
 ${slider('smooth', 'Smoothing', 55)}
 ${slider('confidence', 'Confidence threshold', 50, 5, 99)}
 <label class="setting" title="Frames saved per second of recording">Capture FPS${select('fps', [6, 8, 10, 12, 15, 20, 24, 25, 30, 48, 60], 30, ' FPS', 'Capture FPS')}</label>
 <button id="record" class="wide"><i class="recDot"></i>Record clip <kbd>R</kbd></button>
 </section>
</aside>
</main>
<footer>
 <div id="transport">
  <div id="trackName"><h2>${icon('GalleryHorizontalEnd', 18)}Timeline</h2><i class="sep"></i><span id="selected"></span><span id="file"></span></div>
  <div id="playback">
    ${button('first', 'SkipBack', 'First frame (Home)', 16)}${button('prev', 'StepBack', 'Previous frame (←)', 17)}
    ${button('play', 'Play', 'Play (Space)', 18, 'primary')}${button('next', 'StepForward', 'Next frame (→)', 17)}${button('last', 'SkipForward', 'Last frame (End)', 16)}
    <i class="sep"></i>${button('loop', 'Repeat2', 'Loop playback (L)', 19, 'on')}${select('speed', [0.25, 0.5, 0.75, 1, 1.5, 2], 1, '×', 'Playback speed')}
  </div>
  <div id="trackEnd"><span id="position"></span><i class="sep"></i><button class="secondary" id="editFrames" aria-label="Edit frames" title="Edit frames (E)">${icon('Pencil', 15)}<span>Edit frames</span></button><button class="secondary" id="trim">${icon('Scissors', 15)} Trim</button></div>
 </div>
 <div id="scroll"><div id="timeline"><div id="ruler"></div><div id="strip"></div>
 <div id="range"><div id="in" title="Drag start"></div><div id="out" title="Drag end"></div></div>
 <div id="head"></div></div></div>
</footer>
<div id="tune" popover aria-label="Motion feel">
<h2>${icon('SlidersHorizontal', 17)} Motion feel<span class="spacer"></span><button class="icon" aria-label="Close motion settings" popovertarget="tune" popovertargetaction="hide">${icon('X', 17)}</button></h2>
<label class="setting">Camera tracker${select('quality', ['Fast', 'Detailed'], 'Fast', '', 'Camera tracker')}</label>
<p>Fast keeps up with quick movement. Detailed uses a larger model for finer poses.</p>
<div id="feels"><button id="direct">Direct</button><button id="natural" class="on">Natural</button><button id="fluid">Fluid</button></div>
${slider('weight', 'Follow-through', 60)}
<p>Higher values give the head and hands more time to settle after a movement.</p>
${toggle('plant', 'Plant feet', true)}
<p>Steady grounded ankles until each foot lifts. Keep both feet in view.</p>
<div class="feelDivider"></div>
${toggle('tween', 'Smooth playback', true)}
<p>Preview between saved frames. Pause to inspect the exact sprite for export.</p>
</div>
<div id="menu" hidden></div>
<dialog id="dialog"></dialog>
<div id="toast" role="status" hidden></div>
<input type="file" multiple id="files" accept="image/png,image/jpeg,image/webp" hidden>
<input type="file" id="movie" accept="video/mp4,video/webm,video/quicktime,.mov,.mp4,.webm" hidden>
`
