import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, readdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
import { OCCASIONS, GREETED, occasionOn, findOccasion, rollCall } from '../occasions.js';
import { occasionFlags, checkGreeting, checkVideoGreeting } from '../generateOccasion.js';
import { buildOccasionPrompt, buildOccasionVideoPrompt } from '../buildOccasionPrompt.js';
import { VERTICALS } from '../seoFocus.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
const NEW_YEAR = OCCASIONS.find((o) => o.id === 'new-year');

test('an occasion is found only on its own date', () => {
  assert.equal(occasionOn('2027-01-01').id, 'new-year');
  assert.equal(occasionOn('2027-01-02'), null);
  assert.equal(occasionOn('2027-11-01'), null);
});

test('--occasion picks the nearest occurrence and rejects an unknown id', () => {
  assert.equal(findOccasion('new-year', '2026-12-30').date, '2027-01-01');
  assert.equal(findOccasion('new-year', '2027-01-01').date, '2027-01-01');
  assert.equal(findOccasion('new-year', '2027-01-03').date, '2027-01-01');
  assert.throws(() => findOccasion('nope', '2027-01-01'), /Unknown --occasion "nope".*new-year/);
});

test('every website vertical is greeted in the posts and in the video', () => {
  assert.deepEqual(Object.keys(GREETED).sort(), VERTICALS.map((v) => v.id).sort());
  const text = rollCall(NEW_YEAR, '2027');
  for (const { label } of Object.values(GREETED)) assert.ok(text.includes(`every ${label}`), label);
  const prompt = buildOccasionVideoPrompt({ occasion: NEW_YEAR, year: '2027', shared: {}, bible: {} });
  for (const { say } of Object.values(GREETED)) assert.ok(prompt.includes(say), say);
});

test('fixed occasion wardrobe, cast and setting never place a logo themselves', () => {
  for (const o of OCCASIONS) assert.doesNotMatch(`${o.wardrobe} ${o.cast} ${o.setting}`, /logo|embroider/i, o.id);
});

test('greeting prompt carries writing rules and no approved product facts', () => {
  const p = buildOccasionPrompt({ occasion: NEW_YEAR, year: '2027', writingRules: ['Never say X.'] });
  assert.match(p, /- Never say X\./);
  assert.match(p, /Happy New Year 2027/);
  assert.doesNotMatch(p, /ONLY product facts approved/);
});

test('claim check ignores the greeting year, flags other numbers and product talk', () => {
  assert.deepEqual(occasionFlags({ a: 'Happy New Year 2027 to every crew.' }, '2027'), []);
  assert.match(occasionFlags({ a: 'We helped 500 schools.' }, '2027')[0].rule, /number or volume/);
  assert.match(occasionFlags({ a: 'Try our software.' }, '2027')[0].rule, /greeting only/);
  assert.deepEqual(occasionFlags({ 'a (visual)': 'a wooden platform' }, '2027'), []);
});

const AUDIO = [
  'Happy New Year 2027 to outdoor crews everywhere.',
  'To every dive, surf, kitesurf and windsurf school, thank you.',
  'To sailing, kayak, rafting and boat crews, we wish you calm days.',
  'To ski, snowboard and bike teams, enjoy the trail ahead.',
  'May your days be safe and your guests leave smiling.',
  'Warm wishes from all of us at RidgeHQ.',
];
const script = (audio = AUDIO) => ({ segments: audio.map((a, i) => ({ visual: `Maya smiles at camera, gesture ${i}.`, audio: a, ends_on: 'Maya facing camera.' })) });

