// Instagram marketing bot: drafts Instagram posts for a business with AI, waits for a person
// to approve each one on the page, then publishes it at the next posting time through the
// official Instagram API (Instagram Login). No Instagram password is ever asked for or stored.
//
// Each Instagram account has its own store: "bot" for Al Khat, "bot-love" for Love for Therapy
// (ACCOUNTS in defaults.mjs; account.mjs says which one is being worked on). In it:
//   settings            business details, posting times, time zone, notification email (see DEFAULT_SETTINGS)
//   connection          { token, userId, username, connectedAt, refreshedAt, expiresAt }  (the Instagram access token)
//   site                { url } the site's public address, as last used (store "bot" only)
//   internal-secret     random value the scheduled function shows the background worker (store "bot" only)
//   worker-lock         { at } while the worker runs
//   posts/<id>          one post (see newPost)
//   library/<id>        { id, imageKey, uploadedAt, usedBy }  a photo uploaded on the page; a video of the work also has
//                       videoKey, and imageKey is a frame of it (null when the browser could not read one)
// Store "images": JPEG bytes by imageKey (a random 32-character key). They are served to
// anyone with the key at /api/image/<key>, because Instagram downloads the picture from there.
import { randomBytes } from 'node:crypto'
import { appendFile, writeFile } from 'node:fs/promises'
import { listJSON, newId, store } from './common.mjs'
import { isDay, isTime, localDay, upcomingSlots, validZone } from './time.mjs'
import { DEFAULT_SETTINGS } from './defaults.mjs'
import { account } from './account.mjs'

export { DEFAULT_SETTINGS }

export const social = () => store(account().store)
export const images = () => store('images')
// Store "videos": an uploaded video in parts: "meta/<key>" { size, parts, type, complete }, "<key>/<n>" the bytes.
// Served (with byte ranges) by netlify/edge-functions/video.js at /api/video/<key>.
export const videos = () => store('videos')
export const VIDEO_PART_BYTES = 4 * 1024 * 1024
export const MAX_VIDEO_BYTES = 300 * 1024 * 1024

export const STATUSES = ['draft', 'approved', 'publishing', 'published', 'failed', 'skipped']
// Posts that hold a posting time.
export const holdsSlot = (p) => p.status === 'draft' || p.status === 'approved'

const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

export async function getSettings() {
  const saved = (await social().get('settings', { type: 'json' })) || {}
  const { defaults } = account()
  return { ...defaults, ...saved, business: { ...defaults.business, ...(saved.business || {}) } }
}

// Checks settings sent from the page. Returns { settings } or { error }.
export function cleanSettings(input) {
  const b = input?.business || {}
  const business = {}
  for (const [key, max] of Object.entries({ name: 80, nameAr: 80, instagram: 40, city: 80, phone: 40, website: 200, services: 1500, offer: 500, about: 1500, tone: 300, languages: 80, posterTitle: 30, posterSubtitle: 40, posterCall: 60, posterCallAr: 60 })) {
    business[key] = text(b[key], max)
  }
  business.instagram = business.instagram.replace(/^@/, '')
  if (!business.name) return { error: 'Please enter the business name.' }
  if (business.website && !/^https?:\/\/[^\s]+$/i.test(business.website)) return { error: 'The website should start with https://' }
  const slots = (Array.isArray(input?.slots) ? input.slots : [])
    .map((s) => ({ day: Number(s?.day), time: text(s?.time, 5) }))
    .filter((s) => Number.isInteger(s.day) && s.day >= 0 && s.day <= 6 && isTime(s.time))
    .slice(0, 14)
  if (!slots.length) return { error: 'Please keep at least one posting time.' }
  const timezone = text(input?.timezone, 60) || account().defaults.timezone
  if (!validZone(timezone)) return { error: 'That time zone is not known. Example: Asia/Dubai' }
  const ahead = Math.min(8, Math.max(1, Math.round(Number(input?.ahead) || account().defaults.ahead)))
  const notifyEmail = text(input?.notifyEmail, 200)
  if (notifyEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(notifyEmail)) return { error: 'That email address does not look right.' }
  const startAfter = text(input?.startAfter, 10)
  if (startAfter && !isDay(startAfter)) return { error: 'Please choose a real date.' }
  const posterFrame = input?.posterFrame !== false
  return { settings: { business, slots, timezone, startAfter, ahead, posterFrame, notifyEmail } }
}

