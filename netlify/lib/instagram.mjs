// The official Instagram API, for a Business or Creator account. It needs an access token that the
// account owner creates in the Meta app dashboard (README.md, "Connecting Instagram"). No password is used.
// Meta has two kinds of apps, and the bot takes tokens from both:
//   Unified login (new apps)     graph.facebook.com, instagram_basic + instagram_content_publish;
//                                a system-user token that does not expire
//   Instagram login (older apps) graph.instagram.com, instagram_business_basic +
//                                instagram_business_content_publish; lasts 60 days, refreshed every week
// Docs: https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/get-started
//       https://developers.facebook.com/docs/instagram-platform/content-publishing/
import { getSettings, saveSettings, social } from './store.mjs'
import { store } from './common.mjs'
import { account } from './account.mjs'
import { ACCOUNTS } from './defaults.mjs'

const HOSTS = {
  instagram: { url: 'https://graph.instagram.com', version: () => process.env.INSTAGRAM_API_VERSION || 'v25.0' },
  facebook: { url: 'https://graph.facebook.com', version: () => process.env.FACEBOOK_API_VERSION || 'v26.0' },
}
const CALL_TIMEOUT_MS = 15000
const REFRESH_EVERY_MS = 7 * 24 * 60 * 60 * 1000

async function call(path, { method = 'GET', params = {}, token, host = 'instagram' }) {
  const { url: base, version } = HOSTS[host]
  const url = new URL(path.startsWith('/refresh') ? `${base}${path}` : `${base}/${version()}${path}`)
  const body = new URLSearchParams({ ...params, access_token: token })
  let res
  if (method === 'GET') {
    body.forEach((v, k) => url.searchParams.set(k, v))
    res = await fetch(url, { signal: AbortSignal.timeout(CALL_TIMEOUT_MS) })
  } else {
    res = await fetch(url, { method, body, signal: AbortSignal.timeout(CALL_TIMEOUT_MS) })
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok || data.error) {
    const err = new Error(data.error?.message || `Instagram answered ${res.status}`)
    err.status = res.status
    err.igCode = data.error?.code
    throw err
  }
  return data
}

export const getConnection = () => social().get('connection', { type: 'json' })

// The Instagram accounts a token can post to: [{ id, username, type }].
async function accountsOf(host, token) {
  if (host === 'instagram') {
    const me = await call('/me', { params: { fields: 'user_id,username,account_type' }, token })
    return me.user_id ? [{ id: String(me.user_id), username: me.username || '', type: me.account_type }] : []
  }
  const { data = [] } = await call('/me/assigned_instagram_accounts', { host, params: { fields: 'id,username', limit: '50' }, token })
  return data.map((a) => ({ id: String(a.id), username: a.username || '' }))
}

const same = (a, b) => !!a && !!b && a.toLowerCase() === b.toLowerCase()

