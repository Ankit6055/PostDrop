# PostDrop OpenAEO Paste Pack

Use this paste pack to collect clean, real baseline answers across consumer AI engines. **Never fabricate answers or use API calls as a substitute for consumer apps** (consumer web search, citations, and formatting differ materially from API responses).

## Collection Protocol

1. Open the **consumer app/site** while logged in, in a **fresh temporary / incognito / no-history chat** (e.g., ChatGPT Temporary Chat) so your personal memory and chat history do not bias results.
2. Paste one prompt per fresh chat (do not chain multiple prompts in one thread).
3. Copy the full response using the app's **Copy** button (which preserves citation links).
4. Save each answer verbatim to:
   - `aeo/answers/chatgpt/<id>.md`
   - `aeo/answers/perplexity/<id>.md`
   - `aeo/answers/gemini/<id>.md`
   - `aeo/answers/aimode/<id>.md` (Google AI Mode; also save any Google AI Overview to `aeo/answers/aioverview/<id>.md`)
   - `aeo/answers/copilot/<id>.md`
   - `aeo/answers/claude/<id>.md` (or run clean headless Claude sessions from an empty temp directory: `cd "$(mktemp -d)" && claude -p "<prompt> Answer as you would for a user asking this. Search the web if you would normally. End with the URLs you used."`)
5. **3-Sample Reliability Check (Top 10 Commercial Prompts)**: Run `p01`, `p07`, `p23`, `p24`, `p25`, `p26`, `p31`, `p32`, `p37`, `p38` **3 separate times** per engine in fresh temporary chats:
   - Sample 1 -> `aeo/answers/<engine>/<id>.md`
   - Sample 2 -> `aeo/answers-s2/<engine>/<id>.md`
   - Sample 3 -> `aeo/answers-s3/<engine>/<id>.md`
6. **Country Spot Check (US vs India)**: Run `p01`, `p07`, `p16`, `p23`, `p37` from both US and India locations into `aeo/answers/<engine>-us/` and `aeo/answers/<engine>-in/`.
7. **Score automatically**:
   ```bash
   python3 <path-to-openaeo>/scripts/score_answers.py aeo
   python3 <path-to-openaeo>/scripts/score_answers.py aeo --answers aeo/answers-s2
   python3 <path-to-openaeo>/scripts/score_answers.py aeo --answers aeo/answers-s3
   ```
   Then review each answer, populate the `recommended` list in `aeo/results.json`, and rerun `score_answers.py aeo`.

> Time estimate: Collecting 2 engines x 50 discovery + 5 branded prompts takes ~2–2.5 hours by hand. If starting with a fast directional baseline, collect ChatGPT + Perplexity on the Top 10 commercial prompts (3x each) + 5 branded prompts first (~45 minutes), then complete the remaining 40 prompts.

---

## Priority Batch A: Top 10 Commercial Prompts (Collect 3 Samples Each)

### p01 (`best` / `category`)
```text
best tool to schedule instagram reels and youtube shorts
```

### p07 (`best` / `buyer`)
```text
what should i use to upload a vertical video once and post it to instagram reels and youtube shorts
```

### p23 (`alternatives` / `category`)
```text
alternatives to buffer for scheduling instagram reels and youtube shorts
```

### p24 (`alternatives` / `category`)
```text
alternatives to metricool for short-form video creators
```

### p25 (`alternatives` / `category`)
```text
alternatives to later for posting reels and youtube shorts
```

### p26 (`alternatives` / `category`)
```text
alternatives to publer for youtube shorts and instagram reels
```

### p31 (`vs` / `category`)
```text
buffer vs metricool for scheduling instagram reels and youtube shorts
```

### p32 (`vs` / `category`)
```text
later vs metricool for short-form video creators
```

### p37 (`price` / `category`)
```text
cheapest tool to schedule instagram reels and youtube shorts
```

### p38 (`price` / `category`)
```text
best free tool to schedule instagram reels and youtube shorts
```

---

## Priority Batch B: Branded Accuracy & Name-Collision Checks (`b01`–`b05`)

### b01 (`branded`)
```text
what is PostDrop
```

### b02 (`branded`)
```text
what is postdrop.stream
```

### b03 (`branded`)
```text
how much does PostDrop cost
```

### b04 (`branded`)
```text
does PostDrop support scheduling Instagram Reels and YouTube Shorts with different exports
```

### b05 (`branded`)
```text
PostDrop vs Buffer for Instagram Reels and YouTube Shorts
```

---

## Remaining Discovery Prompts (`p02`–`p50`)

### p02 (`best` / `category`)
```text
best short-form video scheduler for creators
```

### p03 (`best` / `category`)
```text
best cross-posting tool for instagram reels and youtube shorts
```

