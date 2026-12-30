// The bot's page (public/index.html): review and approve the posts the bot drafts, upload photos
// of the work, connect Instagram, and set the business details and posting times.
// Server: netlify/functions/api.mjs. `npm run build:preview` and open the file locally for a preview with sample posts.
import { demoApi } from './demo.js'
import { DAY_NAMES, slotLabel } from '../netlify/lib/time.mjs'
import { ACCOUNTS } from '../netlify/lib/defaults.mjs'

const $ = (id) => document.getElementById(id)
const local = location.protocol === 'file:' || ['localhost', '127.0.0.1'].includes(location.hostname)
const DEMO = !!demoApi && (local || new URLSearchParams(location.search).has('demo'))

async function api(path, { method = 'GET', body } = {}) {
  if (DEMO) return demoApi(path, { method, body })
  const res = await fetch(path, {
    method,
    credentials: 'same-origin',
    headers: body ? { 'content-type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`)
    err.status = res.status
    throw err
  }
  return data
}

const el = (tag, props = {}, ...kids) => {
  const node = Object.assign(document.createElement(tag), props)
  node.append(...kids.flat().filter((k) => k !== null && k !== undefined && k !== false))
  return node
}
const imageUrl = (key) => (DEMO ? demoApi.imageUrl(key) : `/api/image/${key}`)

let data = null
let polling = null

/* ---------- which Instagram account ---------- */

const remembered = () => { try { return localStorage.getItem('account') } catch { return null } }
const known = (id) => ACCOUNTS.find((a) => a.id === id)
let current = known(new URLSearchParams(location.search).get('account')) || known(remembered()) || ACCOUNTS[0]
const botPath = () => `/api/bot?account=${current.id}`

const request = (body, path = botPath()) => api(path, { method: 'POST', body })

// Shows `next`, unless the person has switched to the other account while it was loading.
function show(next) {
  if (next.account !== current.id) return
  data = next
  render()
}

async function load() {
  show(await api(botPath()))
}

function renderTabs() {
  const box = $('accountTabs')
  box.innerHTML = ''
  ACCOUNTS.forEach((a) => {
    const tab = el('button', { className: 'tab' + (a === current ? ' on' : ''), type: 'button', textContent: a.label, ariaPressed: String(a === current) })
    tab.onclick = () => switchTo(a, tab)
    box.append(tab)
  })
}

async function switchTo(next, tab) {
  if (next === current || switchTo.busy) return
  switchTo.busy = true
  tab.disabled = true
  try {
    const fresh = await api(`/api/bot?account=${next.id}`)
    clearInterval(polling)
    current = next
    try { localStorage.setItem('account', next.id) } catch {}
    $('ownForm').reset()
    $('ownStatus').textContent = $('uploadStatus').textContent = ''
    show(fresh)
  } catch (err) {
    if (err?.status === 401) return showLogin('Please sign in again.')
    flash(err?.message || 'Something went wrong.', true)
  } finally {
    switchTo.busy = false
    if (tab.isConnected) tab.disabled = false
  }
}

// After starting the bot, look again every 10 seconds for up to 4 minutes.
function watch(until) {
  clearInterval(polling)
  const started = Date.now()
  $('working').classList.remove('hidden')
  polling = setInterval(async () => {
    try { await load() } catch {}
    if (until(data) || Date.now() - started > 4 * 60 * 1000) {
      clearInterval(polling)
      $('working').classList.add('hidden')
    }
  }, 10000)
}

async function act(button, body, { status, after, path } = {}) {
  const old = button?.textContent
  if (button) { button.disabled = true; button.textContent = 'Working…' }
  try {
    show(await request(body, path))
    if (status) flash(status)
    after?.()
  } catch (err) {
    if (err?.status === 401) return showLogin('Please sign in again.')
    flash(err?.message || 'Something went wrong.', true)
  } finally {
    if (button?.isConnected) { button.disabled = false; button.textContent = old }
  }
}

function flash(message, error = false) {
  const box = $('flash')
  box.textContent = message
  box.className = 'flash' + (error ? ' error' : '')
  clearTimeout(flash.t)
  flash.t = setTimeout(() => box.classList.add('hidden'), 6000)
}

const zone = () => data.settings.timezone
const when = (iso) => (iso ? slotLabel(iso, zone()) : 'No time yet')

/* ---------- top: connection and schedule ---------- */

function renderTop() {
  $('brandName').textContent = data.settings.business.name
  const c = data.connection
  const box = $('topBody')
  box.innerHTML = ''
  const conn = c
    ? el('div', { className: 'ok-line' }, '✅ Connected to Instagram as ', el('b', { textContent: '@' + (c.username || 'your account') }),
      c.refreshError ? el('span', { className: 'warn', textContent: ` (token refresh failed: ${c.refreshError}. Connect again with a new token.)` }) : null)
    : el('div', { className: 'warn-line', textContent: '⚠️ Instagram is not connected yet. Drafts are still written; approved posts wait until it is connected (see Settings below).' })
  const gem = data.ai ? null : el('div', { className: 'warn-line', textContent: '⚠️ No AI key is set in Netlify, so the bot cannot write posts.' })
  const photos = current.id === 'alkhat' && !data.library.some((p) => !p.usedBy)
    ? el('div', { className: 'warn-line', textContent: '📷 No unused photos or videos. Upload some of your work below and the bot makes the next posters and Reels from them.' }) : null
  const times = el('div', { className: 'times' }, el('span', { className: 'meta', textContent: 'Next posting times: ' }), data.upcoming.map((u) => el('span', { className: 'chip', textContent: when(u) })))
  const run = data.status?.lastRun
    ? el('p', { className: 'meta', textContent: `Bot last ran ${new Date(data.status.lastRun).toLocaleString()}.` + (data.status.errors?.length ? ' Problem: ' + data.status.errors.join(' ') : '') })
    : null
  // It runs every 15 minutes, so a long silence means it cannot start.
  const quiet = run && Date.now() - Date.parse(data.status.lastRun) > 60 * 60 * 1000
    ? el('div', { className: 'warn-line', textContent: '⚠️ The bot has not run for over an hour. Press Write drafts now to start it.' }) : null
  const waiting = data.posts.filter((p) => p.status === 'draft').length
  const full = waiting >= data.settings.ahead
    ? el('p', { className: 'meta', textContent: `${waiting} drafts are waiting for you, so the bot is not adding more by itself. Approve or delete some, or press Write drafts now for 2 more.` }) : null
  const make = el('button', { className: 'btn small', type: 'button', textContent: 'Write drafts now' })
  make.onclick = () => act(make, { action: 'make-drafts' }, {
    status: 'The bot is writing new drafts. They appear here in a few minutes.',
    after: () => { const before = data.posts.length; watch((d) => d.posts.length > before) },
  })
  box.append(...[conn, gem, photos, quiet, times, full, run].filter(Boolean), el('div', { className: 'row-left' }, make, el('span', { id: 'working', className: 'meta hidden', textContent: '⏳ The bot is working…' })))
}

/* ---------- posts ---------- */

function postCard(post) {
  const isDraft = post.status === 'draft'
  const isApproved = post.status === 'approved' || post.status === 'publishing'
  const isFailed = post.status === 'failed'
  const own = post.imageSource === 'own'
  const caption = el('textarea', { className: 'field caption', dir: 'auto', value: post.caption, ariaLabel: 'Caption', rows: 9 })
  const tags = el('textarea', { className: 'field tags', value: post.hashtags.join(' '), ariaLabel: 'Hashtags', rows: 2 })
  const count = el('span', { className: 'meta' })
  const countUp = () => {
    const n = (caption.value.trim() + '\n\n' + tags.value.trim()).length
    count.textContent = `${n} / 2,200 characters`
    count.classList.toggle('warn', n > 2200)
  }
  caption.oninput = tags.oninput = countUp
  countUp()
  const edits = () => ({ id: post.id, caption: caption.value, hashtags: tags.value })
  const button = (label, cls, onclick) => { const b = el('button', { className: 'btn small ' + cls, type: 'button', textContent: label }); b.onclick = () => onclick(b); return b }

  const buttons = []
  if (isDraft || isFailed) {
    buttons.push(button(isFailed ? '✓ Approve again' : '✓ Approve', '', (b) => act(b, { action: 'approve', ...edits() }, { status: 'Approved. It will be posted at its time.' })))
    buttons.push(button('Save changes', 'secondary', (b) => act(b, { action: 'save', ...edits() }, { status: 'Saved.' })))
    if (!own) {
      buttons.push(button('↻ Write a different one', 'secondary', (b) => {
        if (!confirmInline(b, 'Sure? This draft is deleted and a new one is written.')) return
        act(b, { action: 'redo', id: post.id }, { status: 'Writing a different post for this time…', after: () => watch((d) => d.posts.some((p) => p.slot === post.slot && p.id !== post.id)) })
      }))
    }
  }
  if (isApproved && post.status !== 'publishing') {
    buttons.push(button('Undo approval', 'secondary', (b) => act(b, { action: 'unapprove', id: post.id }, { status: 'Back to drafts. It will not be posted.' })))
    buttons.push(button('Save changes', 'secondary', (b) => act(b, { action: 'save', ...edits() }, { status: 'Saved.' })))
  }
  if (isDraft || isApproved || isFailed) {
    if (post.status !== 'publishing') {
      buttons.push(button('Post now', 'secondary', (b) => {
        if (!confirmInline(b, 'Post this on Instagram right now?')) return
        act(b, { action: 'post-now', ...edits() }, { status: 'Posting to Instagram…', after: () => watch((d) => d.posts.find((p) => p.id === post.id)?.status !== 'approved') })
      }))
    }
  }
  if (isFailed || (own && isDraft)) buttons.push(button('Delete', 'secondary', (b) => { if (confirmInline(b, 'Delete this post?')) act(b, { action: 'delete', id: post.id }) }))

  const badge = {
    draft: ['Waiting for your OK', 'b-draft'], approved: ['Approved', 'b-ok'], publishing: ['Posting…', 'b-ok'],
    published: ['Posted', 'b-done'], failed: ['Could not post', 'b-fail'],
  }[post.status]
  const head = el('div', { className: 'post-head' },
    el('span', { className: 'badge ' + badge[1], textContent: badge[0] }),
    el('b', { textContent: post.status === 'published' ? 'Posted ' + when(post.publishedAt) : when(post.slot) }),
    el('span', { className: 'meta', textContent: sourceLabel(post) }))
  const body = post.status === 'published'
    ? el('div', {}, el('p', { className: 'caption-read', textContent: post.caption }), el('p', { className: 'meta', textContent: post.hashtags.join(' ') }),
      post.permalink ? el('a', { href: post.permalink, target: '_blank', rel: 'noopener', textContent: 'Open on Instagram →' }) : null)
    : el('div', {},
      el('label', { className: 'lbl', textContent: 'Caption' }),
      post.needsCaption ? el('p', { className: 'meta', textContent: '✍️ The bot is writing a caption for this. Reload in a minute, or write your own.' }) : null, caption,
      el('label', { className: 'lbl', textContent: 'Hashtags' }), tags, count,
      post.error ? el('p', { className: 'warn', textContent: post.error }) : null,
      el('div', { className: 'row-left' }, buttons))
  return el('article', { className: 'post' },
    media(post),
    el('div', { className: 'post-main' }, head, el('p', { className: 'meta theme', textContent: post.readyMade ? 'Ready-made words, because no AI answered. Check that they fit.' : post.theme }), body))
}

const sourceLabel = (post) => ({
  own: post.mediaType === 'video' ? '🎬 Your Reel' : '🖼️ Your post',
  photo: post.mediaType === 'video' ? (post.fromVideo ? '🎬 Reel made from your video' : '🎬 Reel made from your photos') : post.framed ? '📷 Your photo, in your poster design' : '📷 Your photo',
  drawn: '🎨 Poster drawn by the bot',
  ai: post.framed ? '✨ AI picture, in the poster frame' : '✨ AI picture',
})[post.imageSource] || ''

const coverUrl = (post) => (post.coverPath ? asset(post.coverPath) : imageUrl(post.imageKey))
const videoUrl = (post) => (post.mediaPath ? asset(post.mediaPath) : DEMO ? '' : `/api/video/${post.videoKey}`)
// Files in public/ (the shop's planned posts): relative, so the preview also works from a local file.
const asset = (path) => path.replace(/^\//, '')

function media(post) {
  if (post.mediaType === 'video') {
    return el('video', { className: 'post-img', src: videoUrl(post), poster: coverUrl(post), controls: true, preload: 'none', playsInline: true, ariaLabel: post.altText || 'Reel' })
  }
  return el('img', { className: 'post-img', src: post.mediaPath ? asset(post.mediaPath) : imageUrl(post.imageKey), alt: post.altText || 'Post picture', loading: 'lazy' })
}

// First click asks; a second click within 5 seconds does it.
function confirmInline(button, question) {
  if (button.dataset.sure === '1') return true
  button.dataset.sure = '1'
  const old = button.textContent
  button.textContent = 'Click again to confirm'
  flash(question)
  setTimeout(() => { if (button.isConnected) { button.dataset.sure = ''; button.textContent = old } }, 5000)
  return false
}

function renderPosts() {
  const list = (target, posts, empty) => {
    target.innerHTML = ''
    if (!posts.length) return target.append(el('p', { className: 'empty', textContent: empty }))
    posts.forEach((p) => target.append(postCard(p)))
  }
  const by = (a, b) => (a.slot || '').localeCompare(b.slot || '')
  list($('draftsBody'), data.posts.filter((p) => p.status === 'draft').sort(by), 'No drafts waiting. New drafts are written automatically for the next posting times.')
  list($('approvedBody'), data.posts.filter((p) => p.status === 'approved' || p.status === 'publishing').sort(by), 'Nothing approved yet. Approve a draft above and it goes out at its time.')
  list($('postedBody'), data.posts.filter((p) => p.status === 'published' || p.status === 'failed').sort((a, b) => (b.publishedAt || b.updatedAt || '').localeCompare(a.publishedAt || a.updatedAt || '')).slice(0, 20), 'Nothing posted yet.')
  $('draftCount').textContent = data.posts.filter((p) => p.status === 'draft').length || ''
}

/* ---------- photo library ---------- */

function renderLibrary() {
  const box = $('libraryBody')
  box.innerHTML = ''
  // A photo or video leaves the list once a post uses it. It is kept, and comes back if that draft is deleted.
  const shown = data.library.filter((p) => !p.usedBy || p.usedBy === 'unreadable')
  const used = data.library.length - shown.length
  if (!shown.length) box.append(el('p', { className: 'empty', textContent: used ? 'Everything you uploaded has been used. Upload more for the next posts.' : current.ui.noPhotos }))
  if (used) box.append(el('p', { className: 'meta', textContent: `${used} already used in posts, so not shown here. If you delete a draft, its photos and videos come back.` }))
  const grid = el('div', { className: 'lib-grid' })
  shown.forEach((photo) => {
    const del = el('button', { className: 'lib-del', type: 'button', textContent: '✕', title: 'Delete', ariaLabel: 'Delete' })
    del.onclick = () => { if (confirmInline(del, photo.videoKey ? 'Delete this video?' : 'Delete this photo?')) act(del, { action: 'delete-photo', id: photo.id }) }
    grid.append(el('figure', { className: 'lib-item' },
      photo.imageKey ? el('img', { src: imageUrl(photo.imageKey), alt: photo.videoKey ? 'Uploaded video' : 'Uploaded photo', loading: 'lazy' }) : el('div', { className: 'lib-video', textContent: '🎬' }),
      el('figcaption', { textContent: (photo.videoKey ? '🎬 ' : '') + (photo.usedBy ? 'Could not be read' : 'Not used yet') }), del))
  })
  box.append(grid)
}

// Crops to what Instagram accepts (between 4:5 portrait and 1.91:1 landscape) and resizes to at most 1440 px wide.
async function toInstagramJpeg(file) {
  const bitmap = await createImageBitmap(file)
  let { width: w, height: h } = bitmap
  let sx = 0, sy = 0
  if (w / h < 0.8) { const nh = Math.round(w / 0.8); sy = Math.round((h - nh) / 2); h = nh }
  if (w / h > 1.91) { const nw = Math.round(h * 1.91); sx = Math.round((w - nw) / 2); w = nw }
  const scale = Math.min(1, 1440 / w)
  const canvas = el('canvas', { width: Math.round(w * scale), height: Math.round(h * scale) })
  canvas.getContext('2d').drawImage(bitmap, sx, sy, w, h, 0, 0, canvas.width, canvas.height)
  const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.88))
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}

$('photoInput').onchange = async (e) => {
  const files = [...e.target.files]
  const path = botPath() // stays with this account if the person switches meanwhile
  e.target.value = ''
  let done = 0
  for (const [i, file] of files.entries()) {
    $('uploadStatus').textContent = `Uploading ${i + 1} of ${files.length}…`
    if (isVideo(file)) {
      try {
        const picture = await videoFrame(file).catch(() => null) // some phone videos cannot be shown by the browser; the bot can still read them
        const videoKey = DEMO ? 'demo' : await uploadVideo(file, path, (pct) => { $('uploadStatus').textContent = `Uploading ${i + 1} of ${files.length}… ${pct}%` })
        show(await request({ action: 'upload-clip', videoKey, picture }, path))
        done++
      } catch (err) {
        flash(`${file.name}: ${err?.message || 'the upload stopped. Please try again.'}`, true)
      }
      continue
    }
    try {
      const jpeg = await toInstagramJpeg(file)
      await act(null, { action: 'upload-photo', data: jpeg }, { path })
      done++
    } catch {
      flash(`Could not read ${file.name}. Please use a JPEG, PNG or HEIC photo.`, true)
    }
  }
  if (done && data.ai && botPath() === path) {
    const before = data.posts.length
    await act(null, { action: 'make-drafts' }, { path, status: 'The bot is making posts from what you uploaded. A Reel takes a few minutes.', after: () => watch((d) => d.posts.length > before) })
  }
  $('uploadStatus').textContent = files.length ? `${done} of ${files.length} uploaded.` : ''
}

/* ---------- settings ---------- */

const FIELDS = [
  ['name', 'Business name'], ['nameAr', 'Business name in Arabic'], ['instagram', 'Instagram username'], ['city', 'Location (shown on posters)'], ['phone', 'Phone / WhatsApp (shown in posts and posters)'],
  ['website', 'Website (optional)'], ['languages', 'Caption languages'], ['services', 'Services (one per line)', true],
  ['offer', 'Current offer or prices (leave empty and the bot never mentions prices or discounts)', true],
  ['about', 'About the business (anything true the bot may mention)', true], ['tone', 'Style of writing', true],
  ['posterTitle', 'Poster: big name at the top'], ['posterSubtitle', 'Poster: line under the name'],
  ['posterCall', 'Poster: call to action (English)'], ['posterCallAr', 'Poster: call to action (Arabic)'],
]

function renderSettings() {
  const s = data.settings
  const form = $('settingsForm')
  form.innerHTML = ''
  const inputs = {}
  FIELDS.forEach(([key, label, long]) => {
    inputs[key] = el(long ? 'textarea' : 'input', { className: 'field', value: s.business[key] || '', rows: long ? 3 : undefined })
    form.append(el('label', { className: 'lbl', textContent: label }), inputs[key])
  })
  const slotBox = el('div', { className: 'slots' })
  const addSlot = (slot) => {
    const day = el('select', { className: 'field' }, DAY_NAMES.map((n, i) => el('option', { value: i, textContent: n, selected: i === slot.day })))
    const time = el('input', { className: 'field', type: 'time', value: slot.time })
    const del = el('button', { className: 'btn secondary small', type: 'button', textContent: 'Remove' })
    const row = el('div', { className: 'slot-row' }, day, time, del)
    del.onclick = () => row.remove()
    slotBox.append(row)
  }
  s.slots.forEach(addSlot)
  const add = el('button', { className: 'btn secondary small', type: 'button', textContent: '+ Add a posting time' })
  add.onclick = () => addSlot({ day: 2, time: '18:00' })
  const tz = el('input', { className: 'field', value: s.timezone })
  const startAfter = el('input', { className: 'field', type: 'date', value: s.startAfter || '' })
  const ahead = el('input', { className: 'field', type: 'number', min: 1, max: 8, value: s.ahead })
  const frame = el('input', { type: 'checkbox', checked: s.posterFrame !== false })
  const email = el('input', { className: 'field', type: 'email', value: s.notifyEmail, placeholder: 'you@example.com' })
  const save = el('button', { className: 'btn', type: 'submit', textContent: 'Save settings' })
  form.append(
    el('label', { className: 'lbl', textContent: 'Posting times' }), slotBox, add,
    el('label', { className: 'lbl', textContent: 'Time zone' }), tz,
    el('label', { className: 'lbl', textContent: 'Already scheduled on Instagram until (the bot only posts after this day)' }), startAfter,
    el('label', { className: 'lbl', textContent: 'How many upcoming posts to keep ready' }), ahead,
    el('label', { className: 'check' }, frame, ' ' + current.ui.frame),
    el('label', { className: 'lbl', textContent: 'Email me when new drafts are ready (optional)' }), email,
    el('div', { className: 'row-left' }, save))
  form.onsubmit = (e) => {
    e.preventDefault()
    const business = Object.fromEntries(Object.entries(inputs).map(([k, i]) => [k, i.value]))
    const slots = [...slotBox.querySelectorAll('.slot-row')].map((r) => ({ day: Number(r.children[0].value), time: r.children[1].value }))
    act(save, { action: 'save-settings', settings: { business, slots, timezone: tz.value, startAfter: startAfter.value, ahead: Number(ahead.value), posterFrame: frame.checked, notifyEmail: email.value } }, { status: 'Settings saved.' })
  }

  const conn = $('connectBody')
  conn.innerHTML = ''
  if (data.connection) {
    const off = el('button', { className: 'btn secondary small', type: 'button', textContent: 'Disconnect Instagram' })
    off.onclick = () => { if (confirmInline(off, 'Disconnect? Approved posts wait until you connect again.')) act(off, { action: 'disconnect' }, { status: 'Disconnected.' }) }
    conn.append(el('p', {}, 'Connected as ', el('b', { textContent: '@' + data.connection.username }), `, since ${new Date(data.connection.connectedAt).toLocaleDateString()}.${data.connection.renews === false ? '' : ' The bot renews the access token every week.'}`), off)
  } else {
    const token = el('input', { className: 'field', type: 'password', autocomplete: 'off', placeholder: 'Paste the Instagram access token' })
    const go = el('button', { className: 'btn small', type: 'button', textContent: 'Connect' })
    go.onclick = () => act(go, { action: 'connect', token: token.value }, { status: 'Instagram connected.' })
    conn.append(
      el('p', { className: 'meta', textContent: 'Never your Instagram password. Make an access token in the Meta app dashboard (steps in the setup guide), paste it here and press Connect.' }),
      el('div', { className: 'row-left' }, token, go))
  }
}

/* ---------- the shop's own posts ---------- */

function renderStarter() {
  const box = $('starterCard')
  $('starterText').textContent = current.ui.starter
  const { total, loaded } = data.starter
  box.classList.toggle('hidden', loaded >= total)
  if (loaded >= total) return
  const body = $('starterBody')
  body.innerHTML = ''
  const go = el('button', { className: 'btn', type: 'button', textContent: `Load your ${total - loaded} planned posts` })
  go.onclick = () => act(go, { action: 'load-starter' }, { status: 'Your planned posts are in the queue as drafts. Check them and press Approve.' })
  body.append(go)
}

function renderOwnForm() {
  const select = $('ownTime')
  const keep = select.value
  select.innerHTML = ''
  select.append(el('option', { value: '', textContent: 'The next free posting time' }))
  data.times.forEach((t) => {
    const note = { own: ' (has one of your posts)', approved: ' (has an approved post)', draft: ' (replaces the bot\'s draft)' }[t.holder] || ''
    select.append(el('option', { value: t.slot, textContent: when(t.slot) + note, disabled: t.holder === 'own' || t.holder === 'approved' }))
  })
  select.value = keep
}

const isVideo = (file) => file.type.startsWith('video/') || /\.(mp4|mov|m4v)$/i.test(file.name)

// Uploads a video in parts. Returns its key.
async function uploadVideo(file, path, progress) {
  const type = file.type === 'video/quicktime' || /\.mov$/i.test(file.name) ? 'video/quicktime' : 'video/mp4'
  const { key, partBytes } = await request({ action: 'video-start', size: file.size, type }, path)
  const parts = Math.ceil(file.size / partBytes)
  for (let i = 0; i < parts; i++) {
    progress(Math.round((i / parts) * 100))
    const res = await fetch(`/api/upload/${key}/${i}`, { method: 'PUT', credentials: 'same-origin', body: file.slice(i * partBytes, (i + 1) * partBytes) })
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'The upload stopped. Please try again.')
  }
  return key
}

