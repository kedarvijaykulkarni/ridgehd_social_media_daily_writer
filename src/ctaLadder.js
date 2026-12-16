// CTA ladder: each run's call to action does one job, matched to a funnel
// step — discover (follow), engage (reply / save / send), convert (book a
// demo). Rotated least-used with `weight` (seoFocus.js selectFocus), so about
// one run in four carries the direct ask and the rest earn attention first.
//
// Convert stops at "book a demo from the linked page" — the site's published
// CTA. Offer terms (price, discount, deadline, spots, the Design Partner
// programme) are commercial claims: add them only after a registry fact
// approves them for social (CLAUDE.md rule 4).

export const CTA_STEPS = [
  {
    id: 'discover',
    weight: 2,
    instruction: (audience, productName) =>
      `Invite ${audience} to follow ${productName} for practical operations ideas like this one. ` +
      'No sales ask, no demo, no link talk.',
  },
  {
    id: 'engage',
    weight: 1,
    instruction: (audience) =>
      `Ask ${audience} one specific question about how they handle this today, or ask them to send ` +
      'it to the teammate who deals with it. No sales ask.',
  },
  {
    id: 'convert',
    weight: 1,
    instruction: (audience) =>
      `Invite ${audience} to book a demo from the linked page to see it with their own schedule. ` +
      'Never mention a price, discount, free trial, deadline, number of spots or any programme name.',
  },
];

// Reddit is link-free and self-promotion-averse: only the engage step's
// question belongs in a Reddit body.
export function ctaFitsReddit(stepId) {
  return !stepId || stepId === 'engage';
}

export function ctaPromptBlock(step, audience, productName) {
  return [
    `CALL TO ACTION (funnel step: ${step.id}):`,
    `- ${step.instruction(audience, productName)}`,
    '- One short sentence, no URL (the landing page is appended automatically).',
  ].join('\n');
}
