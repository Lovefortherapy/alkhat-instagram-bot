// Puts pictures in Al Khat's designs, the same looks as the shop's own nine posts, taken in turn.
// Posters (1080 x 1350), see POSTER_DESIGNS:
//   navy    navy header, photo, headline band, light blue footer ("Bring back the shine")
//   white   the same with a white footer ("Clean under the bonnet")
//   light   light header, headline in a panel on the left, photo on the right ("Fresh inside")
//   blue    navy header, light blue panel with all the details, tall photo ("Mirror finish")
//   grid    light header and four photos ("Auto polishing & accessories fix")
// Reels (1080 x 1920), see reelSvg: full screen, or the picture between header and footer.
// Drawn as SVG and turned into a picture with resvg. The fonts are in netlify/fonts (SIL Open Font
// License): Cinzel (header), Barlow Condensed (English) and Tajawal (Arabic), renamed "AK …"
// with one weight each so the renderer always picks the right one.
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { Resvg } from '@resvg/resvg-js'
import { toJpeg } from './jpeg.mjs'

export const W = 1080
export const H = 1350
const NAVY = '#0b1730'
const BLUE = '#7fb0ea'
const PALE = '#a9cdf3'
const LIGHT = '#e4ecf6'
const DEEP = '#1f5fae' // blue text on a light background
const F = { title: 'AK Cinzel Bold', sub: 'AK Cinzel Medium', head: 'AK Barlow ExtraBold Italic', bold: 'AK Barlow ExtraBold', semi: 'AK Barlow SemiBold', ar: 'AK Tajawal Bold' }

const FONT_FILES = ['Cinzel-Bold.ttf', 'Cinzel-Medium.ttf', 'BarlowCondensed-ExtraBoldItalic.ttf', 'BarlowCondensed-ExtraBold.ttf', 'BarlowCondensed-SemiBold.ttf', 'Tajawal-Bold.ttf', 'Tajawal-Medium.ttf']

function fontDir() {
  const candidates = [join(process.cwd(), 'netlify/fonts'), join(process.env.LAMBDA_TASK_ROOT || '/var/task', 'netlify/fonts'), new URL('../fonts', import.meta.url).pathname]
  const dir = candidates.find((d) => existsSync(join(d, FONT_FILES[0])))
  if (!dir) throw new Error('Poster fonts not found (netlify/fonts)')
  return dir
}

export const fontPath = (file) => join(fontDir(), file)

let fonts = null
const fontFiles = () => (fonts ||= FONT_FILES.map(fontPath))
const renderOptions = () => ({ font: { fontFiles: fontFiles(), loadSystemFonts: false, defaultFontFamily: 'AK Barlow SemiBold' } })

