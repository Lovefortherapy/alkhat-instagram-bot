// One run of the Instagram bot (netlify/functions/worker-background.mjs):
//   1. keeps the Instagram token fresh
//   2. keeps clear of the days the person scheduled on Instagram (settings.startAfter), and moves drafts whose posting time passed without approval to the next free time
//   3. publishes approved posts whose time has come (only approved ones, never drafts)
//   4. writes captions for the shop's own posts added without one
//   5. drafts new posts so the next `ahead` posting times each have one, and emails the
//      notification address that posts are waiting for approval
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { getConnection, publishMedia, refreshIfDue } from './instagram.mjs'
import { makePoster, POSTER_DESIGNS } from './poster.mjs'
import { makeLovePoster, PALETTES } from './love-poster.mjs'
import { account } from './account.mjs'
import {
  allPosts, cleanHashtags, firstFreeSlot, freeSlots, fullCaption, getSettings, holdsSlot, images, libraryPhotos,
  makeWay, mediaUrl, newPost, openSlots, saveImage, savePost, saveVideo, siteUrl, social, videoToFile,
} from './store.mjs'
import { localDay, slotLabel } from './time.mjs'
import { jpegSize, MAX_REEL_PHOTOS, makeReel, makeVideoReel, MIN_REEL_PHOTOS, videoStills } from './reel.mjs'
import { aiConfigured, nextTheme, writePost } from './writer.mjs'
import { readyPost } from './ready.mjs'
import { sendEmail } from './email.mjs'

const LATE_LIMIT_MS = 3 * 60 * 60 * 1000 // an approved post may go out up to 3 hours after its time
const LOCK_MS = 14 * 60 * 1000
const MAX_NEW_PER_RUN = 4
const ASKED_FOR = 2 // "Write drafts now" makes this many, also when enough posts are waiting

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

