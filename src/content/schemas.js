import { classes } from './classes.js'
import { articles } from './articles.js'
import { practices } from './practices.js'
import { somatics } from './somatics.js'
import { about } from './about.js'
import { site } from './site.js'
import { livePolicies } from './overlay.js'

export const BASE_URL = 'https://www.fieldofsoma.com'

export const organizationSchema = {
  '@context': 'https://schema.org',
  '@type': 'Organization',
  '@id': `${BASE_URL}/#organization`,
  name: 'Field of Soma',
  legalName: 'Field of Soma Movement and Somatic Education',
  url: BASE_URL,
  logo: {
    '@type': 'ImageObject',
    url: `${BASE_URL}/logo-512.png`,
    width: 512,
    height: 512,
  },
  image: `${BASE_URL}/photos/kirti-author-preview.jpg`,
  description:
    'Movement and somatic education with Kirti Verma: Somatic Movement Therapy, Tai Chi and Creative Movement. Gentle practices to release held tension.',
  telephone: '+91 98992 90074',
  founder: {
    '@type': 'Person',
    '@id': `${BASE_URL}/#person`,
    name: 'Kirti Verma',
    jobTitle: 'Movement and Somatic Educator',
    url: `${BASE_URL}/about`,
  },
  sameAs: [
    'https://instagram.com/kah_chi_chi',
    'https://instagram.com/fieldofsoma',
    'https://youtube.com/@fieldofsoma',
  ],
  contactPoint: {
    '@type': 'ContactPoint',
    contactType: 'customer support',
    telephone: '+91 98992 90074',
    email: 'info@fieldofsoma.com',
    availableLanguage: ['English', 'Hindi'],
  },
}

export const personSchema = {
  '@context': 'https://schema.org',
  '@type': 'Person',
  '@id': `${BASE_URL}/#person`,
  name: 'Kirti Verma',
  jobTitle: 'Movement and Somatic Educator',
  url: `${BASE_URL}/about`,
  image: `${BASE_URL}/photos/kirti-author-preview.jpg`,
  description:
    'Movement and Somatic practitioner and Educator. Her teaching brings together Somatic movement therapy, Tai Chi and Improvisation through Inquiry and Ease.',
  worksFor: { '@id': `${BASE_URL}/#organization` },
  knowsAbout: [
    'Somatic Movement Therapy',
    'Somatics',
    'Pandiculation',
    'Sensory-motor amnesia',
    'Tai Chi',
    'Creative Movement',
    'Movement improvisation',
    'Contemporary dance',
  ],
  sameAs: [
    'https://instagram.com/kah_chi_chi',
    'https://instagram.com/fieldofsoma',
  ],
}

export const websiteSchema = {
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  '@id': `${BASE_URL}/#website`,
  url: BASE_URL,
  name: 'Field of Soma',
  description: 'Movement and somatic education with Kirti Verma: Somatic Movement Therapy, Tai Chi and Creative Movement.',
  publisher: { '@id': `${BASE_URL}/#organization` },
  inLanguage: 'en',
}

// What Field of Soma offers, as a service. Only facts the site states: no street address, map
// pin or opening hours until Kirti gives real ones (Google treats invented ones as misleading).
export const localBusinessSchema = {
  '@context': 'https://schema.org',
  '@type': 'ProfessionalService',
  '@id': `${BASE_URL}/#service`,
  name: 'Field of Soma: Movement and Somatic Education',
  url: BASE_URL,
  image: `${BASE_URL}/photos/kirti-author-preview.jpg`,
  telephone: '+91 98992 90074',
  email: 'info@fieldofsoma.com',
  priceRange: '₹₹',
  address: { '@type': 'PostalAddress', addressCountry: 'IN' },
  areaServed: ['India', 'Worldwide'],
  founder: { '@id': `${BASE_URL}/#person` },
  hasOfferCatalog: {
    '@type': 'OfferCatalog',
    name: 'Practices',
    itemListElement: [
      'Private Somatic Movement Therapy sessions, online and in person',
      'Tai Chi classes',
      'Creative Movement',
      'Recorded video classes',
    ].map((name) => ({ '@type': 'Offer', itemOffered: { '@type': 'Service', name } })),
  },
}

