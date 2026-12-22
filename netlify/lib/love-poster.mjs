// Posters for Love for Therapy (1080 x 1350), in the look of https://lovefortherapy.com: soft
// lavender, blush, sage or peach, leaf sprigs and Nunito. Everything is drawn, so no AI picture
// is needed; an uploaded photo goes in an arch at the top.
// scripts/make-love-starter.mjs uses the same pieces for the Reels.
import { Resvg } from '@resvg/resvg-js'
import { toJpeg } from './jpeg.mjs'
import { esc, fontPath } from './poster.mjs'

export const PALETTES = [
  { bg1: '#faf6fe', bg2: '#e4d9f1', blob: '#d3c4e6', accent: '#7866a8', ink: '#41486a', leaf: '#9d8bc4' },
  { bg1: '#fff8f6', bg2: '#f7dde4', blob: '#f1c6d2', accent: '#a65d7b', ink: '#4c4060', leaf: '#cf93a8' },
  { bg1: '#f7faf4', bg2: '#dbe8d6', blob: '#c3d8bc', accent: '#55775a', ink: '#374a44', leaf: '#86a884' },
  { bg1: '#fffaf3', bg2: '#fbe3cb', blob: '#f6cfa8', accent: '#a5683a', ink: '#524660', leaf: '#d3a273' },
]
export const FONT = { bold: 'LT Nunito ExtraBold', semi: 'LT Nunito SemiBold' }

let options = null
const renderOptions = () => (options ||= { font: { fontFiles: [fontPath('Nunito-ExtraBold.ttf'), fontPath('Nunito-SemiBold.ttf')], loadSystemFonts: false, defaultFontFamily: FONT.semi } })
export const render = (svg) => new Resvg(svg, renderOptions()).render()

// Emoji and other characters the font does not have are left out of the drawing.
const plain = (s) => String(s ?? '').replace(/[\p{Extended_Pictographic}\u200d\ufe0f]/gu, '').replace(/(\p{L})'(\p{L})/gu, '$1\u2019$2').replace(/\s+/g, ' ').trim()

const widths = new Map()
function measure(text, family) {
  const key = family + text
  if (!widths.has(key)) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="8000" height="300"><text x="0" y="150" font-family="${family}" font-size="100">${esc(text)}</text></svg>`
    if (widths.size > 2000) widths.clear()
    widths.set(key, (new Resvg(svg, renderOptions()).getBBox()?.width || 0) / 100)
  }
  return widths.get(key)
}

function wrap(text, family, size, width) {
  const lines = []
  let line = ''
  for (const word of plain(text).split(' ').filter(Boolean)) {
    const next = line ? `${line} ${word}` : word
    if (line && measure(next, family) * size > width) { lines.push(line); line = word } else line = next
  }
  if (line) lines.push(line)
  return lines
}

// The largest size (from `max` down) at which the text fits the box: { size, lines, height }.
export function fitText(text, family, { width, height, max, min = 26, leading = 1.22 }) {
  for (let size = max; ; size -= 2) {
    const lines = wrap(text, family, size, width)
    const tall = lines.length * size * leading
    const wide = Math.max(0, ...lines.map((l) => measure(l, family) * size))
    if ((tall <= height && wide <= width) || size <= min) return { size, lines: balance(text, family, size, width, lines), height: tall, leading }
  }
}

// The same number of lines, but of similar length (no single word left alone on the last one).
function balance(text, family, size, width, lines) {
  let best = lines
  for (let w = width - 20; lines.length > 1 && w > width / 2; w -= 20) {
    const next = wrap(text, family, size, w)
    if (next.length > lines.length || next.some((l) => measure(l, family) * size > w)) break
    best = next
  }
  return best
}

// `y` is the top of the block.
export const textBlock = (fit, { x, y, family, color, anchor = 'middle', opacity = 1 }) =>
  fit.lines.map((l, i) => `<text x="${x}" y="${(y + fit.size * (0.93 + i * fit.leading)).toFixed(1)}" text-anchor="${anchor}" font-family="${family}" font-size="${fit.size}" fill="${color}" opacity="${opacity}">${esc(l)}</text>`).join('')

export const heart = (x, y, s, color, filled = true) =>
  `<path transform="translate(${x - s / 2} ${y - s / 2}) scale(${s / 24})" ${filled ? `fill="${color}"` : `fill="none" stroke="${color}" stroke-width="2.2"`} d="M12 21S3 14.6 3 8.6C3 5.5 5.4 3.5 7.8 3.5c1.8 0 3.3 1 4.2 2.6.9-1.6 2.4-2.6 4.2-2.6C18.6 3.5 21 5.5 21 8.6 21 14.6 12 21 12 21z"/>`

// A leaf sprig growing up from (x, y), turned by `rot` degrees.
export function sprig(x, y, scale, rot, color, opacity = 0.75) {
  const leaf = 'M0 0C16 -14 44 -16 66 -2 44 14 16 14 0 0z'
  const leaves = [60, 125, 190, 255, 315].map((d, i) => {
    const s = 1.15 - i * 0.13
    const bend = 0.0009 * d * d
    return `<path transform="translate(${bend} ${-d}) rotate(${-38 + i * 2}) scale(${s})" d="${leaf}"/><path transform="translate(${bend} ${-d + 22}) rotate(${-142 - i * 2}) scale(${s})" d="${leaf}"/>`
  }).join('')
  return `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${scale})" fill="${color}" opacity="${opacity}"><path d="M0 0Q8 -200 112 -370" fill="none" stroke="${color}" stroke-width="5" stroke-linecap="round"/>${leaves}<path transform="translate(108 -362) rotate(-66)" d="${leaf}"/></g>`
}

