// Videos of the work: uploaded with the photos, turned into a Reel by the bot.
import { register } from 'node:module'
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import ffmpeg from 'ffmpeg-static'

register('./mocks/loader.mjs', import.meta.url)
process.env.URL = 'https://bot.test'
process.env.APP_PASSWORD = 'secret-pw'
globalThis.fetch = async () => new Response('', { status: 202 })

const { ACCOUNTS } = await import('../netlify/lib/defaults.mjs')
for (const a of ACCOUNTS) { a.starterDone = false; a.defaults.startAfter = '' } // the real dates are tested in dates.test.mjs
const { default: api } = await import('../netlify/functions/api.mjs')
const { default: login } = await import('../netlify/functions/login.mjs')
const { default: upload } = await import('../netlify/functions/upload.mjs')
const { default: serve } = await import('../netlify/edge-functions/video.js')
const { runSocial } = await import('../netlify/lib/run.mjs')

const dir = mkdtempSync(join(tmpdir(), 'clip-'))
const res = await login(new Request('https://bot.test/api/login', { method: 'POST', headers: { origin: 'https://bot.test' }, body: JSON.stringify({ password: 'secret-pw' }) }))
const headers = { origin: 'https://bot.test', cookie: res.headers.get('set-cookie').split(';')[0] }
const send = (body, account = 'alkhat') => api(new Request(`https://bot.test/api/bot?account=${account}`, { method: body ? 'POST' : 'GET', headers, body: body && JSON.stringify(body) }))
const call = async (body) => { const r = await send(body); const d = await r.json(); assert.ok(r.ok, JSON.stringify(d)); return d }

async function put(bytes) {
  const { key, partBytes } = await call({ action: 'video-start', size: bytes.length, type: 'video/quicktime' })
  for (let i = 0; i * partBytes < bytes.length; i++) {
    const r = await upload(new Request(`https://bot.test/api/upload/${key}/${i}`, { method: 'PUT', headers, body: bytes.subarray(i * partBytes, (i + 1) * partBytes) }), { params: { key, part: String(i) } })
    assert.equal(r.status, 200)
  }
  return key
}

test('a video becomes a Reel draft, even when planned posts fill the next times', async () => {
  await call({ action: 'load-starter' })
  const file = join(dir, 'in.mov')
  execFileSync(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=360x640:r=30:d=4', '-f', 'lavfi', '-i', 'sine=d=4', '-pix_fmt', 'yuv420p', file])
  const videoKey = await put(readFileSync(file))
  assert.equal((await send({ action: 'upload-clip', videoKey }, 'love')).status, 400)
  let s = await call({ action: 'upload-clip', videoKey })
  assert.equal(s.library[0].usedBy, null)

  assert.equal((await runSocial()).drafted, 1)
  s = await call()
  const post = s.posts.find((p) => p.fromVideo)
  assert.equal(post.mediaType, 'video')
  assert.equal(post.status, 'draft')
  assert.ok(!s.posts.some((p) => p !== post && p.slot === post.slot))
  assert.equal(s.library[0].usedBy, post.id)

  const out = join(dir, 'out.mp4')
  writeFileSync(out, Buffer.from(await (await serve(new Request(`https://bot.test/api/video/${post.videoKey}`))).arrayBuffer()))
  let info = ''
  try { execFileSync(ffmpeg, ['-hide_banner', '-i', out], { stdio: 'pipe' }) } catch (err) { info = String(err.stderr) }
  assert.match(info, /1080x1920/)
  assert.match(info, /Audio: aac/)
  assert.match(info, /Duration: 00:00:06\.5/) // 4 seconds, then the card

  // Deleting the draft frees the video for another post; deleting the video removes its file.
  await call({ action: 'delete', id: post.id })
  s = await call()
  assert.equal(s.library[0].usedBy, null)
  s = await call({ action: 'delete-photo', id: s.library[0].id })
  assert.equal(s.library.length, 0)
  assert.equal((await serve(new Request(`https://bot.test/api/video/${videoKey}`))).status, 404)
})

test('a broken video is set aside and does not block the next upload', async () => {
  await call({ action: 'upload-clip', videoKey: await put(Buffer.from('this is not a video')) })
  const first = await runSocial()
  assert.match(first.errors.join(' '), /could not be read/)
  await call({ action: 'upload-photo', data: readFileSync(new URL('./mocks/photo.jpg', import.meta.url)).toString('base64') })
  assert.equal((await runSocial()).drafted, 1)
})
