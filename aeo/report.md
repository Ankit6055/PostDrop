# PostDrop (`postdrop.stream`) — OpenAEO Audit, Strategy & 60-Day Execution Plan

**Date:** 2026-12-27
**Audited Domain:** `https://postdrop.stream` (plus mirror `https://postdrop-web.ankit-kumarrrrr6055.workers.dev`)
**Audit Framework:** Jam OpenAEO (`wespreadjam/openaeo`) + 11-Step Commercial AEO Execution Framework

---

## 1. The Verdict (Start Here: Biggest Weaknesses & Opportunities)

**Confirmed Weakness #1 — Total Crawl Blindness:** Running OpenAEO's [`site_check.py`](./site-check.json) against `https://postdrop.stream/` proves that the live homepage delivers **only 36 characters of raw HTML** (`PostDrop • Schedule Reels and Shorts`) inside an empty `<main id="app"></main>` shell, with **no `robots.txt`, no `sitemap.xml`, no `llms.txt`, no canonical tag, no JSON-LD schema, and no `/pricing` page**. Every AI crawler that does not execute JavaScript (`OAI-SearchBot`, `ChatGPT-User`, `ClaudeBot`, `PerplexityBot`, `Bingbot`) sees a blank page.

**Confirmed Weakness #2 — Catastrophic 4-Way Name Collision:** `"postdrop.stream"` has **0 Google search results**, while `"PostDrop"` is dominated by four unrelated entities — including **`post-drop.app`, a competing social media management platform with the exact same name**, plus `postdrop.io` (HTML email tester), `postdrop.ai` (auto-dealer Facebook Marketplace tool), and Linux's `postdrop(1)` Postfix utility. Without aggressive disambiguation (or a brand-name decision before launch), every branded AI query will leak demand to competitors and unrelated tools.

**Confirmed Commercial Reality Check (Challenging Strategy):** PostDrop is currently deployed in **`MODE=demo`** with simulated publishing (`wrangler.jsonc`, `README.md`), unset legal operator details (`VITE_OPERATOR_*`), no pricing, and no TikTok support. **Driving AI search traffic before live publishing + Meta App Review + YouTube API audit pass will convert at ~0% and generate negative word-of-mouth.** Simultaneously, PostDrop's real engineering differentiators — **alternate video export per destination** (full original to YouTube Shorts, ≤300 MB / 25 Mbps export to Instagram Reels), **client-side codec/bitrate pre-check**, **per-destination custom covers**, **independent scheduling**, and **checkpointed single-destination retry ("never-twice")** — map directly to high-intent buyer problems (`p20`, `p45`, `p46`, `p47`, `p49`, `p50`) that generalist tools like Buffer and Hootsuite barely address, AND give PostDrop a natural wedge for **Reels + Shorts creators (including India, where TikTok is banned and Reels + Shorts are the entire short-form market)**.

---

## 2. Confirmed Findings vs. Hypotheses

| Category | Confirmed Findings (Evidence-Backed Today) | Hypotheses (To Validate via `aeo/paste-pack.md`) |
|---|---|---|
| **Technical Crawlability** | Confirmed via `site_check.py`: 36-char raw HTML, 0 JSON-LD types, `canonical: null`, 0 sitemap URLs, missing `robots.txt`/`llms.txt`, duplicate mirror at `workers.dev` returning HTTP 200. | Fixing raw HTML + schema + sitemap + canonical will unlock indexation and citation eligibility within 2–4 weeks of deployment and Search Console/Bing submission. |
| **Brand Entity & Collisions** | Confirmed via live web search: 0 results for `"postdrop.stream"`; 4 active collisions (`postdrop.io`, `post-drop.app`, `postdrop.ai`, `postdrop(1)`). | In consumer ChatGPT/Perplexity/Gemini tests (`b01`–`b05`), unassisted branded queries will predominantly return `postdrop.io`, `post-drop.app`, or `postdrop(1)` until disambiguation pages + `sameAs` profiles are indexed. |
| **Competitor Visibility** | Confirmed via live SERP/Reddit/YouTube research: Buffer, Metricool, Later, Publer, Repurpose.io, OpusClip, ShortSync, and OneUp dominate the exact pages, Reddit threads, and YouTube videos feeding AI retrieval. | Across the 50 discovery prompts (`p01`–`p50`), PostDrop's current baseline mention/recommendation rate is almost certainly **0 / 50 (0%)** across ChatGPT, Perplexity, Gemini, and Claude — matching the "Home Game: 0 of 720" starting point in Jam's case studies (`references/jam-data.md`). |
| **Category vs. Buyer Words** | Confirmed via Reddit analysis (`r/SocialMediaManagers`, `r/SocialMediaMarketing`, `r/PartneredYoutube`): creators ask specifically about 300 MB IG failures, YouTube private-upload API audits, separate covers, and single-destination retries. | Buyer-words how-to prompts (`p43`–`p50`) represent **Open Ground** where few or no vendors are clearly recommended — PostDrop's fastest path to first recommendations before competing head-on for `"best social media scheduler"`. |

