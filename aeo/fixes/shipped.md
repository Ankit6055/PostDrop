# Shipped AEO Fixes Log

Record every shipped fix and date here so subsequent OpenAEO reruns (`score_answers.py aeo --answers aeo/answers-<date>`) can attribute movement accurately.

| Date | Branch / PR | Fix | Files Changed | Verification |
|---|---|---|---|---|
| 2026-12-27 | `aeo/openaeo-audit-and-crawlability` | Fix 01: Crawlable static HTML fallback inside `<main id="app">`, JSON-LD `@graph` (`Organization`, `WebSite`, `SoftwareApplication`, `FAQPage`), canonical URL (`https://postdrop.stream/`), Open Graph tags, `robots.txt`, `sitemap.xml`, `llms.txt` | `apps/web/index.html`, `apps/web/public/robots.txt`, `apps/web/public/sitemap.xml`, `apps/web/public/llms.txt` | Verified with `./check.sh` and OpenAEO `site_check.py` |
| 2027-01-02 | `ai-search` | Real 404s instead of the home page for unknown addresses, `noindex` on the workers.dev copies, one robots.txt group with Content Signals, IndexNow key and `pnpm indexnow`, `Link` header, UTF-8 `llms.txt`, home page `og:image` | `apps/api/src/index.ts`, `apps/web/pages.ts`, `apps/web/public/*`, `apps/web/indexnow.mjs` | `./check.sh` |
