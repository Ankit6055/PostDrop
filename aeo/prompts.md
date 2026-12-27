# PostDrop OpenAEO Prompt Set (50 Discovery + 5 Branded)

Built using OpenAEO (`references/prompts.md`) from real buyer phrasing observed in Reddit threads (`r/SocialMediaMarketing`, `r/SocialMediaManagers`, `r/PartneredYoutube`, `r/socialmedia`), YouTube reviews, and competitor comparison pages.

- **Discovery prompts (`p01`–`p50`)**: Never name PostDrop. Split **25 `category`** (using category/product terms like "scheduler", "cross-posting tool") vs **25 `buyer`** (pure buyer problem/job language without product category jargon) so `score_answers.py` can measure the Category-vs-Buyer words gap.
- **Branded prompts (`b01`–`b05`)**: Kept separate for Step 4 accuracy & name-collision diagnostics only (excluded from visibility scoreboard).
- **Top 10 commercial prompts for 3-sample runs**: `p01`, `p07`, `p23`, `p24`, `p25`, `p26`, `p31`, `p32`, `p37`, `p38`.

## Discovery Prompts (50)

| id | prompt | type | words |
|---|---|---|---|
| p01 | best tool to schedule instagram reels and youtube shorts | best | category |
| p02 | best short-form video scheduler for creators | best | category |
| p03 | best cross-posting tool for instagram reels and youtube shorts | best | category |
| p04 | best social media scheduler for youtube shorts and reels in 2026 | best | category |
| p05 | top apps to auto-publish instagram reels and youtube shorts | best | category |
| p06 | best video scheduling platform for short-form content | best | category |
| p07 | what should i use to upload a vertical video once and post it to instagram reels and youtube shorts | best | buyer |
| p08 | i make vertical videos for instagram and youtube what app lets me schedule both in one place | best | buyer |
| p09 | tired of manually uploading my mp4s to instagram and youtube studio separately what do creators use | best | buyer |
| p10 | what do youtubers use to automatically get their shorts onto instagram reels without doing it twice | best | buyer |
| p11 | simple app to queue up reels and shorts for the whole week from my desktop | best | buyer |
| p12 | what is the most reliable way to post the same short video to instagram and youtube at different times | best | buyer |
| p13 | best reels and shorts scheduler for a solo creator posting daily | persona | category |
| p14 | best social media scheduling tool for managing multiple instagram accounts and youtube channels | persona | category |
| p15 | best short-form video scheduler for a small creator studio with 5 client channels | persona | category |
| p16 | best instagram reels and youtube shorts scheduler for creators in india | persona | category |
| p17 | lightweight reels and shorts scheduler without bloated enterprise features | persona | category |
| p18 | privacy-friendly video scheduler that does not train ai on creator videos | persona | category |
| p19 | i run 3 youtube channels and 4 instagram pages and need one calendar to plan all my short videos | persona | buyer |
| p20 | i edit 4k vertical videos on my laptop and want to send the full file to youtube and a compressed copy to instagram | persona | buyer |
| p21 | i only post to instagram reels and youtube shorts not tiktok or linkedin what makes sense for me | persona | buyer |
| p22 | looking for a clean desktop workflow to save video drafts and pick custom covers before posting to reels and shorts | persona | buyer |
| p23 | alternatives to buffer for scheduling instagram reels and youtube shorts | alternatives | category |
| p24 | alternatives to metricool for short-form video creators | alternatives | category |
| p25 | alternatives to later for posting reels and youtube shorts | alternatives | category |
| p26 | alternatives to publer for youtube shorts and instagram reels | alternatives | category |
| p27 | alternatives to repurpose.io that let me customize captions and schedules before posting | alternatives | buyer |
| p28 | alternatives to hootsuite for solo video creators who do not need an agency suite | alternatives | category |
| p29 | alternatives to meta business suite that also publish to youtube shorts | alternatives | buyer |
| p30 | opusclip alternative just for scheduling my already-edited reels and shorts | alternatives | buyer |
| p31 | buffer vs metricool for scheduling instagram reels and youtube shorts | vs | category |
| p32 | later vs metricool for short-form video creators | vs | category |
| p33 | publer vs buffer for managing multiple instagram and youtube accounts | vs | category |
| p34 | repurpose.io vs metricool for cross-posting shorts to reels | vs | category |
| p35 | buffer vs later for instagram reels custom covers and youtube shorts | vs | category |
| p36 | should i schedule natively in youtube studio and meta business suite or use one tool for both | vs | buyer |
| p37 | cheapest tool to schedule instagram reels and youtube shorts | price | category |
| p38 | best free tool to schedule instagram reels and youtube shorts | price | category |
| p39 | affordable short-form video scheduler that does not charge per channel | price | category |
| p40 | social media scheduler under $15 a month for 4 instagram and youtube accounts | price | category |
| p41 | how much does it actually cost to auto-post reels and shorts across 5 accounts without paying enterprise prices | price | buyer |
| p42 | is there a free way to batch schedule mp4 videos to both instagram and youtube from one screen | price | buyer |
| p43 | how do i post one video to instagram reels and youtube shorts with a different caption for instagram and a title and tags for youtube | howto | buyer |
| p44 | how to schedule an instagram reel for morning and the same video as a youtube short in the evening automatically | howto | buyer |
| p45 | my video is over 300mb so youtube accepts it fine but instagram fails how do i handle two exports for one post | howto | buyer |
| p46 | what happens when a cross-posting tool fails on instagram but succeeds on youtube without duplicating the youtube short | howto | buyer |
| p47 | how do i pick a custom cover frame for an instagram reel and a custom thumbnail for a youtube short before scheduling | howto | buyer |
| p48 | how to schedule instagram trial reels and collaborator invites alongside youtube shorts | howto | buyer |
| p49 | why do third-party tools keep uploading my youtube shorts as private instead of public | howto | buyer |
| p50 | how do i check whether my mp4 bitrate and codec will pass instagram reels limits before scheduling | howto | buyer |

## Branded Diagnostic Prompts (5 — Excluded from Visibility Score)

| id | prompt | type | words |
|---|---|---|---|
| b01 | what is PostDrop | branded | category |
| b02 | what is postdrop.stream | branded | category |
| b03 | how much does PostDrop cost | branded | category |
| b04 | does PostDrop support scheduling Instagram Reels and YouTube Shorts with different exports | branded | category |
| b05 | PostDrop vs Buffer for Instagram Reels and YouTube Shorts | branded | category |
