// "Write drafts now", a renamed site, and photos that are already used.
import { register } from 'node:module'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

register('./mocks/loader.mjs', import.meta.url)
process.env.URL = 'https://old-name.test' // fixed when the version was built
process.env.APP_PASSWORD = 'secret-pw'

const NOW = 'https://new-name.test'
const started = []
globalThis.fetch = async (url, opts = {}) => {
  url = String(url)
  if (!url.startsWith(NOW)) return new Response('Not Found', { status: 404 })
  started.push(new Request(url, opts))
  return new Response('', { status: 202 })
}

const { default: api } = await import('../netlify/functions/api.mjs')
const { default: login } = await import('../netlify/functions/login.mjs')
const { default: scheduled } = await import('../netlify/functions/scheduled.mjs')
const { default: worker } = await import('../netlify/functions/worker-background.mjs')
const { mediaUrl, rememberSite, siteUrl } = await import('../netlify/lib/store.mjs')

const res = await login(new Request(`${NOW}/api/login`, { method: 'POST', headers: { origin: NOW }, body: JSON.stringify({ password: 'secret-pw' }) }))
const cookie = res.headers.get('set-cookie').split(';')[0]
const send = (account, body) => api(new Request(`${NOW}/api/bot?account=${account}`, { method: body ? 'POST' : 'GET', headers: { origin: NOW, cookie }, body: body && JSON.stringify(body) }))
const call = async (account, body) => {
  const r = await send(account, body)
  const data = await r.json()
  assert.ok(r.ok, JSON.stringify(data))
  return data
}
const data = readFileSync(new URL('./mocks/photo.jpg', import.meta.url)).toString('base64')

test('after the site is renamed, the bot still starts and Instagram gets the new address', async () => {
  await scheduled()
  assert.equal(started.length, 0) // only the old address is known
  await call('alkhat')
  await scheduled()
  assert.equal(started.length, 1)
  assert.equal(await mediaUrl({ mediaType: 'image', imageKey: 'k' }), `${NOW}/api/image/k`)
  await rememberSite('https://deploy-preview-1--new-name.test/api/bot')
  assert.equal(await siteUrl(), NOW)
})

test('Write drafts now makes more, also when enough posts are waiting, and only for the page it was pressed on', async () => {
  const none = await send('alkhat', { action: 'make-drafts' })
  assert.equal(none.status, 400) // nothing to make a post from
  assert.match((await none.json()).error, /has been used/)

  for (let i = 0; i < 9; i++) await call('love', { action: 'upload-photo', data })
  await worker(started.at(-1).clone()) // a scheduled run fills the posting times
  const before = (await call('love')).posts.length
  assert.equal(before, 3)
  await worker(started.at(-1).clone())
  assert.equal((await call('love')).posts.length, before)

  await call('love', { action: 'make-drafts' })
  await worker(started.at(-1).clone())
  const after = await call('love')
  assert.equal(after.posts.length, before + 2)
  assert.equal(new Set(after.posts.map((p) => p.slot)).size, before + 2) // each has its own time
  assert.equal(after.library.filter((p) => !p.usedBy).length, 9 - (before + 2))
  assert.equal((await call('alkhat')).posts.length, 0)
})

test('a deleted draft gives its photo back', async () => {
  const s = await call('love')
  const post = s.posts.find((p) => p.photoIds.length)
  const after = await call('love', { action: 'delete', id: post.id })
  assert.equal(after.library.find((p) => p.id === post.photoIds[0]).usedBy, null)
})