test('post and video greetings are checked for the occasion, every group and the brand', () => {
  checkVideoGreeting(script(), NEW_YEAR, '2027', 'RidgeHQ');
  assert.throws(() => checkVideoGreeting(script(AUDIO.with(0, 'Happy New Year crews.')), NEW_YEAR, '2027', 'RidgeHQ'), /Happy New Year 2027/);
  assert.throws(() => checkVideoGreeting(script(AUDIO.with(3, 'To ski and bike teams.')), NEW_YEAR, '2027', 'RidgeHQ'), /never greet: ski and snowboard$/);
  assert.throws(() => checkVideoGreeting(script(AUDIO.with(3, 'Enjoy.')), NEW_YEAR, '2027', 'RidgeHQ'), /never greet: ski and snowboard, bike/);
  assert.throws(() => checkVideoGreeting(script(AUDIO.with(5, 'Bye.')), NEW_YEAR, '2027', 'RidgeHQ'), /must name RidgeHQ/);
  // "windsurf" alone must not count as greeting surf schools.
  assert.throws(() => checkVideoGreeting(script(AUDIO.with(1, 'To dive, kitesurf and windsurf schools.')), NEW_YEAR, '2027', 'RidgeHQ'), /never greet: surf$/);
  assert.throws(() => checkGreeting({ hook_line: 'Hello' }, NEW_YEAR, '2027'), /hook_line/);
});

