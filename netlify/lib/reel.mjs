// Makes a Reel (1080 x 1920 MP4) from the shop's own photos, in the same look as the poster frame:
// the photos move slowly and fade into each other between the AL KHAT header and the headline,
// then a card with the phone number and the place. The music is from the shop's own polishing Reel.
// Runs only in the background worker: it needs ffmpeg and about a minute.
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import ffmpegPath from 'ffmpeg-static'
import { toJpeg } from './jpeg.mjs'
import { reelCardSvg, reelFrameSvg, renderPng, REEL_PHOTO as BOX } from './poster.mjs'

const run = promisify(execFile)
const FPS = 30
const EACH = 3.2 // seconds a photo is on screen, fades included
const FADE = 0.5
const CARD = 3
export const MIN_REEL_PHOTOS = 3
export const MAX_REEL_PHOTOS = 5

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
function motion(photo, i) {
  const { width, height } = jpegSize(photo)
  const w = BOX.w * 2 // worked at double size, so slow movement stays smooth
  const h = BOX.h * 2
  const cover = `scale=${w}:${h}:force_original_aspect_ratio=increase:flags=bicubic`
  const spare = h * (width / height) - w
  if (spare > 200) {
    const range = Math.min(spare, 900)
    const p = i % 2 ? `(1-t/${EACH})` : `(t/${EACH})`
    return `${cover},crop=${w}:${h}:x='(iw-${w}-${range})/2+${range}*${p}':y=0,scale=${BOX.w}:${BOX.h}`
  }
  const frames = Math.round(EACH * FPS)
  const zoom = i % 2 ? `1.1-0.1*on/${frames}` : `1+0.1*on/${frames}`
  return `${cover},crop=${w}:${h},zoompan=z='${zoom}':x='(iw-iw/zoom)/2':y='(ih-ih/zoom)/2':d=1:s=${BOX.w}x${BOX.h}:fps=${FPS}`
}

// Returns { video, cover }: MP4 and JPEG bytes. `photos` are JPEG bytes.
export async function makeReel({ photos, headline, subtitleEn, subtitleAr, business }) {
  const ffmpeg = ffmpegPath && existsSync(ffmpegPath) ? ffmpegPath : find('node_modules/ffmpeg-static/ffmpeg')
  const music = find('netlify/audio/reel.m4a')
  if (!ffmpeg) throw new Error('ffmpeg not found')
  const dir = await mkdtemp(join(tmpdir(), 'reel-'))
  try {
    const n = photos.length
    const shown = n * EACH - (n - 1) * FADE
    const total = shown + CARD - FADE
    await Promise.all([
      ...photos.map((p, i) => writeFile(join(dir, `${i}.jpg`), p)),
      writeFile(join(dir, 'frame.png'), renderPng(reelFrameSvg({ headline, subtitleEn, subtitleAr, business }))),
      writeFile(join(dir, 'card.png'), renderPng(reelCardSvg({ business }))),
    ])
    const still = (file, seconds) => ['-loop', '1', '-framerate', String(FPS), '-t', String(seconds), '-i', join(dir, file)]
    const call = (args) => run(ffmpeg, ['-v', 'error', '-y', '-filter_threads', '1', '-filter_complex_threads', '1', ...args], { timeout: 4 * 60 * 1000, maxBuffer: 4 * 1024 * 1024 })
    // One photo after the other, then all together: a function has only 1 GB of memory.
    for (const [i, p] of photos.entries()) {
      await call([...still(`${i}.jpg`, EACH), '-vf', `${motion(p, i)},setsar=1,fps=${FPS},format=yuv420p`, '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '12', '-threads', '1', join(dir, `${i}.mp4`)])
    }
    // Each photo's clip starts later than the one before (-itsoffset) and fades in on top of it, so
    // ffmpeg reads them one by one instead of holding them all in memory.
    const start = (i) => (i * (EACH - FADE)).toFixed(3)
    const args = photos.flatMap((_, i) => ['-itsoffset', start(i), '-threads', '1', '-i', join(dir, `${i}.mp4`)])
    args.push('-i', join(dir, 'frame.png'), '-i', join(dir, 'card.png'))
    if (music) args.push('-i', music)
    const fadeIn = (at) => `format=yuva420p,fade=t=in:st=${at}:d=${FADE}:alpha=1`
    const cardAt = (shown - FADE).toFixed(3)
    const graph = [`color=c=0x0b1730:s=1080x1920:r=${FPS}:d=${total.toFixed(3)},format=yuv420p[b0]`]
    photos.forEach((_, i) => {
      graph.push(`[${i}:v]${i ? fadeIn(start(i)) : 'null'}[p${i}]`, `[b${i}][p${i}]overlay=0:${BOX.y}:eof_action=pass[b${i + 1}]`)
    })
    graph.push(
      `[b${n}][${n}:v]overlay=0:0:eof_action=repeat[main]`,
      `[${n + 1}:v]loop=loop=${Math.ceil(CARD * FPS) + 5}:size=1,setpts=N/${FPS}/TB+${cardAt}/TB,${fadeIn(cardAt)}[card]`,
      `[main][card]overlay=0:0:eof_action=repeat,format=yuv420p,setsar=1[v]`,
    )
    if (music) graph.push(`[${n + 2}:a]atrim=0:${total},afade=t=in:d=0.3,afade=t=out:st=${(total - 1.5).toFixed(3)}:d=1.5[a]`)
    const out = join(dir, 'reel.mp4')
    args.push('-filter_complex', graph.join(';'), '-map', '[v]', ...(music ? ['-map', '[a]', '-c:a', 'aac', '-b:a', '128k'] : []),
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-threads', '2', '-rc-lookahead', '10', '-maxrate', '8M', '-bufsize', '12M', '-t', total.toFixed(3), '-movflags', '+faststart', out)
    await call(args)
    const cover = toJpeg(renderPng(reelFrameSvg({ photo: photos[0], headline, subtitleEn, subtitleAr, business })), 'image/png')
    return { video: await readFile(out), cover }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}
