// Writes the words of Instagram posts with AI. Pictures are never made with AI. The AIs that have a key
// are tried in this order until one answers (Netlify environment variables):
//   GROQ_API_KEY       Groq (free plan)
//   ANTHROPIC_API_KEY  Claude. Netlify sets this and ANTHROPIC_BASE_URL itself (AI Gateway, paid with
//                      Netlify credits) unless there is a key of your own
//   GEMINI_API_KEY     Google Gemini
// SOCIAL_WRITER_MODEL is an optional other Gemini model. When none answers, Al Khat's posts get
// ready-made words (readyPost), so its photos and videos still become posts.
import Anthropic from '@anthropic-ai/sdk'
import { GoogleGenAI } from '@google/genai'
import { account } from './account.mjs'
import { LOVE_SCHEMA, LOVE_THEMES, loveSystem } from './love-writer.mjs'

const CALL_TIMEOUT_MS = 90000
// Trimmed: with a blank key Google only says "Permission denied on the service".
const key = (name) => (process.env[name] || '').trim()

// Each returns the answer as JSON text. `photos` are JPEG bytes.
const AIS = [
  { name: 'Groq', key: 'GROQ_API_KEY', ask: askGroq },
  { name: 'Claude', key: 'ANTHROPIC_API_KEY', ask: askClaude },
  { name: 'Google Gemini', key: 'GEMINI_API_KEY', ask: askGemini },
]
export const aiConfigured = () => AIS.some((ai) => key(ai.key))

