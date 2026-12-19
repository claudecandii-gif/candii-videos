# Candii daily video pipeline

Runs every morning (about 5:10 AM IST) as a scheduled Claude task. Zero extra cost: free local tools only,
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

## 3. Host the videos (branch `media`)
- Fetch branch `media` (depth 1), add the 3 files under `videos/YYYY-MM/`, delete files whose name date/commit is older
  than 14 days (Instagram keeps its own copy once posted), commit and push.
- Public URL: `https://raw.githubusercontent.com/claudecandii-gif/candii-videos/media/videos/YYYY-MM/<file>.mp4`
- Check each URL returns HTTP 200 with the right content-length.

## 4. Queue them for approval (branch `main`)
Write `queue/latest.json` (replace the file) and push:
```json
{"id":"YYYY-MM-DD","generated":"YYYY-MM-DD",
 "items":[{"postId":"GLW-YYYYMMDD-01","product":"Candii Glow","mediaType":"Video","videoUrl":"<raw url>",
           "previewUrl":"https://github.com/claudecandii-gif/candii-videos/blob/media/videos/YYYY-MM/<file>.mp4",
           "caption":"<caption + 4-6 hashtags, max 2,200 chars>","date":"YYYY-MM-DD","slot":"9 AM","notes":"<title> | <category> | <style>"}],
 "planner":[{"tab":"Daily Content Calendar","values":["DD-MM-YYYY","<Weekday>","Candii Glow","GLW-YYYYMMDD-01","<Category>","<Title>","Approved","Completed","Pending","YYYY-MM-DD 9 AM","Style: <style> | Video: <raw url>"]}]}
```
- Slots: **Glow 9 AM, Anti-Odor 1 PM, Chill 7 PM**, date = today (IST).
- Captions follow the same rules as the ads (ingredients named, no timelines, no unsupported claims).
- The Google Sheet script imports this hourly, adds rows as "Awaiting approval", appends the planner rows once,
  and emails the owner. It only posts rows the owner marks **Approved**.

## 5. Record and report
- Append the 3 stories to `state/history.json` (date, product, storyId, category, style, title, slot) and push to `main`.
- Finish with a short summary: the 3 titles, styles, preview links, and that they await approval in the sheet.
- If anything fails (render, push), push nothing half-done to `queue/latest.json`; report what failed.
