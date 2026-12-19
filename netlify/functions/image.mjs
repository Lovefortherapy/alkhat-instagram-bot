// GET /api/image/<key>: a picture of an Instagram post. Public, because Instagram
// downloads the picture from here when it publishes. Keys are 32 random characters.
import { IMAGE_KEY_RE, images } from '../lib/store.mjs'

export default async (req, context) => {
  const key = context.params?.key || ''
  if (!IMAGE_KEY_RE.test(key)) return new Response('Not found', { status: 404 })
  const bytes = await images().get(key, { type: 'arrayBuffer' })
  if (!bytes) return new Response('Not found', { status: 404 })
  return new Response(bytes, {
    headers: { 'content-type': 'image/jpeg', 'cache-control': 'public, max-age=31536000, immutable', 'x-robots-tag': 'noindex' },
  })
}

export const config = { path: '/api/image/:key' }
