// The Instagram bot's starting settings (changed under Settings on the page). Shared by the server and the page.
export const DEFAULT_SETTINGS = {
  business: {
    name: 'Alkhat Auto Polishing',
    instagram: 'alkhatautopolishing',
    city: 'Dubai',
    phone: '',
    website: '',
    services: 'Car polishing\nPaint correction (swirl and scratch removal)\nCeramic coating\nInterior and exterior detailing',
    offer: '',
    about: '',
    tone: 'Confident, friendly and premium. Short sentences. A few emojis at most.',
    languages: 'English and Arabic',
  },
  // Tuesday 6:00 PM and Thursday 3:30 PM, Dubai time (the person's best times: Tue 5-7 PM, Thu 3-4 PM).
  slots: [{ day: 2, time: '18:00' }, { day: 4, time: '15:30' }],
  timezone: 'Asia/Dubai',
  ahead: 4, // how many upcoming posting times always have a post ready
  notifyEmail: '',
}
