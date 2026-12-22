// The shop's own planned posts (4 Reels and 5 posters), in public/starter. "Load your planned
// posts" on the page adds them as drafts for the next posting times, in this order. Nothing is
// posted until each one is approved. `latest` (YYYY-MM-DD, local) keeps the Christmas Reel before
// Christmas: it takes the last free posting time on or before that day, or is left out.
import { LOVE_STARTER } from './starter-love.mjs'

const TAGS = ['#AlKhatAutoPolishing', '#KhorFakkan', '#خورفكان', '#Sharjah', '#الشارقة', '#UAE', '#CarPolishing', '#تلميع_سيارات', '#CarDetailing', '#CarCare']

export const STARTER = [
  {
    id: 'reel-polishing',
    mediaType: 'video',
    mediaPath: '/starter/polishing.mp4',
    coverPath: '/starter/polishing-cover.jpg',
    theme: 'Your Reel: Does your paint still shine?',
    caption: `Does your paint still shine? ✨
Red, white or grey, Nissan, Lexus or Toyota: every colour gets its gloss back at Al Khat.

Bring your car in today 📍 Saih Al Khor, Khor Fakkan
📞 050 779 9698

هل ما زالت سيارتك تلمع؟ ✨
أحمر، أبيض أو رمادي: كل لون يرجع له لمعانه عند الخط لتلميع السيارات.

أحضر سيارتك اليوم 📍 سيح الخور، خورفكان
📞 050 779 9698`,
    hashtags: [...TAGS, '#PaintCorrection', '#CarShine', '#Reels'],
    altText: 'Short video of polished red, white and grey cars at Al Khat Auto Polishing in Khor Fakkan.',
  },
  {
    id: 'reel-christmas',
    mediaType: 'video',
    mediaPath: '/starter/christmas.mp4',
    coverPath: '/starter/christmas-cover.jpg',
    latest: '2026-12-25',
    theme: 'Your Reel: Merry Christmas',
    caption: `Merry Christmas from all of us at Al Khat 🎄
To: your car. From: Al Khat 🎁 Now polish the sleigh.

Bring your car in before Christmas 📍 Saih Al Khor, Khor Fakkan
📞 050 779 9698

عيد ميلاد مجيد من الخط 🎄
إلى: سيارتك. من: الخط 🎁

أحضر سيارتك قبل الكريسماس 📍 سيح الخور، خورفكان
📞 050 779 9698`,
    hashtags: [...TAGS, '#MerryChristmas', '#ChristmasGift', '#Reels'],
    altText: 'Christmas video from Al Khat Auto Polishing: a gift-wrapped card, a glossy red car and the shop in Khor Fakkan.',
  },
  {
    id: 'reel-mirror-finish',
    mediaType: 'video',
    mediaPath: '/starter/mirror-finish.mp4',
    coverPath: '/starter/mirror-finish-cover.jpg',
    theme: 'Your Reel: Mirror finish',
    caption: `Mirror finish 🪞 Porsche 911, Ford F-150, Land Cruiser: look at those reflections.

Auto polishing in Khor Fakkan. Find us in Saih Al Khor.
📞 050 779 9698

لمعان كالمرآة 🪞 بورش 911، فورد F-150، لاندكروزر: شوف الانعكاسات!

تلميع السيارات في خورفكان. زورونا في سيح الخور.
📞 050 779 9698`,
    hashtags: [...TAGS, '#MirrorFinish', '#Porsche911', '#LandCruiser', '#Reels'],
    altText: 'Video of a Porsche 911, Ford F-150 and Land Cruiser with mirror-finish paint under hexagon lights.',
  },
  {
    id: 'reel-interior',
    mediaType: 'video',
    mediaPath: '/starter/interior.mp4',
    coverPath: '/starter/interior-cover.jpg',
    theme: 'Your Reel: When did you last clean inside?',
    caption: `When did you last clean inside your car? 🧽
Seats, doors, console: we clean it all, so it feels new again.

Bring your car in today 📍 Saih Al Khor, Khor Fakkan
📞 050 779 9698

متى آخر مرة نظّفت سيارتك من الداخل؟ 🧽
المقاعد، الأبواب، الكونسول: ننظف كل شيء لترجع كأنها جديدة.

أحضر سيارتك اليوم 📍 سيح الخور، خورفكان
📞 050 779 9698`,
    hashtags: [...TAGS, '#InteriorCleaning', '#تنظيف_داخلي', '#Reels'],
    altText: 'Video of a car interior with red leather seats, doors and centre console being cleaned.',
  },
  {
    id: 'poster-shine',
    mediaType: 'image',
    mediaPath: '/starter/poster-shine.jpg',
    theme: 'Your poster: Bring back the shine',
    caption: `Bring back the shine ✨ Car body polishing that makes your paint look new again.

Bring your car in today 📍 Saih Al Khor, Khor Fakkan
📞 050 779 9698

رجّع لمعة سيارتك ✨ تلميع هيكل السيارة يرجع الطلاء كأنه جديد.

أحضر سيارتك اليوم 📍 سيح الخور، خورفكان
📞 050 779 9698`,
    hashtags: [...TAGS, '#CarBodyPolishing', '#Jeep', '#Rubicon'],
    altText: 'Al Khat poster: a grey Jeep Rubicon with glossy polished paint. Bring back the shine. Call 050 779 9698.',
  },
  {
    id: 'poster-fresh-inside',
    mediaType: 'image',
    mediaPath: '/starter/poster-fresh-inside.jpg',
    theme: 'Your poster: Fresh inside',
    caption: `Fresh inside 🚗 Interior cleaning: seats, dashboard, doors and centre console.

Bring your car in today 📍 Saih Al Khor, Khor Fakkan
📞 050 779 9698

نظافة من الداخل 🚗 تنظيف المقاعد، الطبلون، الأبواب والكونسول.

أحضر سيارتك اليوم 📍 سيح الخور، خورفكان
📞 050 779 9698`,
    hashtags: [...TAGS, '#InteriorCleaning', '#تنظيف_داخلي'],
    altText: 'Al Khat poster: a clean car interior with red leather seats. Fresh inside. Interior cleaning of seats, dashboard, doors and centre console.',
  },
  {
    id: 'poster-bonnet',
    mediaType: 'image',
    mediaPath: '/starter/poster-bonnet.jpg',
    theme: 'Your poster: Clean under the bonnet',
    caption: `Clean under the bonnet 🔧 Engine bay cleaning that shows off a well-kept car.

Bring your car in today 📍 Saih Al Khor, Khor Fakkan
📞 050 779 9698

تنظيف المحرك 🔧 محرك نظيف يبيّن إن سيارتك محافظ عليها.

أحضر سيارتك اليوم 📍 سيح الخور، خورفكان
📞 050 779 9698`,
    hashtags: [...TAGS, '#EngineBayCleaning', '#تنظيف_المحرك'],
    altText: 'Al Khat poster: three photos of a clean engine bay. Clean under the bonnet. Engine bay cleaning.',
  },
  {
    id: 'poster-mirror-finish',
    mediaType: 'image',
    mediaPath: '/starter/poster-mirror-finish.jpg',
    theme: 'Your poster: Mirror finish',
    caption: `Mirror finish 🪞 Auto polishing and accessories fitting at Al Khat.

Book your car in 📍 Saih Al Khor, Khor Fakkan
📞 050 779 9698

لمعان كالمرآة 🪞 تلميع وتركيب زينة السيارات عند الخط.

احجز موعدك 📍 سيح الخور، خورفكان
📞 050 779 9698`,
    hashtags: [...TAGS, '#MirrorFinish', '#CarAccessories', '#زينة_السيارات'],
    altText: 'Al Khat poster: a dark SUV with mirror-like paint reflecting hexagon lights. Mirror finish. Book on 050 779 9698.',
  },
  {
    id: 'poster-accessories',
    mediaType: 'image',
    mediaPath: '/starter/poster-accessories.jpg',
    theme: 'Your poster: Auto polishing and accessories',
    caption: `Auto polishing & accessories fix 🛠️ From a full polish to fitting the details, we take care of your car.

Book your car in 📍 Saih Al Khor, Khor Fakkan
📞 050 779 9698

تلميع وتركيب زينة السيارات 🛠️ من التلميع الكامل إلى تركيب الإكسسوارات، نهتم بسيارتك.

احجز موعدك 📍 سيح الخور، خورفكان
📞 050 779 9698`,
    hashtags: [...TAGS, '#CarAccessories', '#زينة_السيارات', '#Ford'],
    altText: 'Al Khat poster: polished white and red cars and a chrome Ford grille. Auto polishing and accessories fix. Book on 050 779 9698.',
  },
]

const STARTERS = { alkhat: STARTER, love: LOVE_STARTER }

// The planned posts the bot still has to post for an account (from ACCOUNTS).
export const starterFor = (account) => (account.starterDone ? [] : STARTERS[account.id])