// Runs the real CLI with Ollama stubbed and the clock fixed.
async function cli(t, { day, args = [], answers, seed }) {
  const temp = await mkdtemp(path.join(tmpdir(), 'ridgehq-occasion-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const vault = path.join(temp, 'vault');
  await cp(path.join(root, 'src/__tests__/fixtures/vault'), vault, { recursive: true });
  const registryPath = path.join(vault, 'wiki/ai-operations/facts/registry.json');
  const registry = JSON.parse(await readFile(registryPath, 'utf8'));
  for (const fact of registry.facts) fact.review_by = '9999-12-31';
  await writeFile(registryPath, JSON.stringify(registry));
  const output = path.join(temp, 'output');
  const history = path.join(temp, 'history.json');
  await seed?.({ output, history });
  const preload = path.join(temp, 'stub.mjs');
  await writeFile(preload, `const Real = Date; const [y, m, d] = ${JSON.stringify(day)}.split('-').map(Number);
const now = new Real(y, m - 1, d, 12).getTime();
globalThis.Date = class extends Real { constructor(...a) { super(...(a.length ? a : [now])); } static now() { return now; } };
const answers = ${JSON.stringify(answers)};
globalThis.fetch = async () => {
  if (!answers.length) throw new Error('Unexpected extra Ollama call');
  return { ok: true, json: async () => ({ response: JSON.stringify(answers.shift()) }) };
};`);
  const env = {
    ...process.env, BUSINESS_VAULT_PATH: vault, POST_HISTORY_PATH: history, OUTPUT_DIR: output, PRODUCT_NAME: 'RidgeHQ',
    VIDEO_CHARACTER: 'Maya, South Asian woman in her early thirties', VIDEO_CHARACTER_REF: 'maya.png', VIDEO_LOGO_REF: 'logo.png', VIDEO_VISUAL_MODE: 'character',
  };
  const run = await promisify(execFile)(process.execPath, ['--import', pathToFileURL(preload).href, 'src/index.js', 'generate', ...args], { cwd: root, env, maxBuffer: 1024 * 1024 })
    .then((r) => ({ ...r, code: 0 }), (err) => err);
  return { ...run, stdout: run.stdout, stderr: run.stderr, code: run.code, output, history };
}

const greetingAnswer = {
  hook_line: 'Happy New Year 2027 to everyone who works outdoors.',
  core_message: 'Here is to early starts and first smiles. Thank you for getting people outside.',
  call_to_action: 'What are you looking forward to this year?',
  send_to: 'An owner sends it to the crew.',
  image_prompt: 'A kayak and surfboards on a quiet beach at sunrise.',
  hashtags_broad_niche: ['#OutdoorLife'],
};
const dailyAnswers = [
  { ...greetingAnswer, hook_line: 'Who signs for each participant?', core_message: 'Digital waivers use a typed e-signature.' },
  {
    bible: { setting: 'Dive pier.', look: 'Daylight.', camera: 'Medium.', voice: 'Warm.', wardrobe: 'Navy polo.', cast: 'None' },
    segments: script().segments,
  },
];

test('--occasion writes only the pack, in its own folder, with the fixed outfit and logo lock in all clips', async (t) => {
  const seed = async ({ output, history }) => {
    await mkdir(path.join(output, '2027-01-01'), { recursive: true });
    await writeFile(path.join(output, '2027-01-01', 'social-posts.txt'), 'daily draft');
    await writeFile(history, '{"posts":[],"cycle_number":1}');
  };
  const r = await cli(t, { day: '2027-01-02', args: ['--occasion', 'new-year'], answers: [greetingAnswer, script()], seed });
  assert.equal(r.code, 0, r.stderr);
  const dir = path.join(r.output, 'occasions', '2027-01-01-new-year');
  assert.deepEqual((await readdir(dir)).sort(), ['image-prompt.txt', 'social-posts.txt', 'video-cover-image.txt', 'video-script.txt']);
  assert.equal(await readFile(path.join(r.output, '2027-01-01', 'social-posts.txt'), 'utf8'), 'daily draft');
  assert.equal(await readFile(r.history, 'utf8'), '{"posts":[],"cycle_number":1}');

  const posts = await readFile(path.join(dir, 'social-posts.txt'), 'utf8');
  assert.match(posts, /no flags/);
  assert.match(posts, /every ski and snowboard school/);
  assert.match(posts.split('INSTAGRAM')[1], /\n\nHappy New Year 2027 to every/);
  assert.doesNotMatch(posts, /REDDIT/);
  assert.match(posts.split('LINKEDIN')[0], /#RidgeHQ #HappyNewYear/);
  const image = await readFile(path.join(dir, 'image-prompt.txt'), 'utf8');
  assert.match(image, /Also in frame, nobody else: Three instructors/);
  assert.doesNotMatch(image, /No other people/);
  const video = await readFile(path.join(dir, 'video-script.txt'), 'utf8');
  assert.equal(video.split(NEW_YEAR.wardrobe).length - 1, 7, 'presenter lock + six clips');
  assert.equal(video.match(/^LOGO LOCK /gm).length, 6);
  assert.match(video, /40–50 sec — The wish/);
  const cover = await readFile(path.join(dir, 'video-cover-image.txt'), 'utf8');
  assert.match(cover, /"HAPPY NEW YEAR 2027"/);
  assert.doesNotMatch(cover, /typed signature/);
});

test('generate adds the pack on the day only, and --no-occasion skips it', async (t) => {
  const on = await cli(t, { day: '2027-01-01', answers: [...dailyAnswers, greetingAnswer, script()] });
  assert.equal(on.code, 0, on.stderr);
  assert.deepEqual((await readdir(on.output)).sort(), ['2027-01-01', 'occasions']);
  assert.equal(JSON.parse(await readFile(on.history, 'utf8')).posts.length, 1);

  for (const opts of [{ day: '2027-01-02' }, { day: '2027-01-01', args: ['--no-occasion'] }]) {
    const off = await cli(t, { ...opts, answers: dailyAnswers });
    assert.equal(off.code, 0, off.stderr);
    assert.deepEqual(await readdir(off.output), [opts.day]);
  }
});

test('a failed pack exits 1 but keeps the daily drafts and history', async (t) => {
  const r = await cli(t, { day: '2027-01-01', answers: [...dailyAnswers, {}, {}] });
  assert.equal(r.code, 1);
  assert.match(r.stderr, /missing required field/);
  assert.deepEqual(await readdir(r.output), ['2027-01-01']);
  assert.equal(JSON.parse(await readFile(r.history, 'utf8')).posts.length, 1);
});

test('dry run writes nothing; daily-only flags are refused with --occasion', async (t) => {
  const dry = await cli(t, { day: '2027-01-01', args: ['--occasion', 'new-year', '--dry-run'], answers: [greetingAnswer, script()] });
  assert.equal(dry.code, 0, dry.stderr);
  assert.match(dry.stdout, /=== occasion new-year: video-script\.txt ===/);
  await assert.rejects(readdir(dry.output), { code: 'ENOENT' });
  const bad = await cli(t, { day: '2027-01-01', args: ['--occasion', 'new-year', '--long-form'], answers: [] });
  assert.equal(bad.code, 1);
  assert.match(bad.stderr, /cannot be combined/);
});
