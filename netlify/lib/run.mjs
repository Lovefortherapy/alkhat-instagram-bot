// One run of the Instagram bot (netlify/functions/worker-background.mjs):
//   1. keeps the Instagram token fresh
//   2. moves drafts whose posting time passed without approval to the next free time
//   3. publishes approved posts whose time has come (only approved ones, never drafts)
//   4. drafts new posts so the next `ahead` posting times each have one, and emails the
//      notification address that posts are waiting for approval
import { getConnection, publishImage, refreshIfDue } from './instagram.mjs'
import {
  allPosts, cleanHashtags, firstFreeSlot, freeSlots, fullCaption, getSettings, holdsSlot, images, libraryPhotos,
  newPost, saveImage, savePost, siteUrl, social,
} from './store.mjs'
import { slotLabel } from './time.mjs'
import { geminiConfigured, makeImage, nextTheme, writePost } from './writer.mjs'
import { sendEmail } from './email.mjs'

const LATE_LIMIT_MS = 3 * 60 * 60 * 1000 // an approved post may go out up to 3 hours after its time
const LOCK_MS = 14 * 60 * 1000
const MAX_NEW_PER_RUN = 4

async function takeLock() {
  const s = social()
  const now = Date.now()
  const { modified } = await s.setJSON('worker-lock', { at: now }, { onlyIfNew: true })
  if (modified) return true
  const current = await s.getWithMetadata('worker-lock', { type: 'json' })
  if (current && now - (current.data?.at || 0) < LOCK_MS) return false
  const res = current ? await s.setJSON('worker-lock', { at: now }, { onlyIfMatch: current.etag }) : await s.setJSON('worker-lock', { at: now }, { onlyIfNew: true })
  return res.modified
}
const releaseLock = () => social().delete('worker-lock')

export async function runSocial({ now = Date.now() } = {}) {
  if (!(await takeLock())) return { skipped: 'another run is working' }
  const report = { published: 0, drafted: 0, moved: 0, errors: [] }
  try {
    const settings = await getSettings()
    let connection = await refreshIfDue(await getConnection())
    let posts = await allPosts()

    // 2. Missed times: drafts not approved in time, and approved posts that could not go out in time.
    for (const post of posts) {
      const late = post.slot && Date.parse(post.slot) < now && !post.postNow
      const tooLate = post.status === 'approved' && post.slot && now - Date.parse(post.slot) > LATE_LIMIT_MS && !post.postNow
      if ((post.status === 'draft' && late) || tooLate) {
        post.slot = firstFreeSlot(settings, posts.filter((p) => p !== post), now)
        await savePost(post)
        report.moved++
      }
    }

    // 3. Publish.
    for (const post of posts) {
      if (post.status !== 'approved' || !post.slot || Date.parse(post.slot) > now) continue
      if (!connection) {
        post.error = 'Instagram is not connected yet, so this post is waiting.'
        await savePost(post)
        continue
      }
      await savePost({ ...post, status: 'publishing', error: null })
      try {
        const result = await publishImage(connection, {
          imageUrl: `${siteUrl()}/api/image/${post.imageKey}`,
          caption: fullCaption(post),
          altText: post.altText,
        })
        Object.assign(post, { status: 'published', publishedAt: new Date().toISOString(), igMediaId: result.mediaId, permalink: result.permalink, error: null, postNow: false })
        report.published++
      } catch (err) {
        console.error('Publishing to Instagram failed', err)
        Object.assign(post, { status: 'failed', error: err.message, postNow: false })
        report.errors.push(`Publishing: ${err.message}`)
      }
      await savePost(post)
    }

    // 4. Draft new posts for free posting times.
    posts = await allPosts()
    const free = freeSlots(settings, posts, now).slice(0, MAX_NEW_PER_RUN)
    const fresh = []
    if (free.length && !geminiConfigured()) report.errors.push('GEMINI_API_KEY is not set, so no drafts can be written.')
    else {
      for (const slot of free) {
        try {
          fresh.push(await draftPost(settings, slot))
        } catch (err) {
          console.error('Drafting an Instagram post failed', err)
          report.errors.push(`Drafting: ${err.message}`)
          break
        }
      }
    }
    report.drafted = fresh.length
    if (fresh.length) await notify(settings, fresh)
    return report
  } finally {
    await social().setJSON('status', { lastRun: new Date().toISOString(), ...report }).catch(() => {})
    await releaseLock().catch(() => {})
  }
}

// Writes one draft for `slot`, with an unused uploaded photo when there is one.
export async function draftPost(settings, slot) {
  const posts = await allPosts()
  const recent = posts.filter((p) => p.status !== 'skipped').sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const theme = nextTheme(recent)
  const photo = (await libraryPhotos()).filter((p) => !p.usedBy).sort((a, b) => a.uploadedAt.localeCompare(b.uploadedAt))[0]
  const photoBytes = photo ? Buffer.from(await images().get(photo.imageKey, { type: 'arrayBuffer' })) : null
  const written = await writePost({ business: settings.business, theme, recentCaptions: recent.map((p) => p.caption), photo: photoBytes })
  let imageKey = photo?.imageKey
  if (!photo) {
    const bytes = await makeImage(written.imagePrompt || theme)
    imageKey = await saveImage(bytes)
  }
  const post = newPost({
    slot,
    theme,
    caption: written.caption,
    hashtags: cleanHashtags(written.hashtags),
    altText: written.altText,
    imageKey,
    imageSource: photo ? 'photo' : 'ai',
    photoId: photo?.id || null,
  })
  // Double-check the time is still free (a person may have used "Post now" meanwhile).
  const taken = (await allPosts()).some((p) => holdsSlot(p) && p.slot === slot)
  if (taken) post.slot = firstFreeSlot(settings, await allPosts())
  await savePost(post)
  if (photo) await social().setJSON(`library/${photo.id}`, { ...photo, usedBy: post.id })
  return post
}

async function notify(settings, fresh) {
  if (!settings.notifyEmail) return
  const link = `${siteUrl()}/`
  const n = fresh.length
  const times = fresh.map((p) => `- ${slotLabel(p.slot, settings.timezone)}`).join('\n')
  const text = `${n} new Instagram ${n === 1 ? 'post is' : 'posts are'} ready for ${settings.business.name}.\n\nPlanned for:\n${times}\n\nNothing is posted until you approve it. Review them here: ${link}`
  const html = `<p>${n} new Instagram ${n === 1 ? 'post is' : 'posts are'} ready for <b>${escape(settings.business.name)}</b>.</p><p>Planned for:<br>${fresh.map((p) => escape(slotLabel(p.slot, settings.timezone))).join('<br>')}</p><p>Nothing is posted until you approve it.</p><p><a href="${link}">Review and approve</a></p>`
  await sendEmail({ to: settings.notifyEmail, subject: `${n} Instagram ${n === 1 ? 'post' : 'posts'} waiting for your OK`, text, html, key: `social-${fresh.map((p) => p.id).join('-')}`.slice(0, 200) })
}

const escape = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
