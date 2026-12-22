// Background music for Al Khat's Reels, a different track each time.
//
// The tracks are from Mixkit (Stock Music Free License: free for commercial social media posts and
// ads, no credit needed; not for TV, radio, games or CDs). They are downloaded when a Reel is made
// instead of being kept in this public repository. If that fails, the music of the shop's own
// polishing Reel (netlify/audio/reel.m4a) is used.
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'

// `from`: seconds into the track where the beat is at full strength.
export const TRACKS = [
  { id: 836, name: "Let's Move, Michael Ramir C.", from: 16 }, // house
  { id: 1085, name: "I'm All Heart, Michael Ramir C.", from: 12 }, // funk rock, cars
  { id: 235, name: 'Try Me, Arulo', from: 12 }, // trap
  { id: 1135, name: 'Dare Me, Michael Ramir C.', from: 16 }, // driving rock, cars
  { id: 371, name: 'Cat Walk, Arulo', from: 28 }, // house
  { id: 1188, name: 'On Parole, Michael Ramir C.', from: 0 }, // funk rock, cars
]

// Returns { file, from }, or null when there is no music at all.
export async function getMusic(turn, dir, fallback) {
  const track = TRACKS[turn % TRACKS.length]
  try {
    const res = await fetch(`https://assets.mixkit.co/music/${track.id}/${track.id}.mp3`, { signal: AbortSignal.timeout(25000) })
    if (!res.ok || !/^audio\//.test(res.headers.get('content-type') || '')) throw new Error(`HTTP ${res.status}`)
    const file = join(dir, 'music.mp3')
    await writeFile(file, Buffer.from(await res.arrayBuffer()))
    return { file, from: track.from }
  } catch (err) {
    console.error('Getting the music failed', track.name, err)
    return fallback ? { file: fallback, from: 0 } : null
  }
}