export const returnsFaqSchema = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: [
    {
      '@type': 'Question',
      name: 'What is your refund policy for recorded classes?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'We offer a 7-day money-back satisfaction guarantee on all recorded video classes. If a class does not meet your needs, email info@fieldofsoma.com within 7 days of purchase for a full refund.',
      },
    },
    {
      '@type': 'Question',
      name: 'Can I reschedule a private 1:1 session?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'Yes, private somatic movement sessions can be rescheduled at no additional charge with at least 24 hours advance notice.',
      },
    },
  ],
}

// Google only accepts FAQ markup for questions the page itself shows
export const somaticsFaqSchema = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: somatics.faq.items.map((item) => ({
    '@type': 'Question',
    name: item.question,
    acceptedAnswer: { '@type': 'Answer', text: item.answer },
  })),
}

export function breadcrumbSchema(crumbs) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((crumb, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: crumb.name,
      item: crumb.path.startsWith('http') ? crumb.path : `${BASE_URL}${crumb.path}`,
    })),
  }
}

export function courseSchema(course) {
  const numericPrice = parseFloat(String(course.price || '').replace(/[^0-9.]/g, '')) || 600
  const imageUrl = course.image?.src
    ? (course.image.src.startsWith('http') ? course.image.src : `${BASE_URL}${course.image.src}`)
    : `${BASE_URL}/photos/kirti-author-preview.jpg`

  return {
    '@context': 'https://schema.org',
    '@type': ['Product', 'Course'],
    '@id': `${BASE_URL}/classes/${course.id}#course`,
    name: course.title,
    description: course.subtitle,
    image: [imageUrl],
    sku: `SOMA-${course.id}`,
    mpn: `SOMA-${course.id}`,
    identifier_exists: false,
    category: 'Media > Digital Goods & Currency',
    brand: {
      '@type': 'Brand',
      name: 'Field of Soma',
    },
    provider: {
      '@id': `${BASE_URL}/#organization`,
    },
    instructor: {
      '@id': `${BASE_URL}/#person`,
    },
    offers: {
      '@type': 'Offer',
      price: numericPrice.toFixed(2),
      priceCurrency: 'INR',
      availability: 'https://schema.org/InStock',
      itemCondition: 'https://schema.org/NewCondition',
      priceValidUntil: '2027-12-31',
      url: `${BASE_URL}/classes/${course.id}`,
      seller: {
        '@id': `${BASE_URL}/#organization`,
      },
      hasMerchantReturnPolicy: {
        '@type': 'MerchantReturnPolicy',
        applicableCountry: 'IN',
        returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
        merchantReturnDays: 7,
        returnMethod: 'https://schema.org/ReturnByMail',
        returnFees: 'https://schema.org/FreeReturn',
      },
      shippingDetails: {
        '@type': 'OfferShippingDetails',
        shippingRate: {
          '@type': 'MonetaryAmount',
          value: '0.00',
          currency: 'INR',
        },
        deliveryTime: {
          '@type': 'ShippingDeliveryTime',
          handlingTime: {
            '@type': 'QuantitativeValue',
            minValue: 0,
            maxValue: 0,
            unitCode: 'DAY',
          },
          transitTime: {
            '@type': 'QuantitativeValue',
            minValue: 0,
            maxValue: 0,
            unitCode: 'DAY',
          },
        },
      },
    },
    // Only real ratings from approved reviews; Google treats invented ones as spam
    ...(course.rating && course.ratingCount && !course.sample
      ? {
          aggregateRating: {
            '@type': 'AggregateRating',
            ratingValue: course.rating,
            reviewCount: course.ratingCount,
            bestRating: '5',
            worstRating: '1',
          },
        }
      : {}),
  }
}

