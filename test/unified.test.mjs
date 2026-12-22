// Tokens from Meta's new "Unified login" apps (graph.facebook.com).
import { register } from 'node:module'
import test from 'node:test'
import assert from 'node:assert/strict'

register('./mocks/loader.mjs', import.meta.url)

let assigned = []
const calls = []
globalThis.fetch = async (url, opts = {}) => {
  const u = new URL(String(url))
  const J = (d, status = 200) => new Response(JSON.stringify(d), { status })
  if (u.host !== 'graph.facebook.com') return J({ error: { message: 'Cannot parse access token', code: 190 } }, 400)
  const path = u.pathname.replace('/v26.0', '')
  calls.push({ path, params: opts.body ? Object.fromEntries(opts.body) : {} })
  if (path === '/me/assigned_instagram_accounts') return J({ data: assigned })
  if (path === '/55/media') return J({ id: 'C1' })
  if (path === '/C1') return J({ status_code: 'FINISHED' })
  if (path === '/55/media_publish') return J({ id: 'M1' })
  if (path === '/M1') return J({ permalink: 'https://instagram.com/p/y' })
  throw new Error('unexpected ' + url)
}

const { ACCOUNTS } = await import('../netlify/lib/defaults.mjs')
for (const a of ACCOUNTS) { a.starterDone = false; a.defaults.startAfter = '' } // the real dates are tested in dates.test.mjs
const { connect, publishMedia, refreshIfDue, getConnection } = await import('../netlify/lib/instagram.mjs')
const { getSettings } = await import('../netlify/lib/store.mjs')
const { withAccount } = await import('../netlify/lib/account.mjs')
const KHAT = { id: '55', username: 'alkhatautopolishing' }
const LOVE = { id: '66', username: 'love.test' }
const TOKEN = 'EAAabcdefghijklmnopqrstuv'

test('a token for the wrong or no account is refused', async () => {
  assigned = [LOVE]
  await assert.rejects(withAccount('alkhat', () => connect(TOKEN)), /@love\.test, but the Instagram username under Settings is @alkhatautopolishing/)
  assigned = [KHAT]
  await assert.rejects(withAccount('love', () => connect(TOKEN)), /belongs to Al Khat/)
  assigned = []
  await assert.rejects(withAccount('love', () => connect(TOKEN)), /No Instagram account is linked/)
  assert.equal(await withAccount('love', getConnection), null)
})

test('one token for both accounts connects each tab to its own Instagram', async () => {
  assigned = [LOVE, KHAT]
  assert.equal((await withAccount('alkhat', () => connect(TOKEN))).userId, '55')
  assert.equal((await withAccount('love', () => connect(TOKEN))).userId, '66')
  assert.equal((await withAccount('love', getSettings)).business.instagram, 'love.test') // filled in
})

test('publishing uses the same host, and the token is not refreshed', async () => {
  const connection = await withAccount('alkhat', getConnection)
  const old = { ...connection, refreshedAt: '2020-01-01T00:00:00Z' }
  assert.equal(await refreshIfDue(old), old)
  const done = await publishMedia(connection, { mediaType: 'image', mediaUrl: 'https://bot.test/a.jpg', caption: 'Hi', altText: 'alt' })
  assert.deepEqual(done, { mediaId: 'M1', permalink: 'https://instagram.com/p/y' })
  assert.equal(calls.find((c) => c.path === '/55/media').params.image_url, 'https://bot.test/a.jpg')
})
