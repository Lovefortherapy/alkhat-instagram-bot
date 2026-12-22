// Puts a picture in the Al Khat poster frame (1080 x 1350, the same look as the shop's own posters):
//   navy header "AL KHAT / AUTO POLISHING", the picture, a navy band with the headline and the
//   service in English and Arabic, and a light blue footer with "Bring your car in today", the phone
//   number, the location and the Instagram name.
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

export function posterSvg({ photo, headline, subtitleEn, subtitleAr, business }) {
  const title = business.posterTitle || 'AL KHAT'
  const subtitle = business.posterSubtitle || 'AUTO POLISHING'
  const head = String(headline || '').toUpperCase()
  const titleSize = fit(title, F.title, 1000, 164)
  const headSize = fit(head, F.head, 1008, 112)
  const enSize = fit(subtitleEn, F.semi, 520, 42)
  const arSize = fit(subtitleAr, F.ar, 440, 48)
  const place = business.city || ''
  const placeSize = fit(place, F.semi, 400, 32)
  const placeWidth = measure(place, F.semi, placeSize)
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="silver" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ffffff"/><stop offset="0.55" stop-color="#d9dee6"/><stop offset="1" stop-color="#9aa4b2"/>
    </linearGradient>
    <linearGradient id="fade" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0.75" stop-color="${NAVY}" stop-opacity="0"/><stop offset="1" stop-color="${NAVY}" stop-opacity="0.55"/>
    </linearGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="${NAVY}"/>
  <image x="0" y="280" width="${W}" height="720" preserveAspectRatio="xMidYMid slice" xlink:href="data:image/jpeg;base64,${photo.toString('base64')}"/>
  <rect x="0" y="280" width="${W}" height="720" fill="url(#fade)"/>
  <text x="${W / 2}" y="170" text-anchor="middle" font-family="${F.title}" font-size="${titleSize}" fill="url(#silver)" letter-spacing="4">${esc(title)}</text>
  <text x="${W / 2}" y="246" text-anchor="middle" font-family="${F.sub}" font-size="50" fill="${BLUE}" letter-spacing="12">${esc(subtitle)}</text>
  <rect x="0" y="1000" width="${W}" height="170" fill="${NAVY}"/>
  <text x="36" y="1090" font-family="${F.head}" font-size="${headSize}" fill="#ffffff">${esc(head)}</text>
  <text x="42" y="1148" font-family="${F.semi}" font-size="${enSize}" fill="#ffffff">${esc(subtitleEn)}</text>
  <text x="1044" y="1148" text-anchor="end" font-family="${F.ar}" font-size="${arSize}" fill="${BLUE}">${esc(subtitleAr)}</text>
  <rect x="0" y="1170" width="${W}" height="180" fill="${PALE}"/>
  <text x="40" y="1232" font-family="${F.semi}" font-size="42" fill="${NAVY}">${esc(business.posterCall || 'Bring your car in today')}</text>
  <text x="38" y="1318" font-family="${F.bold}" font-size="92" fill="${NAVY}">${esc(business.phone)}</text>
  <text x="1040" y="1228" text-anchor="end" font-family="${F.ar}" font-size="46" fill="${NAVY}">${esc(business.posterCallAr || 'أحضر سيارتك اليوم')}</text>
  ${place ? pin(1040 - placeWidth - 34, 1252, 30, NAVY) : ''}
  <text x="1040" y="1276" text-anchor="end" font-family="${F.semi}" font-size="${placeSize}" fill="${NAVY}">${esc(place)}</text>
  <text x="1040" y="1316" text-anchor="end" font-family="${F.semi}" font-size="31" fill="${NAVY}">@${esc(business.instagram)}</text>
</svg>`
}

// Returns the poster as JPEG bytes. `photo` is JPEG bytes.
export function makePoster(fields) {
  const svg = posterSvg(fields)
  const resvg = new Resvg(svg, renderOptions())
  return toJpeg(Buffer.from(resvg.render().asPng()), 'image/png')
}
