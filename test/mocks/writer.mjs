// Stand-in for netlify/lib/writer.mjs (tests only): no Gemini calls.
export const THEMES = ['A', 'B']
export const nextTheme = () => 'A'
export const geminiConfigured = () => true
export const writePost = async ({ photo }) => ({ caption: 'Hello' + (photo ? ' photo' : ''), hashtags: ['car care', 'Dubai'], altText: 'alt', imagePrompt: 'x' })
export const makeImage = async () => Buffer.from([0xff, 0xd8, 0xff, 1])
