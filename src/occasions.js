// Special days: on a listed date `generate` writes an extra greeting pack
// (src/generateOccasion.js) beside the daily drafts. Adding an occasion = one
// more OCCASIONS entry. Fixed month-day dates only: a holiday whose date moves
// each year needs verified dates first.
//
// `setting`, `look`, `wardrobe` and `cast` are fixed here, not model-written, so
// the festive outfit is the same in every clip. Never mention the logo in them:
// logoRule (videoCharacter.js) owns its placement.

import { SITE_URL, VERTICALS } from './seoFocus.js';

export const OCCASIONS = [
  {
    id: 'new-year',
    name: 'New Year',
    monthDay: '01-01',
    greeting: (year) => `Happy New Year ${year}`,
    theme:
      'a fresh start, gratitude to the instructors, guides and crews who get people outdoors, and a wish for safe days and good conditions ahead',
    hashtags: ['#HappyNewYear', '#NewYear'],
    visualCue: 'a gold-and-white paper garland',
    setting:
      'A wooden waterfront deck beside a calm bay on New Year\'s morning. A fixed rack behind the deck holds two plain surfboards, one yellow kayak and one dive tank; a small white sailboat is moored behind it. One plain gold-and-white paper garland, without text, hangs along the rack.',
    look:
      'Live-action photorealism, natural skin texture, soft golden light just after sunrise from camera left, clear sky, light breeze, long soft shadows; ivory, champagne-gold and deep teal palette.',
    wardrobe:
      'Festive New Year outfit: plain ivory fine-knit crew-neck sweater with a smooth, unpatterned chest; narrow champagne-gold satin headband; deep teal tailored trousers; clean white deck shoes; small gold stud earrings. Hair tucked behind the shoulders.',
    cast:
      'Three instructors standing in fixed positions behind the presenter, all in plain unbranded clothing with one narrow gold ribbon on the right wrist: a dive instructor (man, 40s, short grey hair, navy wetsuit) on the left, a surf instructor (woman, 20s, blonde braid, teal rash vest) in the centre, a sailing instructor (man, 30s, black beard, white windbreaker) on the right.',
  },
];

// One greeting label per website vertical, so nobody on the site is left out
// (occasions.test.js fails when a new vertical has no entry here). `block` is
// the 0-based video block that greets it; `word` is what the audio must contain.
export const GREETED = {
  'dive-centers': { label: 'dive center', word: /\bdiv(?:e|ing|ers?)\b/i, say: 'dive', block: 1 },
  'dive-resorts': { label: 'dive resort', word: /\bdiv(?:e|ing|ers?)\b/i, say: 'dive', block: 1 },
  'surf-schools': { label: 'surf school', word: /\bsurf(?:ing|ers?)?\b/i, say: 'surf', block: 1 },
  'surf-camps': { label: 'surf camp', word: /\bsurf(?:ing|ers?)?\b/i, say: 'surf', block: 1 },
  'kitesurf-schools': { label: 'kitesurf school', word: /\bkite/i, say: 'kitesurf', block: 1 },
  'windsurf-schools': { label: 'windsurf, wingfoil and SUP school', word: /\bwindsurf/i, say: 'windsurf', block: 1 },
  'sailing-schools': { label: 'sailing school', word: /\bsail/i, say: 'sailing', block: 2 },
  'kayak-rental-tours': { label: 'kayak and canoe operator', word: /\bkayak/i, say: 'kayak', block: 2 },
  'outdoor-whitewater': { label: 'rafting, canyoning and outdoor centre', word: /\braft/i, say: 'rafting', block: 2 },
  'boat-rental-courses': { label: 'boat rental and boating school', word: /\bboat/i, say: 'boat', block: 2 },
  'ski-schools': { label: 'ski and snowboard school', word: /\bski(?:ing|ers?)?\b.*\bsnowboard|\bsnowboard.*\bski(?:ing|ers?)?\b/is, say: 'ski and snowboard', block: 3 },
  'bike-rental-tours': { label: 'bike rental and tour operator', word: /\bbik(?:e|es|ing)\b|\bcycl/i, say: 'bike', block: 3 },
};

export function occasionOn(date) {
  return OCCASIONS.find((o) => date.slice(5) === o.monthDay) ?? null;
}

// `generate --occasion <id>`: the occurrence nearest to today, so a pack can be
// prepared in the days before (Dec 30 -> next Jan 1) or finished a day late.
export function findOccasion(id, today) {
  const occasion = OCCASIONS.find((o) => o.id === id);
  if (!occasion) throw new Error(`Unknown --occasion "${id}". Valid: ${OCCASIONS.map((o) => o.id).join(', ')}`);
  const year = Number(today.slice(0, 4));
  const distance = (d) => Math.abs(Date.parse(d) - Date.parse(today));
  const [date] = [year - 1, year, year + 1]
    .map((y) => `${y}-${occasion.monthDay}`)
    .sort((a, b) => distance(a) - distance(b));
  return { occasion, date };
}

// Names every vertical. Built in code: a local model asked to list twelve
// kinds of business drops some.
export function rollCall(occasion, year) {
  const labels = VERTICALS.map((v) => `every ${GREETED[v.id].label}`);
  return `${occasion.greeting(year)} to ${labels.slice(0, -1).join('; ')}; and ${labels.at(-1)}.`;
}

// What the formatters need from a website focus: the home page (no single
// vertical) and the occasion's tags.
export function occasionFocus(occasion) {
  return { vertical: { url: SITE_URL, hashtags: occasion.hashtags } };
}
