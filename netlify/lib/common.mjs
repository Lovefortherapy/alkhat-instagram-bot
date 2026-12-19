// Shared helpers for the Netlify Functions in netlify/functions.
import { createHash } from 'node:crypto'
import { getStore } from '@netlify/blobs'

export const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  })

export const fail = (status, error) => json({ error }, status)

export const store = (name) => getStore({ name, consistency: 'strong' })

// Blocks writes coming from other websites (CSRF).
export function sameOrigin(req) {
  if (req.method === 'GET' || req.method === 'HEAD') return true
  const origin = req.headers.get('origin')
  return !!origin && origin === new URL(req.url).origin
}

export async function readJson(req) {
  try {
    return await req.json()
  } catch {
    return null
  }
}

export const newId = () => `${Date.now().toString(36)}-${crypto.randomUUID().slice(0, 8)}`

// Reads every JSON blob under a prefix.
export async function listJSON(s, prefix) {
  const { blobs } = await s.list({ prefix })
  const items = await Promise.all(blobs.map((b) => s.get(b.key, { type: 'json' })))
  return items.filter(Boolean)
}

// Counts uses of something per `who` per UTC day; false once `limit` is reached.
// `who` is stored only as a hash. Conditional writes keep parallel requests from all reading the same count.
export async function underDailyLimit(name, who, limit) {
  const usage = store('usage')
  const key = `${name}/${createHash('sha256').update(who).digest('hex').slice(0, 32)}/${new Date().toISOString().slice(0, 10)}`
  for (let i = 0; i < 5; i++) {
    const current = await usage.getWithMetadata(key, { type: 'json' })
    const count = current?.data?.count || 0
    if (count >= limit) return false
    const next = { count: count + 1 }
    const { modified } = current ? await usage.setJSON(key, next, { onlyIfMatch: current.etag }) : await usage.setJSON(key, next, { onlyIfNew: true })
    if (modified) return true
  }
  return false
}
