// PUT /api/upload/<key>/<n>: one part (up to 4 MB) of a video being uploaded on the page.
// The page first asks for a key with POST /api/bot { action: "video-start" }.
import { fail, json, sameOrigin } from '../lib/common.mjs'
import { signedIn } from '../lib/auth.mjs'
import { VIDEO_PART_BYTES, videos } from '../lib/store.mjs'

export default async (req, context) => {
  if (req.method !== 'PUT') return fail(405, 'Method not allowed')
  if (!(await signedIn(req))) return fail(401, 'Please sign in.')
  if (!sameOrigin(req) && req.headers.get('origin')) return fail(403, 'Wrong origin')
  const key = context.params?.key || ''
  const part = Number(context.params?.part)
  if (!/^[0-9a-f]{32}$/.test(key) || !Number.isInteger(part) || part < 0) return fail(404, 'Not found')
  const meta = await videos().get(`meta/${key}`, { type: 'json' })
  if (!meta || meta.complete || part >= meta.parts) return fail(404, 'This upload is not open.')
  const bytes = new Uint8Array(await req.arrayBuffer())
  const expected = part === meta.parts - 1 ? meta.size - part * VIDEO_PART_BYTES : VIDEO_PART_BYTES
  if (bytes.length !== expected) return fail(400, 'Part of the video went missing. Please try again.')
  await videos().set(`${key}/${part}`, bytes)
  return json({ ok: true })
}

export const config = { path: '/api/upload/:key/:part' }
