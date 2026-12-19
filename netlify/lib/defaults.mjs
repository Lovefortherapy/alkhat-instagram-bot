// The Instagram bot's starting settings (changed under Settings on the page). Shared by the server and the page.
// Business details are taken from the shop's own posters and videos.
export const DEFAULT_SETTINGS = {
  business: {
    name: 'Al Khat Auto Polishing & Accessories',
    nameAr: 'الخط لتلميع وتركيب زينة السيارات',
    instagram: 'alkhatautopolishing',
    city: 'Saih Al Khor, Khor Fakkan',
    phone: '050 779 9698',
    website: '',
    services: 'Car body polishing\nMirror finish polishing\nEngine bay cleaning\nInterior cleaning (seats, dashboard, doors, centre console)\nCar accessories fitting',
    offer: '',
    about: 'A car polishing and accessories shop in Saih Al Khor, Khor Fakkan (Sharjah, UAE). Customers bring their car to the shop.',
    tone: 'Confident, friendly and premium. Short sentences. A few emojis at most.',
    languages: 'English and Arabic',
    // The poster frame (netlify/lib/poster.mjs), like the shop's own posters.
    posterTitle: 'AL KHAT',
    posterSubtitle: 'AUTO POLISHING',
    posterCall: 'Bring your car in today',
    posterCallAr: 'أحضر سيارتك اليوم',
  },
  // Tuesday 6:00 PM and Thursday 3:30 PM, Dubai time (the person's best times: Tue 5-7 PM, Thu 3-4 PM).
  slots: [{ day: 2, time: '18:00' }, { day: 4, time: '15:30' }],
  timezone: 'Asia/Dubai',
  ahead: 4, // how many upcoming posting times always have a post ready
  posterFrame: true, // put the bot's pictures and uploaded photos in the poster frame
  notifyEmail: '',
}
