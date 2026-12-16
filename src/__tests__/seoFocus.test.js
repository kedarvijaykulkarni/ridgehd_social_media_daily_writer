import { test } from 'node:test';
import assert from 'node:assert/strict';
import { selectFocus, keywordCoverage, VERTICALS, PLATFORM_PAGES, ICP_VERTICALS } from '../seoFocus.js';
import { CTA_STEPS } from '../ctaLadder.js';
import { recordUsage } from '../selectTopic.js';
import { formatX } from '../platformFormatters/x.js';
import { formatLinkedin } from '../platformFormatters/linkedin.js';
import { formatInstagram } from '../platformFormatters/instagram.js';
import { buildOllamaPrompt } from '../buildOllamaPrompt.js';
import { renderBlogPost } from '../lib/renderBlogPost.js';
import { renderLinkedInArticle } from '../lib/renderLinkedInArticle.js';

const TOPIC = { id: 't1', category: 'feature', status: 'shipped', headline: 'Waiver system', detail: 'Per-participant waivers.' };
const KB = [TOPIC];

const SHARED = {
  hook_line: 'Your morning should not start in a spreadsheet.',
  core_message:
    'RidgeHQ keeps bookings, staff and gear on one live schedule. ' +
    'Every participant carries their waiver. '.repeat(8) +
    'Front desk and online sales share the same capacity.',
  call_to_action: 'See how it fits your operation.',
  image_prompt: 'x',
  hashtags_broad_niche: ['ridgehq', 'Kayaking', 'Outdoors'],
  hashtags_saas_niche: ['BookingSoftware', 'SaaS'],
};

function simulate(days) {
  let history = { posts: [], cycle_number: 1 };
  const start = Date.UTC(2026, 9, 1);
  for (let day = 0; day < days; day++) {
    const date = new Date(start + day * 86400000).toISOString().slice(0, 10);
    history = recordUsage({ knowledgeBase: KB, history, topic: TOPIC, date, focus: selectFocus(history) });
  }
  return history.posts;
}

test('ICP verticals get about 60% of runs, interleaved, and every vertical still appears', () => {
  const posts = simulate(100);
  const icp = new Set(ICP_VERTICALS.map((v) => v.id));
  assert.deepEqual([...icp].sort(), ['dive-centers', 'dive-resorts']);
  const icpRuns = posts.filter((p) => icp.has(p.vertical_id)).length;
  assert.ok(icpRuns >= 58 && icpRuns <= 62, `ICP runs ${icpRuns}/100`);
  const count = (id) => posts.filter((p) => p.vertical_id === id).length;
  assert.ok(count('dive-centers') > count('dive-resorts'), 'dive centers weighted over dive resorts');
  for (const v of VERTICALS) assert.ok(count(v.id) > 0, `${v.id} never used`);
  // Interleaved: never three non-ICP runs in a row.
  const flags = posts.map((p) => icp.has(p.vertical_id));
  for (let i = 2; i < flags.length; i++) assert.ok(flags[i] || flags[i - 1] || flags[i - 2], `cluster at run ${i}`);
  assert.equal(posts[0].vertical_id, 'dive-centers');
  assert.deepEqual(new Set(posts.slice(0, PLATFORM_PAGES.length).map((p) => p.platform_id)).size, PLATFORM_PAGES.length);
});

test('legacy history without vertical_id starts at the top ICP vertical', () => {
  const focus = selectFocus({ posts: [{ date: '2026-09-01', topic_id: 'x' }] });
  assert.equal(focus.vertical.id, 'dive-centers');
});

test('CTA ladder: convert is about one run in four and is recorded in history', () => {
  const posts = simulate(40);
  const share = (id) => posts.filter((p) => p.cta_step_id === id).length;
  assert.equal(share('convert'), 10);
  assert.equal(share('engage'), 10);
  assert.equal(share('discover'), 20);
});

test('short-form prompt carries the CTA step and the send test; convert bans offer terms', () => {
  const focus = { ...selectFocus({ posts: [] }), cta: CTA_STEPS.find((s) => s.id === 'convert') };
  const prompt = buildOllamaPrompt({ topic: TOPIC, knowledgeBase: KB, history: { posts: [] }, focus, productName: 'RidgeHQ' });
  assert.match(prompt, /CALL TO ACTION \(funnel step: convert\)/);
  assert.match(prompt, /book a demo/);
  assert.match(prompt, /Never mention a price, discount, free trial, deadline, number of spots or any programme name/);
  assert.match(prompt, /SEND TEST/);
  assert.match(prompt, /"send_to":/);
});

