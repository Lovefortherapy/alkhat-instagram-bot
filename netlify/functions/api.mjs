// The bot's page (public/index.html). Signed in with the app password (netlify/lib/auth.mjs).
// Every request names an Instagram account (ACCOUNTS in netlify/lib/defaults.mjs): ?account=<id>; without it, Al Khat.
//   GET  /api/bot             settings, Instagram connection, posts, photo library, next posting times
//   POST /api/bot             { action, ... }:
//     save-settings { settings }       connect { token }        disconnect
//     save { id, caption, hashtags }   approve { id, caption, hashtags }   unapprove { id }
//     redo { id }      remove a draft and write a different one for its time
//     post-now { id }  approve and publish at once
//     make-drafts      run the worker now: fills free posting times, and makes at least two more posts
//     upload-photo { data }  a JPEG (base64), already resized by the page
//     upload-clip { videoKey, picture }  a video of the work (after video-start and the upload); picture: a frame of it, or none
//     delete-photo { id }
//     video-start { size, type }  → { key, partBytes }; then PUT /api/upload/<key>/<n> (netlify/functions/upload.mjs)
//     add-post { mediaType, picture, videoKey, caption, hashtags, slot }  one of the shop's own posts: a finished
//                      picture, or a Reel (videoKey) with a frame of it as `picture`. Without a caption, the bot writes one.
//     load-starter     the shop's planned posts (netlify/lib/starter.mjs) as drafts
import { fail, json, readJson, sameOrigin } from '../lib/common.mjs'
import { signedIn } from '../lib/auth.mjs'
import { aiConfigured } from '../lib/writer.mjs'
import { connect, disconnect, getConnection } from '../lib/instagram.mjs'
import {
  allPosts, cleanHashtags, cleanSettings, deleteVideo, firstFreeSlot, getPost, getSettings, holdsSlot, images, isJpeg, libraryPhotos, makeWay,
  MAX_VIDEO_BYTES, newImageKey, newPost, rememberSite, removePost, saveImage, savePost, saveSettings, social, startWorker, VIDEO_PART_BYTES, videos,
} from '../lib/store.mjs'
import { upcomingSlots } from '../lib/time.mjs'
import { starterFor } from '../lib/starter.mjs'
import { ACCOUNTS } from '../lib/defaults.mjs'
import { account, isAccount, withAccount } from '../lib/account.mjs'

const MAX_PHOTO_BYTES = 8 * 1024 * 1024
const MAX_LIBRARY = 200
const unusedCount = async () => (await libraryPhotos()).filter((p) => !p.usedBy).length

async function state() {
  await makeWay(await getSettings())
  const [settings, connection, posts, library, status] = await Promise.all([
    getSettings(), getConnection(), allPosts(), libraryPhotos(), social().get('status', { type: 'json' }),
  ])
  const STARTER = starterFor(account())
  return {
    account: account().id,
    accounts: ACCOUNTS.map(({ id, label }) => ({ id, label })),
    settings,
    connection: connection ? { username: connection.username, renews: connection.host !== 'facebook', connectedAt: connection.connectedAt, refreshedAt: connection.refreshedAt, expiresAt: connection.expiresAt, refreshError: connection.refreshError || null } : null,
    ai: aiConfigured() || account().id === 'alkhat', // Al Khat also has ready-made words
    posts: posts.filter((p) => p.status !== 'skipped'),
    library,
    upcoming: upcomingSlots(settings, Date.now(), settings.ahead),
    // Posting times for "Add your own post": the next 12, with what holds each now.
    times: upcomingSlots(settings, Date.now(), 12).map((slot) => {
      const holder = posts.find((p) => holdsSlot(p) && p.slot === slot)
      return { slot, holder: holder ? (holder.imageSource === 'own' ? 'own' : holder.status) : null }
    }),
    starter: { total: STARTER.length, loaded: STARTER.filter((s) => posts.some((p) => p.starterId === s.id)).length },
    status: status || null,
  }
}

const editable = (post) => post && ['draft', 'approved', 'failed'].includes(post.status)