export function articleSchema(article) {
  const imageUrl = article.image?.src
    ? (article.image.src.startsWith('http') ? article.image.src : `${BASE_URL}${article.image.src}`)
    : `${BASE_URL}/photos/kirti-author-preview.jpg`

  return {
    '@context': 'https://schema.org',
    '@type': 'Article',
    '@id': `${BASE_URL}/articles/${article.id}#article`,
    headline: article.title,
    description: article.excerpt,
    image: [imageUrl],
    author: {
      '@type': 'Person',
      '@id': `${BASE_URL}/#person`,
      name: 'Kirti Verma',
      url: `${BASE_URL}/about`,
    },
    publisher: {
      '@id': `${BASE_URL}/#organization`,
    },
    ...(article.date ? { datePublished: article.date } : {}),
    ...(article.topic ? { articleSection: article.topic } : {}),
    wordCount: (article.paragraphs || []).join(' ').split(/\s+/).filter(Boolean).length,
    inLanguage: 'en',
    mainEntityOfPage: `${BASE_URL}/articles/${article.id}`,
  }
}

export function classesItemListSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    itemListElement: classes.items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.title,
      url: `${BASE_URL}/classes/${item.id}`,
    })),
  }
}

export function practicesItemListSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    itemListElement: practices.items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      url: `${BASE_URL}/practices#${item.id}`,
    })),
  }
}

export function articlesItemListSchema() {
  const all = [articles.featured, ...articles.list].filter(Boolean)
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    itemListElement: all.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.title,
      url: `${BASE_URL}/articles/${item.id}`,
    })),
  }
}

const crumbs = (...list) => breadcrumbSchema([{ name: 'Home', path: '/' }, ...list])

export function getFullSchemasForRoute(path) {
  const schemas = [organizationSchema, personSchema, websiteSchema]

  if (path === '/') {
    schemas.push(localBusinessSchema)
    return schemas
  }

  if (path === '/about') {
    schemas.push(crumbs({ name: 'About', path: '/about' }))
    return schemas
  }

  if (path === '/practices') {
    schemas.push(practicesItemListSchema(), crumbs({ name: 'Practices', path: '/practices' }))
    return schemas
  }

  if (path === '/somatics') {
    schemas.push(somaticsFaqSchema, crumbs({ name: 'Discover Somatics', path: '/somatics' }))
    return schemas
  }

  if (path === '/classes') {
    schemas.push(classesItemListSchema(), crumbs({ name: 'Recorded Classes', path: '/classes' }))
    return schemas
  }

  if (path.startsWith('/classes/')) {
    const item = classes.items.find((c) => c.id === path.replace('/classes/', ''))
    if (item) {
      schemas.push(
        courseSchema(item),
        crumbs({ name: 'Recorded Classes', path: '/classes' }, { name: item.title, path: `/classes/${item.id}` }),
      )
    }
    return schemas
  }

  if (path === '/articles') {
    schemas.push(articlesItemListSchema(), crumbs({ name: 'Writing', path: '/articles' }))
    return schemas
  }

  if (path.startsWith('/articles/')) {
    const all = [articles.featured, ...articles.list].filter(Boolean)
    const item = all.find((a) => a.id === path.replace('/articles/', ''))
    if (item) {
      schemas.push(
        articleSchema(item),
        crumbs({ name: 'Writing', path: '/articles' }, { name: item.title, path: `/articles/${item.id}` }),
      )
    }
    return schemas
  }

  const simple = {
    '/calendar': 'Book a Session',
    '/contact': 'Contact',
    '/collaborations': 'Collaborations',
    '/privacy': 'Privacy Policy',
    '/terms': 'Terms of Service',
    '/returns': 'Refund & Cancellation Policy',
  }
  if (simple[path]) {
    // The refund FAQ repeats the built-in policy, so it goes once Kirti rewrites that policy
    if (path === '/returns' && !livePolicies?.refund) schemas.push(returnsFaqSchema)
    schemas.push(crumbs({ name: simple[path], path }))
  }
  return schemas
}

