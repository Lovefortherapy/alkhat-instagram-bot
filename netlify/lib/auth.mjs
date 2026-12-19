// Sign-in for the bot's page: one password, the APP_PASSWORD environment variable in Netlify.
// Signing in sets a cookie that is valid for 30 days. It is signed with a key made from the
// password, so changing APP_PASSWORD signs everyone out. Until APP_PASSWORD is set, nobody can sign in.
import { createHash, createHmac, timingSafeEqual } from 'node:crypto'
import { underDailyLimit } from './common.mjs'

const COOKIE = 'ak_session'
const DAYS = 30
const WRONG_TRIES_PER_DAY = 20

const digest = (t) => createHash('sha256').update(String(t)).digest()
const password = () => process.env.APP_PASSWORD || ''
const sign = (value) => createHmac('sha256', digest('alkhat-session/' + password())).update(value).digest('base64url')

export const passwordSet = () => password().length > 0

export function signedIn(req) {
  if (!passwordSet()) return false
  const cookie = (req.headers.get('cookie') || '').split(/;\s*/).find((c) => c.startsWith(COOKIE + '='))
  if (!cookie) return false
  const [expires, mac] = cookie.slice(COOKIE.length + 1).split('.')
  if (!expires || !mac || Number(expires) < Date.now()) return false
  const good = sign(expires)
  return good.length === mac.length && timingSafeEqual(Buffer.from(good), Buffer.from(mac))
}

// Returns { cookie } when the password is right, else { status, error }.
export async function checkPassword(req, given) {
  if (!passwordSet()) return { status: 503, error: 'The password has not been set up yet (APP_PASSWORD in Netlify).' }
  if (typeof given === 'string' && given.length <= 200 && timingSafeEqual(digest(given), digest(password()))) {
    const expires = String(Date.now() + DAYS * 864e5)
    return { cookie: `${COOKIE}=${expires}.${sign(expires)}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${DAYS * 86400}` }
  }
  const who = req.headers.get('x-nf-client-connection-ip') || 'unknown'
  if (!(await underDailyLimit('wrong-password', who, WRONG_TRIES_PER_DAY))) return { status: 429, error: 'Too many wrong passwords today. Please try again tomorrow.' }
  return { status: 401, error: 'That password is not right.' }
}

export const signOutCookie = () => `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`
