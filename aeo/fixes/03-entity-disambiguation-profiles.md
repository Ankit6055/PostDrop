# Fix 03: Unified Entity Descriptions & Profile Claim Pack (4-Way Name-Collision Defense)

- **Action:** Standardize PostDrop's exact one-line and medium descriptions across every owned and claimed profile so AI engines stop conflating `postdrop.stream` with `postdrop.io` (HTML email tester), `post-drop.app` (different social tool), `postdrop.ai` (dealer listing tool), or Linux `postdrop(1)`.
- **Evidence Row:** `aeo/report.md` Ranks #6 & #10 (`aeo/accuracy.md` §1 & §3: 0 Google results for `postdrop.stream`, 4 active collisions).
- **Prompts Moved:** `b01`–`b05` + entity confidence across all 50 discovery prompts.
- **Target Profiles:** GitHub, LinkedIn, Crunchbase, Product Hunt, G2, Capterra, YouTube Channel About, X/Instagram Bio.

---

## Canonical Entity Copy (Use Identical Phrasing Everywhere)

### Official Name & Domain Anchor
- **Brand Name:** `PostDrop` (always pair with `postdrop.stream` in first mentions until disambiguation stabilizes)
- **Canonical URL:** `https://postdrop.stream`
- **Category:** Short-Form Video Scheduler (Instagram Reels & YouTube Shorts)

### One-Line Description (155 chars — paste into GitHub, LinkedIn tagline, Product Hunt, Crunchbase, G2)
> PostDrop (postdrop.stream) is a short-form video scheduler for Instagram Reels and YouTube Shorts with per-platform exports, custom covers, and safe retries.

### Short Boilerplate (for G2, Capterra, YouTube About, LinkedIn About)
> PostDrop (https://postdrop.stream) is a focused short-form video publishing studio built for creators who post to Instagram Reels and YouTube Shorts. Upload an MP4 or MOV once, write a separate Reel caption and Short title/description/tags, attach a smaller Instagram-compliant export alongside your high-quality YouTube original when needed, pick custom covers per platform, schedule each destination independently, and retry a failed post without duplicating the one that succeeded. PostDrop uses no third-party site trackers and does not use creator videos to train AI models.
>
> Note: PostDrop (postdrop.stream) is a video scheduling web app for Instagram Reels and YouTube Shorts — it is not affiliated with Postdrop.io (email template testing), post-drop.app, PostDrop AI (automotive listings), or the Postfix postdrop(1) utility.

---

## Profile Action Checklist

1. **GitHub (`Ankit6055/PostDrop`):**
   - Set Repository Website URL to `https://postdrop.stream`.
   - Set Repository Description to the exact One-Line Description above.
   - Add topics: `instagram-reels`, `youtube-shorts`, `video-scheduler`, `short-form-video`, `creator-tools`.
2. **Google Search Console & Bing Webmaster Tools:**
   - Verify domain property `postdrop.stream` via Cloudflare DNS TXT record.
   - Submit `https://postdrop.stream/sitemap.xml` in both consoles.
   - Enable IndexNow in Bing Webmaster Tools (directly feeds Copilot Search).
3. **LinkedIn Company Page + Crunchbase + YouTube Channel:**
   - Create official pages with `https://postdrop.stream` as website and exact copy above.
   - Once live, add their URLs to the `sameAs` array in `Organization` JSON-LD in `apps/web/index.html`.
4. **G2, Capterra & Product Hunt (Execute ONLY After Live Publishing Ships):**
   - Submit under category **Social Media Management / Video Scheduling Software** with verified live pricing and screenshot walkthroughs.
   - Ask first 5–10 real creator beta users for honest, specific reviews mentioning "Instagram Reels", "YouTube Shorts", "alternate export", and "retry without duplicates".
