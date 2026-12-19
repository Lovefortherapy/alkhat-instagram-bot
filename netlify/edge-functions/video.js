// GET /api/video/<key>: an uploaded video, put together from its 4 MB parts (store "videos").
// Public, because Instagram downloads the video from here when it publishes a Reel; keys are random.
// An edge function, because normal functions cannot send files this large. Supports byte ranges.
import { getStore } from '@netlify/blobs'

const PART = 4 * 1024 * 1024

export default async (req) => {
  const key = new URL(req.url).pathname.split('/').pop() || ''
  if (!/^[0-9a-f]{32}$/.test(key)) return new Response('Not found', { status: 404 })
  const store = getStore({ name: 'videos', consistency: 'strong' })
  const meta = await store.get(`meta/${key}`, { type: 'json' })
  if (!meta?.complete) return new Response('Not found', { status: 404 })

  let start = 0
  let end = meta.size - 1
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') || '')
  if (range && (range[1] || range[2])) {
    if (range[1]) {
      start = Number(range[1])
      if (range[2]) end = Math.min(end, Number(range[2]))
    } else start = Math.max(0, meta.size - Number(range[2]))
    if (start > end || start >= meta.size) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${meta.size}` } })
  }
  const headers = {
    'content-type': meta.type || 'video/mp4',
    'content-length': String(end - start + 1),
    'accept-ranges': 'bytes',
    'cache-control': 'public, max-age=86400',
    'x-robots-tag': 'noindex',
  }
  if (range) headers['content-range'] = `bytes ${start}-${end}/${meta.size}`
  if (req.method === 'HEAD') return new Response(null, { status: range ? 206 : 200, headers })

  let part = Math.floor(start / PART)
  const last = Math.floor(end / PART)
  const body = new ReadableStream({
    async pull(controller) {
      if (part > last) return controller.close()
      const bytes = new Uint8Array(await store.get(`${key}/${part}`, { type: 'arrayBuffer' }))
      const from = part === Math.floor(start / PART) ? start - part * PART : 0
      const to = part === last ? end - part * PART + 1 : bytes.length
      controller.enqueue(bytes.subarray(from, to))
      part++
    },
  })
  return new Response(body, { status: range ? 206 : 200, headers })
}

export const config = { path: '/api/video/*', method: ['GET', 'HEAD'] }
