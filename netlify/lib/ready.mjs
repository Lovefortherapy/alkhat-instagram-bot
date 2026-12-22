// Ready-made words for Al Khat's posts, for when no AI answers. True of any car the shop worked on,
// because nobody has looked at the picture.
const READY = [
  { en: 'See the difference', ar: 'شوف الفرق', open: 'See the difference ✨ This is what care looks like at Al Khat.', openAr: 'شوف الفرق ✨ هذه عنايتنا بالسيارات عند الخط.' },
  { en: 'Ready to shine', ar: 'جاهزة تلمع', open: 'Ready to shine 🚗 Another car looked after at Al Khat.', openAr: 'جاهزة تلمع 🚗 سيارة جديدة اعتنينا بها عند الخط.' },
  { en: 'Care in every detail', ar: 'عناية بكل التفاصيل', open: 'Care in every detail 🧽 Your car deserves it.', openAr: 'عناية بكل التفاصيل 🧽 سيارتك تستاهل.' },
  { en: 'Looking its best', ar: 'بأجمل شكل', open: 'Looking its best 🪞 When did your car last get this kind of care?', openAr: 'بأجمل شكل 🪞 متى آخر مرة اعتنيت بسيارتك؟' },
]

// The same fields as writePost (writer.mjs). `turn` picks which words.
export function readyPost(business, turn) {
  const w = READY[turn % READY.length]
  const phone = business.phone ? `\n📞 ${business.phone}` : ''
  return {
    caption: `${w.open}\nPolishing, interior cleaning, engine bay cleaning and accessories.\n\n${business.posterCall}${business.city ? ` 📍 ${business.city}` : ''}${phone}\n\n${w.openAr}\nتلميع، تنظيف داخلي، تنظيف المحرك وتركيب زينة السيارات.\n\n${business.posterCallAr}${phone}`,
    hashtags: ['AlKhatAutoPolishing', 'KhorFakkan', 'خورفكان', 'Sharjah', 'الشارقة', 'UAE', 'CarPolishing', 'تلميع_سيارات', 'CarDetailing', 'CarCare'],
    altText: `A car at ${business.name}.`,
    headline: w.en,
    headlineAr: w.ar,
    subtitleEn: 'Auto polishing & accessories',
    subtitleAr: 'تلميع وزينة السيارات',
    points: [],
  }
}
