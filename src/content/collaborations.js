import { images } from './images.js'
import { site } from './site.js'

export const collaborations = {
  intro: {
    label: 'Collaborations',
    headline: [{ text: 'Bring these practices' }, { text: 'to your gathering', italic: true }],
    lede: 'Kirti collaborates with retreat hosts, wellness spaces, studios and movement festivals in India and abroad.',
    image: images.kirtiSomaticGroupCircle,
  },

  formats: [
    {
      title: 'Retreats',
      detail: 'Multi-day Somatic Movement Therapy, morning Tai Chi and restorative integration.',
    },
    {
      title: 'Workshops',
      detail: 'Half-day or weekend immersions tailored for studios, teams and learning groups.',
    },
    {
      title: 'Festivals',
      detail: 'Experiential movement labs, Creative Movement sessions and community circles.',
    },
  ],

  details: [
    { term: 'Direct email', value: site.email, email: true },
    {
      term: 'WhatsApp',
      value: site.whatsapp,
      href: `https://wa.me/${site.whatsapp.replace(/\D/g, '')}`,
      external: true,
    },
    { term: 'Locations', value: 'Across India and internationally by arrangement' },
  ],

  form: {
    heading: 'Share your proposal',
    intro: 'Tell Kirti about your retreat, workshop or festival in a few words, or reach out directly by email.',
    name: { label: 'Your name', error: 'Please add your name.' },
    email: { label: 'Email', error: 'Please enter a valid email address.' },
    kind: {
      label: 'Collaboration type',
      options: ['Retreat', 'Workshop', 'Festival', 'Studio or Community Gathering', 'Other'],
    },
    timeline: {
      label: 'Location and dates (optional)',
      hint: 'City, venue or tentative month, if you already have one in mind.',
    },
    proposal: {
      label: 'Proposal in a few words',
      hint: 'What gathering are you shaping, and what would you like Kirti to hold or teach?',
      error: 'Please share a short note about your proposal.',
    },
    submit: 'Send proposal',
    sending: 'Sending proposal',
    success: {
      heading: 'Thank you',
      body: 'Your proposal is on its way. Kirti will review it and write back soon.',
    },
  },
}
