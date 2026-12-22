// The shop's own posts: planned posts, uploads (pictures and videos), Reels, the poster frame.
import { register } from 'node:module'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

register('./mocks/loader.mjs', import.meta.url)
process.env.URL = 'https://bot.test'
process.env.APP_PASSWORD = 'secret-pw'

const sent = []
globalThis.fetch = async (url, opts = {}) => {
  url = String(url)
  const params = opts.body instanceof URLSearchParams ? Object.fromEntries(opts.body) : {}
  sent.push({ url: url.replace(/access_token=[^&]+/, ''), params })
  const J = (d) => new Response(JSON.stringify(d), { status: 200 })
  if (url.includes('worker-background')) return new Response('', { status: 202 })
  if (url.includes('/me?')) return J({ user_id: '1789', username: 'alkhatautopolishing', account_type: 'BUSINESS' })
  if (url.endsWith('/1789/media')) return J({ id: 'C1' })
  if (url.includes('/C1?')) return J({ status_code: 'FINISHED' })
  if (url.endsWith('/media_publish')) return J({ id: 'M1' })
  if (url.includes('/M1?')) return J({ permalink: 'https://instagram.com/reel/x' })
  throw new Error('unexpected ' + url)
}

const { ACCOUNTS } = await import('../netlify/lib/defaults.mjs')
for (const a of ACCOUNTS) { a.starterDone = false; a.defaults.startAfter = '' } // the real dates are tested in dates.test.mjs
const { default: api } = await import('../netlify/functions/api.mjs')
const { default: login } = await import('../netlify/functions/login.mjs')
const { default: upload } = await import('../netlify/functions/upload.mjs')
const { default: video } = await import('../netlify/edge-functions/video.js')
const { runSocial } = await import('../netlify/lib/run.mjs')
const { VIDEO_PART_BYTES } = await import('../netlify/lib/store.mjs')

const res = await login(new Request('https://bot.test/api/login', { method: 'POST', headers: { origin: 'https://bot.test' }, body: JSON.stringify({ password: 'secret-pw' }) }))
const cookie = res.headers.get('set-cookie').split(';')[0]
const call = async (body) => {
  const r = await api(new Request('https://bot.test/api/bot', { method: body ? 'POST' : 'GET', headers: { origin: 'https://bot.test', cookie }, body: body && JSON.stringify(body) }))
  const data = await r.json()
  assert.ok(r.ok, JSON.stringify(data))
  return data
}
const jpeg = readFileSync(new URL('./mocks/photo.jpg', import.meta.url))

test('planned posts load once, Christmas before Christmas', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-19T19:00:00Z') })
  let s = await call({ action: 'load-starter' })
  const byId = Object.fromEntries(s.posts.map((p) => [p.starterId, p.slot]))
  assert.equal(byId['reel-polishing'], '2026-12-22T14:00:00.000Z') // Tue 22 Dec, 6 PM Dubai
  assert.equal(byId['reel-christmas'], '2026-12-24T11:30:00.000Z') // Thu 24 Dec, 3:30 PM
  assert.equal(byId['reel-mirror-finish'], '2026-12-29T14:00:00.000Z')
  assert.equal(byId['reel-interior'], '2026-12-31T11:30:00.000Z')
  assert.equal(byId['poster-accessories'], '2027-01-19T14:00:00.000Z')
  assert.equal(s.starter.loaded, 9)
  s = await call({ action: 'load-starter' })
  assert.equal(s.posts.length, 9)
  t.mock.timers.reset()
})

test('an approved planned Reel is published as a Reel from its file', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-19T19:00:00Z') })
  let s = await call()
  const reel = s.posts.find((p) => p.starterId === 'reel-polishing')
  await call({ action: 'approve', id: reel.id })
  await call({ action: 'connect', token: 'IGAAbcdefghijklmnopqrstuvwxyz' })
  const report = await runSocial({ now: Date.parse(reel.slot) + 60000 })
  assert.equal(report.published, 1)
  const create = sent.find((c) => c.url.endsWith('/1789/media'))
  assert.equal(create.params.media_type, 'REELS')
  assert.equal(create.params.video_url, 'https://bot.test/starter/polishing.mp4')
  assert.match(create.params.caption, /050 779 9698/)
  s = await call()
  assert.equal(s.posts.find((p) => p.id === reel.id).status, 'published')
})

test('bot drafts are put in the poster frame', async () => {
  await call({ action: 'upload-photo', data: jpeg.toString('base64') })
  const { draftPost } = await import('../netlify/lib/run.mjs')
  const { getSettings, images } = await import('../netlify/lib/store.mjs')
  const post = await draftPost(await getSettings(), '2027-03-02T14:00:00.000Z')
  assert.equal(post.framed, true)
  const picture = Buffer.from(await images().get(post.imageKey, { type: 'arrayBuffer' }))
  assert.equal(picture[0], 0xff) // JPEG
  assert.ok(picture.length > 50000) // the 1080 x 1350 poster, not the small test photo
})

test('uploading a video and serving it with byte ranges', async () => {
  const size = VIDEO_PART_BYTES + 1000
  const bytes = new Uint8Array(size).map((_, i) => i % 251)
  const { key } = await call({ action: 'video-start', size, type: 'video/mp4' })
  for (let i = 0; i < 2; i++) {
    const r = await upload(new Request(`https://bot.test/api/upload/${key}/${i}`, { method: 'PUT', headers: { cookie, origin: 'https://bot.test' }, body: bytes.slice(i * VIDEO_PART_BYTES, (i + 1) * VIDEO_PART_BYTES) }), { params: { key, part: String(i) } })
    assert.equal(r.status, 200)
  }
  const s = await call({ action: 'add-post', mediaType: 'video', videoKey: key, picture: jpeg.toString('base64'), caption: '' })
  const post = s.posts.find((p) => p.videoKey === key)
  assert.equal(post.needsCaption, true)
  assert.equal(post.mediaType, 'video')

  const full = await video(new Request(`https://bot.test/api/video/${key}`))
  assert.equal(full.status, 200)
  assert.deepEqual(new Uint8Array(await full.arrayBuffer()), bytes)
  const part = await video(new Request(`https://bot.test/api/video/${key}`, { headers: { range: `bytes=${VIDEO_PART_BYTES - 5}-${VIDEO_PART_BYTES + 4}` } }))
  assert.equal(part.status, 206)
  assert.deepEqual(new Uint8Array(await part.arrayBuffer()), bytes.slice(VIDEO_PART_BYTES - 5, VIDEO_PART_BYTES + 5))

  // The bot writes the missing caption.
  await runSocial({ now: Date.now() })
  const after = (await call()).posts.find((p) => p.id === post.id)
  assert.equal(after.needsCaption, false)
  assert.equal(after.caption, 'Caption for your post')
})
