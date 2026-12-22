# Instagram bot: Al Khat Auto Polishing and Love for Therapy

A small web app that keeps two Instagram accounts posting: **@alkhatautopolishing** and **Love for Therapy**. The two tabs at the top of the page switch between them. It drafts posts with Google Gemini, waits for a person to approve each one, and publishes approved posts at the best times through the official Instagram API. No Instagram password is used or stored.

## The two accounts

Each account has its own posts, settings, photos, posting times and Instagram connection (`ACCOUNTS` in `netlify/lib/defaults.mjs`). A token already connected to one account is refused for the other, so a post cannot go out on the wrong Instagram.

| | Al Khat | Love for Therapy |
|---|---|---|
| Posting times (default) | Tue 6:00 PM, Thu 3:30 PM | Wed 7:00 PM |
| Captions | English and Arabic | English |
| Pictures | uploaded photos, else an AI picture, in the poster frame | posters drawn by the bot (`netlify/lib/love-poster.mjs`), no AI pictures |
| Planned posts | 4 Reels, 5 posters | 3 Reels, 5 posters (`netlify/lib/starter-love.mjs`) |

Love for Therapy is mental health content, so its writer (`netlify/lib/love-writer.mjs`) has fixed safety rules: no diagnosis, no promised results, no medication advice, no client stories, nothing about crisis topics, and every caption ends with a line saying it is not a substitute for professional or emergency care. Every post still needs a person's approval.

The bot writes new posters by itself every week. It does not make new videos by itself: add them on the page, or add texts to `starter-love.mjs` and run `node scripts/make-love-starter.mjs` (needs ffmpeg).

The rest of this page describes Al Khat; Love for Therapy works the same way unless the table says otherwise.

## How it works

1. **It drafts.** For each of the next posting times (4 by default) the bot writes a caption in English and Arabic, 10 to 18 hashtags, alt text and a picture. Posts rotate between care tips, service spotlights, myths and facts, showcases and booking reminders, and avoid repeating recent captions. It only uses facts from the business details under **Settings**; with no offer filled in, it never mentions prices or discounts.
2. **Pictures.** Unused photos under **Photos of your work** come first: each new post uses one and the caption is written about it. Only when none are left does the bot make an AI picture (4:5 portrait, no text, logos, number plates or faces), and then the caption never claims it shows a customer's car.
3. **The poster frame.** The picture is put in the same frame as the shop's own posters (`netlify/lib/poster.mjs`): navy header with **AL KHAT / AUTO POLISHING**, a headline and the service in English and Arabic, and a light blue footer with "Bring your car in today", **050 779 9698**, Saih Al Khor, Khor Fakkan and @alkhatautopolishing. The words come from **Settings**; the frame can be switched off there.
4. **You approve.** Drafts wait under **Waiting for your OK**. Edit the caption or hashtags, then **Approve**, or **Write a different one**. Nothing is posted without approval. A draft not approved by its time moves to the next free posting time.
5. **It posts.** Approved posts go out at their time, pictures as feed posts and videos as Reels. **Post now** publishes at once.

### The shop's own posts

- **Your planned posts**: the 4 Reels (polishing, Christmas, mirror finish, interior) and 5 posters are in `public/starter`, with captions in English and Arabic in `netlify/lib/starter.mjs`. **Load your planned posts** on the page puts them in the queue as drafts for the next posting times, the Christmas Reel on the last one before Christmas. They still need approval.
- **Add your own post**: upload a finished poster or a video (MP4 or MOV, up to 300 MB; posted as a Reel) and pick a time. Leave the caption empty and the bot writes one from the picture (for a video, from a frame of it). Your post takes the place of a bot draft at that time.

Posting times default to **Tuesday 6:00 PM** and **Thursday 3:30 PM**, Dubai time (the account's best times: Tue 5 to 7 PM, Thu 3 to 4 PM). Change them under **Settings**.

## Setting it up on Netlify (once)

1. In Netlify: **Add new project → Import an existing project → GitHub →** this repository. The build settings come from `netlify.toml`.
2. Under **Project configuration → Environment variables**, add:
   - `APP_PASSWORD`: the password for the bot's page (pick a long one).
   - `GEMINI_API_KEY`: a key from [Google AI Studio](https://aistudio.google.com/apikey), on a project with billing on.
   - Optional, for "posts are waiting" emails: `RESEND_API_KEY` and `EMAIL_FROM` (a sender on a domain verified in [Resend](https://resend.com)). Then fill in the email under Settings on the page.
3. Deploy, open the site, sign in with `APP_PASSWORD`, and fill in the phone number, services and any current offer under **Settings**.
4. Connect Instagram (below). The bot writes its first drafts within 15 minutes, or press **Write drafts now**.

## Connecting Instagram (once)


No Instagram password is used or stored. The account owner makes an access token with Meta's official tools:

1. In the Instagram app: **Settings → Account type and tools → Switch to professional account** (Business), if it is not one already.
2. On [developers.facebook.com](https://developers.facebook.com/apps) (log in with Facebook): **Create app** → use case **Manage messaging & content on Instagram** → finish creating it.
3. In the app: **Instagram → API setup with Instagram login → Generate access tokens → Add account**, log in to Instagram on Instagram's own page and allow access, then press **Generate token** and copy it.
4. On the bot's page, choose the account's tab → **Settings → Instagram connection**, paste the token and press **Connect**. One Meta app covers both accounts: repeat steps 3 and 4 for the other one.

The token lasts 60 days; the bot renews it every week by itself. If renewing ever fails (for example after a password change), the page says so: make a new token and connect again.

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
| `netlify/lib/writer.mjs` | captions and pictures (Gemini) |
| `netlify/lib/instagram.mjs` | the Instagram API |
| `public/index.html`, `src/app.js` | the page |

Data is in the Netlify Blobs stores `bot` (Al Khat) and `bot-love` (Love for Therapy) (settings, connection, posts, photo list), `images` (JPEG pictures) and `videos` (uploaded videos). Optional environment variables: `SOCIAL_WRITER_MODEL` (default `gemini-3.5-flash-lite`), `SOCIAL_IMAGE_MODEL` (default `gemini-3.1-flash-image`), `INSTAGRAM_API_VERSION` (default `v25.0`), `SITE_URL` (defaults to the site's address). Each AI picture is a paid Gemini image call; uploading real photos avoids it.

## Working on it

```
npm install
npm test               # runs the bot end to end with Blobs, Gemini and Instagram replaced by stand-ins
npm run build:preview  # then open public/index.html in a browser: a preview with sample posts and your planned posts
```

On the live site, `/?demo=1` is not available: the published build leaves the sample preview out.