function applyEdits(post, body) {
  if (typeof body.caption === 'string') {
    const caption = body.caption.trim().slice(0, 2000)
    if (caption) {
      post.caption = caption
      post.needsCaption = false
    } else if (!post.needsCaption) return 'The caption cannot be empty.'
  }
  if (body.hashtags !== undefined) post.hashtags = cleanHashtags(body.hashtags)
  if ((post.caption + '\n\n' + post.hashtags.join(' ')).length > 2200) return 'Instagram allows 2,200 characters (caption and hashtags together).'
  return null
}

export default async (req) => {
  const id = new URL(req.url).searchParams.get('account') || ACCOUNTS[0].id
  if (!isAccount(id)) return fail(404, 'Unknown Instagram account')
  return withAccount(id, () => handle(req))
}

async function handle(req) {
  if (!(await signedIn(req))) return fail(401, 'Please sign in.')
  if (!sameOrigin(req)) return fail(403, 'Wrong origin')
  await rememberSite(req.url)

  if (req.method === 'GET') return json(await state())
  if (req.method !== 'POST') return fail(405, 'Method not allowed')

  const body = (await readJson(req)) || {}
  const settings = await getSettings()

  switch (body.action) {
    case 'save-settings': {
      const { settings: next, error } = cleanSettings(body.settings)
      if (error) return fail(400, error)
      await saveSettings(next)
      // Drafts keep their times; new posting times get drafts on the next run.
      await startWorker('settings')
      break
    }
    case 'connect': {
      const token = typeof body.token === 'string' ? body.token.trim() : ''
      if (!/^[A-Za-z0-9_\-.|]{20,1000}$/.test(token)) return fail(400, 'That does not look like an Instagram access token.')
      try {
        await connect(token)
      } catch (err) {
        return fail(400, `Instagram did not accept the token: ${err.message}`)
      }
      break
    }
    case 'disconnect':
      await disconnect()
      break
    case 'save':
    case 'approve':
    case 'unapprove':
    case 'redo':
    case 'post-now':
    case 'delete': {
      const post = typeof body.id === 'string' ? await getPost(body.id) : null
      if (!editable(post)) return fail(404, 'That post is not waiting any more. Reload the page.')
      if (body.action === 'redo' || body.action === 'delete') {
        await removePost(post)
        if (body.action === 'redo') await startWorker('redo')
        break
      }
      const error = applyEdits(post, body)
      if (error) return fail(400, error)
      if ((body.action === 'approve' || body.action === 'post-now') && post.needsCaption) return fail(400, 'The bot is still writing the caption. Write one yourself, or wait a minute and reload.')
      if (body.action === 'approve') {
        post.status = 'approved'
        post.approvedAt = new Date().toISOString()
        post.error = null
        // Approved after its time had passed (or a failed post approved again): next free time.
        if (!post.slot || Date.parse(post.slot) <= Date.now()) post.slot = firstFreeSlot(settings, (await allPosts()).filter((p) => p.id !== post.id))
        if (post.latestDay && post.slot && new Intl.DateTimeFormat('en-CA', { timeZone: settings.timezone }).format(new Date(post.slot)) > post.latestDay) {
          return fail(400, 'The next posting time is too late for this seasonal post. Use Post now, or delete it.')
        }
      }
      if (body.action === 'unapprove') post.status = 'draft'
      if (body.action === 'post-now') {
        if (!(await getConnection())) return fail(400, 'Connect Instagram first (below).')
        Object.assign(post, { status: 'approved', approvedAt: new Date().toISOString(), slot: new Date().toISOString(), postNow: true, error: null })
      }
      await savePost(post)
      if (body.action === 'post-now') await startWorker('post-now')
      break
    }
    case 'make-drafts':
      if (!aiConfigured() && account().id === 'love') return fail(400, 'No AI key is set in Netlify, so the bot cannot write posts yet.')
      if (account().id === 'alkhat' && !(await unusedCount())) return fail(400, 'Every photo and video has been used. Upload new ones under Photos and videos of your work, and the bot makes the next posts from them.')
      if (!(await startWorker('make-drafts'))) return fail(502, 'Could not start the bot. Please try again.')
      break
    case 'upload-photo': {
      const bytes = typeof body.data === 'string' && body.data.length < MAX_PHOTO_BYTES * 1.4 ? Buffer.from(body.data, 'base64') : null
      if (!bytes || !isJpeg(bytes) || bytes.length > MAX_PHOTO_BYTES) return fail(400, 'Please upload a JPEG photo under 8 MB.')
      if ((await unusedCount()) >= MAX_LIBRARY) return fail(400, `The library holds ${MAX_LIBRARY} unused photos. Delete some first.`)
      const imageKey = await saveImage(bytes)
      const id = imageKey.slice(0, 12)
      await social().setJSON(`library/${id}`, { id, imageKey, uploadedAt: new Date().toISOString(), usedBy: null })
      break
    }
    case 'upload-clip': {
      if (account().id !== 'alkhat') return fail(400, 'Videos of the work are only for Al Khat. Use Add your own post here.')
      if ((await unusedCount()) >= MAX_LIBRARY) return fail(400, `The library holds ${MAX_LIBRARY} unused photos and videos. Delete some first.`)
      const { videoKey, error } = await finishUpload(body.videoKey)
      if (error) return fail(400, error)
      const picture = typeof body.picture === 'string' && body.picture.length < MAX_PHOTO_BYTES * 1.4 ? Buffer.from(body.picture, 'base64') : null
      const id = videoKey.slice(0, 12)
      await social().setJSON(`library/${id}`, { id, videoKey, imageKey: picture && isJpeg(picture) ? await saveImage(picture) : null, uploadedAt: new Date().toISOString(), usedBy: null })
      break
    }
    case 'delete-photo': {
      const photo = typeof body.id === 'string' ? await social().get(`library/${body.id}`, { type: 'json' }) : null
      if (!photo) return fail(404, 'Photo not found.')
      const usedBy = photo.usedBy ? await getPost(photo.usedBy) : null
      if (usedBy && ['draft', 'approved', 'publishing'].includes(usedBy.status)) return fail(400, 'This is in a post that is waiting. Delete or redo that post first.')
      await social().delete(`library/${photo.id}`)
      // A posted photo stays, as the post's picture on this page.
      if (photo.imageKey && (!usedBy || photo.videoKey)) await images().delete(photo.imageKey)
      if (photo.videoKey) await deleteVideo(photo.videoKey) // the Reel made from it is a separate file
      break
    }
    case 'video-start': {
      const size = Number(body.size)
      if (!Number.isInteger(size) || size <= 0) return fail(400, 'Please choose a video.')
      if (size > MAX_VIDEO_BYTES) return fail(400, 'Videos can be up to 300 MB.')
      if (!['video/mp4', 'video/quicktime'].includes(body.type)) return fail(400, 'Please upload an MP4 or MOV video.')
      const key = newImageKey()
      await videos().setJSON(`meta/${key}`, { size, parts: Math.ceil(size / VIDEO_PART_BYTES), type: 'video/mp4', complete: false, createdAt: new Date().toISOString() })
      return json({ key, partBytes: VIDEO_PART_BYTES })
    }
    case 'add-post': {
      const picture = typeof body.picture === 'string' && body.picture.length < MAX_PHOTO_BYTES * 1.4 ? Buffer.from(body.picture, 'base64') : null
      if (!picture || !isJpeg(picture)) return fail(400, 'Please choose a picture or video.')
      const video = body.mediaType === 'video'
      let videoKey = null
      if (video) {
        const upload = await finishUpload(body.videoKey)
        if (upload.error) return fail(400, upload.error)
        videoKey = upload.videoKey
      }
      const posts = await allPosts()
      const slot = await claimSlot(settings, posts, typeof body.slot === 'string' ? body.slot : '')
      if (!slot) return fail(400, 'That posting time is taken by an approved post. Choose another.')
      const caption = typeof body.caption === 'string' ? body.caption.trim().slice(0, 2000) : ''
      const post = newPost({
        slot, mediaType: video ? 'video' : 'image', imageKey: await saveImage(picture), videoKey, ownsImage: true, imageSource: 'own',
        theme: video ? 'Your Reel' : 'Your post', caption, hashtags: cleanHashtags(body.hashtags), needsCaption: !caption,
      })
      await savePost(post)
      if (!caption) await startWorker('caption')
      break
    }
    case 'load-starter':
      await loadStarter(settings)
      break
    default:
      return fail(400, 'Unknown action')
  }
  return json(await state())
}

