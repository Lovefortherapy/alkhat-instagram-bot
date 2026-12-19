// The Instagram bot's worker (netlify/lib/run.mjs). A background function, so it may run
// up to 15 minutes: making a picture and publishing can take longer than a normal function may.
// Started by scheduled.mjs every 15 minutes and by buttons on the page, which show it
// the internal secret; anything else is ignored.
import { timingSafeEqual, createHash } from 'node:crypto'
import { internalSecret } from '../lib/store.mjs'
import { runSocial } from '../lib/run.mjs'

const digest = (t) => createHash('sha256').update(String(t)).digest()

export default async (req) => {
  const given = req.headers.get('x-social-secret') || ''
  if (!given || !timingSafeEqual(digest(given), digest(await internalSecret()))) return
  const report = await runSocial()
  console.log('Instagram bot run', JSON.stringify(report))
}
