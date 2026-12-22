// The days a person already scheduled on Instagram themselves: the bot stays off them.
import { register } from 'node:module'
import test from 'node:test'
import assert from 'node:assert/strict'

register('./mocks/loader.mjs', import.meta.url)
process.env.URL = 'https://bot.test'
process.env.APP_PASSWORD = 'secret-pw'
globalThis.fetch = async () => new Response('', { status: 202 })

const { ACCOUNTS } = await import('../netlify/lib/defaults.mjs')
const { default: api } = await import('../netlify/functions/api.mjs')
const { default: login } = await import('../netlify/functions/login.mjs')
const { runSocial } = await import('../netlify/lib/run.mjs')
const { newPost, savePost, allPosts } = await import('../netlify/lib/store.mjs')
const { withAccount } = await import('../netlify/lib/account.mjs')

const res = await login(new Request('https://bot.test/api/login', { method: 'POST', headers: { origin: 'https://bot.test' }, body: JSON.stringify({ password: 'secret-pw' }) }))
const cookie = res.headers.get('set-cookie').split(';')[0]
const call = async (account, body) => {
  const r = await api(new Request(`https://bot.test/api/bot?account=${account}`, { method: body ? 'POST' : 'GET', headers: { origin: 'https://bot.test', cookie }, body: body && JSON.stringify(body) }))
  const data = await r.json()
  assert.ok(r.ok, JSON.stringify(data))
  return data
}
const now = Date.parse('2026-12-22T09:30:00Z')

test('Al Khat: the planned posts go, other posts move after 18 January', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now })
  await withAccount('alkhat', async () => {
    await savePost(newPost({ slot: '2026-12-22T14:00:00.000Z', starterId: 'reel-polishing', status: 'approved', imageSource: 'own', caption: 'x' }))
    await savePost(newPost({ slot: '2027-01-19T14:00:00.000Z', starterId: 'poster-accessories', imageSource: 'own', caption: 'x' }))
    await savePost(newPost({ slot: '2026-12-24T11:30:00.000Z', caption: 'mine', status: 'approved', imageSource: 'own' }))
    const report = await runSocial({ now: Date.parse('2026-12-22T14:01:00Z') }) // Tuesday 6:01 PM
    assert.equal(report.published, 0)
    const posts = await allPosts()
    assert.deepEqual(posts.map((p) => [p.caption, p.status, p.slot]), [['mine', 'approved', '2027-01-19T14:00:00.000Z']])
  })
  const s = await call('alkhat')
  assert.equal(s.starter.total, 0)
  assert.equal(s.upcoming[0], '2027-01-19T14:00:00.000Z') // Tue 19 Jan, 6 PM Dubai
})

test('Love for Therapy: planned posts load, and move, after 24 December', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now })
  const { defaults } = ACCOUNTS.find((a) => a.id === 'love')
  const day = defaults.startAfter
  defaults.startAfter = '' // loaded before the bot knew the date
  let s = await call('love', { action: 'load-starter' })
  assert.equal(s.posts[0].slot, '2026-12-23T15:00:00.000Z')
  defaults.startAfter = day
  s = await call('love')
  assert.equal(s.posts.length, 8)
  assert.equal(s.posts[0].starterId, 'love-poster-new-year')
  assert.equal(s.posts[0].slot, '2026-12-30T15:00:00.000Z')
  assert.equal(new Set(s.posts.map((p) => p.slot)).size, 8)
})

test('the day can be changed under Settings', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now })
  const { settings } = await call('alkhat')
  const s = await call('alkhat', { action: 'save-settings', settings: { ...settings, startAfter: '2027-02-01' } })
  assert.equal(s.upcoming[0], '2027-02-02T14:00:00.000Z')
  assert.equal(s.posts[0].slot, '2027-02-02T14:00:00.000Z')
})
