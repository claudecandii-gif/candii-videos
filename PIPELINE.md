# Candii daily video pipeline

Runs every morning (about 5:10 AM IST) as a scheduled Claude task. Every day it makes **4 posts**:

| Slot (IST) | Post | Post ID | File |
|---|---|---|---|
| 9 AM | Candii Glow Reel | `GLW-YYYYMMDD-01` | `videos/YYYY-MM/Candii_Glow_<Title>.mp4` |
| 1 PM | Candii Anti-Odor Reel | `ANT-YYYYMMDD-01` | `videos/YYYY-MM/Candii_AntiOdor_<Title>.mp4` |
| 4 PM | Image ad, product rotated daily | `GLW/ANT/CHL-YYYYMMDD-IMG` | `images/YYYY-MM/Candii_<Glow/AntiOdor/Chill>_Ad_<Concept>_YYYYMMDD.jpg` |
| 7 PM | Candii Chill Reel | `CHL-YYYYMMDD-01` | `videos/YYYY-MM/Candii_Chill_<Title>.mp4` |

**The sheet posts these automatically** after its checks pass (no manual approval), so every post must be
publish-ready and correct the first time. The checks reject a post whose Post ID, product, slot, media type,
file name (must start `Candii_<Glow|AntiOdor|Chill>_`), caption or public link is wrong. Zero extra cost: free local tools only,
GitHub for hosting, Google Apps Script (inside the "Instagram Ad Queue" sheet) for approval and publishing.
**Never use Zapier, never buy anything, never publish to Instagram from this task.**

## 0. Prepare
1. Clone this repo (`claudecandii-gif/candii-videos`, branch `main`) and run `./setup.sh`
   (copies the toolkit to /home/claude/ads, installs free libraries, downloads the free Kokoro voice model).
2. Read `state/history.json` (every past story) and this file.

## 1. Write 3 new stories (English) - one each for Candii Glow, Candii Anti-Odor, Candii Chill
- Products (all capsules) and ingredients to name in every ad:
  - **Candii Anti-Odor**: chlorophyll (chlorophyllin), parsley, peppermint/mint. Internal deodorizer, freshness from within.
    Never promote or recommend antiperspirants/deodorant sprays; frame them only as "antiperspirant vs Candii".
  - **Candii Glow**: glutathione, vitamin C, zinc, biotin, amla, beetroot extract. Daily skin-care support.
  - **Candii Chill**: ashwagandha (KSM-66), L-theanine, L-tyrosine, vitamins B6 and B12. Calm focus, no caffeine.
- Audience: India; women 18-30 into skincare, gym-goers, stressed professionals, college students.
- Rules: hook in the first 3 seconds, strong CTA (getcandii.in, link in bio). **Never say how many days/weeks results take.**
  No exaggerated benefits, no fake testimonials, no medical or cure claims, no invented reviews or numbers.
- Rotate 20 categories: educational, how-to-use, ingredient, problem-awareness, product-awareness, 3D animated, lifestyle,
  UGC-style, testimonials (only clearly fictional/illustrative, never fake real reviews), myth vs fact, FAQ, comparison,
  funny/relatable, emotional, luxury cinematic, unboxing, behind-the-scenes, daily routine, promotional, trending/viral.
  Do not reuse a category for the same product within its last 6 stories.
- Rotate 20 video styles: 3D cartoon, realistic cinematic, UGC, talking bottle, scientific 3D, 2D cartoon, luxury commercial,
  stop-motion, funny character, realistic lifestyle, motion graphics, podcast, interview, product demo, clay, whiteboard,
  anime, silent visual, ASMR, short film. All 3 products get **different** styles today, and no product repeats the style
  it had yesterday. Not a plain text animation or product slideshow. Pick styles the local cairo toolkit can draw well.
