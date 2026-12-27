import { images } from './images.js'
import { overlayAbout } from './overlay.js'

// About page. Updated with Kirti's verified story, training lineage, and teaching philosophy.

export const about = {
  intro: {
    label: 'About',
    headline: [{ text: 'Kirti Verma' }],
    lede: 'Movement and Somatic practitioner and Educator. Her teaching brings together Somatic movement therapy, Tai Chi and Improvisation. She has been working on creating a pedagogy to work with body through Inquiry and Ease.',
    image: images.kirtiPortrait,
    caption: 'Kirti Verma, movement and somatic educator',
  },

  story: {
    heading: 'A practice of inquiry and ease',
    chapters: [
      {
        id: 'journey',
        subheading: 'From dance to listening',
        paragraphs: [
          "Kirti is drawn to change the narrative of how we look at our bodies and live with it. Working with health is not about finding symptoms and healing it. It starts with being kind and available to our body's needs. Creating a habit of listening and becoming present is an essential to change our relationship with the body.",
          'Trained in Contemporary Dance and various other forms of dance, she found solace in Improvisation when her journey to Exploration started. From that space, her path to Inquiry began supported by Somatic practices and Tai Chi.',
        ],
        image: images.kirtiStudioReflectiveFlow,
      },
      {
        id: 'disciplines',
        subheading: 'Informed by three distinct traditions',
        paragraphs: [
          'Her work is informed by Somatic Movement Therapy: drawing from approaches like Feldenkrais method, Body-mind centering, Abhyas Somatics and Somatic Intelligence to create safety, presence and grounding in the body.',
          'Tai Chi brings an internal martial art discipline rooted in Taoism and Traditional Chinese Medicine training structure, balance and sensitivity to vital energy. Creative movement and Improvisation invites spontaneity in our expression and playful explorations.',
          'Today she teaches these distinct practices in Online as well as in-person format. Her intention is to create spaces for people to discover a new relationship with themselves through body and movement.',
        ],
        image: images.kirtiTaiChiHorseStance,
      },
      {
        id: 'healing',
        subheading: 'Restoring our self-healing capacity',
        paragraphs: [
          'Field of Soma is a space to cultivate awareness about our body and make a way towards healing by restoring our self-healing capacity. This can be done when we bring a shift in our lifestyle, our habits and patterns, our energy utilisation and a regular practice. To bring a deeper shift in our consciousness, it requires work and devotion towards the body and health.',
          'This space is for people who are looking to develop a relationship with themselves that is honest, kind and with reverence to your innate capacity. This work allows to expand the presence and capacity to hold life in its fullness, its pleasures and challenges, its ease and discomforts while taking responsibility to accept what is present and what needs a change.',
        ],
        image: images.kirtiForestPine,
      },
    ],
    paragraphs: [
      "Kirti is drawn to change the narrative of how we look at our bodies and live with it. Working with health is not about finding symptoms and healing it. It starts with being kind and available to our body's needs. Creating a habit of listening and becoming present is an essential to change our relationship with the body.",
      'Trained in Contemporary Dance and various other forms of dance, she found solace in Improvisation when her journey to Exploration started. From that space, her path to Inquiry began supported by Somatic practices and Tai Chi.',
      'Her work is informed by Somatic Movement Therapy: drawing from approaches like Feldenkrais method, Body-mind centering, Abhyas Somatics and Somatic Intelligence to create safety, presence and grounding in the body. Tai Chi brings an internal martial art discipline rooted in Taoism and Traditional Chinese Medicine training structure, balance and sensitivity to vital energy. Creative movement and Improvisation invites spontaneity in our expression and playful explorations.',
      'Today she teaches these distinct practices in Online as well as in-person format. Her intention is to create spaces for people to discover a new relationship with themselves through body and movement.',
      'Field of Soma is a space to cultivate awareness about our body and make a way towards healing by restoring our self-healing capacity. This can be done when we bring a shift in our lifestyle, our habits and patterns, our energy utilisation and a regular practice. To bring a deeper shift in our consciousness, it requires work and devotion towards the body and health.',
      'This space is for people who are looking to develop a relationship with themselves that is honest, kind and with reverence to your innate capacity. This work allows to expand the presence and capacity to hold life in its fullness, its pleasures and challenges, its ease and discomforts while taking responsibility to accept what is present and what needs a change.',
    ],
    image: images.kirtiStudioReflectiveFlow,
  },

  lineage: {
    heading: 'Training and education',
    rows: [
      {
        field: 'Somatic Movement Therapy',
        title: 'Sensory-motor retraining and grounding',
        detail: 'Drawing from Feldenkrais method, Body-mind centering, Abhyas Somatics and Somatic Intelligence to create safety, presence and grounding in the body',
      },
      {
        field: 'Tai Chi',
        title: 'Internal martial art and moving meditation',
        detail: 'Rooted in Taoism and Traditional Chinese Medicine training structure, balance and sensitivity to vital energy',
      },
      {
        field: 'Creative Movement',
        title: 'Spontaneity in expression and playful exploration',
        detail: 'Contemporary dance, improvisation, and somatic inquiry bypassing performance and aesthetic judgment',
      },
      {
        field: 'Pedagogy & Facilitation',
        title: 'Inquiry and Ease',
        detail: 'Creating spaces for people to discover a new relationship with themselves through body and movement, online and in person',
      },
    ],
  },

  philosophy: {
    heading: 'How she teaches',
    intro: 'Without dogma, with care for what a body has been through, and always in collaboration.',
    items: [
      {
        title: 'Nothing is forced',
        body: 'Somatic change comes from attention, not effort. Movements stay small and slow enough for the nervous system to notice what it is doing.',
      },
      {
        title: 'Your pace sets the pace',
        body: 'You choose how far to go, when to pause and when to stop. Nothing needs explaining.',
      },
      {
        title: 'You are the authority',
        body: 'Kirti offers guidance, not correction. The aim is for you to leave able to practise without her.',
      },
    ],
  },

  testimonials: {
    heading: 'What clients say',
    intro: 'Reflections from students and clients moving with Kirti in somatic sessions, Tai Chi, and creative inquiry.',
    quotes: [
      {
        quote:
          'The sessions are a sacred space for me to drop everything on the outside, and to really begin tuning into what my own body is saying. These sessions have given me the ability to pause and observe as an experience unfolds.',
        name: 'Manishika',
      },
      {
        quote:
          'Starting to feel my body in a better manner and better awareness of the pelvic floor helping me use my limbs more effectively, feeling grounded, confident on most days.',
        name: 'Aravind',
      },
      {
        quote:
          'It’s been nurturing, permissive, regulating my body, calms my breath, I feel rested and strong at the same time.',
        name: 'Mira',
      },
      {
        quote:
          'I felt my body stronger and lighter at the same time.',
        name: 'Navya',
      },
      {
        quote:
          'Kirti radiates warmth and compassion, and this will be evident within the first hour that you meet her. She offered me so much grace from the beginning, and in that I was able to draw from the reserves of grace for myself, almost like I was mirroring her.',
        name: 'M',
      },
      {
        quote:
          'There is no “fitting in” here: we come as we are. Sessions with Kirti have allowed me the ability and the patience to observe this.',
        name: 'Priya',
      },
      {
        quote:
          'These sessions are a sacred part of my week, and I am incredibly grateful for the time and energy she puts into facilitating this space.',
        name: 'N',
      },
      {
        quote:
          'She never told me what I should feel. She waited for me to begin noticing, until I could answer.',
        name: 'Arya',
      },
    ],
  },

  closing: {
    label: 'Begin with Kirti',
    headline: [{ text: 'Start with' }, { text: 'where you are', italic: true }],
    body: 'Whether you are working with long-held tension, curious about Tai Chi or seeking gentle somatic education, private consultations and weekly classes are open to all bodies.',
    primary: { to: '/calendar', label: 'Book a session or class' },
    secondary: { to: '/contact', label: 'Ask a question' },
  },
}

overlayAbout(about)
