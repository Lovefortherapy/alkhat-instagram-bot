// In-memory stand-in for @netlify/blobs (tests only).
const stores = globalThis.STORES ||= {}
let n = 0
export function getStore({ name }) {
  const m = stores[name] ||= new Map()
  return {
    async get(k, o) { const v = m.get(k); if (v === undefined) return null; return o?.type === 'json' ? JSON.parse(v.d) : v.d },
    async getWithMetadata(k, o) { const v = m.get(k); return v ? { data: o?.type === 'json' ? JSON.parse(v.d) : v.d, etag: v.e } : null },
    async set(k, d, o = {}) { if (o.onlyIfNew && m.has(k)) return { modified: false }; m.set(k, { d, e: String(++n) }); return { modified: true } },
    async setJSON(k, d, o = {}) { if (o.onlyIfNew && m.has(k)) return { modified: false }; if (o.onlyIfMatch && m.get(k)?.e !== o.onlyIfMatch) return { modified: false }; m.set(k, { d: JSON.stringify(d), e: String(++n) }); return { modified: true } },
    async delete(k) { m.delete(k) },
    async list({ prefix = '' } = {}) { return { blobs: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })) } },
  }
}
