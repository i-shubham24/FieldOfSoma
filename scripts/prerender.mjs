// Runs after every build. Writes a copy of dist/index.html for each page (dist/about/index.html
// and so on) with that page's own title, description, canonical link and share details in the
// head. Search engines and link previews (WhatsApp, Instagram, LinkedIn, Facebook) then read the
// right words without running any script. The page itself still loads as the same React app.
// Titles and descriptions come from src/content/seo.js.
//
// It also writes, from the same (published) content:
// - sitemap.xml: every indexable page, so new classes and writing are listed by themselves
// - llms.txt and llms-full.txt: a plain map and the full text of the site, for AI assistants
//   (ChatGPT, Claude, Perplexity, Gemini) that read sites without running their scripts
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const root = fileURLToPath(new URL('..', import.meta.url))
const dist = join(root, 'dist')
const BASE = 'https://www.fieldofsoma.com'
const SITE = 'Field of Soma'
const DEFAULT_TITLE = 'Field of Soma | Somatic Movement & Tai Chi India'
const DEFAULT_IMAGE = `${BASE}/photos/kirti-author-preview.jpg`
const DEFAULT_IMAGE_ALT = 'Kirti Verma: Movement and Somatic Educator'

// The content files use Vite-style imports, so let Vite load them.
const vite = await createServer({
  root,
  configFile: false,
  logLevel: 'error',
  appType: 'custom',
  server: { middlewareMode: true, hmr: false },
  optimizeDeps: { noDiscovery: true, entries: [] },
})
let allPages, getFullSchemasForRoute, getNoscriptContentForRoute, formatMetaTitle, formatMetaDescription
let content
try {
  ;({ allPages, formatMetaTitle, formatMetaDescription } = await vite.ssrLoadModule('/src/content/seo.js'))
  ;({ getFullSchemasForRoute, getNoscriptContentForRoute } = await vite.ssrLoadModule('/src/content/schemas.js'))
  content = {
    ...(await vite.ssrLoadModule('/src/content/classes.js')),
    ...(await vite.ssrLoadModule('/src/content/articles.js')),
    ...(await vite.ssrLoadModule('/src/content/practices.js')),
    ...(await vite.ssrLoadModule('/src/content/somatics.js')),
    ...(await vite.ssrLoadModule('/src/content/about.js')),
    ...(await vite.ssrLoadModule('/src/content/site.js')),
    ...(await vite.ssrLoadModule('/src/content/calendar.js')),
  }
} finally {
  await vite.close()
}

const template = readFileSync(join(dist, 'index.html'), 'utf8')

const escape = (value) =>
  String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

// Replaces a meta tag's content, or adds the tag when the template does not have it
function setMeta(html, attribute, key, value) {
  const tag = new RegExp(`(<meta\\s+${attribute}="${key.replace(/[:.]/g, '\\$&')}"\\s+content=")[^"]*(")`)
  if (tag.test(html)) return html.replace(tag, `$1${escape(value)}$2`)
  return html.replace('</head>', `  <meta ${attribute}="${key}" content="${escape(value)}" />\n  </head>`)
}

