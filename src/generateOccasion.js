// Special-day greeting pack: social posts, image prompt, 1-minute video script
// and cover prompt in output/occasions/<date>-<id>/. Separate from the daily
// run: it never touches output/<date>/, the post history or any rotation.

import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { loadRegistry, assertPublicName, writingRules, claimFlags, claimSources } from './claimRules.js';
import { GREETED, occasionFocus, rollCall } from './occasions.js';
import { buildOccasionPrompt, buildOccasionVideoPrompt, OCCASION_LABELS } from './buildOccasionPrompt.js';
import { callOllama, callOllamaVideoScript } from './callOllama.js';
import { loadCharacter, logoMentions } from './videoCharacter.js';
import { formatX } from './platformFormatters/x.js';
import { formatLinkedin } from './platformFormatters/linkedin.js';
import { formatInstagram } from './platformFormatters/instagram.js';
import { splitSentences } from './lib/composeText.js';
import { renderSocialText } from './lib/renderSocialText.js';
import { renderImagePrompt } from './lib/renderImagePrompt.js';
import { renderVideoScript } from './lib/renderVideoScript.js';
import { renderVideoCoverPrompt } from './lib/renderVideoCoverPrompt.js';

// A greeting sells nothing, so even facts approved for social are out of place.
const PRODUCT_TALK =
  /\b(?:software|platform|app|dashboard|bookings?|waivers?|vouchers?|payments?|invoices?|commission|demo|trial|features?|sign up|subscribe)\b/gi;

// The registry claim check plus the greeting-only rule. The occasion's own
// year is not an invented number, so it is removed before checking.
export function occasionFlags(sources, year) {
  const clean = Object.fromEntries(
    Object.entries(sources).map(([label, text]) => [label, text.replace(new RegExp(`\\b${year}\\b`, 'g'), '')]),
  );
  const talk = Object.entries(clean)
    .filter(([label]) => !label.endsWith('(visual)'))
    .flatMap(([label, text]) =>
      [...text.matchAll(PRODUCT_TALK)].map((m) => ({
        label,
        rule: 'greeting only: no product talk in a special-day post',
        excerpt: text.slice(Math.max(0, m.index - 40), m.index + m[0].length + 40).replace(/\s+/g, ' ').trim(),
      })),
    );
  return [...claimFlags(clean), ...talk];
}

// Retry reasons for the two Ollama passes (thrown errors are quoted back once).
export function checkGreeting(shared, occasion, year) {
  if (!shared.hook_line.toLowerCase().includes(occasion.greeting(year).toLowerCase())) {
    throw new Error(`hook_line must contain "${occasion.greeting(year)}"`);
  }
}

export function checkVideoGreeting(script, occasion, year, productName) {
  const audio = script.segments.map((s) => s.audio);
  if (!audio[0].toLowerCase().includes(occasion.greeting(year).toLowerCase())) {
    throw new Error(`the first audio line must contain "${occasion.greeting(year)}"`);
  }
  const missing = [...new Set(Object.values(GREETED).filter((g) => !g.word.test(audio.join(' '))).map((g) => g.say))];
  if (missing.length) throw new Error(`the audio lines never greet: ${missing.join(', ')}`);
  if (!audio.at(-1).includes(productName)) throw new Error(`the last audio line must name ${productName}`);
}

function occasionBible(occasion, character) {
  const base = {
    setting: occasion.setting,
    look: occasion.look,
    camera: 'Eye-level medium shot, 35mm lens, waist-up framing; stable, at most one slow push-in per clip.',
    voice: `${character ? 'The presenter\'s' : 'One narrator\'s'} one natural human voice: 30s, warm, neutral international English, smiling tone, calm conversational pace, natural breathing.`,
  };
  return character ? { ...base, wardrobe: occasion.wardrobe, cast: occasion.cast } : base;
}

export async function generateOccasion({ occasion, date, vaultPath, outputDir, productName, dryRun = false, log = console.log }) {
  const year = date.slice(0, 4);
  log(`Occasion: "${occasion.id}" (${date}) — generating the greeting pack...`);
  const registry = await loadRegistry(vaultPath);
  assertPublicName(registry, date, productName);
  const rules = writingRules(registry, date).map((f) => f.statement);
  const retry = {
    claimCheck: (obj) => occasionFlags(claimSources('answer', obj), year).map((f) => f.excerpt),
    onClaimRetry: (n) => log(`Occasion claim check: ${n} flagged phrase(s) — asking the model once more.`),
  };

  const shared = await callOllama(buildOccasionPrompt({ occasion, year, productName, writingRules: rules }), {
    ...retry,
    check: (obj) => checkGreeting(obj, occasion, year),
  });

  const character = loadCharacter();
  const mode = character ? 'character' : 'none'; // no product footage in a greeting
  const bible = occasionBible(occasion, character);
  const script = await callOllamaVideoScript(
    buildOccasionVideoPrompt({ occasion, year, shared, bible, character, productName, writingRules: rules }),
    {
      ...retry, bible, mode, productName, withWardrobe: Boolean(character),
      claimCheck: (obj) => [...retry.claimCheck(obj), ...logoMentions(obj, character)],
      check: (obj) => checkVideoGreeting(obj, occasion, year, productName),
    },
  );

  const greeting = occasion.greeting(year);
  const topic = { id: `occasion-${occasion.id}`, headline: greeting, status: 'shipped', visual_cue: occasion.visualCue };
  const video = { title: `${greeting} from ${productName}`, description: `${shared.hook_line.trim()} ${shared.core_message.trim()}` };
  const focus = occasionFocus(occasion);
  // X: hook + first sentence only, so the occasion hashtags survive trimming.
  // No Reddit draft: a brand greeting is spam there.
  const short = { ...shared, core_message: splitSentences(shared.core_message.trim())[0], call_to_action: '' };
  // The roll call leads the CTA field so it stays its own paragraph (the
  // Instagram formatter joins core_message sentences into one).
  const everyone = { ...shared, call_to_action: `${rollCall(occasion, year)}\n\n${shared.call_to_action.trim()}` };
  const drafts = { x: formatX(short, focus), linkedin: formatLinkedin(everyone, focus), instagram: formatInstagram(everyone, focus) };
  const flags = occasionFlags(
    { ...claimSources('social-posts.txt', shared), ...claimSources('video-script.txt + video-cover-image.txt', script) },
    year,
  );

  const files = {
    'social-posts.txt': renderSocialText({ topic, date, drafts, productName, claimFlags: flags, sendTo: shared.send_to }),
    'image-prompt.txt': renderImagePrompt({ topic, date, imagePrompt: shared.image_prompt, productName, character, bible }),
    'video-script.txt': renderVideoScript({ topic, date, video, script, productName, character, mode, labels: OCCASION_LABELS }),
    'video-cover-image.txt': renderVideoCoverPrompt({ topic, date, video, bible, character, productName }),
  };
  if (dryRun) {
    for (const [name, text] of Object.entries(files)) console.log(`\n=== occasion ${occasion.id}: ${name} ===\n\n${text}`);
    return null;
  }
  const dir = path.join(outputDir, 'occasions', `${date}-${occasion.id}`);
  await mkdir(dir, { recursive: true });
  await Promise.all(Object.entries(files).map(([name, text]) => writeFile(path.join(dir, name), text)));
  log(`Wrote the ${occasion.name} pack to ${dir} (${flags.length} claim flag(s))`);
  return dir;
}
