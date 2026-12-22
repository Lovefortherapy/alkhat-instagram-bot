// Stand-in for netlify/lib/writer.mjs (tests only): no Gemini calls.
export const THEMES = ['A', 'B']
export const nextTheme = () => 'A'
export const geminiConfigured = () => true
export const writePost = async ({ photos = [], kind }) => ({
  caption: kind === 'own' ? 'Caption for your post' : 'Hello' + (photos.length ? ` ${photos.length} photo` : ''),
  hashtags: ['car care', 'Dubai'], altText: 'alt', headline: 'Bring back the shine', subtitleEn: 'Car body polishing', subtitleAr: 'رجّع لمعة سيارتك',
})
