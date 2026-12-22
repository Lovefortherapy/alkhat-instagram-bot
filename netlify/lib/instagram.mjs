// Instagram API with Instagram Login (graph.instagram.com): the official way for a Business or
// Creator account to publish posts. It needs an access token that the account owner creates in
// the Meta app dashboard (see README.md, "Instagram bot"), with the permissions
// instagram_business_basic and instagram_business_content_publish. No password is used.
// Tokens last 60 days and are refreshed by the worker every week (refresh_access_token).
// Docs: https://developers.facebook.com/docs/instagram-platform/content-publishing/
import { social } from './store.mjs'
import { store } from './common.mjs'
import { account } from './account.mjs'
import { ACCOUNTS } from './defaults.mjs'

const HOST = 'https://graph.instagram.com'
const VERSION = () => process.env.INSTAGRAM_API_VERSION || 'v25.0'
const CALL_TIMEOUT_MS = 15000
const REFRESH_EVERY_MS = 7 * 24 * 60 * 60 * 1000

async function call(path, { method = 'GET', params = {}, token }) {
  const url = new URL(path.startsWith('/refresh') ? `${HOST}${path}` : `${HOST}/${VERSION()}${path}`)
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

// Checks a token pasted on the bot's page and saves it. Returns the account's username.
export async function connect(token) {
  const me = await call('/me', { params: { fields: 'user_id,username,account_type' }, token })
  if (!me.user_id) throw new Error('Instagram did not say which account this token belongs to.')
  if (me.account_type && !['BUSINESS', 'MEDIA_CREATOR'].includes(me.account_type)) {
    throw new Error('This is a personal Instagram account. Switch it to a Business or Creator account in the Instagram app first.')
  }
  // One business's posts must never go out on the other's Instagram.
  for (const other of ACCOUNTS.filter((a) => a.id !== account().id)) {
    const theirs = await store(other.store).get('connection', { type: 'json' })
    if (theirs?.userId === String(me.user_id)) throw new Error(`This token is for @${me.username}, which is already connected to ${other.label}. Make a token for the ${account().label} account.`)
  }
  const now = new Date().toISOString()
  const connection = { token, userId: String(me.user_id), username: me.username || '', connectedAt: now, refreshedAt: now, expiresAt: null }
  // A new token can only be refreshed after 24 hours, so the first refresh comes a week later.
  await social().setJSON('connection', connection)
  return connection
}

export const disconnect = () => social().delete('connection')

// Keeps the 60-day token alive: refreshed once a week.
export async function refreshIfDue(connection) {
  if (!connection) return null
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
  const params = video
    ? { media_type: 'REELS', video_url: mediaUrl, caption, share_to_feed: 'true' }
    : { image_url: mediaUrl, caption, ...(altText ? { alt_text: altText.slice(0, 1000) } : {}) }
  const container = await call(`/${connection.userId}/media`, { method: 'POST', params, token: connection.token })
  // Instagram prepares the media first: pictures in seconds, videos can take minutes. Wait up to 10 minutes.
  let status = ''
  for (let i = 0; i < 60; i++) {
    ;({ status_code: status } = await call(`/${container.id}`, { params: { fields: 'status_code' }, token: connection.token }))
    if (status === 'FINISHED') break
    if (status === 'ERROR' || status === 'EXPIRED') throw new Error(`Instagram could not prepare the ${video ? 'video' : 'picture'} (${status}).`)
    await wait(i < 5 ? 2000 : 10000)
  }
  if (status !== 'FINISHED') throw new Error(`Instagram was still preparing the ${video ? 'video' : 'picture'} after 10 minutes. Try again later.`)
  const published = await call(`/${connection.userId}/media_publish`, { method: 'POST', params: { creation_id: container.id }, token: connection.token })
  let permalink = null
  try {
    permalink = (await call(`/${published.id}`, { params: { fields: 'permalink' }, token: connection.token })).permalink || null
  } catch {
    // The post is live; the link is only for the page.
  }
  return { mediaId: published.id, permalink }
}
