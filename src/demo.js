// Sample data for the preview build (`npm run build:preview`, then open public/index.html):
// two drafts the bot made from photos of the shop's work (in the poster frame) and the shop's
// planned posts, ready to load. Nothing is sent anywhere.
// The published site uses src/demo-off.js instead (no preview).
import { nextSlots } from '../netlify/lib/time.mjs'
import { ACCOUNTS } from '../netlify/lib/defaults.mjs'
import { STARTERS } from '../netlify/lib/starter.mjs'

const DEMO_IMAGES = { framed1: '../src/demo-assets/framed-jeep.jpg', framed2: '../src/demo-assets/framed-interior.jpg' }

const SAMPLES = [
  {
    theme: 'Showcase: the deep gloss and mirror finish after a car body polish',
    caption: `That wet-look gloss never gets old ✨ This Jeep Rubicon left our bay with paint as deep as the day it was new.

Bring your car in today 📍 Saih Al Khor, Khor Fakkan
📞 050 779 9698

لمعة ما تنمل منها ✨ جيب روبيكون طلع من عندنا وطلاؤه كأنه جديد.

أحضر سيارتك اليوم 📍 سيح الخور، خورفكان
📞 050 779 9698`,
    hashtags: ['#AlKhatAutoPolishing', '#KhorFakkan', '#خورفكان', '#CarPolishing', '#تلميع_سيارات', '#JeepRubicon', '#CarDetailing'],
    imageKey: 'framed1',
  },
  {
    theme: 'Service spotlight: interior cleaning (seats, dashboard, doors, centre console)',
    caption: `Red leather, spotless console 🧽 Interior cleaning that makes every drive feel new.

Bring your car in today 📍 Saih Al Khor, Khor Fakkan
📞 050 779 9698

جلد أحمر وكونسول نظيف 🧽 تنظيف داخلي يخلي كل مشوار كأنه أول مرة.

أحضر سيارتك اليوم 📍 سيح الخور، خورفكان
📞 050 779 9698`,
    hashtags: ['#AlKhatAutoPolishing', '#KhorFakkan', '#خورفكان', '#InteriorCleaning', '#تنظيف_داخلي', '#CarCare'],
    imageKey: 'framed2',
  },
]

const dbs = {}
let db = null
let STARTER = null
function seed(account) {
  const { defaults: DEFAULT_SETTINGS } = account
  const love = account.id === 'love'
  const slots = nextSlots(DEFAULT_SETTINGS.slots, DEFAULT_SETTINGS.timezone, Date.now(), 12)
  const now = new Date().toISOString()
  db = dbs[account.id] = {
    account: account.id,
    settings: structuredClone(DEFAULT_SETTINGS),
    connection: love ? null : { username: 'alkhatautopolishing', connectedAt: now, refreshedAt: now },
    gemini: true,
    library: love ? [] : [{ id: 'p1', imageKey: 'framed1', uploadedAt: now, usedBy: 'demo0' }],
    posts: (love ? [] : SAMPLES).map((s, i) => ({ id: 'demo' + i, status: 'draft', slot: slots[i], createdAt: now, updatedAt: now, mediaType: 'image', imageSource: 'photo', framed: true, altText: '', error: null, ...s })),
    status: { lastRun: now, errors: [] },
  }
  refresh()
}

function refresh() {
  const all = nextSlots(db.settings.slots, db.settings.timezone, Date.now(), 12)
  db.upcoming = all.slice(0, db.settings.ahead)
  db.times = all.map((slot) => {
    const p = db.posts.find((x) => x.slot === slot && ['draft', 'approved'].includes(x.status))
    return { slot, holder: p ? (p.imageSource === 'own' ? 'own' : p.status) : null }
  })
  db.starter = { total: STARTER.length, loaded: db.posts.filter((p) => p.starterId).length }
}

