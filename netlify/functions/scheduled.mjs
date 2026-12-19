// Every 15 minutes: start the Instagram bot's worker (publishes approved posts at their time,
// drafts new ones). The work itself runs in worker-background.mjs, which has more time.
import { startWorker } from '../lib/store.mjs'

export default async () => {
  await startWorker('schedule')
}

export const config = { schedule: '*/15 * * * *' }
