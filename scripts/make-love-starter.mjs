// Draws Love for Therapy's planned posters and Reels (netlify/lib/starter-love.mjs) into
// public/starter-love. Needs ffmpeg. The soft music is made here too, so there is no licence to clear.
//   node scripts/make-love-starter.mjs           everything
//   node scripts/make-love-starter.mjs breathe   only that one
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { LOVE_SETTINGS } from '../netlify/lib/defaults.mjs'
import { toJpeg } from '../netlify/lib/jpeg.mjs'
import { background, brand, fitText, FONT, heart, makeLovePoster, PALETTES, pill, render, site, sprig, textBlock } from '../netlify/lib/love-poster.mjs'
import { LOVE_STARTER } from '../netlify/lib/starter-love.mjs'

const OUT = new URL('../public/starter-love/', import.meta.url).pathname
const { business } = LOVE_SETTINGS
const W = 1080
const H = 1920
const FPS = 30
const RATE = 44100
mkdirSync(OUT, { recursive: true })

const clamp = (v) => Math.min(1, Math.max(0, v))
const ease = (v) => 0.5 - Math.cos(Math.PI * clamp(v)) / 2
// 0 → 1 from `start`, and back to 0 before `end`.
const show = (t, start, end = 1e9, fade = 0.7) => Math.min(ease((t - start) / fade), ease((end - t) / fade))

const words = (text, y, opts = {}) => {
  const { size = 96, family = FONT.bold, color, opacity = 1, rise = 0 } = opts
  if (opacity <= 0) return ''
  const fit = fitText(text, family, { width: 860, height: 600, max: size, leading: 1.2 })
  return `<g transform="translate(0 ${rise})">${textBlock(fit, { x: W / 2, y: y - fit.height / 2, family, color, opacity })}</g>`
}

const ending = (p, t, start, line) => {
  const o = show(t, start)
  return o <= 0 ? '' : `<g opacity="${o}">${words(line, 850, { size: 84, color: p.ink })}${pill(p, W / 2, 1060, business.posterCall, 46)}${words(site(business), 1180, { size: 46, family: FONT.semi, color: p.ink })}</g>`
}

const IN = 4
const OUT_BREATH = 6
const KINDS = {
  breathe: {
    seconds: 26.5,
    cover: 6.4,
    draw(p, t) {
      const start = 3
      const end = start + 2 * (IN + OUT_BREATH)
      const c = (t - start) % (IN + OUT_BREATH)
      const inhale = c < IN
      const grow = t < start || t > end ? 0 : inhale ? ease(c / IN) : 1 - ease((c - IN) / OUT_BREATH)
      const r = 190 + 170 * grow
      const o = show(t, start - 0.6, end)
      const label = inhale ? show(c, 0, IN, 0.45) : show(c, IN, IN + OUT_BREATH, 0.45)
      return `${words('Take a minute with us', 900, { color: p.ink, opacity: show(t, 0.2, start - 0.4) })}
        <g opacity="${o}">${[1.5, 1.25, 1].map((k, i) => `<circle cx="540" cy="900" r="${r * k}" fill="${p.accent}" opacity="${[0.1, 0.16, 0.75][i]}"/>`).join('')}
        ${words(inhale ? 'Breathe in' : 'Breathe out', 900, { size: 62, color: '#ffffff', opacity: t < start ? 0 : label })}</g>
        ${ending(p, t, end + 0.3, 'Come back to this any time')}`
    },
  },
  lines: {
    seconds: 13,
    cover: 8.2,
    draw(p, t, s) {
      const set = (lines, start, end) => lines.map((l, i) => {
        const at = start + i * 0.75
        return words(l, 780 + i * 128, { size: 100, color: p.ink, opacity: show(t, at, end), rise: 30 * (1 - ease((t - at) / 0.8)) })
      }).join('')
      return set(s.lines, 0.3, 4.6) + set(s.then, 4.8, 9.6) + ending(p, t, 9.8, 'One gentle step at a time')
    },
  },
  list: {
    seconds: 13,
    cover: 6.6,
    draw(p, t, s) {
      const end = 9.4
      return words(s.title, 520, { size: 88, color: p.ink, opacity: show(t, 0.2, end) }) + s.items.map((item, i) => {
        const at = 1.1 + i * 0.75
        const o = show(t, at, end)
        const y = 680 + i * 136
        const fit = fitText(item, FONT.bold, { width: 640, height: 70, max: 48 })
        return o <= 0 ? '' : `<g opacity="${o}" transform="translate(${50 * (1 - ease((t - at) / 0.8))} 0)"><rect x="120" y="${y}" width="840" height="112" rx="40" fill="#ffffff" opacity="0.85"/>${heart(190, y + 56, 42, p.accent)}${textBlock(fit, { x: 246, y: y + 56 - fit.height / 2, family: FONT.bold, color: p.ink, anchor: 'start' })}</g>`
      }).join('') + ending(p, t, end + 0.3, 'Online or in person')
    },
  },
}

