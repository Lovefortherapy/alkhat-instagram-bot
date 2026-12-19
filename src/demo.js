// Sample data for /?demo=1 and local files: three drafts, one approved post, one posted.
// Nothing is sent anywhere. The pictures are drawn in the browser as placeholders.
// The published site uses src/demo-off.js instead (no demo).
import { nextSlots } from '../netlify/lib/time.mjs'
import { DEFAULT_SETTINGS } from '../netlify/lib/defaults.mjs'

const pictures = {}
function picture(key, hue) {
  if (pictures[key]) return pictures[key]
  const c = Object.assign(document.createElement('canvas'), { width: 400, height: 500 })
  const g = c.getContext('2d')
  const bg = g.createLinearGradient(0, 0, 400, 500)
  bg.addColorStop(0, `hsl(${hue},45%,12%)`); bg.addColorStop(1, `hsl(${hue},55%,28%)`)
  g.fillStyle = bg; g.fillRect(0, 0, 400, 500)
  const shine = g.createRadialGradient(140, 170, 10, 140, 170, 260)
  shine.addColorStop(0, '#ffffffcc'); shine.addColorStop(0.25, '#ffffff33'); shine.addColorStop(1, '#ffffff00')
  g.fillStyle = shine; g.beginPath(); g.ellipse(200, 300, 230, 120, -0.2, 0, Math.PI * 2); g.fill()
  g.fillStyle = '#ffffffb0'; g.font = '600 18px sans-serif'; g.textAlign = 'center'
  g.fillText('Sample picture', 200, 470)
  return (pictures[key] = c.toDataURL('image/jpeg', 0.8))
}

const SAMPLES = [
  {
    theme: 'Care tip: how to keep paint looking new in the local climate (sun, heat, sand and dust)',
    caption: `Dubai sun is tough on paint. Here is how to fight back ☀️

Wash in the shade, early morning or evening, never on hot paint. Rinse off sand before you touch the surface, or you grind it into the clear coat. And a proper polish with protection on top keeps UV from dulling your colour.

Want that showroom gloss back? Send us a DM to book.

شمس دبي قاسية على طلاء سيارتك ☀️

اغسل سيارتك في الظل، في الصباح الباكر أو المساء، ولا تغسلها والطلاء ساخن. أزل الرمل بالماء قبل لمس السطح حتى لا يخدش الطبقة الشفافة. والتلميع الاحترافي مع طبقة حماية يحمي اللون من أشعة الشمس.

تريد اللمعة من جديد؟ راسلنا لحجز موعدك.`,
    hashtags: ['#AlkhatAutoPolishing', '#CarPolishing', '#CarCare', '#DubaiCars', '#CarDetailing', '#PaintProtection', '#UAECars', '#تلميع_سيارات', '#دبي', '#عناية_بالسيارات', '#CeramicCoating', '#DetailingDubai'],
    imageSource: 'ai', hue: 210,
  },
  {
    theme: 'Myth or fact about car paint, polishing, waxing or ceramic coating',
    caption: `Myth: "Polishing removes paint, so it ruins your car." ❌

Fact: a correct polish removes a tiny layer of clear coat to level out swirls and light scratches, so light reflects evenly again. Done by hand with the right pads and checks, it is safe and the gloss is unreal.

Curious what your car can look like? DM us.

خرافة: "التلميع يزيل الطلاء ويخرب السيارة" ❌

الحقيقة: التلميع الصحيح يزيل طبقة رقيقة جدًا من الطبقة الشفافة ليخفي الخدوش الدائرية والخدوش الخفيفة، فيعكس الضوء بشكل متساوٍ. عندما يتم بالأدوات الصحيحة يكون آمنًا والنتيجة مذهلة.

راسلنا لتعرف كيف ستبدو سيارتك.`,
    hashtags: ['#AlkhatAutoPolishing', '#PaintCorrection', '#SwirlRemoval', '#CarPolishing', '#DubaiCarCare', '#CarDetailing', '#تلميع', '#سيارات_دبي', '#UAE'],
    imageSource: 'ai', hue: 0,
  },
  {
    theme: 'Showcase: the deep gloss and mirror finish after a polish',
    caption: `Fresh out of the bay and shining like glass ✨

Full machine polish, panel by panel, then sealed for protection. Look at those reflections.

Your car is next. Send us a DM to book your slot.

خرجت للتو وتلمع مثل الزجاج ✨

تلميع كامل بالماكينة قطعة قطعة، ثم طبقة حماية. شوف الانعكاسات!

الدور على سيارتك. راسلنا لحجز موعدك.`,
    hashtags: ['#AlkhatAutoPolishing', '#MirrorFinish', '#CarPolishing', '#Detailing', '#DubaiCars', '#تلميع_سيارات', '#دبي'],
    imageSource: 'photo', hue: 30,
  },
]

