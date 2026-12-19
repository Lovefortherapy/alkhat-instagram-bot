// Swaps Netlify Blobs and Gemini for the stand-ins in this folder.
export async function resolve(spec, ctx, next) {
  if (spec === '@netlify/blobs') return { url: new URL('./blobs.mjs', import.meta.url).href, shortCircuit: true }
  if (spec === './writer.mjs' || spec === '../lib/writer.mjs') return { url: new URL('./writer.mjs', import.meta.url).href, shortCircuit: true }
  return next(spec, ctx)
}