// Like loadStarter in netlify/functions/api.mjs: Christmas on the last time before Christmas, the rest in order.
function loadStarter() {
  const zone = db.settings.timezone
  const day = (iso) => new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(new Date(iso))
  const times = nextSlots(db.settings.slots, zone, Date.now(), 20)
  const plan = new Map()
  const xmas = STARTER.find((s) => s.latest)
  const xmasTime = times.filter((t) => day(t) <= xmas.latest).pop()
  if (xmasTime) plan.set(xmas.id, xmasTime)
  const rest = times.filter((t) => t !== xmasTime)
  STARTER.filter((s) => !s.latest).forEach((s, i) => plan.set(s.id, rest[i]))
  db.posts = db.posts.filter((p) => ![...plan.values()].includes(p.slot))
  STARTER.forEach((s) => {
    if (!plan.has(s.id)) return
    db.posts.push({ id: s.id, starterId: s.id, status: 'draft', slot: plan.get(s.id), createdAt: new Date().toISOString(), imageSource: 'own', ...s, coverPath: s.coverPath || s.mediaPath })
  })
}

async function demoApiFn(path, { method = 'GET', body } = {}) {
  const account = ACCOUNTS.find((a) => path.endsWith(`account=${a.id}`)) || ACCOUNTS[0]
  STARTER = STARTERS[account.id]
  db = dbs[account.id]
  if (!db) seed(account)
  if (path === '/api/login' || path === '/api/logout') return { ok: true }
  if (method === 'POST') {
    const post = db.posts.find((p) => p.id === body.id)
    const edit = () => { if (body.caption) post.caption = body.caption; if (body.hashtags !== undefined) post.hashtags = String(body.hashtags).split(/\s+/).filter(Boolean) }
    if (body.action === 'approve') { edit(); post.status = 'approved' }
    if (body.action === 'save') edit()
    if (body.action === 'unapprove') post.status = 'draft'
    if (body.action === 'redo' || body.action === 'delete') db.posts = db.posts.filter((p) => p !== post)
    if (body.action === 'post-now') { edit(); Object.assign(post, { status: 'published', publishedAt: new Date().toISOString(), permalink: 'https://www.instagram.com/alkhatautopolishing/' }) }
    if (body.action === 'save-settings') db.settings = body.settings
    if (body.action === 'disconnect') db.connection = null
    if (body.action === 'connect') db.connection = { username: account.id === 'love' ? 'your.account' : 'alkhatautopolishing', connectedAt: new Date().toISOString() }
    if (body.action === 'upload-photo') { const k = 'up' + Date.now(); DEMO_IMAGES[k] = 'data:image/jpeg;base64,' + body.data; db.library.unshift({ id: k, imageKey: k, uploadedAt: new Date().toISOString(), usedBy: null }) }
    if (body.action === 'upload-clip') { const k = 'clip' + Date.now(); if (body.picture) DEMO_IMAGES[k] = 'data:image/jpeg;base64,' + body.picture; db.library.unshift({ id: k, imageKey: body.picture ? k : null, videoKey: k, uploadedAt: new Date().toISOString(), usedBy: null }) }
    if (body.action === 'delete-photo') db.library = db.library.filter((p) => p.id !== body.id)
    if (body.action === 'load-starter') loadStarter()
    if (body.action === 'add-post') {
      const k = 'own' + Date.now()
      DEMO_IMAGES[k] = 'data:image/jpeg;base64,' + body.picture
      const slot = body.slot || db.times.find((t) => t.holder !== 'own' && t.holder !== 'approved')?.slot
      db.posts = db.posts.filter((p) => !(p.slot === slot && p.status === 'draft' && p.imageSource !== 'own'))
      db.posts.push({ id: k, status: 'draft', slot, createdAt: new Date().toISOString(), mediaType: body.mediaType, imageSource: 'own', imageKey: k, theme: body.mediaType === 'video' ? 'Your Reel' : 'Your post', caption: body.caption || '(In the real app the bot writes a caption here.)', hashtags: String(body.hashtags || '').split(/\s+/).filter(Boolean) })
    }
    db.posts.sort((a, b) => (a.slot || '').localeCompare(b.slot || ''))
  }
  refresh()
  return structuredClone(db)
}

export const demoApi = Object.assign(demoApiFn, { imageUrl: (key) => DEMO_IMAGES[key] || '' })