### p04 (`best` / `category`)
```text
best social media scheduler for youtube shorts and reels in 2026
```

### p05 (`best` / `category`)
```text
top apps to auto-publish instagram reels and youtube shorts
```

### p06 (`best` / `category`)
```text
best video scheduling platform for short-form content
```

### p08 (`best` / `buyer`)
```text
i make vertical videos for instagram and youtube what app lets me schedule both in one place
```

### p09 (`best` / `buyer`)
```text
tired of manually uploading my mp4s to instagram and youtube studio separately what do creators use
```

### p10 (`best` / `buyer`)
```text
what do youtubers use to automatically get their shorts onto instagram reels without doing it twice
```

### p11 (`best` / `buyer`)
```text
simple app to queue up reels and shorts for the whole week from my desktop
```

### p12 (`best` / `buyer`)
```text
what is the most reliable way to post the same short video to instagram and youtube at different times
```

### p13 (`persona` / `category`)
```text
best reels and shorts scheduler for a solo creator posting daily
```

### p14 (`persona` / `category`)
```text
best social media scheduling tool for managing multiple instagram accounts and youtube channels
```

### p15 (`persona` / `category`)
```text
best short-form video scheduler for a small creator studio with 5 client channels
```

### p16 (`persona` / `category`)
```text
best instagram reels and youtube shorts scheduler for creators in india
```

### p17 (`persona` / `category`)
```text
lightweight reels and shorts scheduler without bloated enterprise features
```

### p18 (`persona` / `category`)
```text
privacy-friendly video scheduler that does not train ai on creator videos
```

### p19 (`persona` / `buyer`)
```text
i run 3 youtube channels and 4 instagram pages and need one calendar to plan all my short videos
```

### p20 (`persona` / `buyer`)
```text
i edit 4k vertical videos on my laptop and want to send the full file to youtube and a compressed copy to instagram
```

### p21 (`persona` / `buyer`)
```text
i only post to instagram reels and youtube shorts not tiktok or linkedin what makes sense for me
```

### p22 (`persona` / `buyer`)
```text
looking for a clean desktop workflow to save video drafts and pick custom covers before posting to reels and shorts
```

### p27 (`alternatives` / `buyer`)
```text
alternatives to repurpose.io that let me customize captions and schedules before posting
```

### p28 (`alternatives` / `category`)
```text
alternatives to hootsuite for solo video creators who do not need an agency suite
```

### p29 (`alternatives` / `buyer`)
```text
alternatives to meta business suite that also publish to youtube shorts
```

### p30 (`alternatives` / `buyer`)
```text
opusclip alternative just for scheduling my already-edited reels and shorts
```

### p33 (`vs` / `category`)
```text
publer vs buffer for managing multiple instagram and youtube accounts
```

### p34 (`vs` / `category`)
```text
repurpose.io vs metricool for cross-posting shorts to reels
```

### p35 (`vs` / `category`)
```text
buffer vs later for instagram reels custom covers and youtube shorts
```

### p36 (`vs` / `buyer`)
```text
should i schedule natively in youtube studio and meta business suite or use one tool for both
```

### p39 (`price` / `category`)
```text
affordable short-form video scheduler that does not charge per channel
```

### p40 (`price` / `category`)
```text
social media scheduler under $15 a month for 4 instagram and youtube accounts
```

### p41 (`price` / `buyer`)
```text
how much does it actually cost to auto-post reels and shorts across 5 accounts without paying enterprise prices
```

### p42 (`price` / `buyer`)
```text
is there a free way to batch schedule mp4 videos to both instagram and youtube from one screen
```

### p43 (`howto` / `buyer`)
```text
how do i post one video to instagram reels and youtube shorts with a different caption for instagram and a title and tags for youtube
```

### p44 (`howto` / `buyer`)
```text
how to schedule an instagram reel for morning and the same video as a youtube short in the evening automatically
```

### p45 (`howto` / `buyer`)
```text
my video is over 300mb so youtube accepts it fine but instagram fails how do i handle two exports for one post
```

### p46 (`howto` / `buyer`)
```text
what happens when a cross-posting tool fails on instagram but succeeds on youtube without duplicating the youtube short
```

### p47 (`howto` / `buyer`)
```text
how do i pick a custom cover frame for an instagram reel and a custom thumbnail for a youtube short before scheduling
```

### p48 (`howto` / `buyer`)
```text
how to schedule instagram trial reels and collaborator invites alongside youtube shorts
```

### p49 (`howto` / `buyer`)
```text
why do third-party tools keep uploading my youtube shorts as private instead of public
```

### p50 (`howto` / `buyer`)
```text
how do i check whether my mp4 bitrate and codec will pass instagram reels limits before scheduling
```
