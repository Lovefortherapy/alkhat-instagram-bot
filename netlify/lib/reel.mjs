// Makes a Reel (1080 x 1920 MP4) from the shop's own photos or from a video it took, in the shop's own
// designs (REEL_DESIGNS in poster.mjs): the photos move slowly and fade into each other, the headline
// gives way to the service, then comes a card with the phone number and the place. Music: music.mjs.
// Runs only in the background worker: it needs ffmpeg and about a minute.
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import ffmpegPath from 'ffmpeg-static'
import { toJpeg } from './jpeg.mjs'
import { REEL_DESIGNS, reelCardSvg, reelSvg, renderPng } from './poster.mjs'
import { getMusic } from './music.mjs'

const run = promisify(execFile)
const FPS = 30
const EACH = 3.2 // seconds a photo is on screen, fades included
const FADE = 0.5
const CARD = 3
const TITLE = 4.5 // seconds the headline is shown at most; then the service
export const MIN_REEL_PHOTOS = 3
export const MAX_REEL_PHOTOS = 5
const MAX_CLIP = 40 // seconds used of an uploaded video

function find(...paths) {
  for (const base of [process.cwd(), process.env.LAMBDA_TASK_ROOT || '/var/task', new URL('../..', import.meta.url).pathname]) {
    const file = join(base, ...paths)
    if (existsSync(file)) return file
  }
  return null
}

// Width and height of a JPEG, from its header.
export function jpegSize(b) {
  for (let i = 2; i + 9 < b.length;) {
    if (b[i] !== 0xff) { i++; continue }
    const m = b[i + 1]
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) }
    i += m === 0xff ? 1 : (m >= 0xd0 && m <= 0xd9) || m === 1 ? 2 : 2 + b.readUInt16BE(i + 2)
  }
  return { width: 4, height: 5 }
}

// How one photo moves: a wide photo is panned, so more of the car shows; others zoom in slowly.
function motion(photo, i, box) {
  const { width, height } = jpegSize(photo)
  const size = box.h > 1200 ? 1.5 : 2 // worked at a larger size, so slow movement stays smooth; double full screen needs too much memory
  const w = box.w * size
  const h = box.h * size
  const cover = `scale=${w}:${h}:force_original_aspect_ratio=increase:flags=bicubic`
  const spare = h * (width / height) - w
  if (spare > 200) {
    const range = Math.min(spare, 900)
    const p = i % 2 ? `(1-t/${EACH})` : `(t/${EACH})`
    return `${cover},crop=${w}:${h}:x='(iw-${w}-${range})/2+${range}*${p}':y=0,scale=${box.w}:${box.h}`
  }
  const frames = Math.round(EACH * FPS)
  const zoom = i % 2 ? `1.1-0.1*on/${frames}` : `1+0.1*on/${frames}`
  return `${cover},crop=${w}:${h},zoompan=z='${zoom}':x='(iw-iw/zoom)/2':y='(ih-ih/zoom)/2':d=1:s=${box.w}x${box.h}:fps=${FPS}`
}

