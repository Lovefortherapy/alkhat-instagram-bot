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
  startAfter: '2027-01-18', // the bot's posts come after this day: the shop scheduled everything up to it on Instagram itself
  ahead: 4, // how many upcoming posting times always have a post ready
  posterFrame: true, // put the bot's pictures and uploaded photos in the poster frame
  notifyEmail: '',
}

// Love for Therapy. Business details are taken from https://lovefortherapy.com.
export const LOVE_SETTINGS = {
  business: {
    name: 'Love for Therapy',
    nameAr: '',
    instagram: '', // not known yet: filled in under Settings
    city: 'UAE, online and in person',
    phone: '',
    website: 'https://lovefortherapy.com',
    services: 'Individual Therapy (adults and young people)\nMarriage Counselling (couples)\nBehaviour Support (children, teens and families)\nADHD and Neurodivergence Support\nParent and Caregiver Guidance\nInitial Consultation (a short first conversation, online)',
    offer: '',
    about: 'A calm, confidential, judgement-free space for therapy, online or in person. The therapist is Steffi Susan Benjamin: Master\'s degree in Psychology of Mental Health from the University of Edinburgh, ABA certification, CDA Licensed Behaviour Analyst. The website also has free affirmations and a private journal.',
    tone: 'Warm, gentle and hopeful. Plain words, short sentences, no jargon. One or two soft emojis at most.',
    languages: 'English',
    posterTitle: 'Love for Therapy',
    posterSubtitle: '',
    posterCall: 'Book a session',
    posterCallAr: '',
  },
  slots: [{ day: 3, time: '19:00' }], // once a week: Wednesday 7:00 PM, Dubai time
  timezone: 'Asia/Dubai',
  startAfter: '2026-12-24', // scheduled on Instagram by hand up to this day
  ahead: 3,
  posterFrame: true,
  notifyEmail: '',
}

// The Instagram accounts the bot runs. `store` is the Blobs store with the account's settings,
// connection and posts (Al Khat keeps the original one). `ui` is wording for the page.
export const ACCOUNTS = [
  {
    id: 'alkhat',
    label: 'Al Khat',
    store: 'bot',
    starterDone: true, // the shop scheduled its planned posts on Instagram itself: the bot removes and no longer offers them
    defaults: DEFAULT_SETTINGS,
    ui: {
      starter: 'Your 4 Reels (polishing, Christmas, mirror finish, interior) and 5 posters, with captions in English and Arabic. They go in the queue as drafts for the next posting times, with the Christmas Reel on the last one before Christmas. Nothing is posted until you approve each one.',
      photosTitle: 'Photos and videos of your work',
      photos: 'Upload photos and videos of cars you worked on. Each video becomes a Reel (its first 40 seconds, in your own design, with a different music track each time instead of its own sound). Photos become a poster (one photo) or a Reel (3 to 5 photos), in turn. The bot adds your name, phone number and location, and writes the caption. Upload photos of the same car together, so they land in the same Reel.',
      noPhotos: 'Nothing here yet. The bot waits for your photos and videos before it makes new posts.',
      upload: '＋ Upload photos or videos',
      clips: true,
      tags: '#AlKhatAutoPolishing #KhorFakkan',
      frame: 'Put my photos in the Al Khat poster designs',
    },
  },
  {
    id: 'love',
    label: 'Love for Therapy',
    store: 'bot-love',
    defaults: LOVE_SETTINGS,
    ui: {
      starter: 'Your 3 Reels and 5 posters, with captions. They go in the queue as drafts, one a week. Nothing is posted until you approve each one.',
      photosTitle: 'Photos (optional)',
      photos: 'The bot draws its own calm posters, so photos are not needed. If you add some (your room, a plant, a cup of tea), it puts them in a poster. Never upload a photo of a client or of client notes.',
      noPhotos: 'No photos yet. That is fine: the bot draws its own posters.',
      upload: '＋ Upload photos',
      tags: '#LoveForTherapy #MentalHealthUAE',
      frame: 'Put my photos in the Love for Therapy poster',
    },
  },
]