// Checks that every part of an uploaded video arrived. Returns { videoKey } or { error }.
async function finishUpload(key) {
  const videoKey = typeof key === 'string' && /^[0-9a-f]{32}$/.test(key) ? key : ''
  const meta = videoKey ? await videos().get(`meta/${videoKey}`, { type: 'json' }) : null
  if (!meta) return { error: 'The video upload was not found. Please try again.' }
  const { blobs } = await videos().list({ prefix: `${videoKey}/` })
  if (blobs.length !== meta.parts) return { error: 'The video did not finish uploading. Please try again.' }
  await videos().setJSON(`meta/${videoKey}`, { ...meta, complete: true })
  return { videoKey }
}

// Frees a posting time for one of the shop's own posts: a draft the bot wrote gives way (it is
// deleted); a time held by an approved post or another own post is not used. With no time asked
// for, the first time not held by an approved or own post. Returns the time, or null.
async function claimSlot(settings, posts, wanted) {
  const times = upcomingSlots(settings, Date.now(), 60)
  const blocked = (slot) => posts.some((p) => holdsSlot(p) && p.slot === slot && (p.status === 'approved' || p.imageSource === 'own'))
  const slot = wanted ? (times.includes(wanted) && !blocked(wanted) ? wanted : null) : times.find((t) => !blocked(t))
  if (!slot) return null
  for (const p of posts.filter((p) => holdsSlot(p) && p.slot === slot && p.status === 'draft' && p.imageSource !== 'own')) await removePost(p)
  return slot
}