const esc = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
const paras = (list = []) => list.map((p) => `<p>${esc(p)}</p>`).join('')
const list = (items = []) => `<ul>${items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`
const WRAP =
  '<div id="seo-snapshot" class="soma-seo-snapshot" style="padding:2rem;max-width:800px;margin:0 auto;font-family:sans-serif;line-height:1.6;">'
const crumb = (...parts) =>
  `<nav aria-label="Breadcrumb"><a href="/">Home</a> &gt; ${parts.map((p) => (p.href ? `<a href="${p.href}">${esc(p.name)}</a>` : esc(p.name))).join(' &gt; ')}</nav>`

// Plain HTML of each page's words, for crawlers and AI tools that do not run JavaScript.
// Built from the same content files as the pages, so it never says something they do not.
export function getNoscriptContentForRoute(path) {
  if (path === '/') {
    return `
${WRAP}
  <h1>Field of Soma: Movement and Somatic Education with Kirti Verma</h1>
  <p>Our bodies are inherently an intelligent ecosystem. It knows. It guides. It heals. We must listen and tend to it.</p>
  <h2>The practices</h2>
  <ul>
    ${practices.items.map((p) => `<li><a href="/practices#${p.id}"><strong>${esc(p.name)}</strong></a>: ${esc(p.intention)}</li>`).join('\n    ')}
    <li><a href="/calendar"><strong>Private sessions</strong></a>: one-to-one sessions with Kirti, online and in person.</li>
  </ul>
  <h2>On this site</h2>
  <ul>
    <li><a href="/somatics">What is Somatics?</a></li>
    <li><a href="/classes">Recorded classes</a></li>
    <li><a href="/about">About Kirti Verma</a></li>
    <li><a href="/articles">Writing</a></li>
    <li><a href="/calendar">Book a session</a></li>
    <li><a href="/collaborations">Collaborations</a></li>
    <li><a href="/contact">Contact</a></li>
  </ul>
</div>`
  }

  if (path === '/practices') {
    return `
${WRAP}
  ${crumb({ name: 'The Practices' })}
  <h1>The Practices: Somatic Movement Therapy, Tai Chi and Creative Movement</h1>
  <p>${esc(practices.intro.lede)}</p>
  ${practices.items
    .map(
      (p) => `
  <article id="${p.id}">
    <h2>${esc(p.name)}</h2>
    <p>${esc(p.intention)}</p>
    ${paras(p.about)}
    <h3>Who it serves</h3>
    ${list(p.serves)}
    ${p.results?.length ? `<h3>Possible results</h3>${list(p.results)}` : ''}
    ${p.format ? `<p>Format: ${esc(p.format)}</p>` : ''}
  </article>`,
    )
    .join('')}
  <p><a href="/calendar">Book a session</a></p>
</div>`
  }

  if (path === '/somatics') {
    const { intro, problem, difference, faq } = somatics
    return `
${WRAP}
  ${crumb({ name: 'Discover Somatics' })}
  <h1>What is Somatics?</h1>
  <p>${esc(intro.lede)}</p>
  <h2>${esc(problem.heading)}</h2>
  ${paras(problem.paragraphs)}
  <h3>${esc(problem.patternsHeading)}</h3>
  <ul>${problem.patterns.map((p) => `<li><strong>${esc(p.name)}</strong> (${esc(p.cause)}): ${esc(p.body)}</li>`).join('')}</ul>
  <h2>${esc(difference.heading)}</h2>
  <ul>${difference.rows.map((r) => `<li><strong>${esc(r.familiar.name)}</strong>: ${esc(r.familiar.body)} <strong>${esc(r.somatic.name)}</strong>: ${esc(r.somatic.body)}</li>`).join('')}</ul>
  <h2>${esc(faq.heading)}</h2>
  ${faq.items.map((q) => `<h3>${esc(q.question)}</h3><p>${esc(q.answer)}</p>`).join('')}
  <p><a href="/practices">The practices</a> | <a href="/classes">Recorded classes</a> | <a href="/calendar">Book a session</a></p>
</div>`
  }

  if (path === '/classes') {
    return `
${WRAP}
  ${crumb({ name: 'Recorded Classes' })}
  <h1>Recorded Classes: Somatic Movement, Tai Chi and Breath</h1>
  <p>Practise at home in your own time with guided video lessons by Kirti Verma.</p>
  <ul>
    ${classes.items
      .map(
        (c) => `
    <li>
      <h2><a href="/classes/${c.id}">${esc(c.title)}</a></h2>
      <p>${esc(c.subtitle)}</p>
      <p>${esc(c.practiceName)} | ${esc(c.duration)} | ${esc(c.price)}</p>
    </li>`,
      )
      .join('')}
  </ul>
</div>`
  }

  if (path.startsWith('/classes/')) {
    const c = classes.items.find((item) => item.id === path.replace('/classes/', ''))
    if (!c) return ''
    return `
${WRAP}
  ${crumb({ name: 'Recorded Classes', href: '/classes' }, { name: c.title })}
  <h1>${esc(c.title)}</h1>
  <p><em>${esc(c.practiceName)} | ${esc(c.duration)} | ${esc(c.level)} | ${esc(c.price)} | Taught by Kirti Verma</em></p>
  <p>${esc(c.subtitle)}</p>
  <h2>Overview</h2>
  ${paras(c.overview)}
  ${c.whatYouWillLearn?.length ? `<h2>What you will learn</h2>${list(c.whatYouWillLearn)}` : ''}
  ${c.requirements?.length ? `<h2>What you need</h2>${list(c.requirements)}` : ''}
  ${c.timeline?.length ? `<h2>Timeline</h2><ol>${c.timeline.map((t) => `<li>${esc(t.timestamp ? `${t.timestamp} ` : '')}${esc(t.title)}${t.description ? `: ${esc(t.description)}` : ''}</li>`).join('')}</ol>` : c.curriculum?.length ? `<h2>Lessons</h2><ol>${c.curriculum.map((l) => `<li>${esc(l.title)}${l.duration ? ` (${esc(l.duration)})` : ''}</li>`).join('')}</ol>` : ''}
  <p><a href="/classes">All recorded classes</a></p>
</div>`
  }

  if (path === '/about') {
    const { intro, story, lineage, philosophy } = about
    return `
${WRAP}
  ${crumb({ name: 'About Kirti Verma' })}
  <h1>About Kirti Verma: Movement and Somatic Educator</h1>
  <p>${esc(intro.lede)}</p>
  <h2>${esc(story.heading)}</h2>
  ${story.chapters.map((ch) => `<h3>${esc(ch.subheading)}</h3>${paras(ch.paragraphs)}`).join('')}
  ${lineage?.rows?.length ? `<h2>${esc(lineage.heading)}</h2><ul>${lineage.rows.map((l) => `<li><strong>${esc(l.field)}</strong>: ${esc(l.title)}. ${esc(l.detail)}</li>`).join('')}</ul>` : ''}
  ${philosophy?.items?.length ? `<h2>${esc(philosophy.heading)}</h2><ul>${philosophy.items.map((p) => `<li><strong>${esc(p.title)}</strong>: ${esc(p.body)}</li>`).join('')}</ul>` : ''}
  <p><a href="/contact">Get in touch with Kirti</a> | <a href="/calendar">Book a session</a></p>
</div>`
  }

  if (path === '/articles') {
    const all = [articles.featured, ...articles.list].filter(Boolean)
    return `
${WRAP}
  ${crumb({ name: 'Writing' })}
  <h1>Writing on Somatics, Tai Chi and Rest</h1>
  <p>Essays, observations and inquiries by Kirti Verma.</p>
  <ul>
    ${all
      .map(
        (a) => `
    <li>
      <h2><a href="/articles/${a.id}">${esc(a.title)}</a></h2>
      <p>${esc(a.excerpt)}</p>
    </li>`,
      )
      .join('')}
  </ul>
</div>`
  }

  if (path.startsWith('/articles/')) {
    const all = [articles.featured, ...articles.list].filter(Boolean)
    const a = all.find((item) => item.id === path.replace('/articles/', ''))
    if (!a) return ''
    return `
${WRAP}
  ${crumb({ name: 'Writing', href: '/articles' }, { name: a.title })}
  <article>
    <h1>${esc(a.title)}</h1>
    <p><em>By Kirti Verma${a.topic ? ` | ${esc(a.topic)}` : ''}${a.date ? ` | ${esc(a.date)}` : ''}</em></p>
    <p>${esc(a.excerpt)}</p>
    ${paras(a.paragraphs)}
  </article>
  <p><a href="/articles">More writing</a></p>
</div>`
  }

  if (path === '/calendar') {
    return `
${WRAP}
  ${crumb({ name: 'Book a Session' })}
  <h1>Book a Session or Class with Kirti Verma</h1>
  <p>Book a private one-to-one session, online or in person, or join a weekly class.</p>
  <p>To ask first: <a href="mailto:${esc(site.email)}">${esc(site.email)}</a> or WhatsApp ${esc(site.whatsapp)}.</p>
</div>`
  }

  if (path === '/contact') {
    return `
${WRAP}
  ${crumb({ name: 'Contact' })}
  <h1>Contact Field of Soma</h1>
  <p>For questions about classes, sessions or workshops, write to Kirti Verma directly.</p>
  <p>Email: <a href="mailto:${esc(site.email)}">${esc(site.email)}</a></p>
  <p>WhatsApp: ${esc(site.whatsapp)}</p>
  <p>Sessions online worldwide, and in person in India.</p>
</div>`
  }

  if (path === '/collaborations') {
    return `
${WRAP}
  ${crumb({ name: 'Collaborations' })}
  <h1>Collaborations: Retreats, Workshops and Festivals</h1>
  <p>Kirti Verma works with retreat hosts, studios and festivals in India and abroad, teaching Somatic Movement Therapy, Tai Chi and Creative Movement.</p>
  <p>Send a proposal to <a href="mailto:${esc(site.email)}">${esc(site.email)}</a>.</p>
</div>`
  }

  if (path === '/privacy') {
    return `
${WRAP}
  ${crumb({ name: 'Privacy Policy' })}
  <h1>Privacy Policy</h1>
  <p>Field of Soma collects only what it needs to run sessions, give access to recorded classes and answer your messages.</p>
  <p>Payments are handled by Razorpay. Card and bank details are never stored on this site.</p>
</div>`
  }

  if (path === '/terms') {
    return `
${WRAP}
  ${crumb({ name: 'Terms of Service' })}
  <h1>Terms of Service</h1>
  <p>Somatic movement education and Tai Chi are educational practices, not medical treatment. Please consult your doctor about any medical condition.</p>
  <p>Buying a recorded class gives you personal access to stream its lessons.</p>
</div>`
  }

  if (path === '/returns') {
    const edited = livePolicies?.refund
    return `
${WRAP}
  ${crumb({ name: 'Refund and Cancellation Policy' })}
  <h1>Refund and Cancellation Policy</h1>
  ${
    edited
      ? paras(String(edited).split(/\n+/).map((p) => p.trim()).filter(Boolean))
      : `<p>Recorded classes: a full refund if you write within 7 days of purchase.</p>
  <p>Private sessions: reschedule at no cost with 24 hours notice. Write to ${esc(site.email)} for any refund.</p>`
  }
</div>`
  }

  return ''
}
