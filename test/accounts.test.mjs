// Two Instagram accounts in one bot: each keeps its own posts, settings and connection.
import { register } from 'node:module'
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'

register('./mocks/loader.mjs', import.meta.url)
process.env.URL = 'https://bot.test'
process.env.APP_PASSWORD = 'secret-pw'

const USERS = { ALKHATTOKEN: ['1789', 'alkhatautopolishing'], LOVETOKEN: ['2222', 'love.test'] }
const userOf = (token = '') => USERS[Object.keys(USERS).find((k) => token.includes(k))]
const published = []
globalThis.fetch = async (url, opts = {}) => {
  const u = new URL(String(url))
  const params = opts.body instanceof URLSearchParams ? Object.fromEntries(opts.body) : {}
  const J = (d) => new Response(JSON.stringify(d), { status: 200 })
  if (u.pathname.includes('worker-background')) return new Response('', { status: 202 })
  if (u.pathname.endsWith('/me')) { const [user_id, username] = userOf(u.searchParams.get('access_token')); return J({ user_id, username, account_type: 'BUSINESS' }) }
  if (u.pathname.endsWith('/media')) { published.push({ user: u.pathname.split('/')[2], token: params.access_token, ...params }); return J({ id: 'C1' }) }
  if (u.pathname.endsWith('/C1')) return J({ status_code: 'FINISHED' })
  if (u.pathname.endsWith('/media_publish')) return J({ id: 'M1' })
  if (u.pathname.endsWith('/M1')) return J({ permalink: 'https://instagram.com/p/x' })
  throw new Error('unexpected ' + url)
}

const { ACCOUNTS } = await import('../netlify/lib/defaults.mjs')
for (const a of ACCOUNTS) { a.starterDone = false; a.defaults.startAfter = '' } // the real dates are tested in dates.test.mjs
const { default: api } = await import('../netlify/functions/api.mjs')
const { default: login } = await import('../netlify/functions/login.mjs')
const { default: worker } = await import('../netlify/functions/worker-background.mjs')
const { runSocial } = await import('../netlify/lib/run.mjs')
const { withAccount } = await import('../netlify/lib/account.mjs')
const { getSettings, images, internalSecret } = await import('../netlify/lib/store.mjs')
const { LOVE_STARTER } = await import('../netlify/lib/starter-love.mjs')
const { loveSystem } = await import('../netlify/lib/love-writer.mjs')

const res = await login(new Request('https://bot.test/api/login', { method: 'POST', headers: { origin: 'https://bot.test' }, body: JSON.stringify({ password: 'secret-pw' }) }))
const cookie = res.headers.get('set-cookie').split(';')[0]
const send = (account, body) => api(new Request(`https://bot.test/api/bot?account=${account}`, { method: body ? 'POST' : 'GET', headers: { origin: 'https://bot.test', cookie }, body: body && JSON.stringify(body) }))
const call = async (account, body) => {
  const r = await send(account, body)
  const data = await r.json()
  assert.ok(r.ok, JSON.stringify(data))
  return data
}

test('an unknown account is refused', async () => {
  assert.equal((await send('other')).status, 404)
})

test('planned Love for Therapy posts: files exist, one a week, new year on time', async (t) => {
  for (const s of LOVE_STARTER) {
    for (const path of [s.mediaPath, s.coverPath].filter(Boolean)) assert.ok(existsSync(new URL(`../public${path}`, import.meta.url)), path)
    assert.match(s.caption, /not a substitute for professional or emergency care\.$/)
    assert.ok((s.caption + s.hashtags.join(' ')).length < 2190)
  }
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-22T07:00:00Z') })
  const s = await call('love', { action: 'load-starter' })
  t.mock.timers.reset()
  const slots = Object.fromEntries(s.posts.map((p) => [p.starterId, p.slot]))
  assert.equal(s.posts.length, 8)
  assert.equal(slots['love-reel-breathe'], '2026-12-23T15:00:00.000Z') // Wed 7 PM Dubai
  assert.equal(slots['love-poster-new-year'], '2026-12-30T15:00:00.000Z')
  assert.equal((await call('alkhat')).posts.length, 0) // nothing leaked into Al Khat
})

test('a token already used for one account is refused for the other', async () => {
  await call('alkhat', { action: 'connect', token: 'IGAA_ALKHATTOKEN_abcdefgh' })
  const wrong = await send('love', { action: 'connect', token: 'IGAA_ALKHATTOKEN_abcdefgh' })
  assert.equal(wrong.status, 400)
  assert.match((await wrong.json()).error, /belongs to Al Khat/)
  assert.equal((await call('love')).connection, null)
  assert.equal((await call('love', { action: 'connect', token: 'IGAA_LOVETOKEN_abcdefghij' })).connection.username, 'love.test')
})

test('an approved post goes to its own Instagram only', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-22T07:00:00Z') })
  const reel = (await call('love')).posts.find((p) => p.starterId === 'love-reel-breathe')
  await call('love', { action: 'approve', id: reel.id })
  const now = Math.max(Date.parse(reel.slot), Date.now()) + 60000
  await withAccount('alkhat', () => runSocial({ now }))
  assert.equal(published.length, 0)
  await withAccount('love', () => runSocial({ now: Date.parse(reel.slot) + 60000 }))
  assert.equal(published.length, 1)
  assert.equal(published[0].user, '2222')
  assert.match(published[0].token, /LOVETOKEN/)
  assert.equal(published[0].video_url, 'https://bot.test/starter-love/breathe.mp4')
})

test('Love for Therapy drafts are drawn posters', async () => {
  const { draftPost } = await import('../netlify/lib/run.mjs')
  await withAccount('love', async () => {
    const post = await draftPost(await getSettings(), '2027-06-02T15:00:00.000Z')
    assert.equal(post.imageSource, 'drawn')
    assert.equal(post.status, 'draft')
    const picture = Buffer.from(await images().get(post.imageKey, { type: 'arrayBuffer' }))
    assert.equal(picture[0], 0xff)
  })
})

test('one worker run looks after both accounts', async () => {
  const headers = { 'x-social-secret': await withAccount('love', () => internalSecret()) }
  await worker(new Request('https://bot.test/', { method: 'POST', headers }))
  for (const id of ['alkhat', 'love']) assert.ok((await call(id)).status?.lastRun, id)
})

test('the writing rules keep the safety rules', async () => {
  const rules = loveSystem((await withAccount('love', getSettings)).business, 'ai')
  for (const rule of [/Never diagnose/, /Never promise results/, /medication/, /Never invent clients/, /do not mention any offer/]) assert.match(rules, rule)
})