export const saveSettings = (settings) => social().setJSON('settings', settings)

/* ---------- posts ---------- */

export const getPost = (id) => social().get(`posts/${id}`, { type: 'json' })
export const savePost = (post) => social().setJSON(`posts/${post.id}`, { ...post, updatedAt: new Date().toISOString() })
export const allPosts = async () => (await listJSON(social(), 'posts/')).sort((a, b) => (a.slot || '').localeCompare(b.slot || ''))

export function newPost(fields) {
  return {
    id: newId(),
    status: 'draft',
    slot: null,
    theme: '',
    caption: '',
    hashtags: [],
    altText: '',
    imageKey: '',
    mediaType: 'image', // 'image', or 'video' for a Reel
    imageSource: 'photo', // 'photo' (from the photo library), 'drawn' (a Love for Therapy poster) or 'own' (a finished post the shop added)
    // mediaPath: a file in public/ (the shop's planned posts); videoKey: an uploaded video (store "videos")
    createdAt: new Date().toISOString(),
    approvedAt: null,
    publishedAt: null,
    igMediaId: null,
    permalink: null,
    error: null,
    ...fields,
  }
}

export const cleanHashtags = (value) => {
  const list = Array.isArray(value) ? value : String(value || '').split(/[\s,]+/)
  return [...new Set(list.map((h) => String(h).replace(/\s+/g, '').replace(/^#+/, '')).filter((h) => /^[\p{L}\p{N}_]{1,60}$/u.test(h)))]
    .slice(0, 30)
    .map((h) => '#' + h)
}

// Instagram allows 2,200 characters and 30 hashtags.
export const fullCaption = (post) => [post.caption.trim(), post.hashtags.join(' ')].filter(Boolean).join('\n\n').slice(0, 2200)

// The first `count` posting times after now that no draft or approved post holds, however far ahead.
export function openSlots(settings, posts, count, now = Date.now()) {
  const taken = new Set(posts.filter(holdsSlot).map((p) => p.slot))
  return upcomingSlots(settings, now, taken.size + count).filter((s) => !taken.has(s)).slice(0, count)
}

// The next `ahead` posting times that no draft or approved post holds yet.
export function freeSlots(settings, posts, now = Date.now()) {
  const taken = new Set(posts.filter(holdsSlot).map((p) => p.slot))
  return upcomingSlots(settings, now, settings.ahead).filter((s) => !taken.has(s))
}

// The first posting time after now that no other post holds (however far ahead).
export function firstFreeSlot(settings, posts, now = Date.now()) {
  const taken = new Set(posts.filter(holdsSlot).map((p) => p.slot))
  return upcomingSlots(settings, now, taken.size + 1).find((s) => !taken.has(s)) || null
}

// Keeps the bot off what the person already scheduled on Instagram: removes the planned posts they
// scheduled themselves (starterDone), and moves posts planned on or before settings.startAfter
// to the first free times after it. An approved post stays approved.
export async function makeWay(settings, now = Date.now()) {
  let posts = await allPosts()
  if (account().starterDone) {
    for (const post of posts.filter((p) => p.starterId && !p.postNow && (holdsSlot(p) || p.status === 'failed'))) await removePost(post)
    posts = await allPosts()
  }
  const [first] = upcomingSlots(settings, 0, 1)
  if (!settings.startAfter || !first) return
  for (const post of posts.filter((p) => holdsSlot(p) && !p.postNow && p.slot && p.slot < first)) {
    post.slot = firstFreeSlot(settings, posts.filter((p) => p !== post), now)
    if (post.latestDay && post.slot && localDay(post.slot, settings.timezone) > post.latestDay) Object.assign(post, { status: 'skipped', slot: null })
    await savePost(post)
  }
}

/* ---------- images ---------- */

export const newImageKey = () => randomBytes(16).toString('hex')
export const IMAGE_KEY_RE = /^[0-9a-f]{32}$/

export async function saveImage(bytes) {
  const key = newImageKey()
  await images().set(key, bytes, { metadata: { type: 'image/jpeg', savedAt: new Date().toISOString() } })
  return key
}

export const isJpeg = (bytes) => bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff

// Saves a finished video in parts, like an upload. Returns its key.
export async function saveVideo(bytes) {
  const key = newImageKey()
  const parts = Math.ceil(bytes.length / VIDEO_PART_BYTES)
  for (let i = 0; i < parts; i++) await videos().set(`${key}/${i}`, new Uint8Array(bytes.subarray(i * VIDEO_PART_BYTES, (i + 1) * VIDEO_PART_BYTES)))
  await videos().setJSON(`meta/${key}`, { size: bytes.length, parts, type: 'video/mp4', complete: true, createdAt: new Date().toISOString() })
  return key
}

// Writes an uploaded video to a file, part by part.
export async function videoToFile(key, file) {
  const meta = await videos().get(`meta/${key}`, { type: 'json' })
  if (!meta) throw new Error('The uploaded video is gone')
  await writeFile(file, '')
  for (let i = 0; i < meta.parts; i++) await appendFile(file, Buffer.from(await videos().get(`${key}/${i}`, { type: 'arrayBuffer' })))
}

export async function deleteVideo(key) {
  const meta = await videos().get(`meta/${key}`, { type: 'json' })
  for (let i = 0; i < (meta?.parts || 0); i++) await videos().delete(`${key}/${i}`)
  await videos().delete(`meta/${key}`)
}

// Deletes a post with the picture or video made for it, and frees its library photo.
export async function removePost(post) {
  await social().delete(`posts/${post.id}`)
  const ownsImage = post.ownsImage ?? post.imageSource === 'ai'
  if (ownsImage && post.imageKey) await images().delete(post.imageKey)
  if (post.videoKey) await deleteVideo(post.videoKey)
  for (const id of post.photoIds || [post.photoId].filter(Boolean)) {
    const photo = await social().get(`library/${id}`, { type: 'json' })
    if (photo?.usedBy === post.id) await social().setJSON(`library/${photo.id}`, { ...photo, usedBy: null })
  }
}

export const libraryPhotos = async () => (await listJSON(social(), 'library/')).sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt))

/* ---------- the background worker ---------- */

export async function internalSecret() {
  const s = store('bot') // one worker for all accounts
  const existing = await s.get('internal-secret')
  if (existing) return existing
  await s.set('internal-secret', randomBytes(24).toString('hex'), { onlyIfNew: true })
  return s.get('internal-secret')
}

// The public address of a post's picture or video, for Instagram to download.
export async function mediaUrl(post) {
  const site = await siteUrl()
  if (post.mediaPath) return site + post.mediaPath
  return post.mediaType === 'video' ? `${site}/api/video/${post.videoKey}` : `${site}/api/image/${post.imageKey}`
}

// The addresses this site may have, the likeliest first. Netlify's URL variable is fixed when a version
// is built, so after the site is renamed it is wrong until the next build. That is why the address the
// page was last opened at is remembered.
async function siteUrls() {
  const remembered = (await store('bot').get('site', { type: 'json' }))?.url
  return [...new Set([process.env.SITE_URL, remembered, process.env.URL].filter(Boolean).map((u) => u.replace(/\/+$/, '')))]
}
export const siteUrl = async () => (await siteUrls())[0] || ''

// Remembers the site's address. Previews and single versions ("name--site.netlify.app") do not count.
export async function rememberSite(address) {
  const { origin, protocol, hostname } = new URL(address)
  if (protocol !== 'https:' || hostname.includes('--')) return
  const s = store('bot')
  if ((await s.get('site', { type: 'json' }))?.url !== origin) await s.setJSON('site', { url: origin })
}

// Starts netlify/functions/worker-background.mjs (it runs up to 15 minutes; this returns at once).
export async function startWorker(reason) {
  const secret = await internalSecret()
  for (const site of await siteUrls()) {
    try {
      const res = await fetch(`${site}/.netlify/functions/worker-background`, {
        method: 'POST',
        headers: { 'x-social-secret': secret, 'content-type': 'application/json' },
        body: JSON.stringify({ reason, account: account().id, site }),
        signal: AbortSignal.timeout(8000),
      })
      if (res.ok) return true
      console.error(`Could not start the Instagram worker at ${site}: ${res.status}`)
    } catch (err) {
      console.error(`Could not start the Instagram worker at ${site}`, err)
    }
  }
  return false
}