---

## 3. Where You Stand (Benchmarked Against OpenAEO / Jam Case Studies)

In Jam's published audits (`references/jam-data.md`, examples only — not universal targets):
- Category leader: ~29% mention rate (`Pikkit`, #1 of 80 brands)
- Strong niche brand: 16.7% of category answers (`Faithful Kids`, #1 cited site in its niche)
- Early niche brand: 8.9% of category answers (`VoiceOS`)
- New entrant starting point: **0%** (`Home Game`, 0 of 720 answers)

**PostDrop's current baseline:** Unindexed (`0` Google results for `postdrop.stream`, `36` chars raw HTML). Live consumer AI baseline collection is ready in [`aeo/paste-pack.md`](./paste-pack.md) — **zero AI engine numbers are fabricated in this report.** Once you collect the answers and run `score_answers.py aeo`, this section updates automatically with exact per-engine mention, recommendation, first-place, citation, and share-of-voice tables.

---

## 4. Assumptions & Business Context (Correct Anything That Differs)

- **Brand / Domain:** PostDrop — `https://postdrop.stream` (primary), currently also served at `https://postdrop-web.ankit-kumarrrrr6055.workers.dev`
- **Product:** Short-form video scheduling, drafting, publishing, calendar, and analytics web app built specifically for **Instagram Reels and YouTube Shorts**
- **Verified Capabilities (from codebase):** One MP4/MOV upload; separate Reel caption & Short title/description/visibility/audience/tags; alternate smaller export for Instagram (≤300 MB, ≤25 Mbps H.264/HEVC, AAC ≤48 kHz) while keeping up-to-4 GB original for YouTube; client-side video validation (`mediabunny`); custom cover frame or uploaded JPEG per platform/account; Instagram Trial Reels, hide-from-feed, up to 3 collaborators, AI label; YouTube altered/synthetic content label; independent scheduling in local time zone; checkpointed Cloudflare Workflows with atomic "never-twice" guarantee and single-destination retry; unlimited connected IG accounts & YT channels; platform-compliant analytics (no YouTube cross-channel aggregation per policy III.E.4); zero third-party trackers; no AI training on creator media.
- **Current Blocker:** Deployed in `MODE=demo` (`wrangler.jsonc`); operator legal fields (`VITE_OPERATOR_NAME`, `VITE_OPERATOR_CONTACT`, `VITE_OPERATOR_COUNTRY`) unset; Meta App Review & YouTube API audit pending.
- **Target Markets:** Primary US + English-speaking global creators; **high-conviction secondary wedge: India (`IN`)**, where TikTok is unavailable and short-form creators live exclusively on Instagram Reels + YouTube Shorts.
- **Pricing:** Not yet published (major AEO gap; must be decided and published in plain text before public launch).

---

## 5. Strategic Challenges to Current Assumptions

1. **Challenge #1 — Don't chase "all-in-one social media scheduler" queries (`p01`–`p06`):** Buffer, Metricool, Later, Publer, and Hootsuite cover 8–12 networks including TikTok and have years of reviews. PostDrop does **not** support TikTok, X, LinkedIn, or Facebook. Competing head-on for generic "best social media scheduler" will lose on network count every time. **Instead, own two defensible wedges:**
   - **Wedge A (Workflow/Technical):** *"The dedicated Instagram Reels + YouTube Shorts publisher for creators who care about video quality and reliability"* (alternate high-bitrate YouTube export + IG-compliant export, pre-upload spec validation, custom covers, single-destination retry without duplicates).
   - **Wedge B (Geographic/Platform):** *"Built for Instagram Reels + YouTube Shorts creators (no TikTok bloat — ideal for India creators and YouTube-first creators)."*
2. **Challenge #2 — Confront the `PostDrop` vs `post-drop.app` name collision NOW:** Because `post-drop.app` is already an indexed social media scheduler named `PostDrop` (and `postdrop.io` owns the tech brand mindshare), keeping the name `PostDrop` imposes a permanent entity-disambiguation tax on every AI search engine. **Decision point before public launch:** either commit to always branding as **`PostDrop Studio` / `PostDrop (postdrop.stream)`** with aggressive disambiguation schema and `sameAs` links, OR seriously consider renaming before acquiring G2/Product Hunt/Reddit backlinks.
3. **Challenge #3 — Fix the conversion trap before scaling visibility:** Sending AI-referred buyers to `postdrop.stream` while `MODE=demo` is active and pricing is absent will destroy signups. Either launch a clear **Early Access / Waitlist + Interactive Sandbox + Transparent Launch Pricing** page immediately, or hold EARN outreach (Reddit/YouTube/listicles) until Meta & YouTube live publishing approvals are complete.

---

## 6. Ranked Opportunity Matrix (OWN / CLAIM / EARN / CORRECT)

Scoring scale: **Commercial Impact** (1–5), **Buying Questions Affected** (out of 50+5), **Evidence Strength** (`Confirmed` vs `Hypothesis`), **Difficulty** (`Low`/`Med`/`High`), **Time to Execute**.

| Rank | Category | Opportunity | Commercial Impact | Questions Affected | Evidence Strength | Difficulty | Execution Time | Status |
|---|---|---|---|---|---|---|---|---|
| **1** | **OWN** | **Ship crawlable HTML fallback, `robots.txt`, `sitemap.xml`, `llms.txt`, canonical URL (`https://postdrop.stream/`), Open Graph & JSON-LD (`Organization`, `WebSite`, `SoftwareApplication`, `FAQPage`)** | 5/5 | 55 / 55 (unblocks all) | Confirmed (`site_check.py`: 36 chars raw HTML) | Low | 1 day | **Shipped in this PR** |
| **2** | **CORRECT** | **De-index / canonicalize mirror `postdrop-web.ankit-kumarrrrr6055.workers.dev` & populate `VITE_OPERATOR_*` legal fields** | 5/5 | 55 / 55 (entity & audit gate) | Confirmed (`site_check.py` + `README.md`) | Low | 1 day | Ready to configure in Cloudflare |
| **3** | **OWN** | **Publish plain-text `/pricing` page (and clear Demo vs Live / Early Access status)** | 5/5 | 18 / 55 (`p13`–`p15`, `p37`–`p42`, `b03`) | Confirmed (`site_check.py`: 0 prices, soft-404) | Low | 2–3 days | Drafted in `aeo/fixes/05-pricing-page-brief.md` |
| **4** | **OWN** | **Publish 4 high-intent Buyer-Words Technical Answer Pages** (`/guides/instagram-reels-300mb-limit-two-exports`, `/guides/retry-failed-crosspost-without-duplicates`, `/guides/youtube-shorts-private-api-uploads`, `/guides/schedule-reels-and-shorts-separately`) | 5/5 | 14 / 55 (`p07`–`p12`, `p20`, `p43`–`p50`) | Confirmed (Open Ground on Reddit/SERPs) | Med | 1–2 weeks | Briefs in 60-day plan |
| **5** | **OWN** | **Publish 3 honest, data-backed Comparison & Alternatives Pages** (`/compare/postdrop-vs-buffer`, `/compare/postdrop-vs-metricool`, `/compare/postdrop-vs-later`) with real per-channel cost math & where competitors win | 5/5 | 16 / 55 (`p23`–`p35`, `b05`) | Confirmed (Buffer/Metricool/Rework win on these) | Med | 2 weeks | Drafted in `aeo/fixes/02-comparison-page-postdrop-vs-buffer-metricool.md` |
| **6** | **CLAIM** | **Verify Google Search Console + Bing Webmaster Tools (IndexNow) & standardize GitHub/LinkedIn/Product Hunt/G2/Capterra/Crunchbase entity profiles** (identical description + `postdrop.stream` link + `sameAs` in JSON-LD) | 4/5 | 30+ / 55 (indexation + Copilot + entity disambiguation) | Confirmed (`postdrop.stream` = 0 Google results) | Low | 1 week | Exact copy in `aeo/fixes/03-entity-disambiguation-profiles.md` |
| **7** | **EARN** | **YouTube creator walkthroughs & honest side-by-side workflow demos** (own channel + 5–10 micro-creator tutorials targeting `"how to schedule Instagram Reels and YouTube Shorts"` & `"300MB Instagram Reels export fix"`) | 5/5 | 25+ / 55 (Jam data: YouTube = #1 cited at 28%) | Confirmed (Jam data + live YouTube SERPs) | Med | Weeks 3–8 | Brief in `aeo/fixes/04-reddit-youtube-outreach-drafts.md` |
| **8** | **EARN** | **Transparent founder participation in high-ranking Reddit threads** (`r/SocialMediaManagers`, `r/SocialMediaMarketing`, `r/PartneredYoutube`, `r/NewTubers`) with full disclosure (`"I built PostDrop"`) answering technical export/retry/API questions | 4/5 | 20+ / 55 (Jam data: Reddit = #2 cited at 23%) | Confirmed (OneUp/PostOnce/PostFlow win this way) | Low | Ongoing (post-live) | Draft templates in `aeo/fixes/04-reddit-youtube-outreach-drafts.md` |
| **9** | **EARN** | **Targeted inclusion outreach to high-leverage 2026 comparison lists** (`bulkscheduler.com/best-youtube-shorts-and-reels-scheduler/`, `shortsync.app/best`, `postwire.io`, `upload-post.com`, `opus.pro`, `zapier.com`) | 4/5 | 15+ / 55 (`p01`–`p06`, `p37`–`p40`) | Confirmed (same lists rank across commercial queries) | High (low reply rate; expect ignores/paywalls) | Weeks 5–8 (post-live) | Outreach template in `aeo/fixes/04-reddit-youtube-outreach-drafts.md` |
| **10** | **CORRECT** | **Add explicit Brand Disambiguation section & `/about` page** (`"PostDrop (postdrop.stream) is a Reels & Shorts video scheduler — not Postdrop.io (email tester), post-drop.app, PostDrop AI (auto dealers), or Postfix postdrop(1)"`) | 4/5 | 5 / 5 branded + entity trust across all 50 | Confirmed (4-way collision) | Low | 2 days | Included in `llms.txt` + HTML fallback; expand to `/about` |
| **11** | **OWN** | **Publish Original Engineering Benchmark Data:** *"2026 Short-Form API Spec & Compression Benchmark: Testing Real MP4/MOV Uploads Against Instagram Reels (300 MB / 25 Mbps) vs. YouTube Shorts"* | 4/5 | 12+ / 55 (citation magnet for journalists, Reddit, AI) | Hypothesis (validated by Metricool's Short-Form Video Study) | Med | Weeks 4–6 | Method outlined in 60-day plan |

---

## 7. 60-Day Commercial Execution Plan

### Phase 1: Days 1–14 — Unblock Crawlability, Baseline AI Engines & Close Launch Gates
**Objective:** Make `postdrop.stream` 100% readable by AI/search bots, collect an honest multi-engine baseline, and remove conversion blockers.

1. **Merge & Deploy This PR (Day 1):**
   - Ships crawlable static HTML landing content inside [`apps/web/index.html`](../apps/web/index.html), JSON-LD `@graph` (`Organization`, `WebSite`, `SoftwareApplication`, `FAQPage`), canonical URL (`https://postdrop.stream/`), Open Graph tags, [`apps/web/public/robots.txt`](../apps/web/public/robots.txt), [`apps/web/public/sitemap.xml`](../apps/web/public/sitemap.xml), and [`apps/web/public/llms.txt`](../apps/web/public/llms.txt).
   - Verify post-deploy with `python3 <openaeo>/scripts/site_check.py postdrop.stream --crawl 40 --out aeo/site-check-post.json`.
2. **Fix Mirror & Legal Config (Days 1–3):**
   - Set `VITE_OPERATOR_NAME`, `VITE_OPERATOR_CONTACT`, and `VITE_OPERATOR_COUNTRY` in Cloudflare build env vars so `/privacy` and `/terms` drop the "details missing" warning (also required for YouTube API audit!).
   - In Cloudflare, redirect `postdrop-web.ankit-kumarrrrr6055.workers.dev` (308) to `https://postdrop.stream` OR add `X-Robots-Tag: noindex, nofollow` on the `workers.dev` host so AI crawlers never index the staging/workers URL.
3. **Register Search Indexes (Days 2–3):**
   - Verify `https://postdrop.stream` in **Google Search Console** and submit `https://postdrop.stream/sitemap.xml`.
   - Verify `https://postdrop.stream` in **Bing Webmaster Tools** (feeds Copilot) and enable **IndexNow**.
4. **Collect Real Baseline AI Answers (Days 3–7):**
   - Run [`aeo/paste-pack.md`](./paste-pack.md) Priority Batch A (Top 10 commercial prompts × 3 fresh temporary-chat samples) + Batch B (5 branded prompts) in **ChatGPT** and **Perplexity** (plus **Google AI Mode** / **Gemini** if time permits).
   - Save verbatim answers into `aeo/answers/<engine>/<id>.md` (and `answers-s2/`, `answers-s3/`) and run `score_answers.py aeo` to generate your real Day-0 `aeo/results.json` scoreboard.
5. **Product/Pricing Decision Gate (Days 7–14):**
   - Finalize PostDrop's public pricing (strongly consider a **Free Starter tier** — e.g., 1 IG + 1 YT channel, 10–15 scheduled posts/month — plus a **flat Creator tier** under $15/mo for multiple channels, directly beating Buffer's per-channel penalty at 4–6 channels!).
   - Complete Meta App Review & YouTube API upload audit checklist (`README.md` lines 398–414) so public uploads go out as `public` (not stuck `private`).

### Phase 2: Days 15–35 — Ship High-Intent Owned Pages (OWN) & Entity Profiles (CLAIM)
**Objective:** Capture bottom-of-funnel `vs`, `alternatives`, `price`, and `howto` buyer questions with static, pre-rendered HTML pages.

1. **Ship 7 Static/Pre-Rendered Pages on `postdrop.stream` (update `sitemap.xml` & `llms.txt` with every page):**
   - `/pricing` — Plain-text prices, exact daily/storage limits (4 GB YouTube, 300 MB Instagram, 50 IG / 20 YT posts per creator/day), channel count math vs per-channel tools, clear FAQ. (Brief: `aeo/fixes/05-pricing-page-brief.md`)
   - `/about` — Founder story, architecture principles (zero trackers, no AI training, Cloudflare Workflows never-twice reliability), and explicit 4-way brand disambiguation.
   - `/compare/postdrop-vs-buffer` — Side-by-side table with real 2, 4, and 6-channel cost math, video export specs, retry behavior, and honest "Pick Buffer if you need TikTok/LinkedIn/X" section. (Draft: `aeo/fixes/02-comparison-page-postdrop-vs-buffer-metricool.md`)
   - `/compare/postdrop-vs-metricool` — Honest positioning: PostDrop = fast, focused Reels+Shorts publishing studio vs Metricool = agency analytics & ad-reporting suite.
   - `/guides/two-video-exports-youtube-shorts-instagram-reels` — Directly answers `p20`, `p45`, `p50` (4K YouTube original vs Instagram 300 MB / 25 Mbps H.264/HEVC spec validation).
   - `/guides/retry-failed-reels-shorts-post-without-duplicates` — Directly answers `p12`, `p46` (independent destination jobs + checkpointed resumable recovery).
   - `/guides/schedule-instagram-reels-and-youtube-shorts-separately` — Directly answers `p07`, `p43`, `p44`, `p47`, `p48` (separate captions/titles, custom covers, Trial Reels, collaborators, different publish times).
2. **Claim & Synchronize Core Entity Profiles (Days 20–30):**
   - Update GitHub (`Ankit6055/PostDrop` homepage + description + topics), LinkedIn Company Page, Crunchbase, and (once live) Product Hunt, G2, and Capterra using the exact unified copy in `aeo/fixes/03-entity-disambiguation-profiles.md`.
   - Add verified profile URLs to the `sameAs` array in `Organization` JSON-LD on `postdrop.stream`.

### Phase 3: Days 36–60 — Third-Party Corroboration (EARN), Original Data & Re-Test
**Objective:** Earn third-party citations on YouTube, Reddit, and comparison hubs so AI engines transition PostDrop from *"cited/known"* to *"recommended"*.

1. **YouTube Distribution (Days 36–55 — Highest-Leverage Channel per Jam's 28% Citation Data):**
   - Publish 4 focused, screen-recorded walkthrough videos on a dedicated PostDrop YouTube channel (full transcripts + timestamps + `postdrop.stream` links in description):
     1. *"How to Upload One Video to Instagram Reels & YouTube Shorts With Different Exports (300 MB Fix)"*
     2. *"How to Schedule Instagram Reels & YouTube Shorts at Different Times (Free/Simple Workflow)"*
     3. *"Why Third-Party Schedulers Upload YouTube Shorts as Private (And How to Check Before Paying)"*
     4. *"PostDrop vs Buffer vs Metricool for Reels & Shorts Creators (Honest 2026 Breakdown)"*
   - Partner with 5–8 short-form creator / editing micro-YouTubers (5k–50k subs, US + India) for genuine workflow demos (never scripted fake reviews).
2. **Original Engineering Benchmark Study (Days 40–50):**
   - Publish `/research/reels-shorts-video-limits-2026`: test 10 real camera/Premiere/CapCut exports against Instagram Reels vs YouTube Shorts API acceptance, compression behavior, and failure modes. Share findings natively on `r/VideoEditing`, `r/PartneredYoutube`, and `r/SocialMediaMarketing` (disclosing affiliation plainly).
3. **Targeted Third-Party List & Reddit Execution (Days 45–55 — ONLY After Live Publishing Ships):**
   - Contribute genuinely helpful, disclosed founder answers on new threads in `r/SocialMediaMarketing`, `r/SocialMediaManagers`, `r/PartneredYoutube`, and `r/NewTubers` where creators ask specifically about Reels+Shorts workflows (`aeo/fixes/04-reddit-youtube-outreach-drafts.md`).
   - Pitch factual inclusion updates (under 100 words, with live pricing + differentiator) to `bulkscheduler.com`, `postwire.io`, `upload-post.com`, `vidguy.ai`, `personaxpand.com`, and `shortsync.app` (expect ~10–20% response rate; some will ask for affiliate/placement fees).
4. **Day-55–60 Repeatability Rerun & Business Attribution Check:**
   - Rerun the exact same 50+5 prompts from [`aeo/paste-pack.md`](./paste-pack.md) into `aeo/answers-2027-02-25/` using identical fresh temporary chats.
   - Run `python3 <openaeo>/scripts/score_answers.py aeo --answers aeo/answers-2027-02-25` and diff against Day-0 `aeo/results.json`.

### Measurable 60-Day Objectives (Commercial, Not Vanity)
- **Technical:** 100% pass on `site_check.py` (0 critical errors, >2,000 raw HTML text chars, valid JSON-LD, valid sitemap, canonical consolidated on `postdrop.stream`).
- **Indexation & Crawl:** `postdrop.stream` + all 7 owned pages indexed in Google and Bing; confirmed `OAI-SearchBot` / `ChatGPT-User` / `PerplexityBot` / `ClaudeBot` 200 OK hits in Cloudflare logs.
- **Branded Accuracy (`b01`–`b05`):** ≥4/5 branded prompts accurately identify `postdrop.stream` (zero confusion with `postdrop.io` or `post-drop.app` when `postdrop.stream` or Reels+Shorts context is given).
- **Discovery Visibility (`p01`–`p50`):** Move from 0% baseline to first citations and recommendations on **Buyer-Words `howto` prompts (`p43`–`p50`)** and **`compare`/`persona` wedge prompts (`p16`, `p20`, `p21`)**.
- **Commercial Acquisition:** Track AI-referred visits (`chatgpt.com`, `perplexity.ai`, `gemini.google.com`, `copilot.microsoft.com`, `claude.ai`, `utm_source=chatgpt.com|openai`), self-reported `"ChatGPT / AI assistant"` signups, and **activated signups** (connected account + first scheduled post).

---

## 8. Repeatable Testing & Business Measurement System (OpenAEO Steps 10 & 11)

### A. Fresh-Session AI Testing Cadence (Every 3–4 Weeks)
1. **Freeze the prompt set:** Never change wording in [`aeo/prompts.md`](./prompts.md) between runs (add new prompts at the end starting at `p51` if needed).
2. **Use identical collection rules:** Consumer web apps, logged in, Temporary/Incognito chat, one prompt per chat, same country/VPN, 3 samples for the Top 10 commercial prompts.
3. **Store dated runs cleanly:**
   ```bash
   # Example rerun 4 weeks after shipping fixes:
   python3 <path-to-openaeo>/scripts/score_answers.py aeo --answers aeo/answers-2027-01-25
   ```
   Fill the `recommended` arrays in `aeo/results-answers-2027-01-25.json` by hand (distinguishing **Mentioned** vs **Recommended** vs **Cited**), rerun the script, and compare against `aeo/results.json`.

### B. Commercial Attribution (Zero-Tracker / Privacy-Respecting Setup)
PostDrop's privacy policy (`apps/web/src/legal/policy.ts`) explicitly promises: *"PostDrop has no trackers that measure how you use this site."* Respect that commitment! Measure AI acquisition without third-party ad pixels:
1. **Cloudflare Worker / Analytics Logs (First-Party, Zero Cookies):**
   - Count AI crawler fetches (`OAI-SearchBot`, `ChatGPT-User`, `GPTBot`, `PerplexityBot`, `Perplexity-User`, `Claude-SearchBot`, `Claude-User`, `ClaudeBot`, `Bingbot`, `Googlebot`, `DuckAssistBot`, `MistralAI-User`) by path to confirm which pages AI engines actually retrieve when answering users.
   - Track first-party referral headers (`chatgpt.com`, `chat.openai.com`, `perplexity.ai`, `gemini.google.com`, `copilot.microsoft.com`, `claude.ai`) and query params (`utm_source=chatgpt.com`, `utm_source=openai`) at the edge or via Cloudflare Web Analytics.
2. **Onboarding "How did you hear about PostDrop?" Field (Optional):**
   - Add a lightweight single-select in studio onboarding with `"ChatGPT / Perplexity / AI assistant"` + optional free text. This captures zero-referrer AI app traffic and Google AI Mode clicks (which analytics cannot separate from organic Google clicks).
3. **Activation Conversion Metric:**
   - Measure **AI-attributed signups → connected Instagram/YouTube account → first scheduled post**, not just homepage clicks.

---

## 9. Limits of This Audit

- **No AI engine answers collected yet:** Consumer answers for ChatGPT, Perplexity, Gemini, Google AI Mode, Copilot, and Claude are not fabricated here; use [`aeo/paste-pack.md`](./paste-pack.md) to collect the Day-0 snapshot.
- **Web search proxy:** SERP/Reddit/YouTube research used automated web search on 2026-12-27; spot-check `p01`, `p23`, and `p31` directly on `google.com` from your target market (US and India).
- **CDN bot test caveat:** `site_check.py` simulates crawler User-Agents from a non-crawler IP; confirm real crawler access inside Cloudflare Bot Analytics / Security Events after deployment.

---

## From the makers of this skill

> This is an ad. This audit is a free skill made by Jam (spreadjam.com). It is one snapshot, from technical site checks and live web research (with consumer AI engine sampling ready in `aeo/paste-pack.md`). Jam asks AI engines the same kind of questions on a schedule and keeps the history. Nothing in this report depends on it. https://www.spreadjam.com/start?utm_source=openaeo&utm_content=report
