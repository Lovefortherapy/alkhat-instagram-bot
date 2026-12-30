# Instagram bot: Al Khat Auto Polishing and Love for Therapy

A small web app that keeps two Instagram accounts posting: **@alkhatautopolishing** and **Love for Therapy**. The two tabs at the top of the page switch between them. It drafts posts with AI, waits for a person to approve each one, and publishes approved posts at the best times through the official Instagram API. No Instagram password is used or stored.

## The two accounts

Each account has its own posts, settings, photos, posting times and Instagram connection (`ACCOUNTS` in `netlify/lib/defaults.mjs`). A token already connected to one account is refused for the other, so a post cannot go out on the wrong Instagram.

| | Al Khat | Love for Therapy |
|---|---|---|
| Posting times (default) | Tue 6:00 PM, Thu 3:30 PM | Wed 7:00 PM |
| Captions | English and Arabic | English |
| Pictures | only uploaded photos and videos: posters and Reels | posters drawn by the bot (`netlify/lib/love-poster.mjs`), photos optional |
| Planned posts | none left: the shop scheduled its 4 Reels and 5 posters itself (`starterDone` in `defaults.mjs`) | 3 Reels, 5 posters (`netlify/lib/starter-love.mjs`) |

Love for Therapy is mental health content, so its writer (`netlify/lib/love-writer.mjs`) has fixed safety rules: no diagnosis, no promised results, no medication advice, no client stories, nothing about crisis topics, and every caption ends with a line saying it is not a substitute for professional or emergency care. Every post still needs a person's approval.

For Love for Therapy the bot makes new posters by itself every week, but not new videos: add them on the page, or add texts to `starter-love.mjs` and run `node scripts/make-love-starter.mjs` (needs ffmpeg).

The rest of this page describes Al Khat; Love for Therapy works the same way unless the table says otherwise.

## How it works

1. **It drafts.** For each of the next posting times (4 by default) the bot writes a caption in English and Arabic, 10 to 18 hashtags and alt text, for a poster or a Reel. Posts rotate between care tips, service spotlights, myths and facts, showcases and booking reminders, and avoid repeating recent captions. It only uses facts from the business details under **Settings**; with no offer filled in, it never mentions prices or discounts.
2. **Pictures.** Al Khat's posts are made only from the photos under **Photos of your work**, oldest first: a poster from one photo, or a Reel from 3 to 5 photos (`netlify/lib/reel.mjs`), in turn. An uploaded video of the work becomes a Reel in the same designs (its first 40 seconds, with music instead of its own sound). The caption is written about what they show. New work gets the first open posting times, also when planned posts fill the next ones. A photo or video leaves the list on the page once a post uses it, and comes back if that draft is deleted. With no unused photos, the bot waits. It never makes AI pictures.
3. **The designs.** Pictures are put in the same designs as the shop's own nine posts, taken in turn (`netlify/lib/poster.mjs`): five for posters (navy, light, white, blue, and a grid of four photos) and three for Reels (full screen, light and navy). The words come from **Settings**; the poster designs can be switched off there. Reels get a different music track each time (`netlify/lib/music.mjs`, Mixkit).
4. **You approve.** Drafts wait under **Waiting for your OK**. Edit the caption or hashtags, then **Approve**, or **Write a different one**. Nothing is posted without approval. A draft not approved by its time moves to the next free posting time.
5. **It posts.** Approved posts go out at their time, pictures as feed posts and videos as Reels. **Post now** publishes at once.

### The shop's own posts

- **Your planned posts**: the 4 Reels (polishing, Christmas, mirror finish, interior) and 5 posters are in `public/starter`, with captions in English and Arabic in `netlify/lib/starter.mjs`. **Load your planned posts** on the page puts them in the queue as drafts for the next posting times, the Christmas Reel on the last one before Christmas. They still need approval.
- **Add your own post**: upload a finished poster or a video (MP4 or MOV, up to 300 MB; posted as a Reel) and pick a time. Leave the caption empty and the bot writes one from the picture (for a video, from a frame of it). Your post takes the place of a bot draft at that time.

