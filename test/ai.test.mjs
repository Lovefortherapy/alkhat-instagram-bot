// The AIs that write the words: tried in turn, with the real libraries and stand-in answers.
import test from 'node:test'
import assert from 'node:assert/strict'
import { aiConfigured, writePost } from '../netlify/lib/writer.mjs'
import { readyPost } from '../netlify/lib/ready.mjs'
import { DEFAULT_SETTINGS } from '../netlify/lib/defaults.mjs'

const words = { caption: 'Hello', hashtags: ['a'], alt_text: 'x', headline: 'Mirror finish', headline_ar: 'لمعان', subtitle_en: 'Polish', subtitle_ar: 'تلميع' }
const J = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const ask = (photos = [Buffer.from('jpg')]) => writePost({ business: DEFAULT_SETTINGS.business, theme: 'x', recentCaptions: [], photos, kind: 'photo' })

test('Groq first, then Claude, then Gemini; every reason is given', async (t) => {
  delete process.env.ANTHROPIC_BASE_URL
  const seen = []
  let up = { groq: true, claude: true }
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    const u = String(url.url || url)
    const name = u.includes('groq') ? 'groq' : u.includes('anthropic') ? 'claude' : 'gemini'
    seen.push([name, opts?.body && JSON.parse(opts.body)])
    if (name === 'groq') return up.groq ? J({ choices: [{ message: { content: JSON.stringify(words) } }] }) : J({ error: { message: 'Rate limit reached' } }, 413)
    if (name === 'claude') return up.claude ? J({ type: 'message', role: 'assistant', stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '', signature: 's' }, { type: 'text', text: JSON.stringify(words) }] }) : J({ type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }, 401)
    return J([{ error: { code: 403, message: 'Permission denied on the service.' } }], 403)
  })
  Object.assign(process.env, { GROQ_API_KEY: ' \n', ANTHROPIC_API_KEY: '', GEMINI_API_KEY: '' })
  assert.equal(aiConfigured(), false)
  await assert.rejects(ask(), /No AI key is set/)
  Object.assign(process.env, { GROQ_API_KEY: ' g ', ANTHROPIC_API_KEY: 'c', GEMINI_API_KEY: 'x' })

  const post = await ask(Array(5).fill(Buffer.from('jpg')))
  assert.equal(post.headlineAr, 'لمعان')
  assert.equal(seen.length, 1)
  assert.equal(seen[0][1].messages[1].content.length, 4) // the text and at most 3 pictures

  up.groq = false
  assert.equal((await ask()).caption, 'Hello')
  assert.deepEqual(seen.map((s) => s[0]), ['groq', 'groq', 'claude'])
  assert.equal(seen[2][1].output_config.format.type, 'json_schema')

  up.claude = false
  await assert.rejects(ask(), (err) => {
    assert.match(err.message, /Groq: error 413, "Rate limit reached"/)
    assert.match(err.message, /Claude: error 401, "invalid x-api-key"/)
    assert.match(err.message, /Google Gemini: error 403, "Permission denied on the service\."/)
    return true
  })
})

test('ready-made words fit Instagram and take turns', () => {
  const posts = [0, 1, 2, 3, 4].map((n) => readyPost(DEFAULT_SETTINGS.business, n))
  assert.equal(new Set(posts.map((p) => p.headline)).size, 4)
  for (const p of posts) assert.ok(p.caption.length < 1500 && p.headlineAr && p.caption.includes('050 779 9698'))
})