// Width of a line of text in pixels.
function measure(text, family, size) {
  if (!text) return 0
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="4000" height="400"><text x="0" y="200" font-family="${family}" font-size="${size}">${esc(text)}</text></svg>`
  return new Resvg(svg, renderOptions()).getBBox()?.width || 0
}

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c])

// The largest font size up to `max` at which `text` fits `width`.
function fit(text, family, width, max) {
  const w = measure(text, family, max)
  return w <= width ? max : Math.max(20, Math.floor((max * width) / w))
}

// Map pin, as in the shop's posters.
const pin = (x, y, s, color) => `<path transform="translate(${x} ${y}) scale(${s / 24})" fill="${color}" d="M12 2C8.1 2 5 5.1 5 9c0 5.2 7 13 7 13s7-7.8 7-13c0-3.9-3.1-7-7-7zm0 9.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5z"/>`

const jpg = (photo, x, y, w, h) => `<svg x="${x}" y="${y}" width="${w}" height="${h}"><image width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice" xlink:href="data:image/jpeg;base64,${photo.toString('base64')}"/></svg>`
const text = (x, y, family, size, fill, value, more = '') => `<text x="${x}" y="${y}" font-family="${family}" font-size="${size}" fill="${fill}" ${more}>${esc(value)}</text>`
const MID = 'text-anchor="middle"'
const END = 'text-anchor="end"'
const SILVER = `<linearGradient id="silver" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="0.55" stop-color="#d9dee6"/><stop offset="1" stop-color="#9aa4b2"/></linearGradient>`
const page = (w, h, defs, body) => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs>${SILVER}${defs}</defs>${body}</svg>`

// The headline in capitals on one or two lines, split where the longest line is shortest.
function twoLines(value, family = F.head) {
  const words = (family === F.head ? String(value || '').toUpperCase() : String(value || '')).split(/\s+/).filter(Boolean)
  let best = [words.join(' ')]
  let width = Infinity
  for (let i = 1; i < words.length; i++) {
    const lines = [words.slice(0, i).join(' '), words.slice(i).join(' ')]
    const w = Math.max(...lines.map((l) => measure(l, family, 100)))
    if (w < width) { width = w; best = lines }
  }
  return best
}

const accessories = (b) => (/accessor/i.test(b.name) ? '& ACCESSORIES' : '')

export const POSTER_DESIGNS = ['navy', 'light', 'white', 'blue', 'grid']

// `photos`: JPEG bytes; the "grid" design shows four, the others the first one.
export function posterSvg({ design = 'navy', photos, headline, headlineAr, subtitleEn, subtitleAr, business }) {
  const b = { ...business, title: business.posterTitle || 'AL KHAT', sub: business.posterSubtitle || 'AUTO POLISHING', call: business.posterCall || 'Bring your car in today', callAr: business.posterCallAr || 'أحضر سيارتك اليوم', place: business.city || '' }
  const words = { headline, headlineAr: headlineAr || subtitleAr, subtitleEn, subtitleAr }
  const draw = { light: lightPoster, blue: bluePoster, grid: gridPoster }[design]
  return draw ? draw(photos, words, b) : bandPoster(photos[0], words, b, design === 'white' ? '#ffffff' : PALE)
}

const header = (b, dark, extra) => `<rect width="${W}" height="${extra ? 380 : 290}" fill="${dark ? NAVY : LIGHT}"/>
  ${text(W / 2, 170, F.title, fit(b.title, F.title, 1000, 164), dark ? 'url(#silver)' : NAVY, b.title, `${MID} letter-spacing="4"`)}
  ${text(W / 2, 246, F.sub, fit(b.sub, F.sub, 700, 50), dark ? BLUE : DEEP, b.sub, `${MID} letter-spacing="12"`)}
  ${extra ? `<rect x="240" y="284" width="600" height="2" fill="${dark ? BLUE : DEEP}" opacity="0.35"/>${text(W / 2, 346, F.sub, 40, dark ? '#ffffff' : NAVY, extra, `${MID} letter-spacing="9"`)}` : ''}`

// "Bring your car in today", the phone number, the place and the Instagram name, along the bottom.
function footer(b, y, fill, ink) {
  const size = fit(b.place, F.semi, 400, 32)
  return `<rect y="${y}" width="${W}" height="${H - y}" fill="${fill}"/>
  ${text(40, y + 62, F.semi, 42, ink, b.call)}${text(38, y + 148, F.bold, fit(b.phone, F.bold, 560, 92), ink, b.phone)}
  ${text(1040, y + 58, F.ar, 46, ink, b.callAr, END)}
  ${b.place ? pin(1040 - measure(b.place, F.semi, size) - 34, y + 82, 30, ink) : ''}${text(1040, y + 106, F.semi, size, ink, b.place, END)}
  ${text(1040, y + 146, F.semi, 31, ink, '@' + b.instagram, END)}`
}

const bandPoster = (photo, t, b, foot) => page(W, H, '', `<rect width="${W}" height="${H}" fill="${NAVY}"/>
  ${jpg(photo, 0, 280, W, 722)}${header(b, true)}
  <rect y="1000" width="${W}" height="172" fill="${NAVY}"/>
  ${text(36, 1090, F.head, fit(t.headline.toUpperCase(), F.head, 1008, 112), '#ffffff', t.headline.toUpperCase())}
  ${text(42, 1148, F.semi, fit(t.subtitleEn, F.semi, 520, 42), '#ffffff', t.subtitleEn)}
  ${text(1044, 1148, F.ar, fit(t.subtitleAr, F.ar, 440, 48), BLUE, t.subtitleAr, END)}
  ${footer(b, 1170, foot, NAVY)}`)

function lightPoster([photo], t, b) {
  // One word on a line, like the shop's "FRESH / INSIDE": at most four lines.
  const words = t.headline.toUpperCase().split(/\s+/)
  const lines = words.length > 4 ? [...twoLines(words.slice(0, Math.ceil(words.length / 2)).join(' ')), ...twoLines(words.slice(Math.ceil(words.length / 2)).join(' '))] : words
  const size = Math.min(150, ...lines.map((l) => fit(l, F.head, 385, 150)))
  const top = 330 + size
  const end = top + (lines.length - 1) * size * 0.98
  return page(W, H, '', `<rect width="${W}" height="${H}" fill="${LIGHT}"/>${header(b, false)}${jpg(photo, 440, 310, 640, 860)}
  ${lines.map((l, i) => text(20, top + i * size * 0.98, F.head, size, NAVY, l)).join('')}
  ${text(22, end + 78, F.ar, fit(t.headlineAr, F.ar, 390, 54), DEEP, t.headlineAr)}
  ${twoLines(t.subtitleEn, F.semi).map((l, i) => l && text(22, 1080 + i * 50, F.semi, fit(l, F.semi, 390, 46), i ? NAVY : DEEP, l)).join('')}
  ${footer(b, 1170, NAVY, '#ffffff')}`)
}

function bluePoster([photo], t, b) {
  const lines = twoLines(t.headline)
  const sizes = lines.map((l) => fit(l, F.head, 310, 124))
  const phone = b.phone.split(' ')
  const place = b.place.split(/,\s*/)
  let y = 400
  const title = lines.map((l, i) => text(16, (y += sizes[i] * 0.95), F.head, sizes[i], NAVY, l)).join('')
  return page(W, H, '', `<rect width="${W}" height="${H}" fill="${PALE}"/>${header(b, true, accessories(b))}${accessories(b) ? '' : `<rect y="288" width="${W}" height="92" fill="${NAVY}"/>`}${jpg(photo, 345, 380, 735, 970)}
  ${title}${text(16, y + 66, F.ar, fit(t.headlineAr, F.ar, 310, 54), NAVY, t.headlineAr)}
  ${twoLines(t.subtitleEn, F.semi).map((l, i) => text(16, y + 150 + i * 42, F.semi, fit(l, F.semi, 310, 38), NAVY, l)).join('')}
  ${b.place ? pin(10, 935, 36, NAVY) : ''}${place.slice(0, 2).map((l, i) => text(54, 965 + i * 42, F.semi, fit(l, F.semi, 270, 38), NAVY, l + (i === 0 && place.length > 1 ? ',' : ''))).join('')}
  ${text(16, 1108, F.semi, fit(b.call, F.semi, 315, 38), NAVY, b.call)}
  ${[phone[0], phone.slice(1).join(' ')].filter(Boolean).map((l, i) => text(14, 1190 + i * 86, F.bold, fit(l, F.bold, 310, 92), NAVY, l)).join('')}
  ${text(16, 1326, F.semi, fit('@' + b.instagram, F.semi, 310, 34), NAVY, '@' + b.instagram)}`)
}

function gridPoster(photos, t, b) {
  const at = (i) => photos[i % photos.length]
  const line = t.headline.toUpperCase()
  return page(W, H, '', `<rect width="${W}" height="${H}" fill="${LIGHT}"/>${header(b, false, accessories(b))}
  ${jpg(at(0), 0, 380, 537, 345)}${jpg(at(1), 543, 380, 537, 345)}${jpg(at(2), 0, 731, 537, 345)}${jpg(at(3), 543, 731, 537, 345)}
  ${text(28, 1148, F.head, fit(line, F.head, 600, 74), NAVY, line)}${text(1052, 1144, F.ar, fit(t.headlineAr, F.ar, 390, 48), DEEP, t.headlineAr, END)}
  ${footer(b, 1170, NAVY, '#ffffff')}`)
}

// Returns the poster as JPEG bytes. `photo` (or `photos`): JPEG bytes.
export function makePoster({ photo, photos = [photo], ...fields }) {
  return toJpeg(renderPng(posterSvg({ photos, ...fields })), 'image/png')
}

/* ---------- the Reels (reel.mjs), 1080 x 1920 ---------- */

// Reel designs, like the shop's own: `full` (the picture fills the screen, "Mirror finish"), and the
// picture between a light or navy header and footer (`light`: "When did you last clean inside?").
// `box` is where the picture is. The profile grid shows y 240 to 1680; Instagram's buttons cover the lowest part.
export const REEL_DESIGNS = {
  full: { box: { y: 0, w: 1080, h: 1920 }, back: '0x0b1730' },
  light: { box: { y: 690, w: 1080, h: 830 }, back: '0xe4ecf6' },
  navy: { box: { y: 690, w: 1080, h: 830 }, back: '0x0b1730' },
}
export const renderPng = (svg) => Buffer.from(new Resvg(svg, renderOptions()).render().asPng())

// One layer of a Reel: 'frame' (always on), 'title' (the headline, first), 'service' (after it), or
// 'cover' (everything with `photo`, as a still). See-through where the picture goes.
export function reelSvg(layer, { design, photo, headline, headlineAr, subtitleEn, subtitleAr, business: b }) {
  const { box } = REEL_DESIGNS[design]
  const full = design === 'full'
  const light = design === 'light'
  const ink = light ? NAVY : '#ffffff'
  const blue = light ? DEEP : BLUE
  const back = light ? LIGHT : NAVY
  const under = box.y + box.h
  const place = b.city || ''
  const placeSize = fit(place, F.semi, 520, 40)
  const placeWidth = measure(place, F.semi, placeSize)
  const title = b.posterTitle || 'AL KHAT'
  const sub = b.posterSubtitle || 'AUTO POLISHING'
  const cover = layer === 'cover'
  const defs = `<linearGradient id="top" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#05080f" stop-opacity="0.85"/><stop offset="0.65" stop-color="#05080f" stop-opacity="0.6"/><stop offset="1" stop-color="#05080f" stop-opacity="0"/></linearGradient>
  <linearGradient id="low" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#05080f" stop-opacity="0"/><stop offset="0.55" stop-color="#05080f" stop-opacity="0.6"/><stop offset="1" stop-color="#05080f" stop-opacity="0.85"/></linearGradient>
  <pattern id="hex" width="240" height="416" patternUnits="userSpaceOnUse"><path d="M120 0 L240 69 V208 L120 277 L0 208 V69 Z M120 277 V416 M0 69 L-1 68 M240 69 L241 68" fill="none" stroke="${blue}" stroke-opacity="0.13" stroke-width="2"/></pattern>`
  let out = ''
  if (cover && photo) out += jpg(photo, 0, box.y, box.w, box.h)
  if (cover || layer === 'frame') {
    if (full) out += '<rect width="1080" height="620" fill="url(#top)"/><rect y="1000" width="1080" height="920" fill="url(#low)"/>'
    else for (const [y, h] of [[0, box.y], [under, 1920 - under]]) out += `<rect y="${y}" width="1080" height="${h}" fill="${back}"/><rect y="${y}" width="1080" height="${h}" fill="url(#hex)"/>`
    const y = full ? 330 : 312
    out += text(540, y, F.title, fit(title, F.title, 760, 122), light ? NAVY : 'url(#silver)', title, `${MID} letter-spacing="4"`)
    out += text(540, y + 58, F.sub, fit(sub, F.sub, 600, 40), blue, sub, `${MID} letter-spacing="10"`)
    if (full) {
      out += text(540, y + 126, F.ar, fit(b.nameAr, F.ar, 760, 50), '#ffffff', b.nameAr, MID)
      if (place) out += pin(540 - placeWidth / 2 - 42, y + 150, 36, blue) + text(540, y + 182, F.semi, placeSize, '#ffffff', place, MID)
    } else {
      if (place) out += pin(50, under + 118, 40, blue) + text(96, under + 152, F.semi, placeSize, ink, place)
      out += text(1030, under + 156, F.bold, fit(b.phone, F.bold, 380, 62), ink, b.phone, END)
    }
  }
  if (cover || layer !== 'frame') {
    const service = layer === 'service'
    const lines = twoLines(service ? subtitleEn : headline)
    const max = service ? (full ? 128 : 116) : full ? 210 : 150
    const sizes = lines.map((l) => fit(l, F.head, 980, max))
    const tall = sizes.reduce((a, n) => a + n * 0.92, 0)
    const arabic = service ? subtitleAr : headlineAr || subtitleAr
    let y = full ? 1430 - tall : 395 + (270 - tall) / 2
    for (const [i, l] of lines.entries()) out += text(48, (y += sizes[i] * 0.92) - sizes[i] * 0.08, F.head, sizes[i], ink, l)
    if (full) out += `<rect x="52" y="1452" width="300" height="4" fill="${BLUE}"/>${text(50, 1536, F.ar, fit(arabic, F.ar, 900, 76), BLUE, arabic)}`
    else out += text(50, under + 84, F.ar, fit(arabic, F.ar, 960, 66), blue, arabic)
  }
  return page(1080, 1920, defs, out)
}

// The last seconds of the Reel: how to reach the shop.
export function reelCardSvg({ business }) {
  const title = business.posterTitle || 'AL KHAT'
  const place = business.city || ''
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920" viewBox="0 0 1080 1920"><defs>${SILVER}</defs>
  <rect width="1080" height="1920" fill="${NAVY}"/>
  <text x="540" y="620" text-anchor="middle" font-family="${F.title}" font-size="${fit(title, F.title, 900, 170)}" fill="url(#silver)" letter-spacing="4">${esc(title)}</text>
  <text x="540" y="705" text-anchor="middle" font-family="${F.sub}" font-size="52" fill="${BLUE}" letter-spacing="12">${esc(business.posterSubtitle || 'AUTO POLISHING')}</text>
  <text x="540" y="860" text-anchor="middle" font-family="${F.head}" font-size="${fit(business.posterCall, F.head, 900, 84)}" fill="#ffffff">${esc(business.posterCall || 'Bring your car in today')}</text>
  <text x="540" y="945" text-anchor="middle" font-family="${F.ar}" font-size="62" fill="${BLUE}">${esc(business.posterCallAr)}</text>
  <rect x="110" y="1020" width="860" height="190" rx="28" fill="${PALE}"/>
  <text x="540" y="1160" text-anchor="middle" font-family="${F.bold}" font-size="${fit(business.phone, F.bold, 780, 132)}" fill="${NAVY}">${esc(business.phone)}</text>
  <text x="540" y="1300" text-anchor="middle" font-family="${F.semi}" font-size="${fit(place, F.semi, 900, 52)}" fill="#ffffff">${esc(place)}</text>
  <text x="540" y="1372" text-anchor="middle" font-family="${F.semi}" font-size="46" fill="${BLUE}">${business.instagram ? '@' + esc(business.instagram) : ''}</text>
</svg>`
}
