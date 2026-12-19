// POST /api/login { password }  signs in (sets a cookie for 30 days)
// POST /api/logout              signs out
import { fail, json, readJson, sameOrigin } from '../lib/common.mjs'
import { checkPassword, signOutCookie } from '../lib/auth.mjs'

export default async (req) => {
  if (req.method !== 'POST') return fail(405, 'Method not allowed')
  if (!sameOrigin(req)) return fail(403, 'Wrong origin')
  if (new URL(req.url).pathname === '/api/logout') return json({ ok: true }, 200, { 'set-cookie': signOutCookie() })
  const body = (await readJson(req)) || {}
  const result = await checkPassword(req, body.password)
  if (!result.cookie) return fail(result.status, result.error)
  return json({ ok: true }, 200, { 'set-cookie': result.cookie })
}

export const config = { path: ['/api/login', '/api/logout'] }
