// Stand-in for netlify/lib/writer.mjs (tests only): no Gemini calls.
import { readFileSync } from 'node:fs'

export const THEMES = ['A', 'B']
export const nextTheme = () => 'A'
export const geminiConfigured = () => true
export const writePost = async ({ photo, kind }) => ({
  caption: kind === 'own' ? 'Caption for your post' : 'Hello' + (photo ? ' photo' : ''),
  hashtags: ['car care', 'Dubai'], altText: 'alt', imagePrompt: 'x', headline: 'Bring back the shine', subtitleEn: 'Car body polishing', subtitleAr: 'رجّع لمعة سيارتك',
})
export const makeImage = async () => readFileSync(new URL('./photo.jpg', import.meta.url))
