// Al Khat's designs: every poster and Reel design is drawn, also with long or missing words.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { makePoster, POSTER_DESIGNS, REEL_DESIGNS, reelSvg, renderPng } from '../netlify/lib/poster.mjs'
import { jpegSize } from '../netlify/lib/reel.mjs'
import { DEFAULT_SETTINGS } from '../netlify/lib/defaults.mjs'

const photo = readFileSync(new URL('./mocks/photo.jpg', import.meta.url))
const { business } = DEFAULT_SETTINGS
const long = { headline: 'Bring back the shine to your car today', headlineAr: 'رجّع لمعة سيارتك اليوم عند الخط', subtitleEn: 'Interior cleaning and engine bay', subtitleAr: 'تنظيف داخلي وتنظيف المحرك' }
const bare = { headline: '', subtitleEn: '', subtitleAr: '' }

test('posters', () => {
  for (const design of POSTER_DESIGNS) for (const words of [long, bare]) {
    assert.deepEqual(jpegSize(makePoster({ design, photos: [photo], ...words, business })), { width: 1080, height: 1350 })
  }
})

test('Reel layers', () => {
  for (const design of Object.keys(REEL_DESIGNS)) for (const words of [long, bare]) {
    for (const layer of ['frame', 'title', 'service', 'cover']) {
      const png = renderPng(reelSvg(layer, { design, photo, ...words, business }))
      assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1080, 1920])
    }
  }
})
