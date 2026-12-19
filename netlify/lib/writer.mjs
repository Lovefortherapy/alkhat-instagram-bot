// Writes Instagram posts with Google Gemini. Netlify environment variables:
//   GEMINI_API_KEY       required; use a key from a paid (billing-enabled) Gemini project
//   SOCIAL_WRITER_MODEL  optional, the model for captions (default below)
//   SOCIAL_IMAGE_MODEL   optional, the model for pictures (default below, "Nano Banana 2")
// A post uses a photo the business uploaded when one is unused; only otherwise is a picture made
// with AI. AI pictures never show text, logos, number plates or faces, and their captions never
// claim the car in the picture is a customer's car.
import { GoogleGenAI } from '@google/genai'
import jpeg from 'jpeg-js'
import { PNG } from 'pngjs'

const WRITER_MODEL = () => process.env.SOCIAL_WRITER_MODEL || 'gemini-3.5-flash-lite'
const IMAGE_MODEL = () => process.env.SOCIAL_IMAGE_MODEL || 'gemini-3.1-flash-image'
const CALL_TIMEOUT_MS = 90000

export const geminiConfigured = () => !!process.env.GEMINI_API_KEY
const client = () => new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY })

// Kinds of post, taken in turn (the one used longest ago comes next).
export const THEMES = [
  'Showcase: the deep gloss and mirror finish after a polish',
  'Care tip: how to keep paint looking new in the local climate (sun, heat, sand and dust)',
  'Service spotlight: one service explained simply, and who it is for',
  'Myth or fact about car paint, polishing, waxing or ceramic coating',
  'Why choose us: care, attention to detail, quality products',
  'Booking reminder: get the car ready for the weekend, an event or selling it',
]

export function nextTheme(recent) {
  const lastUsed = new Map()
  recent.forEach((p, i) => { if (p.theme && !lastUsed.has(p.theme)) lastUsed.set(p.theme, i) })
  // recent is newest first: an unused theme comes first, then the one with the largest index.
  return [...THEMES].sort((a, b) => (lastUsed.get(b) ?? 1e9) - (lastUsed.get(a) ?? 1e9))[0]
}

const SCHEMA = {
  type: 'object',
  properties: {
    caption: { type: 'string' },
    hashtags: { type: 'array', items: { type: 'string' } },
    alt_text: { type: 'string' },
    image_prompt: { type: 'string' },
  },
  required: ['caption', 'hashtags', 'alt_text', 'image_prompt'],
}

function system(business, hasPhoto) {
  return `You write Instagram posts for a car care business. Posts must make people want to book.
Business details (the only facts you may use):
- Name: ${business.name}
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
${hasPhoto
    ? '- A photo from the business is attached: write about what it really shows. "image_prompt": an empty string.'
    : `- "image_prompt": an English description of one striking photorealistic picture for the post, in portrait format: a close-up or detail shot of glossy car paint, a polishing machine at work, water beading on coated paint, a spotless interior, or similar. It must not contain any text, letters, logos, brand names, number plates, or people's faces.
- The picture is made with AI, so the caption must not say it shows a customer's car or the business's own work.`}`
}

// Returns { caption, hashtags, altText, imagePrompt }.
export async function writePost({ business, theme, recentCaptions, photo }) {
  const recent = recentCaptions.slice(0, 8).map((c, i) => `${i + 1}. ${c.slice(0, 300).replace(/\s+/g, ' ')}`).join('\n') || '(none yet)'
  const prompt = `Post type: ${theme}\n\nRecent captions (do not repeat their ideas, hooks or wording):\n${recent}`
  const input = photo ? [{ type: 'text', text: prompt }, { type: 'image', data: photo.toString('base64'), mime_type: 'image/jpeg' }] : prompt
  const interaction = await client().interactions.create({
    model: WRITER_MODEL(),
    system_instruction: system(business, !!photo),
    input,
    response_format: { type: 'text', mime_type: 'application/json', schema: SCHEMA },
    store: false,
  }, { timeout: CALL_TIMEOUT_MS })
  const data = JSON.parse(interaction.output_text || '{}')
  if (typeof data.caption !== 'string' || !data.caption.trim()) throw new Error('Gemini wrote no caption')
  return {
    caption: data.caption.trim().slice(0, 1900),
    hashtags: Array.isArray(data.hashtags) ? data.hashtags : [],
    altText: typeof data.alt_text === 'string' ? data.alt_text.trim().slice(0, 300) : '',
    imagePrompt: typeof data.image_prompt === 'string' ? data.image_prompt.trim() : '',
  }
}

// Makes a 4:5 portrait picture and returns it as JPEG bytes (Instagram only takes JPEG).
export async function makeImage(imagePrompt) {
  const prompt = `${imagePrompt}\n\nPhotorealistic, professional automotive photography, rich reflections, premium look. No text, no letters, no logos, no number plates, no faces.`
  const response = await client().models.generateContent({
    model: IMAGE_MODEL(),
    contents: prompt,
    config: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: '4:5', imageSize: '1K' }, httpOptions: { timeout: CALL_TIMEOUT_MS } },
  })
  const part = (response.candidates?.[0]?.content?.parts || []).find((p) => p.inlineData?.data)
  if (!part) throw new Error('Gemini made no picture')
  return toJpeg(Buffer.from(part.inlineData.data, 'base64'), part.inlineData.mimeType)
}

export function toJpeg(bytes, mimeType = '') {
  if (mimeType === 'image/jpeg' || (bytes[0] === 0xff && bytes[1] === 0xd8)) return bytes
  const png = PNG.sync.read(bytes)
  return Buffer.from(jpeg.encode({ data: png.data, width: png.width, height: png.height }, 90).data)
}