- Story ID: `GLW-YYYYMMDD-01`, `ANT-YYYYMMDD-01`, `CHL-YYYYMMDD-01` (today's IST date). Never reuse an ID or a title.

## 2. Make the 3 MP4s (free, local)
- Use `/home/claude/ads/kit.py` + `chars.py` (see `toolkit/*.py` for six finished examples of different styles).
- 1080x1920, 30 fps, 15-30 s, H.264 + AAC, Kokoro voice-over (or silent style with music), synthesized music + SFX,
  burnt-in subtitles, transitions, end card with product, ingredients and CTA. Loudness about -15 LUFS.
- **Always use the original product photos `products/{anti,glow,chill}.png` unchanged** (no redrawn bottles, labels or colours).
- Before the full render, draw 3-4 stills at the busiest moments and look at them: no text over faces, nothing cut off.
- Check each final file with ffprobe (duration 15-30 s, 1080x1920, has audio) and keep it under 50 MB.
- File name: `Candii_<Product>_<ShortTitle>.mp4`, e.g. `Candii_Glow_SevenIngredients.mp4`.

## 2b. Make the 4 PM image ad (free, local)
- Product: rotate Glow -> Anti-Odor -> Chill. Pick the product whose last image ad in `state/history.json` is oldest
  (a product with none goes first).
- Every day a **different concept, background, headline and caption** from every earlier image ad in the history
  (compare the `concept`, `background` and `headline` fields). Concept examples: ingredient spotlight, myth vs fact card,
  daily-routine moment, "what's inside" flat-lay, question hook, comparison table (antiperspirant vs Candii for Anti-Odor),
  seasonal/festival greeting, quote card, how-to-use steps. No two days alike.
- Size 1080x1350 (4:5 portrait), drawn with cairo, saved as **JPEG** (quality 90, under 8 MB; Instagram accepts only JPEG).
- Paste the **original bottle photo `products/<anti|glow|chill>.png` unchanged**: only scale it uniformly and place it.
  Never redraw, recolour, crop the label, distort, add text on the bottle, or swap in another product.
- Headline of at most 8 words, ingredients named, CTA "getcandii.in". Clean, professional, readable on a phone.
- **No** medical or cure claims, no guaranteed results, no result timelines, no before-and-after images or comparisons
  of people's skin/bodies, no fake reviews or star ratings, no invented statistics.
- Look at the finished JPEG before uploading (text not cut off, bottle not covered).

## 3. Host the media (branch `media`)
- Fetch branch `media` (depth 1). Add the 3 MP4s under `videos/YYYY-MM/` and the JPEG under `images/YYYY-MM/`.
  Delete files older than 14 days (Instagram keeps its own copy once posted), commit and push.
- Public URL: `https://raw.githubusercontent.com/claudecandii-gif/candii-videos/media/<videos|images>/YYYY-MM/<file>`
- Check each URL returns HTTP 200 with the right size, and that its first bytes are an MP4 (`ftyp`) / JPEG (`FF D8 FF`).

## 4. Queue them for approval (branch `main`)
Write `queue/latest.json` (replace the file) with **all 4 items** and push:
```json
{"id":"YYYY-MM-DD","generated":"YYYY-MM-DD",
 "items":[{"postId":"GLW-YYYYMMDD-01","product":"Candii Glow","mediaType":"Video","videoUrl":"<raw url>",
           "previewUrl":"https://github.com/claudecandii-gif/candii-videos/blob/media/videos/YYYY-MM/<file>.mp4",
           "caption":"<caption + 4-6 hashtags, max 2,200 chars>","date":"YYYY-MM-DD","slot":"9 AM","notes":"<title> | <category> | <style>"},
          {"postId":"CHL-YYYYMMDD-IMG","product":"Candii Chill","mediaType":"Image","imageUrl":"<raw url of the .jpg>",
           "previewUrl":"https://github.com/claudecandii-gif/candii-videos/blob/media/images/YYYY-MM/<file>.jpg",
           "caption":"<caption>","date":"YYYY-MM-DD","slot":"4 PM","notes":"Image ad | <concept> | <headline>"}],
 "planner":[{"tab":"Daily Content Calendar","values":["DD-MM-YYYY","<Weekday>","Candii Glow","GLW-YYYYMMDD-01","<Category>","<Title>","Approved","Completed","Pending","YYYY-MM-DD 9 AM","Style: <style> | Video: <raw url>"]}]}
```
- Slots: **Glow Reel 9 AM, Anti-Odor Reel 1 PM, image ad 4 PM, Chill Reel 7 PM**, date = today (IST).
- Product names exactly: `Candii Glow`, `Candii Anti-Odor`, `Candii Chill`. Media type exactly `Video` or `Image`.
- Captions follow the same rules as the ads (ingredients named, no timelines, no unsupported claims).
- The Google Sheet script imports this hourly, checks each post, marks valid ones **Approved automatically**, marks
  invalid ones Failed (with the reason) and emails the owner. It posts each one at its slot after checking again.
  The owner can stop a post by setting it to Rejected.

## 5. Record and report
- Append the 3 Reels to `state/history.json` (type "video": date, product, storyId, category, style, title, slot) and the
  image ad (type "image": date, product, storyId, concept, background, headline, slot "4 PM"). Push to `main`.
- Finish with a short summary: the 3 titles, styles, preview links, and that they await approval in the sheet.
- If one post fails (render, check, upload), leave it out: **never fill its slot with a substitute** (no other product,
  no reused or older file). Queue the posts that are complete and correct, and report exactly what failed.
  The sheet emails the owner about any missing post. If nothing could be made, do not touch `queue/latest.json`.
