// Posting times for the Instagram bot, in the business's own time zone (default Dubai, UTC+4).
// Used by the server (netlify/functions) and the page (src/app.js).
//
// A slot is { day, time }: day 0 = Sunday … 6 = Saturday, time "HH:MM" in that time zone.

export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/
export const isTime = (value) => typeof value === 'string' && TIME_RE.test(value)

export function validZone(zone) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone })
    return true
  } catch {
    return false
  }
}

// The wall clock in `zone` at instant `ms`: { y, m, d, hh, mm }.
function wallClock(ms, zone) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).formatToParts(new Date(ms)).map((p) => [p.type, p.value]))
  return { y: +parts.year, m: +parts.month, d: +parts.day, hh: +parts.hour % 24, mm: +parts.minute }
}

// How far `zone` is ahead of UTC at instant `ms`, in milliseconds.
function zoneOffset(ms, zone) {
  const w = wallClock(ms, zone)
  return Date.UTC(w.y, w.m - 1, w.d, w.hh, w.mm) - Math.floor(ms / 60000) * 60000
}

// The UTC instant of a wall-clock time in `zone` (checked twice, for daylight-saving changes).
export function zonedToUtc(y, m, d, time, zone) {
  const [hh, mm] = time.split(':').map(Number)
  const guess = Date.UTC(y, m - 1, d, hh, mm)
  const first = guess - zoneOffset(guess, zone)
  return guess - zoneOffset(first, zone)
}

// The next `count` posting times after `fromMs`, as ISO strings (UTC), earliest first.
export function nextSlots(slots, zone, fromMs, count) {
  const valid = (slots || []).filter((s) => Number.isInteger(s?.day) && s.day >= 0 && s.day <= 6 && isTime(s.time))
  if (!valid.length || count <= 0) return []
  const today = wallClock(fromMs, zone)
  const out = []
  for (let i = 0; out.length < count && i < 400; i++) {
    const date = new Date(Date.UTC(today.y, today.m - 1, today.d + i))
    const weekday = date.getUTCDay()
    const times = valid.filter((s) => s.day === weekday).map((s) => s.time).sort()
    for (const time of times) {
      const at = zonedToUtc(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate(), time, zone)
      if (at > fromMs && out.length < count) out.push(new Date(at).toISOString())
    }
  }
  return out
}

export const isDay = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value))

// The next `count` posting times of an account after `fromMs`, all after the day settings.startAfter
// (the days up to it are already scheduled on Instagram by the person).
export function upcomingSlots(settings, fromMs, count) {
  let from = fromMs
  if (isDay(settings.startAfter)) {
    const [y, m, d] = settings.startAfter.split('-').map(Number)
    from = Math.max(from, zonedToUtc(y, m, d + 1, '00:00', settings.timezone) - 1)
  }
  return nextSlots(settings.slots, settings.timezone, from, count)
}

// The day (YYYY-MM-DD) of an instant in `zone`.
export const localDay = (iso, zone) => new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(new Date(iso))

// "Tue 22 Dec, 6:00 PM" in the business's time zone.
export const slotLabel = (iso, zone) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: zone, weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(iso))
