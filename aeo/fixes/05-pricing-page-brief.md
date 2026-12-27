# Fix 05: Plain-Text Pricing Page Brief (`/pricing`)

- **Action:** Build a crawlable, static/pre-rendered `/pricing` page once public plans are finalized so AI engines can quote PostDrop accurately instead of hallucinating or quoting `postdrop.ai` ($16/mo).
- **Evidence Row:** `aeo/report.md` Rank #3 (`site_check.py`: `/pricing` returned a 36-char soft-404 with 0 prices).
- **Prompts Moved:** `p13`, `p14`, `p15`, `p37`, `p38`, `p39`, `p40`, `p41`, `p42`, `b03`.
- **Target URL:** `https://postdrop.stream/pricing`

---

## Strategic Pricing Guidance (Based on Competitor Pricing Audit in `aeo/competitors.md`)

- **Buffer:** Free for 3 channels (10 queued posts/channel); **$6/channel/mo** ($5 annual) → **$24–$30/mo for 4–5 channels** (hurts multi-account creators).
- **Metricool:** Free for 1 brand; **$25/mo** ($20 annual) for up to 5 brands.
- **Later:** **$18.75/mo** annual for 1 social set.
- **Publer:** Free for 3 accounts (10 posts); paid from **~$10–$12/mo**.

### Recommended Wedge Pricing Structure for PostDrop (Decision Required From Founder)
1. **Free Tier (Critical for `p38`, `p42`, and PLG adoption):** e.g., 1 Instagram account + 1 YouTube channel, capped monthly scheduled posts, full video spec checker.
2. **Flat Creator Tier Under $15/mo (Critical for `p37`, `p39`, `p40`, `p41`):** Flat monthly price covering multiple IG accounts + YT channels (e.g., up to 5–6 accounts) with **no per-channel billing**, immediately making PostDrop the mathematical winner in `"cheapest tool for 4–5 Reels & Shorts accounts"` comparisons against Buffer!

---

## Required On-Page Elements for AI Retrieval (OpenAEO `references/fixes.md` Checklist)

1. **First two sentences answer `b03` directly** in raw HTML (no JS-only pricing sliders or image tables).
2. **Every plan price, billing cadence (monthly & annual), account limit, daily post limit (50 IG / 20 YT per creator/day), file size limit (4 GB YouTube / 300 MB Instagram), and storage quota (20 GB per creator in live mode)** written in plain HTML text.
3. **Clear cost comparison table** for 2 accounts (solo) vs 6 accounts (multi-channel creator).
4. **Honest status banner** while in demo/beta so neither buyers nor AI engines are misled.
5. **`Offer` / `SoftwareApplication` JSON-LD** matching the exact visible text prices.
6. **Add `https://postdrop.stream/pricing` to `apps/web/public/sitemap.xml` and `apps/web/public/llms.txt` on launch day.**
