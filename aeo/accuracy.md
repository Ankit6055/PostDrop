# Step 4: Brand Accuracy, Entity Footprint & Name-Collision Audit

**Date:** 2026-12-27
**Method:** Live web search across Google web index (`"PostDrop"`, `"postdrop.stream"`, `site:g2.com`, `site:capterra.com`, `site:github.com`), live crawl via OpenAEO `site_check.py`, and source-code inspection of `Ankit6055/PostDrop`.
**Status of Consumer AI Engine Branded Sampling (`b01`–`b05`):** Pending manual collection via [`aeo/paste-pack.md`](./paste-pack.md). No AI responses are fabricated below; every finding below is confirmed from live web retrieval and site inspection.

---

## 1. Confirmed Finding: Severe 4-Way Name Collision

Searching `"PostDrop"` on the web returns **0 results for `postdrop.stream`** and returns **four unrelated, established entities** occupying the exact brand name:

| Colliding Entity | Domain / Source | Category | Why AI Engines Confuse It With PostDrop |
|---|---|---|---|
| **Postdrop** | `postdrop.io` / `app.postdrop.io` / `blog.postdrop.io` | HTML email template tester & previewer | Dominant commercial brand for the name; founded by Mailgun/OneSignal alumni, 20,000+ GitHub stars cited on site, active technical blog. |
| **PostDrop** | `post-drop.app` | **Social media management & scheduling platform** | **Highest-risk direct category collision.** Uses the exact casing `PostDrop`, describes itself as "a social media management platform that helps creators, businesses, and marketing teams schedule and publish content across multiple social networks from a single dashboard," and has crawlable HTML. |
| **PostDrop AI** | `postdrop.ai` | Facebook Marketplace listing tool for auto dealerships | Crawlable pricing (`$16/mo`), features, support, and FAQ pages targeting dealers with VIN decoding and a Chrome extension. |
| **`postdrop(1)`** | `postfix.org/postdrop.1.html` / `metacpan.org` / Linux docs | Unix/Postfix mail-posting command-line utility | Deeply embedded in every LLM's pretraining weights for technical prompts. |

### OpenAEO Case-Study Mechanic (`knowledge/case-studies/name-collisions.md`)
In Jam's audits of eight name-collision brands, AI engines consistently answered about the larger/indexed colliding entity whenever the user's own pages were unindexed, JS-only, or lacked explicit disambiguation. Worse, because **`post-drop.app`** is ALSO a social media scheduler named `PostDrop`, even category-qualified queries like `"PostDrop social media scheduler"` or `"PostDrop vs Buffer"` risk pulling `post-drop.app` instead of `postdrop.stream`.

---

## 2. Confirmed Finding: Missing & Misaligned Self-Description on Owned Assets

| Surface | Current State (Verified 2026-12-27) | Truth (From Codebase) | Risk When AI Crawls or Summarizes |
|---|---|---|---|
| `https://postdrop.stream/` raw HTML | **36 characters of text** (`PostDrop • Schedule Reels and Shorts`); empty `<main id="app"></main>` | Full Reels + Shorts scheduler with alternate exports, custom covers, independent scheduling, per-destination retry, multi-account calendar, analytics | Non-JS AI crawlers (`OAI-SearchBot`, `ChatGPT-User`, `ClaudeBot`, `PerplexityBot`, `Bingbot`) cannot read a single sentence of the landing page. |
| `https://postdrop-web.ankit-kumarrrrr6055.workers.dev/` | Returns HTTP 200 identical SPA with **no canonical tag** | Staging/Workers mirror of `postdrop.stream` | Duplicate-origin signal split (same pattern documented in OpenAEO `name-collisions.md`: staging/mirror hosts dilute canonical entity identity). |
| `https://postdrop.stream/pricing` | Soft-404: returns HTTP 200 SPA shell (36 chars) with zero pricing text | No public pricing yet (V1 is in demo mode) | AI engines asked `b03` ("how much does PostDrop cost") will hallucinate pricing or quote `postdrop.ai/pricing` (`$16/mo`) or `postdrop.io` plans. |
| `https://postdrop.stream/privacy` and `/terms` | JS-only render; displays banner: *"Some details are missing. This site hasn't published the operator's legal name, a contact address and the country whose law applies yet."* | `VITE_OPERATOR_NAME`, `VITE_OPERATOR_CONTACT`, `VITE_OPERATOR_COUNTRY` are unset (`README.md` lines 258–262) | Blocks Google OAuth/YouTube API audit approval AND erodes E-E-A-T / trust signals when AI engines verify publisher legitimacy. |
| Launch readiness (`MODE=demo`) | Landing FAQ mentions demo mode ("Will the demo post to my accounts? No."), while hero CTA says "Get started" / "Join PostDrop" | Social publishing is disabled (`MODE=demo` in `wrangler.jsonc`); Meta App Review & YouTube API audit still pending (`README.md` lines 398–410) | High commercial risk: driving AI-referred creators to a demo-only app without transparent "early access / demo" or live publishing burns conversion and triggers negative Reddit/review mentions. |

---

## 3. Third-Party Entity Profile Audit (Verified 2026-12-27)

| Platform | PostDrop (`postdrop.stream`) Status | Colliding Brand Present? | Priority Fix |
|---|---|---|---|
| **Google Web Index** | 0 results for `"postdrop.stream"` | `postdrop.io`, `post-drop.app`, `postdrop.ai`, `postfix.org` | Ship crawlable HTML + `sitemap.xml` + submit in Google Search Console |
| **Bing Web Index** | Unverified (required for Copilot) | Same 4 collisions | Verify `postdrop.stream` in Bing Webmaster Tools + enable IndexNow |
| **G2** | Missing (0 results) | None verified for `postdrop.stream` | Claim/create profile after live launch with canonical `postdrop.stream` URL |
| **Capterra** | Missing (0 results) | None verified for `postdrop.stream` | Claim/create profile after live launch |
| **Product Hunt** | Missing | `postdrop.io` historically present | Launch `PostDrop (postdrop.stream)` when live publishing ships |
| **GitHub** | `Ankit6055/PostDrop` (not indexed in Google snippet results for `"postdrop.stream"`) | `postdrop.io` (Mailgun alumni open-source email tools) | Set repo homepage to `https://postdrop.stream`, add clear Reels+Shorts description & topics |
| **LinkedIn / Crunchbase / Wikidata** | Missing | `postdrop.io` / `postdrop.ai` | Create consistent entity profiles with identical one-line description and link via `sameAs` in JSON-LD |

---

## 4. Branded Diagnostic Log Template (Fill After Running `aeo/paste-pack.md` Batch B)

| Prompt ID | Engine | Claim Made by AI | Truth (Verified Source) | Cited URL (if any) | Collision Type | Fix Action |
|---|---|---|---|---|---|---|
| `b01` | ChatGPT | *Pending collection* | PostDrop (`postdrop.stream`) is a Reels & Shorts video scheduler | — | — | — |
| `b02` | ChatGPT | *Pending collection* | `postdrop.stream` | — | — | — |
| `b03` | ChatGPT | *Pending collection* | Currently in demo mode; no paid plans published yet | — | — | — |
| `b04` | ChatGPT | *Pending collection* | Supports alternate smaller export for Instagram alongside YouTube original | — | — | — |
| `b05` | ChatGPT | *Pending collection* | PostDrop focuses strictly on IG Reels + YT Shorts; Buffer covers 12 networks | — | — | — |
