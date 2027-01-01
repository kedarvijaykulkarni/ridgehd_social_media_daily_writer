// Greeting-only prompts for a special day (src/occasions.js). They carry no
// product facts at all, so they use their own short rule block instead of
// claimRulesBlock, whose approved facts a small model would repeat.

import { VIDEO_SEGMENTS, VIDEO_AUDIO_MAX_WORDS, VIDEO_CTA_MAX_WORDS } from './buildVideoScriptPrompt.js';
import { GREETED } from './occasions.js';

export const OCCASION_LABELS = ['Greeting', 'Water schools', 'More crews', 'Snow and trail', 'The wish', 'Sign-off'];

function greetingRules(productName, writingRules) {
  return [
    'GREETING RULES (owner decisions — these override everything else):',
    `- This is a greeting, not an advert. ${productName} is only the sender's name.`,
    '- Mention no product feature, software, booking, payment, waiver, AI, price, offer, demo or trial.',
    '- Invent nothing: no numbers except the year, no statistics, customer stories, results, milestones or promises.',
    '- Inclusive and secular. No politics, religion, alcohol or New Year weight-loss or money resolutions.',
    ...writingRules.map((rule) => `- ${rule}`),
  ].join('\n');
}

export function buildOccasionPrompt({ occasion, year, productName = 'RidgeHQ', writingRules = [] }) {
  return `SYSTEM:
You write for ${productName}. Today's post is a ${occasion.name} greeting to the owners, instructors,
guides and crews of schools, centres and tours on water, snow and trail. Tone: warm, sincere, specific to outdoor work, no corporate cliches.

${greetingRules(productName, writingRules)}

OCCASION: ${occasion.greeting(year)}
THEME: ${occasion.theme}

OUTPUT
Return ONLY valid JSON, no markdown fences, no preamble, matching exactly:

{
  "hook_line": "opening line under 80 characters that contains \\"${occasion.greeting(year)}\\"",
  "core_message": "3-4 short sentences. The first stands alone in under 110 characters and speaks to every outdoor school and crew. Name real moments of their work (early starts, gear checks, a beginner's first try). Do not list business types (a full list is added for you)",
  "call_to_action": "one short, friendly question about what they look forward to this year",
  "send_to": "one sentence for the human reviewer, never posted: who would send this to whom, and why",
  "image_prompt": "3-5 sentences for an AI image generator: a photorealistic ${occasion.name} scene that brings several outdoor activities together (water, snow and trail equipment) in soft early light, with restrained gold-and-white decoration. No people, text, numbers, logos, screens or fireworks; navy-teal palette with champagne-gold accents",
  "hashtags_broad_niche": ["3-5 outdoor or water-sport community tags, no software tags"]
}`;
}

export function buildOccasionVideoPrompt({ occasion, year, shared, bible, character = null, productName = 'RidgeHQ', writingRules = [] }) {
  const say = (block) => [...new Set(Object.values(GREETED).filter((g) => g.block === block).map((g) => g.say))].join(', ');
  const jobs = [
    `says "${occasion.greeting(year)}" to outdoor crews everywhere`,
    `greets these schools, using each word: ${say(1)}`,
    `greets these crews, using each word: ${say(2)}`,
    `greets these teams, using each word: ${say(3)}`,
    'one sincere wish for the year: safe days, good conditions, happy guests',
    `signs off from ${productName}, naming ${productName}; no website, no sales ask`,
  ];
  const people = character
    ? `- The presenter is the lead and the ONLY speaker, talking to camera in every block. In each visual name
  her or his position, gaze, one simple gesture and the unchanged outfit.
- The cast stay in their fixed positions; at most one small shared gesture (a wave, a nod). They never speak.
- Presenter's hands stay below chest height or out to the side; arms never cross the chest.
- Do not mention any logo or branding; it is added for you.`
    : '- No people on screen: no crew, faces, hands or silhouettes. An off-screen narrator speaks.';

  return `Write a 1-minute ${occasion.name} greeting video for ${productName}.

${greetingRules(productName, writingRules)}

FIXED FOR THE WHOLE FILM (already decided; do not change or contradict)
Setting: ${bible.setting}
Look: ${bible.look}
Camera: ${bible.camera}
${character ? `Presenter: ${character.identity}\nOutfit: ${bible.wardrobe}\nCast: ${bible.cast}\n` : ''}
MESSAGE
${shared.hook_line}
${shared.core_message}

SIX 10-SECOND BLOCKS, in order
${VIDEO_SEGMENTS.map((s, i) => `${i + 1}. ${s.time} — ${OCCASION_LABELS[i]}: the audio ${jobs[i]}.`).join('\n')}

RULES
- One continuous film in the one setting, same light, same objects in the same places. Block N starts on
  the last frame of block N-1. The camera line above
  applies to every block: the same waist-up framing throughout, never a full-body, wide or close-up shot.
- Each visual is a complete shot description with no "same as before". No readable text, screens or fireworks.
  Schools that are not in the setting (ski, bike, rafting) are greeted in words only; do not show them.
${people}
- Audio: six different lines that read as one natural spoken message. At most ${VIDEO_AUDIO_MAX_WORDS} words each,
  and at most ${VIDEO_CTA_MAX_WORDS} words in the last.

OUTPUT
Return ONLY valid JSON, no markdown fences, no preamble, with exactly ${VIDEO_SEGMENTS.length} segments:

{
  "segments": [
    {
      "visual": "full shot description for this block",
      "audio": "the spoken line for this block",
      "ends_on": "the exact final frame: who and what is in frame, where the camera is"
    }
  ]
}`;
}
