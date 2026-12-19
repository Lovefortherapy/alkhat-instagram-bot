// The bot's page (public/index.html). Signed in with the app password (netlify/lib/auth.mjs).
//   GET  /api/bot             settings, Instagram connection, posts, photo library, next posting times
//   POST /api/bot             { action, ... }:
//     save-settings { settings }       connect { token }        disconnect
//     save { id, caption, hashtags }   approve { id, caption, hashtags }   unapprove { id }
//     redo { id }      remove a draft and write a different one for its time
//     post-now { id }  approve and publish at once
//     make-drafts      run the worker now (fills free posting times)
//     upload-photo { data }  a JPEG (base64), already resized by the page
//     delete-photo { id }
import { fail, json, readJson, sameOrigin } from '../lib/common.mjs'
import { signedIn } from '../lib/auth.mjs'
import { geminiConfigured } from '../lib/writer.mjs'
import { connect, disconnect, getConnection } from '../lib/instagram.mjs'
import {
  allPosts, cleanHashtags, cleanSettings, firstFreeSlot, getPost, getSettings, images, isJpeg, libraryPhotos,
  saveImage, savePost, saveSettings, social, startWorker,
} from '../lib/store.mjs'
import { nextSlots } from '../lib/time.mjs'

const MAX_PHOTO_BYTES = 8 * 1024 * 1024
const MAX_LIBRARY = 200

async function state() {
  const [settings, connection, posts, library, status] = await Promise.all([
    getSettings(), getConnection(), allPosts(), libraryPhotos(), social().get('status', { type: 'json' }),
  ])
  return {
    settings,
    connection: connection ? { username: connection.username, connectedAt: connection.connectedAt, refreshedAt: connection.refreshedAt, expiresAt: connection.expiresAt, refreshError: connection.refreshError || null } : null,
    gemini: geminiConfigured(),
    posts: posts.filter((p) => p.status !== 'skipped'),
    library,
    upcoming: nextSlots(settings.slots, settings.timezone, Date.now(), settings.ahead),
    status: status || null,
  }
}

const editable = (post) => post && ['draft', 'approved', 'failed'].includes(post.status)

function applyEdits(post, body) {
  if (typeof body.caption === 'string') {
    const caption = body.caption.trim().slice(0, 2000)
    if (!caption) return 'The caption cannot be empty.'
    post.caption = caption
  }
  if (body.hashtags !== undefined) post.hashtags = cleanHashtags(body.hashtags)
  if ((post.caption + '\n\n' + post.hashtags.join(' ')).length > 2200) return 'Instagram allows 2,200 characters (caption and hashtags together).'
  return null
}

async function freePhoto(post) {
  if (!post.photoId) return
  const photo = await social().get(`library/${post.photoId}`, { type: 'json' })
  if (photo?.usedBy === post.id) await social().setJSON(`library/${photo.id}`, { ...photo, usedBy: null })
}

async function removePost(post) {
  await social().delete(`posts/${post.id}`)
  if (post.imageSource === 'ai' && post.imageKey) await images().delete(post.imageKey)
  await freePhoto(post)
}

export default async (req) => {
  if (!(await signedIn(req))) return fail(401, 'Please sign in.')
  if (!sameOrigin(req)) return fail(403, 'Wrong origin')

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
      if (body.action === 'approve') {
        post.status = 'approved'
        post.approvedAt = new Date().toISOString()
        post.error = null
        // Approved after its time had passed (or a failed post approved again): next free time.
        if (!post.slot || Date.parse(post.slot) <= Date.now()) post.slot = firstFreeSlot(settings, (await allPosts()).filter((p) => p.id !== post.id))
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
      if (!geminiConfigured()) return fail(400, 'GEMINI_API_KEY is not set in Netlify, so the bot cannot write posts yet.')
      if (!(await startWorker('make-drafts'))) return fail(502, 'Could not start the bot. Please try again.')
      break
    case 'upload-photo': {
      const bytes = typeof body.data === 'string' && body.data.length < MAX_PHOTO_BYTES * 1.4 ? Buffer.from(body.data, 'base64') : null
      if (!bytes || !isJpeg(bytes) || bytes.length > MAX_PHOTO_BYTES) return fail(400, 'Please upload a JPEG photo under 8 MB.')
      if ((await libraryPhotos()).length >= MAX_LIBRARY) return fail(400, `The library holds ${MAX_LIBRARY} photos. Delete some first.`)
      const imageKey = await saveImage(bytes)
      const id = imageKey.slice(0, 12)
      await social().setJSON(`library/${id}`, { id, imageKey, uploadedAt: new Date().toISOString(), usedBy: null })
      break
    }
    case 'delete-photo': {
      const photo = typeof body.id === 'string' ? await social().get(`library/${body.id}`, { type: 'json' }) : null
      if (!photo) return fail(404, 'Photo not found.')
      const usedBy = photo.usedBy ? await getPost(photo.usedBy) : null
      if (usedBy && ['draft', 'approved', 'publishing'].includes(usedBy.status)) return fail(400, 'This photo is in a post that is waiting. Delete or redo that post first.')
      await social().delete(`library/${photo.id}`)
      // A posted photo stays, as the post's picture on this page.
      if (!usedBy) await images().delete(photo.imageKey)
      break
    }
    default:
      return fail(400, 'Unknown action')
  }
  return json(await state())
}

export const config = { path: '/api/bot' }
