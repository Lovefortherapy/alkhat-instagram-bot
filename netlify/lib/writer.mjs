// Writes Instagram posts with Google Gemini. Netlify environment variables:
//   GEMINI_API_KEY       required
//   SOCIAL_WRITER_MODEL  optional, the model for captions (default below)
// Gemini only writes the words. Pictures are never made with AI.
import { GoogleGenAI } from '@google/genai'
import { account } from './account.mjs'
import { LOVE_SCHEMA, LOVE_THEMES, loveSystem } from './love-writer.mjs'

const WRITER_MODEL = () => process.env.SOCIAL_WRITER_MODEL || 'gemini-3.5-flash-lite'
const CALL_TIMEOUT_MS = 90000

// Trimmed: with a blank key the library sends none, and Google only says "Permission denied on the service".
const apiKey = () => (process.env.GEMINI_API_KEY || '').trim()
export const geminiConfigured = () => !!apiKey()
const client = () => new GoogleGenAI({ apiKey: apiKey() })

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
    subtitle_en: { type: 'string' },
    subtitle_ar: { type: 'string' },
  },
  required: ['caption', 'hashtags', 'alt_text', 'headline', 'subtitle_en', 'subtitle_ar'],
}

// kind: 'photo' (a photo of the work), 'reel' (several), 'video' (stills of a video of the work), 'drawn' (Love for Therapy, no photo), 'own' (a finished post or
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
- "headline", "subtitle_en", "subtitle_ar": text for the poster the picture is put in. "headline": 2 to 5 punchy English words, like "BRING BACK THE SHINE" or "CLEAN UNDER THE BONNET" (at most 24 letters). "subtitle_en": the service in 2 to 4 English words, like "Car body polishing". "subtitle_ar": the same service in Arabic, 2 to 4 words.
${kind === 'own'
    ? '- The attached picture is a finished post (or a frame of a video) made by the business: write the caption about what it shows and says. "headline", "subtitle_en" and "subtitle_ar": empty strings.'
    : kind === 'video'
      ? '- The attached pictures are the start, middle and end of one short video the business took of its work. It is posted as a Reel. Write only about what they really show.'
    : kind === 'reel'
      ? '- The attached photos from the business are shown one after the other in a short video (a Reel): write one caption, headline and service that fit all of them. Write only about what they really show.'
      : '- A photo from the business is attached: write about what it really shows. If it does not fit the post type, follow the photo.'}`
}

// Google's own reason for refusing a request: the client library's message leaves it out.
export function geminiError(err) {
  if (!err?.status) return err
  let reason = ''
  try {
    const body = JSON.parse(err.body)
    reason = (Array.isArray(body) ? body[0] : body).error.message
  } catch {}
  const help = err.status === 403 || /API key/i.test(reason) ? ` The bot is using the key that ends in ${apiKey().slice(-4)}. Check that key, and whether its project needs billing, at aistudio.google.com/api-keys.`
    : err.status === 429 ? ' The free limit is used up for now; the bot tries again later.' : ''
  return new Error(`Google Gemini refused the request (${err.status}). ${reason ? `Google says: "${String(reason).slice(0, 400)}"` : 'Google gave no reason.'}${help}`)
}

const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

// Returns { caption, hashtags, altText, headline, subtitleEn, subtitleAr }.
export async function writePost({ business, theme, recentCaptions, photos = [], kind }) {
  const love = account().id === 'love'
  const recent = recentCaptions.slice(0, 8).map((c, i) => `${i + 1}. ${c.slice(0, 300).replace(/\s+/g, ' ')}`).join('\n') || '(none yet)'
  const prompt = `Post type: ${theme}\n\nRecent captions (do not repeat their ideas, hooks or wording):\n${recent}`
  const input = photos.length ? [{ type: 'text', text: prompt }, ...photos.map((p) => ({ type: 'image', data: p.toString('base64'), mime_type: 'image/jpeg' }))] : prompt
  const interaction = await client().interactions.create({
    model: WRITER_MODEL(),
    system_instruction: (love ? loveSystem : system)(business, kind),
    input,
    response_format: { type: 'text', mime_type: 'application/json', schema: love ? LOVE_SCHEMA : SCHEMA },
    store: false,
  }, { timeout: CALL_TIMEOUT_MS }).catch((err) => { throw geminiError(err) })
  const data = JSON.parse(interaction.output_text || '{}')
  if (typeof data.caption !== 'string' || !data.caption.trim()) throw new Error('Gemini wrote no caption')
  return {
    caption: data.caption.trim().slice(0, 1900),
    hashtags: Array.isArray(data.hashtags) ? data.hashtags : [],
    altText: typeof data.alt_text === 'string' ? data.alt_text.trim().slice(0, 300) : '',
    headline: str(data.headline, love ? 90 : 40),
    subtitleEn: str(data.subtitle_en, love ? 110 : 40),
    points: (Array.isArray(data.points) ? data.points : []).map((p) => str(p, 80)).filter(Boolean).slice(0, 4),
    subtitleAr: str(data.subtitle_ar, 40),
  }
}