let db = null
function seed() {
  const slots = nextSlots(DEFAULT_SETTINGS.slots, DEFAULT_SETTINGS.timezone, Date.now(), 4)
  const now = new Date().toISOString()
  const mk = (s, i, extra) => ({ id: 'demo' + i, slot: slots[i], createdAt: now, updatedAt: now, imageKey: 'demo' + i, altText: '', error: null, ...s, ...extra })
  db = {
    settings: structuredClone(DEFAULT_SETTINGS),
    connection: { username: 'alkhatautopolishing', connectedAt: now, refreshedAt: now },
    gemini: true,
    library: [{ id: 'p1', imageKey: 'demo2', uploadedAt: now, usedBy: 'demo2' }, { id: 'p2', imageKey: 'lib2', uploadedAt: now, usedBy: null }],
    posts: [
      mk(SAMPLES[2], 0, { status: 'approved', approvedAt: now, imageKey: 'demo2' }),
      mk(SAMPLES[0], 1, { status: 'draft' }),
      mk(SAMPLES[1], 2, { status: 'draft', imageKey: 'demo1' }),
      mk({ ...SAMPLES[0], caption: SAMPLES[0].caption.split('\n\n')[0] + '\n\n(An earlier post.)' }, 3, { status: 'published', slot: new Date(Date.now() - 3 * 864e5).toISOString(), publishedAt: new Date(Date.now() - 3 * 864e5).toISOString(), imageKey: 'demo3', permalink: 'https://www.instagram.com/alkhatautopolishing/' }),
    ],
    upcoming: slots,
    status: { lastRun: now, errors: [] },
  }
}

const HUES = { demo0: 30, demo1: 0, demo2: 30, demo3: 210, lib2: 140 }

async function demoApiFn(path, { method = 'GET', body } = {}) {
  if (!db) seed()
  if (path === '/api/login' || path === '/api/logout') return { ok: true }
  if (method === 'POST') {
    const post = db.posts.find((p) => p.id === body.id)
    const edit = () => { if (body.caption !== undefined) post.caption = body.caption; if (body.hashtags !== undefined) post.hashtags = String(body.hashtags).split(/\s+/).filter(Boolean) }
    if (body.action === 'approve') { edit(); post.status = 'approved' }
    if (body.action === 'save') edit()
    if (body.action === 'unapprove') post.status = 'draft'
    if (body.action === 'redo' || body.action === 'delete') db.posts = db.posts.filter((p) => p !== post)
    if (body.action === 'post-now') { edit(); Object.assign(post, { status: 'published', publishedAt: new Date().toISOString(), permalink: 'https://www.instagram.com/alkhatautopolishing/' }) }
    if (body.action === 'save-settings') db.settings = body.settings
    if (body.action === 'disconnect') db.connection = null
    if (body.action === 'connect') db.connection = { username: 'alkhatautopolishing', connectedAt: new Date().toISOString() }
    if (body.action === 'upload-photo') { const k = 'up' + Date.now(); HUES[k] = 280; db.library.unshift({ id: k, imageKey: k, uploadedAt: new Date().toISOString(), usedBy: null }) }
    if (body.action === 'delete-photo') db.library = db.library.filter((p) => p.id !== body.id)
  }
  return structuredClone(db)
}

export const demoApi = Object.assign(demoApiFn, { imageUrl: (key) => picture(key, HUES[key] ?? 200) })
