// Photography: all of these are Kirti's own photographs, from the folder she shared.
// Each one is served as WebP at two widths (720px for phones, full size for larger
// screens). To add a photo, put the JPG in public/photos, make the two WebP files
// (name-720.webp and name-<width>.webp) and add an entry here.

const photo = (name, width, alt) => ({
  src: `/photos/${name}-${width}.webp`,
  srcSet: width > 720 ? `/photos/${name}-720.webp 720w, /photos/${name}-${width}.webp ${width}w` : undefined,
  alt,
})

export const images = {
  kirtiAuthorPreview: {
    src: '/photos/kirti-author-preview.jpg',
    alt: 'Kirti Verma: Movement and Somatic Educator',
  },
  kirtiForestHero: photo('kirti-forest-hero', 1200, 'Kirti Verma standing among tall pines in a white dress'),
  kirtiPortrait: photo('kirti-portrait', 1200, 'Kirti Verma with her eyes closed, holding a sprig of leaves'),
  kirtiContemplationLeaves: photo(
    'kirti-contemplation-leaves',
    1200,
    'Kirti Verma resting her face against green leaves, eyes closed',
  ),
  kirtiForestGrounding: photo('kirti-forest-grounding', 800, 'Kirti Verma sitting among forest plants, seen from behind'),
  himalayanCedarForest: photo('himalayan-cedar-forest', 1200, 'Cedar trees on a misty mountainside'),

  kirtiCreativeDance: photo('kirti-creative-dance', 1200, 'Kirti Verma dancing barefoot on a dark stage'),
  kirtiDanceMotionBlur: photo('kirti-dance-motion-blur', 1200, 'Kirti Verma turning, her face blurred by the movement'),
  kirtiStageLunge: photo('kirti-stage-lunge', 1200, 'Kirti Verma in a low lunge on a dimly lit stage'),

  kirtiFieldMeadowFlow: photo('kirti-field-meadow-flow', 840, 'Kirti Verma moving slowly in a meadow of tall grass'),
  kirtiFieldPresence: photo('kirti-field-presence', 1200, 'Kirti Verma standing in a field, hands raised in front of her'),
  kirtiFieldSoma: photo('kirti-field-soma', 1200, 'Kirti Verma reaching both arms up in a field under a grey sky'),

  kirtiSomaticTeaching: photo(
    'kirti-somatic-teaching',
    1200,
    'Students lying on a wooden studio floor while Kirti guides them',
  ),
  somaticConstructiveRest: photo(
    'somatic-constructive-rest',
    1200,
    'A student resting on a wooden studio floor with her hands on her belly',
  ),
  kirtiSomaticWorkshop: photo('kirti-somatic-workshop', 1200, 'Kirti Verma in a studio, arms crossed gently over her body'),

  kirtiTaiChiLake: photo('kirti-tai-chi-lake', 1200, 'Kirti Verma in a Tai Chi posture on a rock by a still lake'),
  kirtiTaiChiBlueSky: photo('kirti-tai-chi-blue-sky', 978, 'Kirti Verma in a low Tai Chi stance against a blue sky'),
  kirtiTaiChiCloudHands: photo('kirti-tai-chi-cloud-hands', 900, 'Kirti Verma in a Tai Chi posture by a river, palms forward'),
  kirtiTaiChiHorseStance: photo(
    'kirti-tai-chi-horse-stance',
    900,
    'Kirti Verma in a deep Tai Chi stance with one arm raised, in black and white',
  ),
  kirtiTaiChiSingleWhipBw: photo(
    'kirti-tai-chi-single-whip-bw',
    1048,
    'Kirti Verma in a wide Tai Chi stance in white clothes, in black and white',
  ),
  taiChiGroupClass: photo('soma-studio-group', 1200, 'A Tai Chi group class with arms raised in a bright studio'),

  kirtiSomaticFacilitation: photo(
    'kirti-somatic-facilitation',
    1200,
    'Kirti Verma kneeling beside a participant providing gentle hands-on somatic facilitation',
  ),
  kirtiTaiChiWhiteStance: photo(
    'kirti-tai-chi-upper-stance',
    1200,
    'Kirti Verma poised in a balanced Tai Chi posture in traditional white attire',
  ),
  kirtiFieldDance: photo(
    'kirti-field-dance',
    1200,
    'Kirti Verma dancing with arms open wide in an expansive green meadow',
  ),
  kirtiTheatricalPortrait: photo(
    'kirti-theatrical-portrait',
    1200,
    'Kirti Verma seated in contemplative stillness under warm directional light',
  ),
  kirtiForestAwakening: photo(
    'kirti-forest-awakening',
    1200,
    'Kirti Verma mindfully connecting with tall forest trees and moss',
  ),
  kirtiRestingIntegration: photo(
    'kirti-resting-integration',
    1200,
    'A participant resting on a mat in somatic restorative integration',
  ),
  kirtiAtmosphericMovement: photo(
    'kirti-atmospheric-movement',
    1200,
    'Atmospheric movement portrait of Kirti Verma with gentle motion blur',
  ),
  himalayanCedarMisty: photo(
    'himalayan-cedar-misty',
    1200,
    'Misty pine forest on a tranquil mountain slope',
  ),
  kirtiForestPine: photo(
    'kirti-forest-pine',
    1200,
    'Kirti Verma in a grounded posture among woodland trees',
  ),
  kirtiWoodlandStillness: photo(
    'kirti-woodland-stillness',
    1200,
    'Quiet woodland alignment and mindful stillness among tall trees',
  ),
  kirtiMeadowWind: photo(
    'kirti-meadow-wind',
    1200,
    'Organic movement among tall grasses in open countryside',
  ),
  kirtiSomaticGroupCircle: photo(
    'kirti-somatic-group-circle',
    1200,
    'Participants seated in an integration circle on the studio floor',
  ),
  kirtiMeadowCurvedArms: photo(
    'kirti-meadow-curved-arms',
    1200,
    'Kirti Verma moving mindfully with curved arms in an open meadow',
  ),
  kirtiStudioPartnerTouch: photo(
    'kirti-studio-partner-touch',
    1200,
    'Kirti Verma smiling during gentle partner touch in a movement workshop',
  ),
  kirtiStudioReflectiveFlow: photo(
    'kirti-studio-reflective-flow',
    900,
    'Artistic monochrome reflection of Kirti Verma and a partner in floor movement',
  ),
  kirtiContactImprovisation: photo(
    'kirti-contact-improvisation',
    992,
    'Dynamic contact improvisation movement blur between two dancers',
  ),
  kirtiStudioQuadrupedalCrawl: photo(
    'kirti-studio-quadrupedal-crawl',
    1200,
    'Workshop participants exploring quadrupedal floor locomotion',
  ),
  kirtiStudioUpwardGesture: photo(
    'kirti-studio-upward-gesture',
    800,
    'Kirti Verma reaching upward with attentive gaze in studio practice',
  ),
  kirtiForestSunlightTrunk: photo(
    '3u8a1763-19',
    1200,
    'Kirti Verma resting beside tall pine trunks in warm woodland light',
  ),
  kirtiHandBarkRing: photo(
    '3u8a1769-21',
    1200,
    'Close study of hand resting gently on moss-covered tree bark',
  ),
  kirtiHandRockShadow: photo(
    '3u8a1786-25',
    1200,
    'Hand resting on sunlit forest rock in quiet tactile inquiry',
  ),
  kirtiCollarboneShadow: photo(
    '3u8a1792-27',
    1200,
    'Warm botanical shadow falling across collarbone in sunlight',
  ),
  kirtiSomaticCollarbone: photo(
    '3u8a1825-29',
    1200,
    'Close somatic study of neck and collarbone bathed in woodland light',
  ),
  kirtiForestRockSeated: photo(
    '3u8a1928-46',
    1200,
    'Kirti Verma seated quietly on mossy forest stone',
  ),
  kirtiArmSpiralCuff: photo(
    '3u8a2219-97',
    1200,
    'Portrait detail of arm resting in quiet outdoor stillness',
  ),
  kirtiBanyanRoots: photo(
    'kirti-banyan-roots',
    853,
    'Kirti Verma standing among woven aerial roots of a banyan tree',
  ),
  kirtiVeilProfile: photo(
    'kirti-veil-profile',
    1200,
    'Side profile portrait veiled in soft sheer white fabric',
  ),
  kirtiVeilUpward: photo(
    'kirti-veil-upward',
    1200,
    'Upward gaze framed through soft translucent fabric',
  ),
  dsc04933: photo(
    'dsc04933',
    1200,
    'Kirti Verma guiding grounded floor rest in sunlit studio',
  ),
  dsc04943: photo(
    'dsc04943',
    1200,
    'Group floorwork and somatic movement session inside bamboo pavilion',
  ),
  dsc04952: photo(
    'dsc04952',
    1200,
    'Kirti Verma holding space while participants rest and sense on the floor',
  ),
  dsc04968: photo(
    'dsc04968',
    1200,
    'Group gathering in conversation under the shaded bamboo pavilion',
  ),
  dsc05380: photo(
    'dsc05380',
    1200,
    'Paired somatic weight and floor inquiry in studio workshop',
  ),
  dsc05386: photo(
    'dsc05386',
    1200,
    'Participants exploring playful floor movement together',
  ),
  dsc05404: photo(
    'dsc05404',
    1200,
    'Facilitated somatic listening session with partner resting on the floor',
  ),
  kirtiBanyanPortrait: photo(
    'kirti-banyan-portrait',
    1170,
    'Intimate portrait of Kirti Verma framed within banyan roots',
  ),
  kirtiStudioReachFloor: photo(
    'kirti-studio-reach-floor',
    1200,
    'Studio movement inquiry with standing and floor reaches',
  ),
  canopyBlueSky: photo(
    'canopy-blue-sky',
    1200,
    'Tree canopy opening into clear autumn and green sky above',
  ),
  pr707173: photo(
    'pr707173',
    1200,
    'Kirti Verma standing in tall grass beneath a wide tree canopy',
  ),
  pr707241: photo(
    'pr707241',
    1200,
    'Arms reaching gently amid lush orchard trees and meadow grass',
  ),
  pr707500: photo(
    'pr707500',
    1200,
    'Open-hearted gesture among tall meadow reeds at dusk',
  ),
  pr707531: photo(
    'pr707531',
    1200,
    'Soft focus portrait of Kirti Verma moving through evening field',
  ),
  kirtiStudioMeditation: photo(
    'kirti-studio-meditation',
    1200,
    'Kirti Verma standing meditation practice with poised hands',
  ),
  kirtiPartnerBackSupport: photo(
    'kirti-partner-back-support',
    1200,
    'Back-to-back somatic weight-sharing study in studio',
  ),
  kirtiStudioArmsOpen: photo(
    'kirti-studio-arms-open',
    1200,
    'Kirti Verma opening both arms in expressive contemporary study',
  ),
  kirtiStudioKneelingRest: photo(
    'kirti-studio-kneeling-rest',
    1200,
    'Kirti Verma kneeling in quiet grounded reflection in studio',
  ),
}