function headFor(page) {
  const rawTitle = page.title || DEFAULT_TITLE
  const title = formatMetaTitle ? formatMetaTitle(rawTitle) : (rawTitle.includes(SITE) ? rawTitle : `${rawTitle} | ${SITE}`)
  const url = `${BASE}${page.path}`
  let image = page.image ? (page.image.startsWith('/') ? `${BASE}${page.image}` : page.image) : DEFAULT_IMAGE
  if (image.endsWith('.webp')) {
    image = DEFAULT_IMAGE
  }
  const imageAlt = page.image && !page.image.endsWith('.webp') ? page.imageAlt || title : DEFAULT_IMAGE_ALT
  const description = page.description ? (formatMetaDescription ? formatMetaDescription(page.description) : page.description) : ''

  // Start with template and strip any default dev ld+json schemas to guarantee 0 duplicates
  let html = template.replace(/<script\s+type="application\/ld\+json">[\s\S]*?<\/script>/gi, '')

  html = html.replace(/<title>[^<]*<\/title>/, `<title>${escape(title)}</title>`)
  html = html.replace(/(<link\s+rel="canonical"\s+href=")[^"]*(")/, `$1${escape(url)}$2`)
  html = setMeta(html, 'name', 'robots', page.noindex ? 'noindex, follow' : 'index, follow, max-image-preview:large')
  if (description) {
    html = setMeta(html, 'name', 'description', description)
    html = setMeta(html, 'property', 'og:description', description)
    html = setMeta(html, 'name', 'twitter:description', description)
  }
  if (page.keywords) html = setMeta(html, 'name', 'keywords', page.keywords)
  html = setMeta(html, 'property', 'og:type', page.type || 'website')
  html = setMeta(html, 'property', 'og:title', title)
  html = setMeta(html, 'property', 'og:url', url)
  html = setMeta(html, 'property', 'og:image', image)
  html = setMeta(html, 'property', 'og:image:secure_url', image)
  html = setMeta(html, 'property', 'og:image:type', 'image/jpeg')
  html = setMeta(html, 'property', 'og:image:width', '1200')
  html = setMeta(html, 'property', 'og:image:height', '630')
  html = setMeta(html, 'property', 'og:image:alt', imageAlt)
  html = setMeta(html, 'name', 'twitter:title', title)
  html = setMeta(html, 'name', 'twitter:image', image)
  html = setMeta(html, 'name', 'twitter:image:alt', imageAlt)

  // Inject structured JSON-LD schemas
  const schemas = getFullSchemasForRoute ? getFullSchemasForRoute(page.path) : null
  if (schemas && schemas.length > 0) {
    const jsonLd = `  <script type="application/ld+json" data-route="${escape(page.path)}">${JSON.stringify(schemas).replace(/</g, '\\u003c')}</script>\n  </head>`
    html = html.replace('</head>', jsonLd)
  }

  // Inject crawler-ready noscript content fallback with semantic #seo-snapshot
  const noscript = getNoscriptContentForRoute ? getNoscriptContentForRoute(page.path) : null
  if (noscript) {
    html = html.replace('<div id="root">', `<noscript id="seo-snapshot">${noscript}</noscript>\n    <div id="root">`)
  }

  return html
}

const pages = allPages()
for (const page of pages) {
  const folder = page.path === '/' ? dist : join(dist, ...page.path.split('/').filter(Boolean))
  mkdirSync(folder, { recursive: true })
  const html = headFor(page)
  writeFileSync(join(folder, 'index.html'), html)
  // Also about.html and so on: with cleanUrls, Vercel serves that file at /about exactly
  if (page.path !== '/') writeFileSync(`${folder}.html`, html)
}
console.log(`Page heads written for ${pages.length} pages.`)

/* sitemap.xml */

const today = new Date().toISOString().slice(0, 10)
const PRIORITY = { '/': '1.0', '/somatics': '0.9', '/practices': '0.9', '/classes': '0.9', '/about': '0.8', '/calendar': '0.8', '/collaborations': '0.7', '/articles': '0.7', '/contact': '0.6' }
const allArticles = [content.articles.featured, ...content.articles.list].filter(Boolean)
const articleDate = Object.fromEntries(allArticles.map((a) => [`/articles/${a.id}`, a.date]))
const indexable = pages.filter((page) => !page.noindex)
const sitemap = indexable
  .map((page) => {
    const priority = PRIORITY[page.path] || (page.path.startsWith('/classes/') ? '0.7' : page.path.startsWith('/articles/') ? '0.6' : '0.5')
    const lastmod = /^\d{4}-\d{2}-\d{2}/.test(articleDate[page.path] || '') ? articleDate[page.path].slice(0, 10) : today
    return `  <url>\n    <loc>${BASE}${page.path}</loc>\n    <lastmod>${lastmod}</lastmod>\n    <priority>${priority}</priority>\n  </url>`
  })
  .join('\n')
writeFileSync(join(dist, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemap}\n</urlset>\n`)
console.log(`Sitemap written with ${indexable.length} pages.`)

/* llms.txt and llms-full.txt (https://llmstxt.org) */

const { site, classes, practices, somatics, about } = content
const line = (text) => String(text ?? '').replace(/\s+/g, ' ').trim()
const bullets = (list = []) => list.map((item) => `- ${line(item)}`).join('\n')
const contactBlock = `Contact: ${site.email}, WhatsApp ${site.whatsapp}. Book a session: ${BASE}/calendar`

const llms = `# ${SITE}

> ${SITE} is the practice of ${site.person}, a movement and somatic educator in India. She teaches Somatic Movement Therapy, Tai Chi and Creative Movement, in private sessions (online and in person), weekly classes and recorded video classes.

${site.person} works with people who live with chronic neck, back, hip or shoulder tension, stress that shows up as tightness or shallow breath, or who want a kinder relationship with their body. Her approach draws on Feldenkrais method, Body-Mind Centering, Abhyas Somatics and Somatic Intelligence, Tai Chi, and contemporary dance improvisation. These are educational practices, not medical treatment.

${contactBlock}

## Practices

${practices.items.map((p) => `- [${p.name}](${BASE}/practices#${p.id}): ${line(p.intention)}`).join('\n')}
- [What is Somatics?](${BASE}/somatics): sensory-motor amnesia, pandiculation, and common questions answered

## Recorded classes

${classes.items.map((c) => `- [${c.title}](${BASE}/classes/${c.id}): ${line(c.subtitle)} ${c.practiceName}, ${c.duration}, ${c.price}.`).join('\n')}

## Writing

${allArticles.map((a) => `- [${a.title}](${BASE}/articles/${a.id}): ${line(a.excerpt)}`).join('\n')}

## About and booking

- [About Kirti Verma](${BASE}/about): her story, training and how she teaches
- [Book a session](${BASE}/calendar): private 1:1 sessions and the weekly class schedule
- [Collaborations](${BASE}/collaborations): retreats, workshops and festivals
- [Contact](${BASE}/contact)

## Optional

- [Full text of this site](${BASE}/llms-full.txt)
- [Refund and cancellation policy](${BASE}/returns)
- [Shipping and delivery policy](${BASE}/shipping)
- [Terms](${BASE}/terms)
`

const full = `# ${SITE}: full text

${line(about.intro.lede)}

${contactBlock}

## About ${site.person}

${about.story.chapters.map((ch) => `### ${ch.subheading}\n\n${ch.paragraphs.map(line).join('\n\n')}`).join('\n\n')}

### ${about.lineage.heading}

${about.lineage.rows.map((r) => `- ${r.field}: ${line(r.title)}. ${line(r.detail)}`).join('\n')}

### ${about.philosophy.heading}

${about.philosophy.items.map((i) => `- ${i.title}: ${line(i.body)}`).join('\n')}

## The practices

${practices.items
  .map(
    (p) => `### ${p.name}

${line(p.intention)}

${(p.about || []).map(line).join('\n\n')}

Who it serves:
${bullets(p.serves)}
${p.results?.length ? `\nPossible results:\n${bullets(p.results)}\n` : ''}${p.format ? `\nFormat: ${line(p.format)}\n` : ''}`,
  )
  .join('\n')}
## What is Somatics?

${line(somatics.intro.lede)}

### ${somatics.problem.heading}

${somatics.problem.paragraphs.map(line).join('\n\n')}

${somatics.problem.patterns.map((p) => `- ${p.name} (${line(p.cause)}): ${line(p.body)}`).join('\n')}

### ${somatics.difference.heading}

${somatics.difference.rows.map((r) => `- ${r.familiar.name}: ${line(r.familiar.body)} ${r.somatic.name}: ${line(r.somatic.body)}`).join('\n')}

### ${somatics.faq.heading}

${somatics.faq.items.map((q) => `**${q.question}**\n${line(q.answer)}`).join('\n\n')}

## Recorded classes

${classes.items
  .map(
    (c) => `### ${c.title}

URL: ${BASE}/classes/${c.id}
${c.practiceName}, ${c.duration}, ${c.level || 'All levels'}, ${c.price}

${line(c.subtitle)}

${(c.overview || []).map(line).join('\n\n')}
${c.whatYouWillLearn?.length ? `\nWhat you will learn:\n${bullets(c.whatYouWillLearn)}\n` : ''}`,
  )
  .join('\n')}
## Writing by ${site.person}

${allArticles
  .map((a) => `### ${a.title}\n\nURL: ${BASE}/articles/${a.id}\n\n${(a.paragraphs || []).map(line).join('\n\n')}`)
  .join('\n\n')}

## Policies

Refunds and cancellations: ${BASE}/returns. Delivery: ${BASE}/shipping. Terms: ${BASE}/terms. Privacy: ${BASE}/privacy.
`

writeFileSync(join(dist, 'llms.txt'), llms)
writeFileSync(join(dist, 'llms-full.txt'), full)
console.log(`llms.txt and llms-full.txt written (${Math.round(full.length / 1000)}k characters).`)