// A frame of the video (about 1 second in), as a JPEG, for the page and for the bot's caption.
function videoFrame(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const v = el('video', { muted: true, preload: 'auto', playsInline: true, src: url })
    v.onloadeddata = () => { v.currentTime = Math.min(1, (v.duration || 2) / 2) }
    v.onseeked = () => {
      const scale = Math.min(1, 1080 / v.videoWidth)
      const c = el('canvas', { width: Math.round(v.videoWidth * scale), height: Math.round(v.videoHeight * scale) })
      c.getContext('2d').drawImage(v, 0, 0, c.width, c.height)
      URL.revokeObjectURL(url)
      c.toBlob(async (blob) => resolve(base64(new Uint8Array(await blob.arrayBuffer()))), 'image/jpeg', 0.85)
    }
    setTimeout(() => reject(new Error('This video cannot be shown by the browser.')), 15000)
    v.onerror = () => { URL.revokeObjectURL(url); reject(new Error('This video cannot be read. Please use an MP4 or MOV file.')) }
  })
}

function base64(bytes) {
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}

$('ownForm').onsubmit = async (e) => {
  e.preventDefault()
  const file = $('ownFile').files[0]
  const status = $('ownStatus')
  if (!file) return (status.textContent = 'Choose a picture or a video first.')
  const button = $('ownForm').querySelector('button[type=submit]')
  const path = botPath() // stays with this account if the person switches meanwhile
  button.disabled = true
  try {
    const video = isVideo(file)
    const body = { action: 'add-post', mediaType: video ? 'video' : 'image', caption: $('ownCaption').value, hashtags: $('ownTags').value, slot: $('ownTime').value }
    if (video) {
      status.textContent = 'Reading the video…'
      body.picture = await videoFrame(file)
      if (!DEMO) {
        body.videoKey = await uploadVideo(file, path, (pct) => { status.textContent = `Uploading the video… ${pct}%` })
      }
    } else {
      status.textContent = 'Preparing the picture…'
      body.picture = await toInstagramJpeg(file)
    }
    status.textContent = 'Adding it to the queue…'
    show(await request(body, path))
    $('ownForm').reset()
    status.textContent = body.caption.trim() ? 'Added as a draft. Approve it when you are happy.' : 'Added as a draft. The bot is writing a caption for it; reload in a minute.'
    if (!body.caption.trim()) watch((d) => !d.posts.some((p) => p.needsCaption))
  } catch (err) {
    if (err?.status === 401) return showLogin('Please sign in again.')
    status.textContent = err.message || 'Something went wrong.'
  } finally {
    button.disabled = false
  }
}