// asked: a person pressed "Write drafts now" (or uploaded new work) for this account.
export async function runSocial({ now = Date.now(), asked = false } = {}) {
  if (!(await takeLock())) return { skipped: 'another run is working' }
  const report = { published: 0, drafted: 0, moved: 0, errors: [] }
  try {
    const settings = await getSettings()
    let connection = await refreshIfDue(await getConnection())
    await makeWay(settings, now)
    let posts = await allPosts()

    // 2. Missed times: drafts not approved in time, and approved posts that could not go out in time.
    for (const post of posts) {
      const late = post.slot && Date.parse(post.slot) < now && !post.postNow
      const tooLate = post.status === 'approved' && post.slot && now - Date.parse(post.slot) > LATE_LIMIT_MS && !post.postNow
      if ((post.status === 'draft' && late) || tooLate) {
        post.slot = firstFreeSlot(settings, posts.filter((p) => p !== post), now)
        // A seasonal post (the Christmas Reel) is not moved past its last day: it is left out.
        if (post.latestDay && post.slot && localDay(post.slot, settings.timezone) > post.latestDay) Object.assign(post, { status: 'skipped', slot: null })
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
        const result = await publishMedia(connection, {
          mediaType: post.mediaType || 'image',
          mediaUrl: await mediaUrl(post),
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

    // 4. Captions for the shop's own posts that were added without one.
    posts = await allPosts()
    for (const post of posts.filter((p) => p.needsCaption && holdsSlot(p))) {
      if (!aiConfigured()) break
      try {
        await captionOwnPost(settings, post, posts)
      } catch (err) {
        console.error('Writing a caption failed', err)
        report.errors.push(`Caption: ${err.message}`)
      }
    }

    // 5. Draft new posts for free posting times.
    posts = await allPosts()
    let wanted = freeSlots(settings, posts, now).length
    // New photos and videos become posts soon, also when the next times are taken by planned posts:
    // they get the first open times after those (up to `ahead` of them waiting at once).
    if (account().id === 'alkhat') wanted = Math.max(wanted, settings.ahead - posts.filter((p) => holdsSlot(p) && p.imageSource === 'photo').length)
    if (asked) wanted = Math.max(wanted, ASKED_FOR)
    const free = openSlots(settings, posts, Math.min(wanted, MAX_NEW_PER_RUN), now)
    const fresh = []
    let readyMade = ''
    if (!free.length || !(await canDraft())) {
      // Nothing to do: every posting time has a post, or the bot is waiting for photos.
    } else if (!aiConfigured() && account().id === 'love') report.errors.push('No AI key is set in Netlify, so no drafts can be written.')
    else {
      for (const slot of free) {
        try {
          const post = await draftPost(settings, slot)
          if (!post) break // no photos left
          fresh.push(post)
          if (post.readyMade) readyMade = post.readyMade
        } catch (err) {
          console.error('Drafting an Instagram post failed', err)
          report.errors.push(`Drafting: ${err.message}`)
          break
        }
      }
    }
    report.drafted = fresh.length
    if (readyMade) report.errors.push(`Ready-made captions were used. ${readyMade}`)
    if (fresh.length) await notify(settings, fresh)
    return report
  } finally {
    await social().setJSON('status', { lastRun: new Date().toISOString(), ...report }).catch(() => {})
    await releaseLock().catch(() => {})
  }
}

// Unused uploaded photos and videos, oldest first.
const unusedPhotos = async () => (await libraryPhotos()).filter((p) => !p.usedBy).sort((a, b) => a.uploadedAt.localeCompare(b.uploadedAt))

// Al Khat's posts are only ever made from real photos; Love for Therapy's posters can also be drawn without one.
export const canDraft = async () => account().id === 'love' || (await unusedPhotos()).length > 0

// The words for a post. Al Khat's get ready-made ones when no AI answers (readyMade says why).
async function wordsFor(settings, fields, turn) {
  try {
    return await writePost({ business: settings.business, ...fields })
  } catch (err) {
    if (account().id === 'love') throw err
    return { ...readyPost(settings.business, turn), readyMade: err.message }
  }
}

// The poster design for the next post, in turn. A wide photo needs a wide design; "grid" needs four photos.
function nextDesign(recent, photos) {
  const last = POSTER_DESIGNS.indexOf(recent.find((p) => p.design)?.design)
  const { width, height } = jpegSize(photos[0])
  const fits = (d) => (d === 'grid' ? photos.length >= 4 : width <= height * 1.1 || d === 'navy' || d === 'white')
  return POSTER_DESIGNS.map((_, i) => POSTER_DESIGNS[(last + 1 + i) % POSTER_DESIGNS.length]).find(fits)
}

// How many Reels the bot has made: the design and the music take turns by it.
const reelTurn = (posts) => posts.filter((p) => p.videoKey && p.imageSource === 'photo').length

// Writes one draft for `slot`. Al Khat: a Reel from an uploaded video, or from
// photos a poster (one photo) or a Reel (several), in turn. Returns null when there is nothing to use.
export async function draftPost(settings, slot) {
  const love = account().id === 'love'
  const posts = await allPosts()
  const recent = posts.filter((p) => p.status !== 'skipped').sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const theme = nextTheme(recent)
  const unused = await unusedPhotos()
  if (!love && !unused.length) return null
  if (unused[0]?.videoKey) return draftFromVideo(settings, slot, unused[0], theme, recent)
  const photos = unused.filter((p) => !p.videoKey)
  const wantReel = !love && photos.length >= MIN_REEL_PHOTOS && recent.find((p) => p.imageSource === 'photo')?.mediaType !== 'video'
  let used = photos.slice(0, wantReel ? MAX_REEL_PHOTOS : love ? 1 : 4)
  let bytes = await Promise.all(used.map(async (p) => Buffer.from(await images().get(p.imageKey, { type: 'arrayBuffer' }))))
  let design = null
  if (!love && !wantReel) {
    design = settings.posterFrame ? nextDesign(recent, bytes) : null
    used = used.slice(0, design === 'grid' ? 4 : 1)
    bytes = bytes.slice(0, used.length)
  }
  const written = await wordsFor(settings, { theme, recentCaptions: recent.map((p) => p.caption), photos: bytes, kind: wantReel ? 'reel' : bytes.length > 1 ? 'grid' : bytes.length ? 'photo' : 'drawn' }, posts.length)
  const words = { headline: written.headline || theme.split(':')[0], headlineAr: written.headlineAr, subtitleEn: written.subtitleEn, subtitleAr: written.subtitleAr, business: settings.business }
  let picture = null
  let videoKey = null
  if (wantReel) {
    try {
      const reel = await makeReel({ photos: bytes, turn: reelTurn(posts), ...words })
      videoKey = await saveVideo(reel.video)
      picture = reel.cover
    } catch (err) {
      // Better a poster than no post.
      console.error('Making the Reel failed', err)
      used = used.slice(0, 1)
      design = nextDesign(recent, bytes.slice(0, 1))
    }
  }
  if (love && (settings.posterFrame || !used.length)) {
    picture = makeLovePoster({ photo: bytes[0], headline: words.headline, subtitle: written.subtitleEn, points: used.length ? [] : written.points, palette: posts.length % PALETTES.length, business: settings.business })
  } else if (!picture && settings.posterFrame) {
    try {
      picture = makePoster({ photos: bytes, design, ...words })
    } catch (err) {
      // Better a post without the frame than no post.
      console.error('Making the poster frame failed', err)
    }
  }
  const post = newPost({
    slot,
    theme,
    caption: written.caption,
    hashtags: cleanHashtags(written.hashtags),
    altText: written.altText,
    mediaType: videoKey ? 'video' : 'image',
    videoKey,
    imageKey: picture ? await saveImage(picture) : used[0].imageKey,
    imageSource: used.length ? 'photo' : 'drawn',
    ownsImage: !!picture, // the picture was made for this post (deleted with it)
    framed: !!picture,
    photoIds: used.map((p) => p.id),
    design,
    readyMade: written.readyMade || null,
  })
  return saveDraft(settings, post, used)
}

async function saveDraft(settings, post, used) {
  // Double-check the time is still free (a person may have used "Post now" meanwhile).
  const taken = (await allPosts()).some((p) => holdsSlot(p) && p.slot === post.slot)
  if (taken) post.slot = firstFreeSlot(settings, await allPosts())
  await savePost(post)
  for (const item of used) await social().setJSON(`library/${item.id}`, { ...item, usedBy: post.id })
  return post
}

// A Reel from a video of the work: in the shop's frame, with the music and the phone number.
async function draftFromVideo(settings, slot, item, theme, recent) {
  const dir = await mkdtemp(join(tmpdir(), 'work-'))
  try {
    const source = join(dir, 'source')
    let stills
    try {
      await videoToFile(item.videoKey, source)
      stills = await videoStills(source)
    } catch (err) {
      // Set aside, so one broken file does not hold up everything uploaded after it.
      console.error('Reading an uploaded video failed', err)
      await social().setJSON(`library/${item.id}`, { ...item, usedBy: 'unreadable' })
      throw new Error('One of your videos could not be read. Please upload it again as an MP4 or MOV file.')
    }
    const written = await wordsFor(settings, { theme, recentCaptions: recent.map((p) => p.caption), photos: stills, kind: 'video' }, recent.length)
    const words = { headline: written.headline || theme.split(':')[0], headlineAr: written.headlineAr, subtitleEn: written.subtitleEn, subtitleAr: written.subtitleAr, business: settings.business }
    let videoKey = null
    let picture
    try {
      const reel = await makeVideoReel({ source, still: stills[1] || stills[0], turn: reelTurn(recent), ...words })
      videoKey = await saveVideo(reel.video)
      picture = reel.cover
    } catch (err) {
      // Better a poster than no post.
      console.error('Making a Reel from a video failed', err)
      picture = makePoster({ photo: stills[1] || stills[0], ...words })
    }
    return await saveDraft(settings, newPost({
      slot, theme, caption: written.caption, hashtags: cleanHashtags(written.hashtags), altText: written.altText,
      mediaType: videoKey ? 'video' : 'image', videoKey, imageKey: await saveImage(picture),
      imageSource: 'photo', fromVideo: true, ownsImage: true, framed: true, photoIds: [item.id], readyMade: written.readyMade || null,
    }), [item])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

// A post the shop made itself (a finished poster or a Reel) that was added without a caption:
// the AI writes one from the picture (for a video, a frame of it).
async function captionOwnPost(settings, post, posts) {
  const cover = Buffer.from(await images().get(post.imageKey, { type: 'arrayBuffer' }))
  const recent = posts.filter((p) => p.id !== post.id && p.caption).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const written = await writePost({ business: settings.business, theme: post.mediaType === 'video' ? 'A Reel (short video) the shop made' : 'A finished post the shop made', recentCaptions: recent.map((p) => p.caption), photos: [cover], kind: 'own' })
  const fresh = await social().get(`posts/${post.id}`, { type: 'json' })
  if (!fresh || !fresh.needsCaption) return // edited meanwhile
  await savePost({ ...fresh, caption: written.caption, hashtags: fresh.hashtags.length ? fresh.hashtags : cleanHashtags(written.hashtags), altText: fresh.altText || written.altText, needsCaption: false })
}

async function notify(settings, fresh) {
  if (!settings.notifyEmail) return
  const link = `${await siteUrl()}/?account=${account().id}`
  const n = fresh.length
  const times = fresh.map((p) => `- ${slotLabel(p.slot, settings.timezone)}`).join('\n')
  const text = `${n} new Instagram ${n === 1 ? 'post is' : 'posts are'} ready for ${settings.business.name}.\n\nPlanned for:\n${times}\n\nNothing is posted until you approve it. Review them here: ${link}`
  const html = `<p>${n} new Instagram ${n === 1 ? 'post is' : 'posts are'} ready for <b>${escape(settings.business.name)}</b>.</p><p>Planned for:<br>${fresh.map((p) => escape(slotLabel(p.slot, settings.timezone))).join('<br>')}</p><p>Nothing is posted until you approve it.</p><p><a href="${link}">Review and approve</a></p>`
  await sendEmail({ to: settings.notifyEmail, subject: `${settings.business.name}: ${n} Instagram ${n === 1 ? 'post' : 'posts'} waiting for your OK`, text, html, key: `social-${fresh.map((p) => p.id).join('-')}`.slice(0, 200) })
}

const escape = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
