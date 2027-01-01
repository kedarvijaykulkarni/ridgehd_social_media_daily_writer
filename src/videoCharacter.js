// Recurring on-screen presenter ("AI human character") + visual mode for the
// 1-minute video script.
//
//   VIDEO_CHARACTER      fixed identity of the presenter (face, age, build, hair,
//                        skin tone, distinguishing features). Taken verbatim from
//                        .env — NOT from the model — so the same person is
//                        described identically in every clip and on every day.
//   VIDEO_CHARACTER_REF  optional note/filename of the reference image you attach
//                        to every generation (printed in the output, never read).
//   VIDEO_LOGO_REF       optional filename of the brand logo image attached to
//                        every generation. When set, the only branding in the
//                        film is that logo, once, on the presenter's left chest
//                        (logoRule fixes place and size; never the model).
//   VIDEO_VISUAL_MODE    "character" (default when a character is set) — the
//                        presenter is on screen in all six clips.
//                        "product" — clips in PRODUCT_FOOTAGE_SEGMENTS are YOUR
//                        real product screen recordings; the presenter still
//                        opens and closes the film and the same human voice
//                        speaks throughout.
//
// Without VIDEO_CHARACTER the video behaves as before (no people on screen).

// 0-based indexes into VIDEO_SEGMENTS: Main action, Development/demo, Result/payoff.
export const PRODUCT_FOOTAGE_SEGMENTS = [2, 3, 4];

export function loadCharacter(env = process.env) {
  const identity = env.VIDEO_CHARACTER?.trim();
  if (!identity) return null;
  return {
    identity,
    reference: env.VIDEO_CHARACTER_REF?.trim() || null,
    logo: env.VIDEO_LOGO_REF?.trim() || null,
  };
}

export function resolveVisualMode(requested, character) {
  const mode = (requested ?? '').trim().toLowerCase();
  if (mode && mode !== 'character' && mode !== 'product') {
    throw new Error(`VIDEO_VISUAL_MODE must be "character" or "product", got "${requested}"`);
  }
  // Both modes describe a presenter; without one, an explicit mode would
  // silently change (or silently ignore) the no-people output, so refuse it.
  if (mode && !character) {
    throw new Error(`Video mode "${mode}" needs a presenter: set VIDEO_CHARACTER in .env, or clear VIDEO_VISUAL_MODE / --video-mode`);
  }
  if (mode === 'product') return 'product';
  return character ? 'character' : 'none';
}

// One wording for every prompt that shows branded gear, so the video, the
// keyframe and the cover all point the image model at the same attached file.
// Place and size are fixed here: when the model chose them per video ("discreetly
// embroidered", cap, sleeve, crew gear) the logo changed from clip to clip.
export function logoRule(character, productName = 'RidgeHQ') {
  if (!character?.logo) return null;
  return (
    `The only logo anywhere is the ${productName} logo from the attached logo image (${character.logo}), ` +
    'embroidered exactly once, flat and upright, on the left chest of the presenter\'s outermost top (the presenter\'s own left, viewer\'s right), about 8 cm wide. ' +
    'Reproduce it exactly as in that image: same shape, colours, proportions, size and position in every frame; never redraw, recolour, mirror, resize, move, distort, simplify or animate it, and never invent another mark or any other text. ' +
    'Nothing covers it: no hair, hands, straps, scarf or props. No logo on sleeves, caps, trousers, equipment or other people. This overrides any other logo wording.'
  );
}

// Logo wording the model wrote although the prompt says not to ("cap with the
// logo"): it would sit beside logoRule in every clip and contradict it. Quoted
// back through the claim-feedback retry (callOllama.js), which never fails a run.
export function logoMentions(script, character) {
  if (!character?.logo) return [];
  const { wardrobe, cast } = script.bible ?? {};
  const texts = [wardrobe, cast, ...(script.segments ?? []).flatMap((s) => [s.visual, s.ends_on])];
  return texts.flatMap((t) => String(t ?? '').match(/[^.;,]*\b(?:logos?|embroider\w*)\b[^.;,]*/gi) ?? []).map((m) => m.trim());
}

// Repeated as the last line of every clip prompt: each clip is generated on its
// own, and the instruction nearest the end is the one video models drop least.
export function logoLock(character, productName = 'RidgeHQ') {
  if (!character?.logo) return null;
  return (
    `LOGO LOCK (repeat of the logo rule, do not skip): from the first frame to the last, the ${productName} logo on the presenter's left chest stays identical to ${character.logo} — ` +
    'same artwork, colours, size and position as in every other clip. It moves only with the fabric. If the start frame shows it blurred or altered, follow the attached logo image, not the start frame.'
  );
}

export function isProductFootage(mode, segmentIndex) {
  return mode === 'product' && PRODUCT_FOOTAGE_SEGMENTS.includes(segmentIndex);
}
