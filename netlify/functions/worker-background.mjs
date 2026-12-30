// The Instagram bot's worker (netlify/lib/run.mjs). A background function, so it may run
// up to 15 minutes: making a picture and publishing can take longer than a normal function may.
// Started by scheduled.mjs every 15 minutes and by buttons on the page, which show it
// the internal secret; anything else is ignored.
import { timingSafeEqual, createHash } from 'node:crypto'
import { internalSecret, rememberSite } from '../lib/store.mjs'
import { runSocial } from '../lib/run.mjs'
import { withAccount } from '../lib/account.mjs'
import { ACCOUNTS } from '../lib/defaults.mjs'

const digest = (t) => createHash('sha256').update(String(t)).digest()

export default async (req) => {
  const given = req.headers.get('x-social-secret') || ''
  if (!given || !timingSafeEqual(digest(given), digest(await internalSecret()))) return
  const { reason, account, site } = await req.json().catch(() => ({}))
  if (site) await rememberSite(site) // it was just reached there
  // Side by side, so a slow or failing account never holds up the other.
  await Promise.all(ACCOUNTS.map(async ({ id }) => {
    try {
      console.log('Instagram bot run', id, JSON.stringify(await withAccount(id, () => runSocial({ asked: reason === 'make-drafts' && account === id }))))
    } catch (err) {
      console.error('Instagram bot run failed', id, err)
    }
  }))
}