async function inFolder(work) {
  const ffmpeg = ffmpegPath && existsSync(ffmpegPath) ? ffmpegPath : find('node_modules/ffmpeg-static/ffmpeg')
  if (!ffmpeg) throw new Error('ffmpeg not found')
  const dir = await mkdtemp(join(tmpdir(), 'reel-'))
  const call = (args, minutes = 4) => run(ffmpeg, ['-v', 'error', '-y', '-filter_threads', '1', '-filter_complex_threads', '1', ...args], { timeout: minutes * 60 * 1000, maxBuffer: 4 * 1024 * 1024 })
  try {
    return await work({ ffmpeg, dir, call })
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

// How a prepared clip (one photo, or the shop's video) is saved until everything is put together.
const CLIP = ['-an', '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '12', '-maxrate', '20M', '-bufsize', '20M', '-threads', '1'] // the rate limit is for /tmp, which holds 512 MB

// Joins the photos' clips into one, each fading in over the one before. Done on its own, because
// with the design's layers in the same step it needs more memory than a function has (1 GB).
async function joinClips({ dir, call, clips, box }) {
  // Each clip starts later than the one before (-itsoffset), so ffmpeg reads them one by one.
  const start = (i) => (i * (EACH - FADE)).toFixed(3)
  const seconds = clips.length * (EACH - FADE) + FADE
  const graph = [`color=c=0x0b1730:s=${box.w}x${box.h}:r=${FPS}:d=${seconds.toFixed(3)},format=yuv420p[b0]`]
  clips.forEach((_, i) => {
    graph.push(`[${i}:v]${i ? `format=yuva420p,fade=t=in:st=${start(i)}:d=${FADE}:alpha=1` : 'null'}[p${i}]`, `[b${i}][p${i}]overlay=0:0:eof_action=${i === clips.length - 1 ? 'repeat' : 'pass'}[b${i + 1}]`)
  })
  const file = join(dir, 'joined.mp4')
  await call([...clips.flatMap((clip, i) => ['-itsoffset', start(i), '-threads', '1', '-i', clip]), '-filter_complex', graph.join(';'), '-map', `[b${clips.length}]`, ...CLIP, file])
  return { file, seconds }
}

// Puts a prepared clip ({ file, seconds }, as large as the design's box) in the design, then the
// card with the phone number, with music. Returns the MP4 bytes.
async function compose({ dir, call, clip, design, words, turn }) {
  const { box, back } = REEL_DESIGNS[design]
  const music = await getMusic(turn, dir, find('netlify/audio/reel.m4a'))
  const total = clip.seconds + CARD - FADE
  const swap = Math.min(TITLE, clip.seconds / 2).toFixed(3)
  const cardAt = (clip.seconds - FADE).toFixed(3)
  const layers = ['frame', 'title', 'service']
  for (const layer of layers) await writeFile(join(dir, `${layer}.png`), renderPng(reelSvg(layer, { ...words, design })))
  await writeFile(join(dir, 'card.png'), renderPng(reelCardSvg(words)))
  const args = ['-threads', '1', '-i', clip.file]
  for (const layer of [...layers, 'card']) args.push('-i', join(dir, `${layer}.png`))
  if (music) args.push('-stream_loop', '-1', '-ss', String(music.from), '-i', music.file)
  const graph = [
    `color=c=${back}:s=1080x1920:r=${FPS}:d=${total.toFixed(3)},format=yuv420p[back]`,
    `[back][0:v]overlay=0:${box.y}:eof_action=repeat[picture]`,
    '[picture][1:v]overlay=0:0:eof_action=repeat[framed]',
    `[framed][2:v]overlay=0:0:eof_action=repeat:enable='lt(t,${swap})'[titled]`,
    `[titled][3:v]overlay=0:0:eof_action=repeat:enable='gte(t,${swap})'[main]`,
    `[4:v]loop=loop=${Math.ceil(CARD * FPS) + 5}:size=1,setpts=N/${FPS}/TB+${cardAt}/TB,format=yuva420p,fade=t=in:st=${cardAt}:d=${FADE}:alpha=1[card]`,
    '[main][card]overlay=0:0:eof_action=repeat,format=yuv420p,setsar=1[v]',
  ]
  if (music) graph.push(`[5:a]atrim=0:${total.toFixed(3)},asetpts=N/SR/TB,loudnorm=I=-15:TP=-1.5,aresample=48000,afade=t=in:d=0.3,afade=t=out:st=${(total - 1.5).toFixed(3)}:d=1.5[a]`)
  const out = join(dir, 'reel.mp4')
  args.push('-filter_complex', graph.join(';'), '-map', '[v]', ...(music ? ['-map', '[a]', '-c:a', 'aac', '-b:a', '128k'] : []),
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-threads', '2', '-rc-lookahead', '10', '-maxrate', '8M', '-bufsize', '12M', '-t', total.toFixed(3), '-movflags', '+faststart', out)
  await call(args)
  return readFile(out)
}

// A Reel from photos (JPEG bytes). Returns { video, cover }: MP4 and JPEG bytes.
export const makeReel = ({ photos, turn = 0, ...words }) => inFolder(async ({ dir, call }) => {
  const design = turn % 2 ? 'light' : 'full'
  const { box } = REEL_DESIGNS[design]
  const clips = []
  for (const [i, p] of photos.entries()) {
    const file = join(dir, `${i}.mp4`)
    await writeFile(join(dir, `${i}.jpg`), p)
    await call(['-loop', '1', '-framerate', String(FPS), '-t', String(EACH), '-i', join(dir, `${i}.jpg`), '-vf', `${motion(p, i, box)},setsar=1,fps=${FPS},format=yuv420p`, ...CLIP, file])
    clips.push(file)
  }
  const clip = await joinClips({ dir, call, clips, box })
  const video = await compose({ dir, call, clip, design, words, turn })
  return { video, cover: toJpeg(renderPng(reelSvg('cover', { photo: photos[0], ...words, design })), 'image/png') }
})

// Three pictures from a video the shop uploaded (JPEG bytes), for the caption and as a fallback.
export const videoStills = (source) => inFolder(async ({ ffmpeg, dir, call }) => {
  const { seconds, hdr } = await about(ffmpeg, source)
  const stills = []
  for (const at of [0.15, 0.5, 0.85]) {
    const file = join(dir, `${at}.jpg`)
    await call(['-threads', '1', '-ss', (Math.min(seconds, MAX_CLIP) * at).toFixed(2), '-i', source, '-frames:v', '1', '-vf', `scale='min(1440,iw)':-2${toneMap(hdr)}`, '-pix_fmt', 'yuvj420p', '-q:v', '3', file])
    if (existsSync(file)) stills.push(await readFile(file))
  }
  if (!stills.length) throw new Error('The video could not be read')
  return stills
})

// Length in seconds and the HDR kind if any, from what ffmpeg prints about a file.
async function about(ffmpeg, file) {
  const text = await run(ffmpeg, ['-hide_banner', '-i', file]).then((r) => r.stderr, (err) => String(err.stderr || ''))
  const m = /Duration: (\d+):(\d+):([\d.]+)/.exec(text)
  if (!m) throw new Error('The video could not be read')
  return { seconds: Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]), hdr: /arib-std-b67|smpte2084/.exec(text)?.[0] }
}

// Phones often film in HDR, which looks grey and washed out as a normal video unless converted.
const toneMap = (hdr) => hdr ? `,zscale=pin=bt2020:tin=${hdr}:min=bt2020nc:rin=tv:t=linear:npl=120,format=gbrpf32le,zscale=p=bt709,tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p` : ''

// A Reel from a video the shop took. `source` is the file's path, `still` a picture from it.
// An upright video fills the screen or is in the light design, in turn; a wide one is shown whole,
// over a blurred copy of itself, in the light or navy design.
// Its own sound is replaced by the music (a workshop is noisy, and people may be talking).
export const makeVideoReel = ({ source, still, turn = 0, ...words }) => inFolder(async ({ ffmpeg, dir, call }) => {
  const info = await about(ffmpeg, source)
  const seconds = Math.min(MAX_CLIP, info.seconds)
  const { width, height } = jpegSize(still)
  const upright = width / height < 0.85
  const design = turn % 2 ? 'light' : upright ? 'full' : 'navy'
  const { box } = REEL_DESIGNS[design]
  const cover = `scale=${box.w}:${box.h}:force_original_aspect_ratio=increase:flags=bicubic,crop=${box.w}:${box.h}`
  const wide = width / height > 1.2
  const filter = wide
    ? `[0:v]fps=${FPS},split[a][b];[a]scale=270:208:force_original_aspect_ratio=increase,crop=270:208,boxblur=12:2,scale=${box.w}:${box.h},eq=brightness=-0.12[bg];[b]scale=${box.w}:-2:flags=bicubic[fg];[bg][fg]overlay=0:(H-h)/2`
    : `[0:v]fps=${FPS},${cover}`
  const file = join(dir, 'clip.mp4')
  await call(['-threads', '1', '-t', String(MAX_CLIP), '-i', source, '-filter_complex', `${filter}${toneMap(info.hdr)},setsar=1,format=yuv420p[v]`, '-map', '[v]', ...CLIP, file], 7)
  const video = await compose({ dir, call, clip: { file, seconds }, design, words, turn })
  return { video, cover: toJpeg(renderPng(reelSvg('cover', { photo: still, ...words, design })), 'image/png') }
})