// Adds the shop's planned posts as drafts for the next posting times (each only once).
async function loadStarter(settings) {
  const STARTER = starterFor(account())
  const zone = settings.timezone
  const localDay = (iso) => new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(new Date(iso))
  const loaded = new Set((await allPosts()).map((p) => p.starterId).filter(Boolean))
  const todo = STARTER.filter((s) => !loaded.has(s.id))
  // Posts with a last day (Christmas) first, at the last free time on or before that day.
  const ordered = [...todo.filter((s) => s.latest), ...todo.filter((s) => !s.latest)]
  const plan = new Map()
  for (const item of ordered) {
    const posts = await allPosts()
    const taken = new Set([...plan.values()])
    const times = upcomingSlots(settings, Date.now(), 60).filter((t) => !taken.has(t) && !posts.some((p) => holdsSlot(p) && p.slot === t && (p.status === 'approved' || p.imageSource === 'own')))
    const slot = item.latest ? times.filter((t) => localDay(t) <= item.latest).pop() : times[0]
    if (slot) plan.set(item.id, slot)
  }
  // Keep the planned order for the rest: earliest times to the first items.
  const rest = ordered.filter((s) => !s.latest && plan.has(s.id))
  const restTimes = rest.map((s) => plan.get(s.id)).sort()
  rest.forEach((s, i) => plan.set(s.id, restTimes[i]))
  for (const item of STARTER) {
    const slot = plan.get(item.id)
    if (!slot) continue
    await claimSlot(settings, await allPosts(), slot)
    await savePost(newPost({
      slot, starterId: item.id, latestDay: item.latest || null, mediaType: item.mediaType, mediaPath: item.mediaPath, coverPath: item.coverPath || item.mediaPath,
      imageSource: 'own', ownsImage: false, theme: item.theme, caption: item.caption, hashtags: cleanHashtags(item.hashtags), altText: item.altText,
    }))
  }
}

export const config = { path: '/api/bot' }