Posting times default to **Tuesday 6:00 PM** and **Thursday 3:30 PM**, Dubai time (the account's best times: Tue 5 to 7 PM, Thu 3 to 4 PM). Change them under **Settings**.

**Already scheduled on Instagram until** (Settings): the bot plans nothing on or before this day, and moves posts it had there to the first free times after it. Al Khat starts after 18 January 2027, Love for Therapy after 24 December 2026.

## Setting it up on Netlify (once)

1. In Netlify: **Add new project → Import an existing project → GitHub →** this repository. The build settings come from `netlify.toml`.
2. Under **Project configuration → Environment variables**, add:
   - `APP_PASSWORD`: the password for the bot's page (pick a long one).
   - One of these, for the words only (tried in this order): `GROQ_API_KEY` ([Groq](https://console.groq.com/keys), free plan), `ANTHROPIC_API_KEY` (Claude; Netlify's AI Gateway sets it by itself and charges Netlify credits), `GEMINI_API_KEY` ([Google AI Studio](https://aistudio.google.com/apikey)). When none answers, Al Khat's posts get ready-made captions (`netlify/lib/ready.mjs`).
   - Optional, for "posts are waiting" emails: `RESEND_API_KEY` and `EMAIL_FROM` (a sender on a domain verified in [Resend](https://resend.com)). Then fill in the email under Settings on the page.

   A new or changed variable reaches the bot only in a deploy that was built after it was saved.
3. Deploy, open the site, sign in with `APP_PASSWORD`, and fill in the phone number, services and any current offer under **Settings**.
4. Connect Instagram (below). The bot writes its first drafts within 15 minutes, or press **Write drafts now**.

## Connecting Instagram (once)


No Instagram password is used or stored. The account owner makes an access token with Meta's official tools:

1. In the Instagram app: **Settings → Account type and tools → Switch to professional account** (Business), if it is not one already.
2. On [developers.facebook.com](https://developers.facebook.com/apps) (log in with Facebook): **Create app** → use case **Manage messaging & content on Instagram**, connected to a business portfolio.
3. In the app: **Use cases → Customize → API setup with Unified login → Create new configuration**, keep the defaults (they include `instagram_basic` and `instagram_content_publish`), then **Use this configuration**.
4. **Roles → Add people → Instagram Tester**: add both Instagram accounts. Accept each invite on instagram.com under **Tester invites**.
5. Under **Generate access tokens**, press **Generate token** for each account. It is shown only once.
6. On the bot's page, choose the account's tab → **Settings → Instagram connection**, paste its token and press **Connect**.

Webhooks and App Review are not needed for your own accounts. These tokens do not expire. Tokens from older apps (**API setup with Instagram login**) work too; they last 60 days and the bot renews them every week. If a token stops working, make a new one and connect again.

A token is refused when it is for the other business, or for another username than the one under **Settings**.

## How it runs

| File | Job |
|---|---|
| `netlify/functions/scheduled.mjs` | every 15 minutes, starts the worker |
| `netlify/functions/worker-background.mjs` | publishes approved posts whose time has come, moves missed drafts, writes new drafts, renews the token (`netlify/lib/run.mjs`) |
| `netlify/functions/api.mjs` | `/api/bot`, for the page |
| `netlify/functions/login.mjs` | `/api/login` and `/api/logout` (`netlify/lib/auth.mjs`: one password, a signed cookie for 30 days, 20 wrong tries per day) |
| `netlify/functions/image.mjs` | `/api/image/<key>`: the post pictures. Public, because Instagram downloads the picture from there. Keys are random |
| `netlify/functions/upload.mjs` | `/api/upload/<key>/<n>`: uploads a video in 4 MB parts |
| `netlify/edge-functions/video.js` | `/api/video/<key>`: an uploaded video, public for Instagram (an edge function, because normal functions cannot send files this large) |
| `netlify/lib/poster.mjs` | the poster frame, drawn with resvg and the fonts in `netlify/fonts` (Cinzel, Barlow Condensed, Tajawal; SIL Open Font License) |
| `netlify/lib/starter.mjs`, `public/starter` | the shop's planned posts |
| `netlify/lib/writer.mjs` | captions (Groq, Claude or Gemini) and pictures (Gemini) |
| `netlify/lib/instagram.mjs` | the Instagram API |
| `public/index.html`, `src/app.js` | the page |

Data is in the Netlify Blobs stores `bot` (Al Khat) and `bot-love` (Love for Therapy) (settings, connection, posts, photo list), `images` (JPEG pictures) and `videos` (uploaded videos and Reels made from photos). Optional environment variables: `SOCIAL_WRITER_MODEL` (default `gemini-3.5-flash-lite`), `INSTAGRAM_API_VERSION` (default `v25.0`), `FACEBOOK_API_VERSION` (default `v26.0`), `SITE_URL` (defaults to the address the page was last opened at, so the bot keeps working after the site is renamed).

## Opening it like an app

The page has an app name and icon (`public/manifest.webmanifest`, `public/icons`). Chrome on a computer: ⋮ → **Cast, save, and share → Install page as app**. iPhone: Share → **Add to Home Screen**. Android: ⋮ → **Add to Home screen**.

## Working on it

```
npm install
npm test               # runs the bot end to end with Blobs, the AI and Instagram replaced by stand-ins
npm run build:preview  # then open public/index.html in a browser: a preview with sample posts and your planned posts
```

On the live site, `/?demo=1` is not available: the published build leaves the sample preview out.
