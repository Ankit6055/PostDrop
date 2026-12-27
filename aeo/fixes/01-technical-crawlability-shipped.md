# Fix 01: Unblock AI Crawler Access, Pre-Rendered HTML Fallback, Schema, Canonical & Discovery Files

- **Action:** Ship crawlable static landing HTML inside `<main id="app">`, add JSON-LD (`Organization`, `WebSite`, `SoftwareApplication`, `FAQPage`), add canonical URL (`https://postdrop.stream/`) + Open Graph metadata, and publish `/robots.txt`, `/sitemap.xml`, and `/llms.txt`.
- **Evidence Row:** `aeo/report.md` Rank #1 (`site_check.py`: 36 chars raw HTML, 0 JSON-LD types, `canonical: null`, 0 sitemap URLs, missing `robots.txt` and `llms.txt`).
- **Prompts Moved:** Unblocks retrieval across all 55 prompts (`p01`–`p50`, `b01`–`b05`).
- **Target Files:**
  - `apps/web/index.html`
  - `apps/web/public/robots.txt`
  - `apps/web/public/sitemap.xml`
  - `apps/web/public/llms.txt`
- **Status:** Shipped directly on branch `aeo/openaeo-audit-and-crawlability` (pending PR review & merge).

## Mechanics
Most AI search crawlers (`OAI-SearchBot`, `ChatGPT-User`, `ClaudeBot`, `PerplexityBot`, `Bingbot`) do not execute client-side JavaScript bundles reliably. Previously, `apps/web/index.html` contained an empty `<main id="app"></main>`, giving crawlers only the 36-character `<title>`.

By placing clean, factual semantic HTML inside `<main id="app">`:
1. Non-JS crawlers receive full headings, product specs, FAQ answers, and explicit brand disambiguation immediately in HTTP 200 raw HTML.
2. React (`createRoot(app).render(...)`) replaces `<main id="app">` on hydration/mount for real browsers without breaking existing layout, styles, or Playwright/axe checks.
3. `<script type="application/ld+json">` provides structured entity facts without violating CSP `script-src` or the inline theme script hash checked by `apps/web/test/headers.mjs`.
4. `/robots.txt`, `/sitemap.xml`, and `/llms.txt` are served as real static files from Cloudflare Workers assets rather than falling through to the SPA soft-404 shell.
