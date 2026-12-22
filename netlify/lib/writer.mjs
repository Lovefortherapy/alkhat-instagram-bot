// Writes Instagram posts with Google Gemini. Netlify environment variables:
//   GEMINI_API_KEY       required; use a key from a paid (billing-enabled) Gemini project
//   SOCIAL_WRITER_MODEL  optional, the model for captions (default below)
//   SOCIAL_IMAGE_MODEL   optional, the model for pictures (default below, "Nano Banana 2")
// A post uses a photo the business uploaded when one is unused; only otherwise is a picture made
// with AI. AI pictures never show text, logos, number plates or faces, and their captions never
// claim the car in the picture is a customer's car.
import { GoogleGenAI } from '@google/genai'
import { toJpeg } from './jpeg.mjs'
import { account } from './account.mjs'
import { LOVE_SCHEMA, LOVE_THEMES, loveSystem } from './love-writer.mjs'

const WRITER_MODEL = () => process.env.SOCIAL_WRITER_MODEL || 'gemini-3.5-flash-lite'
const IMAGE_MODEL = () => process.env.SOCIAL_IMAGE_MODEL || 'gemini-3.1-flash-image'
const CALL_TIMEOUT_MS = 90000

export const geminiConfigured = () => !!process.env.GEMINI_API_KEY
const client = () => new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY })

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
    image_prompt: { type: 'string' },
    headline: { type: 'string' },
    subtitle_en: { type: 'string' },
    subtitle_ar: { type: 'string' },
  },
  required: ['caption', 'hashtags', 'alt_text', 'image_prompt', 'headline', 'subtitle_en', 'subtitle_ar'],
}

// kind: 'ai' (the bot makes the picture), 'photo' (a photo of the work), 'own' (a finished post or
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
    ? '- The attached picture is a finished post (or a frame of a video) made by the business: write the caption about what it shows and says. "image_prompt", "headline", "subtitle_en" and "subtitle_ar": empty strings.'
    : kind === 'photo'
    ? '- A photo from the business is attached: write about what it really shows. "image_prompt": an empty string.'
    : `- "image_prompt": an English description of one striking photorealistic picture for the post, in portrait format: a close-up or detail shot of glossy car paint, a polishing machine at work, water beading on coated paint, a spotless interior, or similar. It must not contain any text, letters, logos, brand names, number plates, or people's faces.
- The picture is made with AI, so the caption must not say it shows a customer's car or the business's own work.`}`
}

const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

// Returns { caption, hashtags, altText, imagePrompt, headline, subtitleEn, subtitleAr }.
export async function writePost({ business, theme, recentCaptions, photo, kind }) {
  const love = account().id === 'love'
  const recent = recentCaptions.slice(0, 8).map((c, i) => `${i + 1}. ${c.slice(0, 300).replace(/\s+/g, ' ')}`).join('\n') || '(none yet)'
  const prompt = `Post type: ${theme}\n\nRecent captions (do not repeat their ideas, hooks or wording):\n${recent}`
  const input = photo ? [{ type: 'text', text: prompt }, { type: 'image', data: photo.toString('base64'), mime_type: 'image/jpeg' }] : prompt
  const interaction = await client().interactions.create({
    model: WRITER_MODEL(),
    system_instruction: (love ? loveSystem : system)(business, kind || (photo ? 'photo' : 'ai')),
    input,
    response_format: { type: 'text', mime_type: 'application/json', schema: love ? LOVE_SCHEMA : SCHEMA },
    store: false,
  }, { timeout: CALL_TIMEOUT_MS })
  const data = JSON.parse(interaction.output_text || '{}')
  if (typeof data.caption !== 'string' || !data.caption.trim()) throw new Error('Gemini wrote no caption')
  return {
    caption: data.caption.trim().slice(0, 1900),
    hashtags: Array.isArray(data.hashtags) ? data.hashtags : [],
    altText: typeof data.alt_text === 'string' ? data.alt_text.trim().slice(0, 300) : '',
    imagePrompt: str(data.image_prompt, 1500),
    headline: str(data.headline, love ? 90 : 40),
    subtitleEn: str(data.subtitle_en, love ? 110 : 40),
    points: (Array.isArray(data.points) ? data.points : []).map((p) => str(p, 80)).filter(Boolean).slice(0, 4),
    subtitleAr: str(data.subtitle_ar, 40),
  }
}

// Makes a 4:5 portrait picture and returns it as JPEG bytes (Instagram only takes JPEG).
export async function makeImage(imagePrompt) {
  const prompt = `${imagePrompt}\n\nPhotorealistic, professional automotive photography in a bright, clean detailing studio, rich reflections, premium look. No text, no letters, no logos, no number plates, no faces.`
  const response = await client().models.generateContent({
    model: IMAGE_MODEL(),
    contents: prompt,
    config: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: '4:5', imageSize: '1K' }, httpOptions: { timeout: CALL_TIMEOUT_MS } },
  })
  const part = (response.candidates?.[0]?.content?.parts || []).find((p) => p.inlineData?.data)
  if (!part) throw new Error('Gemini made no picture')
  return toJpeg(Buffer.from(part.inlineData.data, 'base64'), part.inlineData.mimeType)
}