async function askGroq({ system, prompt, photos, schema }) {
  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { authorization: `Bearer ${key('GROQ_API_KEY')}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      model: 'qwen/qwen3.8-27b', // reads at most 3 pictures
      messages: [
        { role: 'system', content: `${system}\n\nAnswer only with a JSON object that fits this JSON schema:\n${JSON.stringify(schema)}` },
        { role: 'user', content: [{ type: 'text', text: prompt }, ...photos.slice(0, 3).map((p) => ({ type: 'image_url', image_url: { url: `data:image/jpeg;base64,${p.toString('base64')}` } }))] },
      ],
      response_format: { type: 'json_object' },
      max_completion_tokens: 4000,
    }),
    signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
  })
  const body = await res.text()
  if (!res.ok) throw Object.assign(new Error('refused'), { status: res.status, body })
  return JSON.parse(body).choices?.[0]?.message?.content
}

async function askClaude({ system, prompt, photos, schema }) {
  const client = new Anthropic({ apiKey: key('ANTHROPIC_API_KEY'), timeout: CALL_TIMEOUT_MS, maxRetries: 1 })
  const message = await client.messages.create({
    model: 'claude-haiku-5-5', // the smallest Claude: a caption costs a fraction of a cent
    max_tokens: 8000,
    system,
    messages: [{ role: 'user', content: [...photos.map((p) => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: p.toString('base64') } })), { type: 'text', text: prompt }] }],
    output_config: { effort: 'low', format: { type: 'json_schema', schema: { ...schema, additionalProperties: false } } },
  })
  if (message.stop_reason !== 'end_turn') throw new Error(`stopped early (${message.stop_reason})`)
  return message.content.find((b) => b.type === 'text')?.text
}

async function askGemini({ system, prompt, photos, schema }) {
  const input = photos.length ? [{ type: 'text', text: prompt }, ...photos.map((p) => ({ type: 'image', data: p.toString('base64'), mime_type: 'image/jpeg' }))] : prompt
  const interaction = await new GoogleGenAI({ apiKey: key('GEMINI_API_KEY') }).interactions.create({
    model: process.env.SOCIAL_WRITER_MODEL || 'gemini-3.5-flash-lite',
    system_instruction: system,
    input,
    response_format: { type: 'text', mime_type: 'application/json', schema },
    store: false,
  }, { timeout: CALL_TIMEOUT_MS })
  return interaction.output_text
}

// Why an AI did not answer, in its own words where it gives them (the libraries' messages can leave them out).
export function reason(err) {
  let said = err?.error?.error?.message
  try {
    const body = JSON.parse(err.body)
    said = (Array.isArray(body) ? body[0] : body).error.message
  } catch {}
  return `${err?.status ? `error ${err.status}, ` : ''}"${String(said || err?.message || err).slice(0, 300)}"`
}

// Kinds of post, taken in turn (the one used longest ago comes next).
export const THEMES = [
  'Showcase: the deep gloss and mirror finish after a car body polish',
  'Service spotlight: engine bay cleaning ("clean under the bonnet")',
  'Service spotlight: interior cleaning (seats, dashboard, doors, centre console)',
  'Care tip: keeping paint glossy in the UAE sun, heat, salt air and dust',
  'Myth or fact about car paint, polishing or waxing',
  'Service spotlight: car accessories fitting',
  'Booking reminder: get the car ready for the weekend, an event or selling it',
]

export function nextTheme(recent) {
  const lastUsed = new Map()
  recent.forEach((p, i) => { if (p.theme && !lastUsed.has(p.theme)) lastUsed.set(p.theme, i) })
  // recent is newest first: an unused theme comes first, then the one with the largest index.
  return [...(account().id === 'love' ? LOVE_THEMES : THEMES)].sort((a, b) => (lastUsed.get(b) ?? 1e9) - (lastUsed.get(a) ?? 1e9))[0]
}

const SCHEMA = {
  type: 'object',
  properties: {
    caption: { type: 'string' },
    hashtags: { type: 'array', items: { type: 'string' } },
    alt_text: { type: 'string' },
    headline: { type: 'string' },
    headline_ar: { type: 'string' },
    subtitle_en: { type: 'string' },
    subtitle_ar: { type: 'string' },
  },
  required: ['caption', 'hashtags', 'alt_text', 'headline', 'headline_ar', 'subtitle_en', 'subtitle_ar'],
}

// kind: 'photo' (a photo of the work), 'reel' (several), 'grid' (four on one poster), 'video' (stills of a video of the work), 'drawn' (Love for Therapy, no photo), 'own' (a finished post or
// a frame of a video the shop made, which already has its own text).
function system(business, kind) {
  return `You write Instagram posts for a car care business. Posts must make people want to book.
Business details (the only facts you may use):
- Name: ${business.name}${business.nameAr ? ` (Arabic: ${business.nameAr})` : ''}
- Instagram: @${business.instagram}
- City / area: ${business.city || 'not given'}
- Phone / WhatsApp: ${business.phone || 'not given'}
- Website: ${business.website || 'not given'}
- Services:
${business.services || 'not given'}
- Current offer: ${business.offer || 'none: do not mention any offer, discount or price'}
- About: ${business.about || 'not given'}
Tone: ${business.tone}

Rules:
- "caption": in ${business.languages}. If two languages are asked for, write the caption fully in the first, then a blank line, then the same message in the second. 60 to 130 words per language. Open with a strong first line (a hook). End with a clear call to action: book by direct message${business.phone ? ' or the phone number' : ''}${business.website ? ' or the website' : ''}.
- Never invent prices, discounts, guarantees, awards, years in business, customer names, reviews or any fact that is not in the business details.
- Do not put hashtags inside the caption.
- "hashtags": 10 to 18 hashtags without the # sign, a mix of broad car care tags and local ones for ${business.city || 'the city'}, plus one with the business name. No spaces inside a hashtag.
- "alt_text": one sentence describing the picture for people who cannot see it.
- "headline", "headline_ar", "subtitle_en", "subtitle_ar": text for the poster or video the picture is put in. "headline": 2 to 5 punchy English words, like "BRING BACK THE SHINE" or "CLEAN UNDER THE BONNET" (at most 24 letters). "headline_ar": the headline in Arabic, 2 to 5 words. "subtitle_en": the service in 2 to 4 English words, like "Car body polishing". "subtitle_ar": the same service in Arabic, 2 to 4 words.
${kind === 'own'
    ? '- The attached picture is a finished post (or a frame of a video) made by the business: write the caption about what it shows and says. "headline", "headline_ar", "subtitle_en" and "subtitle_ar": empty strings.'
    : kind === 'video'
      ? '- The attached pictures are the start, middle and end of one short video the business took of its work. It is posted as a Reel. Write only about what they really show.'
    : kind === 'grid'
      ? '- The attached photos from the business are shown together on one poster: write one caption, headline and service that fit all of them. Write only about what they really show.'
    : kind === 'reel'
      ? '- The attached photos from the business are shown one after the other in a short video (a Reel): write one caption, headline and service that fit all of them. Write only about what they really show.'
      : '- A photo from the business is attached: write about what it really shows. If it does not fit the post type, follow the photo.'}`
}

const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

// Returns { caption, hashtags, altText, headline, headlineAr, subtitleEn, subtitleAr, points }.
export async function writePost({ business, theme, recentCaptions, photos = [], kind }) {
  const love = account().id === 'love'
  const recent = recentCaptions.slice(0, 8).map((c, i) => `${i + 1}. ${c.slice(0, 300).replace(/\s+/g, ' ')}`).join('\n') || '(none yet)'
  const prompt = `Post type: ${theme}\n\nRecent captions (do not repeat their ideas, hooks or wording):\n${recent}`
  const request = { system: (love ? loveSystem : system)(business, kind), prompt, photos, schema: love ? LOVE_SCHEMA : SCHEMA }
  const problems = []
  let data
  for (const ai of AIS.filter((a) => key(a.key))) {
    try {
      const answer = JSON.parse((await ai.ask(request)) || '{}')
      if (typeof answer.caption !== 'string' || !answer.caption.trim()) throw new Error('it wrote no caption')
      data = answer
      break
    } catch (err) {
      console.error(`${ai.name} wrote nothing`, err)
      problems.push(`${ai.name}: ${reason(err)}`)
    }
  }
  if (!data) throw new Error(problems.length ? `No AI could write the words. ${problems.join(' ')}` : 'No AI key is set in Netlify.')
  return {
    caption: data.caption.trim().slice(0, 1900),
    hashtags: Array.isArray(data.hashtags) ? data.hashtags : [],
    altText: typeof data.alt_text === 'string' ? data.alt_text.trim().slice(0, 300) : '',
    headline: str(data.headline, love ? 90 : 40),
    subtitleEn: str(data.subtitle_en, love ? 110 : 40),
    points: (Array.isArray(data.points) ? data.points : []).map((p) => str(p, 80)).filter(Boolean).slice(0, 4),
    subtitleAr: str(data.subtitle_ar, 40),
    headlineAr: str(data.headline_ar, 40),
  }
}