export function background(p, w, h) {
  return `<defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0.35" y2="1"><stop offset="0" stop-color="${p.bg1}"/><stop offset="1" stop-color="${p.bg2}"/></linearGradient>
    <radialGradient id="glow"><stop offset="0" stop-color="${p.blob}" stop-opacity="0.75"/><stop offset="1" stop-color="${p.blob}" stop-opacity="0"/></radialGradient>
  </defs>
  <rect width="${w}" height="${h}" fill="url(#bg)"/>
  <circle cx="${w * 0.95}" cy="${h * 0.1}" r="430" fill="url(#glow)"/><circle cx="${w * 0.02}" cy="${h * 0.88}" r="480" fill="url(#glow)"/>`
}

export const brand = (p, x, y, title = 'Love for Therapy', size = 46) => {
  const half = (measure(title, FONT.bold) * size) / 2
  return `${heart(x - half - 6, y - size * 0.32, size * 0.95, p.accent)}<text x="${x + size * 0.5}" y="${y}" text-anchor="middle" font-family="${FONT.bold}" font-size="${size}" fill="${p.ink}">${esc(title)}</text>`
}

export const pill = (p, x, y, text, size = 40) => {
  const w = measure(text, FONT.bold) * size + 100
  return `<rect x="${x - w / 2}" y="${y - 46}" width="${w}" height="92" rx="46" fill="${p.accent}"/><text x="${x}" y="${y + size * 0.35}" text-anchor="middle" font-family="${FONT.bold}" font-size="${size}" fill="#ffffff">${esc(text)}</text>`
}

export const site = (business) => (business.website || '').replace(/^https?:\/\/(www\.)?/, '').replace(/\/+$/, '')

export function lovePosterSvg({ headline, subtitle, points = [], photo, palette = 0, business }) {
  const p = PALETTES[palette % PALETTES.length]
  const W = 1080
  const H = 1350
  const items = points.map(plain).filter(Boolean).slice(0, 4)
  // The text block sits in the middle of what is left between the name and the footer.
  const top = photo ? 735 : 190
  const bottom = 1110
  const room = bottom - top
  const gap = 26
  const cardText = items.map((t) => fitText(t, FONT.semi, { width: 720, height: 90, max: 37, leading: 1.2 }))
  const cardHeights = cardText.map((t) => Math.max(96, t.height + 44))
  const cards = cardHeights.reduce((a, h) => a + h + 20, 0)
  const sub = subtitle ? fitText(subtitle, FONT.semi, { width: 800, height: 140, max: 40, leading: 1.35 }) : null
  const head = fitText(headline, FONT.bold, { width: 860, height: Math.max(90, room - cards - (sub ? sub.height + gap : 0) - (items.length ? gap : 0)), max: items.length || photo ? 78 : 104, leading: 1.16 })
  let y = top + (room - (head.height + (sub ? gap + sub.height : 0) + (items.length ? gap + cards : 0))) / 2
  const parts = [textBlock(head, { x: W / 2, y, family: FONT.bold, color: p.ink })]
  y += head.height + gap
  if (sub) {
    parts.push(textBlock(sub, { x: W / 2, y, family: FONT.semi, color: p.accent }))
    y += sub.height + gap
  }
  items.forEach((_, i) => {
    const h = cardHeights[i]
    parts.push(`<rect x="110" y="${y}" width="860" height="${h}" rx="34" fill="#ffffff" opacity="0.82"/>${heart(168, y + h / 2, 34, p.accent)}${textBlock(cardText[i], { x: 216, y: y + (h - cardText[i].height) / 2, family: FONT.semi, color: p.ink, anchor: 'start' })}`)
    y += h + 20
  })
  const arch = 'M300 710V420a240 240 0 0 1 480 0V710z'
  const picture = photo
    ? `<defs><clipPath id="arch"><path d="${arch}"/></clipPath></defs><image x="300" y="180" width="480" height="530" preserveAspectRatio="xMidYMid slice" clip-path="url(#arch)" xlink:href="data:image/jpeg;base64,${photo.toString('base64')}"/><path d="${arch}" fill="none" stroke="#ffffff" stroke-width="12"/>`
    : ''
  const address = site(business)
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  ${background(p, W, H)}
  ${sprig(-14, 1390, 0.85, 8, p.leaf, 0.6)}${sprig(1100, 1385, 0.8, -32, p.leaf, 0.5)}
  ${brand(p, W / 2, 118, business.posterTitle || business.name)}
  ${picture}
  ${parts.join('\n  ')}
  ${pill(p, W / 2, 1184, plain(business.posterCall) || 'Book a session')}
  <text x="${W / 2}" y="1284" text-anchor="middle" font-family="${FONT.semi}" font-size="36" fill="${p.ink}">${esc(address)}</text>
</svg>`
}

export const makeLovePoster = (fields) => toJpeg(Buffer.from(render(lovePosterSvg(fields)).asPng()), 'image/png')