function render() {
  renderTabs()
  $('photosTitle').textContent = current.ui.photosTitle
  $('photosText').textContent = current.ui.photos
  $('uploadLabel').textContent = current.ui.upload
  $('photoInput').accept = current.ui.clips ? 'image/*,video/mp4,video/quicktime' : 'image/*'
  $('ownTags').placeholder = current.ui.tags
  renderTop()
  renderStarter()
  renderOwnForm()
  renderPosts()
  renderLibrary()
  renderSettings()
}

/* ---------- sign-in ---------- */

function showLogin(message = '') {
  $('page').classList.add('hidden')
  $('signOutBtn').classList.add('hidden')
  $('login').classList.remove('hidden')
  $('loginStatus').textContent = message
  setTimeout(() => $('password').focus(), 50)
}

$('loginForm').onsubmit = async (e) => {
  e.preventDefault()
  const button = $('loginForm').querySelector('button')
  button.disabled = true
  try {
    await api('/api/login', { method: 'POST', body: { password: $('password').value } })
    $('password').value = ''
    $('login').classList.add('hidden')
    await start()
  } catch (err) {
    $('loginStatus').textContent = err.message
  } finally {
    button.disabled = false
  }
}

$('signOutBtn').onclick = async () => {
  if (!DEMO) await api('/api/logout', { method: 'POST', body: {} }).catch(() => {})
  showLogin('Signed out.')
}

async function start() {
  if (DEMO) $('demoBanner').classList.remove('hidden')
  try {
    await load()
    $('page').classList.remove('hidden')
    $('signOutBtn').classList.remove('hidden')
  } catch (err) {
    if (err?.status === 401) return showLogin()
    $('loading').textContent = err?.message || 'Something went wrong.'
    return
  }
  $('loading').classList.add('hidden')
}
start()
