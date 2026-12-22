// End-to-end run of the bot with Netlify Blobs, Gemini and Instagram replaced by stand-ins.
import { register } from 'node:module'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

register('./mocks/loader.mjs', import.meta.url)
process.env.URL = 'https://bot.test'
process.env.APP_PASSWORD = 'secret-pw'

const calls = []
globalThis.fetch = async (url) => {
  url = String(url)
  calls.push(url.replace(/access_token=[^&]+/, ''))
  const J = (d) => new Response(JSON.stringify(d), { status: 200 })
  if (url.includes('worker-background')) return new Response('', { status: 202 })
  if (url.includes('/me?')) return J({ user_id: '1789', username: 'alkhatautopolishing', account_type: 'BUSINESS' })
  if (url.endsWith('/1789/media')) return J({ id: 'C1' })
  if (url.includes('/C1?')) return J({ status_code: 'FINISHED' })
  if (url.endsWith('/media_publish')) return J({ id: 'M1' })
  if (url.includes('/M1?')) return J({ permalink: 'https://instagram.com/p/x' })
  throw new Error('unexpected ' + url)
}

const { ACCOUNTS } = await import('../netlify/lib/defaults.mjs')
for (const a of ACCOUNTS) { a.starterDone = false; a.defaults.startAfter = '' } // the real dates are tested in dates.test.mjs
const { default: api } = await import('../netlify/functions/api.mjs')
const { default: login } = await import('../netlify/functions/login.mjs')
const { runSocial } = await import('../netlify/lib/run.mjs')

let cookie = ''
const req = (path, body) => new Request('https://bot.test' + path, {
  method: body ? 'POST' : 'GET',
  headers: { origin: 'https://bot.test', 'content-type': 'application/json', cookie },
  body: body && JSON.stringify(body),
})
const call = async (body) => {
  const res = await api(req('/api/bot', body))
  const data = await res.json()
  assert.ok(res.ok, JSON.stringify(data))
  return data
}

test('sign-in is needed', async () => {
  assert.equal((await api(req('/api/bot'))).status, 401)
  assert.equal((await login(req('/api/login', { password: 'wrong' }))).status, 401)
  const res = await login(req('/api/login', { password: 'secret-pw' }))
  assert.equal(res.status, 200)
  cookie = res.headers.get('set-cookie').split(';')[0]
  assert.equal((await api(req('/api/bot'))).status, 200)
  assert.equal((await api(new Request('https://bot.test/api/bot', { headers: { cookie: cookie.replace(/.$/, 'x') } }))).status, 401)
})

test('drafts, approval and publishing', async () => {
  let s = await call()
  const now = Date.parse('2026-12-19T18:00:00Z')
  assert.equal((await runSocial({ now })).drafted, 0) // no photos: nothing is made up
  const data = readFileSync(new URL('./mocks/photo.jpg', import.meta.url)).toString('base64')
  for (let i = 0; i < 6; i++) await call({ action: 'upload-photo', data })

  assert.equal((await runSocial({ now })).drafted, 2)
  s = await call()
  assert.deepEqual(s.posts.map((p) => p.slot), ['2026-12-22T14:00:00.000Z', '2026-12-24T11:30:00.000Z'])
  assert.deepEqual(s.posts.map((p) => [p.mediaType, p.photoIds.length]), [['video', 5], ['image', 1]]) // a Reel, then a poster
  assert.ok(s.posts.every((p) => p.imageSource === 'photo'))
  assert.ok(s.library.every((p) => p.usedBy))
  assert.deepEqual(s.posts[0].hashtags, ['#carcare', '#Dubai']) // spaces removed from hashtags

  // Drafts are never published.
  assert.equal((await runSocial({ now: Date.parse('2026-12-22T14:01:00Z') })).published, 0)
  s = await call()
  const draft = s.posts.find((p) => p.status === 'draft')
  await call({ action: 'approve', id: draft.id, caption: 'Edited', hashtags: '#a #b' })
  assert.equal((await call({ action: 'connect', token: 'IGAAbcdefghijklmnopqrstuvwxyz' })).connection.username, 'alkhatautopolishing')

  s = await call()
  const approved = s.posts.find((p) => p.status === 'approved')
  const report = await runSocial({ now: Date.parse(approved.slot) + 60000 })
  assert.equal(report.published, 1)
  s = await call()
  const done = s.posts.find((p) => p.id === approved.id)
  assert.equal(done.status, 'published')
  assert.equal(done.permalink, 'https://instagram.com/p/x')
  assert.ok(calls.some((c) => c.endsWith('/1789/media_publish')))
})
