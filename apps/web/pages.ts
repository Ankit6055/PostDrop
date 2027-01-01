// Writes the pages that need no app as files of their own, so that search
// engines and people without JavaScript get them whole: the changelog, the
// guides and the policies. The host serves changelog.html at /changelog.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { Plugin, ResolvedConfig } from 'vite'
import { policies, updated, type Operator } from './src/legal/policy'
import { entries } from './src/pages/changelog'
import { guides } from './src/pages/guides'

const site = 'https://postdrop.stream'

type Page = {
  path: string
  title: string
  description: string
  // For the sitemap, which leaves out a page without one. So do search engines.
  date?: string
  body: string
  // What search engines may show about an article.
  article?: boolean
}

const long = new Intl.DateTimeFormat('en', { dateStyle: 'long', timeZone: 'UTC' })
const day = (date: string) =>
  `<time datetime="${date}">${long.format(new Date(date))}</time>`
const escape = (s: string) =>
  s.replace(/[&<>"]/g, (c) => '&#' + c.charCodeAt(0) + ';')

// The text is plain HTML, so its styles are set from around it.
const prose = [
  'leading-[1.7] [&_b]:text-ink',
  '[&_a]:inline [&_a]:text-accent [&_a]:underline [&_a]:underline-offset-3',
  '[&_h1]:mb-5',
  '[&_h2]:mt-11 [&_h2]:mb-3 [&_h2]:scroll-mt-6 [&_h2]:text-[1.35rem]',
  '[&_:is(p,ul,ol,div,pre,figure)+p]:mt-3.5',
  '[&_:is(ul,ol)]:mt-3 [&_:is(ul,ol)]:pl-5.5 [&_:is(ul,ol)]:text-muted',
  '[&_ul]:list-disc [&_ol]:list-decimal [&_li+li]:mt-2',
  '[&_figure]:my-6 [&_img]:h-auto [&_img]:w-full [&_img]:rounded-card [&_img]:border [&_img]:border-line',
  '[&_table]:mt-5 [&_table]:w-full [&_table]:text-left [&_:is(th,td)]:border-b [&_:is(th,td)]:border-line [&_:is(th,td)]:py-2.5 [&_:is(th,td)]:pr-3 [&_td]:text-muted',
  '[&_code]:text-[0.9em] [&_code]:text-ink [&_pre]:mt-4 [&_pre]:overflow-x-auto [&_pre]:rounded-card [&_pre]:border [&_pre]:border-line [&_pre]:bg-surface [&_pre]:p-4',
].join(' ')

const changelog = `
<h1>Changelog</h1>
<p>New features and fixes in PostDrop, newest first. PostDrop is opening with YouTube, which is still being tested. Instagram is coming soon.</p>
${entries
  .map(
    (e) => `
<section id="${e.id}" class="mt-12 scroll-mt-6 border-t border-line pt-9">
<small>${day(e.date)}</small>
<h2 class="mt-1.5! text-[1.55rem]!"><a class="text-headline! no-underline! hover:underline!" href="#${e.id}">${e.title}</a></h2>
${e.body}
</section>`,
  )
  .join('')}`

function pages(operator: Operator): Page[] {
  const { privacy, terms, notice } = policies(operator)
  const date = new Date(updated + ' UTC').toISOString().slice(0, 10)
  const policy = (text: string) =>
    (notice &&
      `<p class="mb-8 rounded-[14px] border border-line bg-tint px-4.5 py-3.5">${notice}</p>`) +
    text +
    `<p class="mt-11!"><small>Last updated ${updated}</small></p>`
  return [
    {
      path: '/changelog',
      title: 'Changelog',
      description:
        'New features and fixes in PostDrop, the scheduler for Instagram Reels and YouTube Shorts.',
      date: entries[0].date,
      body: changelog,
    },
    ...guides.map((g) => ({
      ...g,
      article: true,
      body: g.body + `<p class="mt-11!"><small>Last updated ${day(g.date)}</small></p>`,
    })),
    {
      path: '/privacy',
      title: 'Privacy policy',
      description:
        'What PostDrop stores, how it uses data from YouTube and Instagram, how long it keeps it, and how to delete it.',
      date,
      body: policy(privacy),
    },
    {
      path: '/terms',
      title: 'Terms of service',
      description: 'The terms for using PostDrop.',
      date,
      body: policy(terms),
    },
    {
      // What the API sends, with that status, for an address that isn't one.
      path: '/404',
      title: 'Page not found',
      description: 'There’s no page at this address.',
      body: `
<h1>There’s no page here</h1>
<p>The address may be mistyped, or the page may have moved. Try the <a href="/">home page</a> or the <a href="/changelog">changelog</a>.</p>`,
    },
  ]
}

// `home` is index.html, whose script for the palette is used as it is: the
// content security policy allows that one by its hash.
function render(page: Page, home: string, styles: string) {
  const script = home.match(/<script>[\s\S]*?<\/script>/)![0]
  const url = site + page.path
  const title = escape(page.title)
  const description = escape(page.description)
  const image = page.body.match(/\/changelog\/[\w-]+-light\.webp/)?.[0]
  const data = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: page.title,
    description: page.description,
    datePublished: page.date,
    dateModified: page.date,
    image: image && site + image,
    mainEntityOfPage: url,
    author: { '@type': 'Organization', name: 'PostDrop', url: site + '/' },
  }
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="color-scheme" content="dark light" />
    ${script}
    <title>${title} • PostDrop</title>
    <meta name="description" content="${description}" />
    ${page.date ? `<link rel="canonical" href="${url}" />` : '<meta name="robots" content="noindex" />'}
    <meta property="og:type" content="${page.article ? 'article' : 'website'}" />
    <meta property="og:site_name" content="PostDrop" />
    <meta property="og:title" content="${title}" />
    <meta property="og:description" content="${description}" />
    <meta property="og:url" content="${url}" />
    ${image ? `<meta property="og:image" content="${site + image}" />` : ''}
    <meta name="twitter:card" content="${image ? 'summary_large_image' : 'summary'}" />
    ${page.article ? `<script type="application/ld+json">${JSON.stringify(data)}</script>` : ''}
    ${styles}
  </head>
  <body>
    <div class="mx-auto w-[min(100%-40px,720px)] pt-7 pb-12 wrap-break-word">
      <header class="bar mb-12">
        <a class="brand" href="/"><img src="/favicon.svg" alt="" width="36" height="36">PostDrop</a>
        <nav class="actions" aria-label="Main"><a href="/changelog">Changelog</a> <a href="/home">Home page</a></nav>
      </header>
      <main class="${prose}">${page.body}</main>
      <footer class="mt-14 border-t border-line pt-7">
        <nav class="flex flex-wrap gap-x-4.5 gap-y-2 text-sm" aria-label="More">
          <a href="/changelog">Changelog</a>
          ${guides.map((g) => `<a href="${g.path}">${g.title}</a>`).join(' ')}
          <a href="/privacy">Privacy</a>
          <a href="/terms">Terms</a>
        </nav>
      </footer>
    </div>
  </body>
</html>
`
}

const sitemap = (list: Page[]) => `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>${site}/</loc></url>
${list
  .filter((p) => p.date)
  .map((p) => `  <url><loc>${site + p.path}</loc><lastmod>${p.date}</lastmod></url>`)
  .join('\n')}
</urlset>
`

export function staticPages(): Plugin {
  let config: ResolvedConfig
  const all = () =>
    pages({
      name: config.env.VITE_OPERATOR_NAME,
      contact: config.env.VITE_OPERATOR_CONTACT,
      country: config.env.VITE_OPERATOR_COUNTRY,
    })
  return {
    name: 'static-pages',
    configResolved(resolved) {
      config = resolved
    },
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const path = req.url!.split('?')[0]
        const page = all().find((p) => p.path === path)
        if (!page) return next()
        const home = readFileSync(join(config.root, 'index.html'), 'utf8')
        const styles = `<script type="module">import '@fontsource-variable/dm-sans'; import '/src/style.css'</script>`
        try {
          const html = await server.transformIndexHtml(
            path,
            render(page, home, styles),
          )
          res.setHeader('Content-Type', 'text/html').end(html)
        } catch (e) {
          next(e)
        }
      })
    },
    // Once index.html is written, which names the built stylesheet.
    writeBundle({ dir }) {
      const home = readFileSync(join(dir!, 'index.html'), 'utf8')
      const styles = home.match(/<link rel="stylesheet"[^>]*>/g)
      if (!styles) this.error('index.html names no stylesheet')
      const list = all()
      // The same file as the home page, for addresses that the API would only
      // pass on, from much further away.
      for (const name of ['home', 'sign-in', 'sign-up'])
        writeFileSync(join(dir!, name + '.html'), home)
      for (const page of list) {
        const file = join(dir!, page.path + '.html')
        mkdirSync(dirname(file), { recursive: true })
        writeFileSync(file, render(page, home, styles.join('\n    ')))
      }
      writeFileSync(join(dir!, 'sitemap.xml'), sitemap(list))
    },
  }
}
