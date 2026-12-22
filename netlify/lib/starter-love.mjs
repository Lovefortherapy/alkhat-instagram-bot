// Love for Therapy's first posts (3 Reels and 5 posters), in public/starter-love. The posters and
// Reels are drawn by scripts/make-love-starter.mjs from the `poster` and `reel` texts here.
// Loaded, approved and posted the same way as the shop's (starter.mjs).
const TAGS = ['#LoveForTherapy', '#MentalHealthUAE', '#MentalHealthMatters', '#TherapyUAE', '#Wellbeing', '#SelfCompassion', '#OnlineTherapy']
const CARE = 'This post is for general support and is not a substitute for professional or emergency care.'
const caption = (text) => `${text}\n\n${CARE}`
const reel = (id, fields) => ({ id: `love-reel-${id}`, mediaType: 'video', mediaPath: `/starter-love/${id}.mp4`, coverPath: `/starter-love/${id}-cover.jpg`, ...fields })
const poster = (id, fields) => ({ id: `love-poster-${id}`, mediaType: 'image', mediaPath: `/starter-love/${id}.jpg`, ...fields })

export const LOVE_STARTER = [
  reel('breathe', {
    theme: 'Your Reel: Breathe with me',
    reel: { palette: 0, kind: 'breathe' },
    caption: caption(`Take one minute with us 🌿

Breathe in as the circle grows. Breathe out, slowly, as it gets smaller. Go at your own pace, and stop any time it does not feel good.

Save this for a busy day. When you would like someone to talk to, you can book a session at lovefortherapy.com.`),
    hashtags: [...TAGS, '#BreathingExercise', '#Calm', '#Reels'],
    altText: 'A soft lavender circle slowly grows and shrinks with the words breathe in and breathe out.',
  }),
  poster('new-year', {
    latest: '2027-01-03',
    theme: 'Your poster: A gentle start to the new year',
    poster: { palette: 3, headline: 'You don\'t have to become a new person this year', subtitle: 'You could try one of these instead', points: ['One small habit, not ten big goals', 'Rest without having to earn it', 'Ask for help a little sooner'] },
    caption: caption(`A new year can come with a lot of pressure to change everything at once 🤍

What if this year began gently? One small habit. A little more rest. Reaching out a little sooner than you did before. You are allowed to start slowly.

If talking to someone is on your list, you can read about our sessions at lovefortherapy.com.`),
    hashtags: [...TAGS, '#NewYear2027', '#GentleReminder'],
    altText: 'Peach poster that says: You don\'t have to become a new person this year, with three gentle ideas.',
  }),
  poster('first-session', {
    theme: 'Your poster: What a first session can feel like',
    poster: { palette: 2, headline: 'Nervous about your first session?', subtitle: 'That is okay. Here is what to expect.', points: ['You can share as much or as little as you like', 'You can ask any question, big or small', 'We go at a pace that feels right for you'] },
    caption: caption(`Feeling nervous before a first therapy session is very common 🌿

You do not need the right words or a tidy story. We offer a calm, confidential space, online or in person, and you decide what to share and when.

Not sure where to start? The Initial Consultation is a short first conversation online to ask questions and see if we are a good fit. Book at lovefortherapy.com.`),
    hashtags: [...TAGS, '#FirstSession', '#TherapyIsForEveryone'],
    altText: 'Sage green poster: Nervous about your first session? With three things to expect.',
  }),
  reel('small-step', {
    theme: 'Your Reel: The next small step',
    reel: { palette: 1, kind: 'lines', lines: ['You don\'t have to', 'have it all', 'figured out.'], then: ['You just have to', 'take the next', 'small step.'] },
    caption: caption(`You don't have to have it all figured out. You just have to take the next small step 🤍

Maybe today that step is a glass of water, a message to a friend, or five quiet minutes. It counts.

You can find more free affirmations at lovefortherapy.com, chosen by how you feel today.`),
    hashtags: [...TAGS, '#Affirmations', '#DailyAffirmation', '#Reels'],
    altText: 'Words appear one by one on a soft pink background: You don\'t have to have it all figured out. You just have to take the next small step.',
  }),
  poster('adhd', {
    theme: 'Your poster: Different, not broken',
    poster: { palette: 0, headline: 'Your brain is different, not broken', subtitle: 'ADHD and Neurodivergence Support' },
    caption: caption(`Your brain is different, not broken 💜

Planning, focus and big feelings can take more energy for some of us. Support can mean finding tools that fit the way you think, with more self-compassion and less "why can't I just…".

We offer ADHD and Neurodivergence Support online and in person. Read more at lovefortherapy.com.`),
    hashtags: [...TAGS, '#ADHD', '#Neurodivergent', '#ADHDSupport'],
    altText: 'Lavender poster that says: Your brain is different, not broken. ADHD and Neurodivergence Support.',
  }),
  poster('couples', {
    theme: 'Your poster: One small habit for couples',
    poster: { palette: 1, headline: 'Listen first. Fix later.', subtitle: 'A small habit for couples', points: ['Put the phones away for ten minutes', 'One of you talks, the other only listens', 'Say back what you heard, then swap'] },
    caption: caption(`Sometimes we do not need an answer. We need to feel heard 🤍

If you like, try this once this week: ten minutes, no phones. One of you talks, the other listens and says back what they heard. Then swap.

Marriage Counselling is a calm, neutral space to understand each other and rebuild connection, online or in person. Book at lovefortherapy.com.`),
    hashtags: [...TAGS, '#MarriageCounselling', '#Couples', '#Communication'],
    altText: 'Blush pink poster: Listen first. Fix later. With a three-step listening habit for couples.',
  }),
  reel('support', {
    theme: 'Your Reel: Support for every part of life',
    reel: { palette: 2, kind: 'list', title: 'Support that fits your life', items: ['Individual Therapy', 'Marriage Counselling', 'Behaviour Support', 'ADHD and Neurodivergence', 'Parent Guidance'] },
    caption: caption(`Whatever you are carrying, you do not have to carry it alone 🌿

Individual Therapy, Marriage Counselling, Behaviour Support, ADHD and Neurodivergence Support, and Parent and Caregiver Guidance. Online or in person, at a pace that feels right for you.

Not sure which one fits? Start with a short Initial Consultation. Book at lovefortherapy.com.`),
    hashtags: [...TAGS, '#Counselling', '#ParentSupport', '#Reels'],
    altText: 'A green video listing five kinds of support offered by Love for Therapy.',
  }),
  poster('parents', {
    theme: 'Your poster: For tired parents',
    poster: { palette: 3, headline: 'You can love your child and still need a break', subtitle: 'Both are true. Neither makes you a bad parent.' },
    caption: caption(`To the parent who is tired today: you can love your child and still need a break 🤍

Needing rest does not make you a bad parent. If you can, let one small thing wait today, and take five minutes that are only yours.

Our Parent and Caregiver Guidance is judgement-free, with clear and kind strategies to use at home. Read more at lovefortherapy.com.`),
    hashtags: [...TAGS, '#ParentingSupport', '#GentleParenting', '#Parents'],
    altText: 'Peach poster that says: You can love your child and still need a break.',
  }),
]