// Checks a token pasted on the bot's page and saves it. A post must never go out on the other
// business's Instagram, so the token has to be for this account.
export async function connect(token) {
  const hosts = token.startsWith('IG') ? ['instagram', 'facebook'] : ['facebook', 'instagram']
  let host = null
  let found = []
  let problem = null
  for (const h of hosts) {
    try {
      found = await accountsOf(h, token)
      host = h
      if (found.length) break
    } catch (err) {
      problem ||= err
    }
  }
  if (!host) throw problem
  if (!found.length) throw new Error('No Instagram account is linked to this token. In the Meta app, add the account under "Generate access tokens" and make a new token.')

  const settings = await getSettings()
  const wanted = settings.business.instagram
  let choices = found
  for (const other of ACCOUNTS.filter((a) => a.id !== account().id)) {
    const s = store(other.store)
    const [theirs, saved] = await Promise.all([s.get('connection', { type: 'json' }), s.get('settings', { type: 'json' })])
    const theirName = saved?.business?.instagram ?? other.defaults.business.instagram
    choices = choices.filter((c) => theirs?.userId !== c.id && !same(theirName, c.username))
    if (!choices.length) throw new Error(`This token is for @${found[0].username}, which belongs to ${other.label}. Make a token for the ${account().label} account.`)
  }
  const names = choices.map((c) => '@' + c.username).join(', ')
  const me = wanted ? choices.find((c) => same(c.username, wanted)) : choices.length === 1 ? choices[0] : null
  if (!me && wanted) throw new Error(`This token is for ${names}, but the Instagram username under Settings is @${wanted}. Correct the username there, or use a token for @${wanted}.`)
  if (!me) throw new Error(`This token is for several accounts (${names}). Fill in the Instagram username under Settings first, then connect again.`)
  if (me.type && !['BUSINESS', 'MEDIA_CREATOR'].includes(me.type)) {
    throw new Error('This is a personal Instagram account. Switch it to a Business or Creator account in the Instagram app first.')
  }
  const now = new Date().toISOString()
  const connection = { token, host, userId: me.id, username: me.username, connectedAt: now, refreshedAt: now, expiresAt: null }
  // A new 60-day token can only be refreshed after 24 hours, so the first refresh comes a week later.
  await social().setJSON('connection', connection)
  if (!wanted) await saveSettings({ ...settings, business: { ...settings.business, instagram: me.username } })
  return connection
}

export const disconnect = () => social().delete('connection')

// Keeps a 60-day token alive: refreshed once a week. Unified login tokens do not expire.
export async function refreshIfDue(connection) {
  if (!connection) return null
  if (connection.host === 'facebook') return connection
  if (Date.now() - Date.parse(connection.refreshedAt) < REFRESH_EVERY_MS) return connection
  try {
    const data = await call('/refresh_access_token', { params: { grant_type: 'ig_refresh_token' }, token: connection.token })
    const next = { ...connection, token: data.access_token || connection.token, refreshedAt: new Date().toISOString(), expiresAt: data.expires_in ? new Date(Date.now() + data.expires_in * 1000).toISOString() : connection.expiresAt, refreshError: null }
    await social().setJSON('connection', next)
    return next
  } catch (err) {
    console.error('Instagram token refresh failed', err)
    const next = { ...connection, refreshError: err.message }
    await social().setJSON('connection', next)
    return next
  }
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms))

// Publishes one post: a picture (mediaType "image") or a Reel (mediaType "video").
// mediaUrl must be a public address Instagram can download: a JPEG, or an MP4 for a Reel.
export async function publishMedia(connection, { mediaType, mediaUrl, caption, altText }) {
  const video = mediaType === 'video'
  const { token, host } = connection // connections saved before there were two kinds have no host: Instagram login
  const params = video
    ? { media_type: 'REELS', video_url: mediaUrl, caption, share_to_feed: 'true' }
    : { image_url: mediaUrl, caption, ...(altText ? { alt_text: altText.slice(0, 1000) } : {}) }
  const container = await call(`/${connection.userId}/media`, { method: 'POST', params, token, host })
  // Instagram prepares the media first: pictures in seconds, videos can take minutes. Wait up to 10 minutes.
  let status = ''
  for (let i = 0; i < 60; i++) {
    ;({ status_code: status } = await call(`/${container.id}`, { params: { fields: 'status_code' }, token, host }))
    if (status === 'FINISHED') break
    if (status === 'ERROR' || status === 'EXPIRED') throw new Error(`Instagram could not prepare the ${video ? 'video' : 'picture'} (${status}).`)
    await wait(i < 5 ? 2000 : 10000)
  }
  if (status !== 'FINISHED') throw new Error(`Instagram was still preparing the ${video ? 'video' : 'picture'} after 10 minutes. Try again later.`)
  const published = await call(`/${connection.userId}/media_publish`, { method: 'POST', params: { creation_id: container.id }, token, host })
  let permalink = null
  try {
    permalink = (await call(`/${published.id}`, { params: { fields: 'permalink' }, token, host })).permalink || null
  } catch {
    // The post is live; the link is only for the page.
  }
  return { mediaId: published.id, permalink }
}