function frame(reel, t) {
  const p = PALETTES[reel.palette]
  const sway = Math.sin(t * 0.9) * 2.2
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${background(p, W, H)}
    ${sprig(-10, 1960, 1.25, 8 + sway, p.leaf, 0.6)}${sprig(1100, 1970, 1.05, -30 + sway, p.leaf, 0.5)}
    ${brand(p, W / 2, 290, business.posterTitle, 56)}${KINDS[reel.kind].draw(p, t, reel)}</svg>`
}

// A quiet pad: four slow chords that fade into each other. 16-bit mono WAV.
function music(file, seconds) {
  const chords = [[130.81, 196, 261.63, 329.63, 493.88], [110, 164.81, 261.63, 329.63, 392], [87.31, 174.61, 220, 261.63, 329.63], [98, 146.83, 196, 293.66, 329.63]]
  const n = Math.round(seconds * RATE)
  const each = 5
  const data = Buffer.alloc(44 + n * 2)
  data.write('RIFF', 0); data.writeUInt32LE(36 + n * 2, 4); data.write('WAVEfmt ', 8); data.writeUInt32LE(16, 16)
  data.writeUInt16LE(1, 20); data.writeUInt16LE(1, 22); data.writeUInt32LE(RATE, 24); data.writeUInt32LE(RATE * 2, 28)
  data.writeUInt16LE(2, 32); data.writeUInt16LE(16, 34); data.write('data', 36); data.writeUInt32LE(n * 2, 40)
  for (let i = 0; i < n; i++) {
    const t = i / RATE
    let v = 0
    for (let k = Math.max(0, Math.floor(t / each) - 1); k <= Math.floor(t / each); k++) {
      const local = t - k * each
      const env = Math.min(ease(local / 2), ease((each + 2 - local) / 2))
      if (env <= 0) continue
      chords[k % 4].forEach((f, j) => { v += (env * (Math.sin(2 * Math.PI * f * t) + 0.5 * Math.sin(2 * Math.PI * f * 1.003 * t) + 0.12 * Math.sin(4 * Math.PI * f * t))) / (j + 2.2) })
    }
    v *= 0.17 * Math.min(ease(t / 1.5), ease((seconds - t) / 2.5))
    data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2)
  }
  writeFileSync(file, data)
}

async function makeReel(item) {
  const { reel } = item
  const { seconds, cover } = KINDS[reel.kind]
  const wav = join(tmpdir(), `${item.id}.wav`)
  music(wav, seconds)
  const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${H}`, '-r', String(FPS), '-i', '-', '-i', wav,
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '19', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-shortest', '-movflags', '+faststart', join(OUT, item.mediaPath.split('/').pop())], { stdio: ['pipe', 'inherit', 'inherit'] })
  const done = once(ff, 'close')
  for (let i = 0; i < Math.round(seconds * FPS); i++) {
    if (!ff.stdin.write(render(frame(reel, i / FPS)).pixels)) await once(ff.stdin, 'drain')
  }
  ff.stdin.end()
  const [code] = await done
  rmSync(wav)
  if (code) throw new Error(`ffmpeg failed for ${item.id}`)
  writeFileSync(join(OUT, item.coverPath.split('/').pop()), toJpeg(Buffer.from(render(frame(reel, cover)).asPng()), 'image/png'))
}

const only = process.argv[2]
for (const item of LOVE_STARTER.filter((s) => !only || s.mediaPath.includes(`/${only}.`))) {
  if (item.reel) await makeReel(item)
  else writeFileSync(join(OUT, item.mediaPath.split('/').pop()), makeLovePoster({ ...item.poster, business }))
  console.log('Made', item.mediaPath)
}