test('X keeps #RidgeHQ and the landing link even when the body must be compressed', () => {
  const focus = selectFocus({ posts: [] });
  const x = formatX(SHARED, focus);
  assert.ok(x.char_count <= 280);
  assert.ok(x.text.includes(focus.vertical.url), x.text);
  assert.equal(x.hashtags_used[0], '#RidgeHQ');
  assert.equal(x.text.match(/#ridgehq/gi).length, 1, 'model-supplied duplicate #ridgehq is dropped');
});

test('LinkedIn and Instagram lead with #RidgeHQ and the vertical tags', () => {
  const focus = selectFocus({ posts: [] });
  const li = formatLinkedin(SHARED, focus);
  const ig = formatInstagram(SHARED, focus);
  assert.equal(li.hashtags_used[0], '#RidgeHQ');
  assert.ok(li.text.includes(focus.vertical.url));
  assert.equal(ig.hashtags_used[0], '#RidgeHQ');
  assert.ok(ig.hashtags_used.includes(focus.vertical.hashtags[0]));
});

test('short-form prompt is no longer dive-only and asks for the primary keyword', () => {
  const focus = selectFocus({ posts: [] });
  const prompt = buildOllamaPrompt({ topic: TOPIC, knowledgeBase: KB, history: { posts: [] }, focus, productName: 'RidgeHQ' });
  assert.doesNotMatch(prompt, /platform\s+for dive centers\./);
  assert.match(prompt, new RegExp(`TODAY'S AUDIENCE: ${focus.vertical.name}`));
  assert.ok(prompt.includes(`"${focus.vertical.keywords[0]}"`));
});

const ARTICLE = {
  title: 'Kayak rental booking software that runs the dock',
  meta_description: 'How RidgeHQ kayak rental booking software keeps the dock and the desk in sync.',
  slug: 'kayak-rental-booking-software',
  tags: ['kayak rental'],
  sections: [{ heading: 'The problem', body: 'Kayak rental software should not need a spreadsheet.' }],
  key_takeaways: ['One schedule'],
  cta: 'Book a walkthrough.',
};

const kayakFocus = () => ({ ...selectFocus({ posts: [] }), vertical: VERTICALS.find((v) => v.id === 'kayak-rental-tours') });

test('blog post carries SEO keywords, brand tag, coverage note and internal links', () => {
  const focus = kayakFocus();
  const md = renderBlogPost({ topic: TOPIC, date: '2026-10-09', article: ARTICLE, productName: 'RidgeHQ', focus });
  assert.match(md, /^keywords: \[.*"kayak rental booking software"/m);
  assert.match(md, /^tags: \[.*"ridgehq"/m);
  assert.match(md, /SEO keywords present: kayak rental booking software; kayak rental software/);
  assert.ok(md.includes(`](${focus.vertical.url})`));
  assert.ok(!md.includes(`](${focus.platform.url})`), 'no link to an unapproved platform feature page');
  for (const k of focus.platform.keywords) assert.ok(!md.includes(`"${k}"`), `platform keyword ${k}`);
});

test('LinkedIn article ends with links and #RidgeHQ', () => {
  const focus = kayakFocus();
  const md = renderLinkedInArticle({ topic: TOPIC, date: '2026-10-09', article: ARTICLE, productName: 'RidgeHQ', focus });
  assert.match(md, /#RidgeHQ #KayakRental/);
  assert.ok(md.includes(focus.vertical.url));
});

test('keywordCoverage reports found and missing phrases case-insensitively', () => {
  assert.deepEqual(keywordCoverage('Best KAYAK RENTAL software', ['kayak rental software', 'surf']), {
    found: ['kayak rental software'],
    missing: ['surf'],
  });
});

test('no website blurb (unapproved feature copy) reaches any focus prompt', async () => {
  const { focusPromptBlock, selectFocus } = await import('../seoFocus.js');
  let history = { posts: [] };
  for (let i = 0; i < VERTICALS.length; i++) {
    const focus = selectFocus(history);
    const block = focusPromptBlock({ focus, productName: 'RidgeHQ', includePlatform: true });
    assert.ok(!block.includes(focus.vertical.blurb), focus.vertical.id);
    assert.ok(!block.includes(focus.platform.blurb), focus.platform.id);
    assert.match(block, /do not claim any capability/);
    history = recordUsage({ knowledgeBase: [], history, topic: { id: 't', category: 'c' }, date: `2026-01-${String(i + 1).padStart(2, '0')}`, focus });
  }
});
