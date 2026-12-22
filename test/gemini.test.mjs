// What the page says when Google refuses a request (a wrong or blocked key, no free tier, a used-up limit).
import test from 'node:test'
import assert from 'node:assert/strict'
import { geminiConfigured, geminiError, writePost } from '../netlify/lib/writer.mjs'

test('the reason Google gives is shown', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify([{ error: { code: 403, status: 'PERMISSION_DENIED', message: 'Your API key was reported as leaked.' } }]), { status: 403, headers: { 'content-type': 'application/json' } }))
  process.env.GEMINI_API_KEY = ' \n'
  assert.equal(geminiConfigured(), false)
  process.env.GEMINI_API_KEY = ' test-key-1234\n'
  await assert.rejects(writePost({ business: {}, theme: 'x', recentCaptions: [], kind: 'photo' }), /\(403\)\. Google says: "Your API key was reported as leaked\." The bot is using the key that ends in 1234\./)
  assert.match(geminiError({ status: 500, body: 'oops' }).message, /gave no reason/)
  const other = new Error('Gemini wrote no caption')
  assert.equal(geminiError(other), other)
})
