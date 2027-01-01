# CLAUDE.md — social-media-daily-writer

@AGENTS.md

A standalone Node.js CLI. It reads a marketing knowledge base and writes
draft social posts to local files. It does **not** touch a database, an
API, or a frontend.

> **Origin:** this was `apps/social-daily` inside the aquarosters monorepo.
> It was split out into its own repo
> (`github.com/kedarvijaykulkarni/ridgehd_social_media_daily_writer`) and
> repointed from a checked-in `../../marketing/knowledge-base.json` to
> reading the RidgeHQ business Obsidian vault directly at runtime. Any
> rule you may remember from an aquarosters-root `CLAUDE.md` (RLS,
> integer cents, UUIDv7, module boundaries) is about *that* product and
> does not apply here.

See `README.md` for the full pipeline and `docs/business-context-reference.md`
for how the vault is consumed. This file covers what those don't.

## What this app is

A CLI that turns one marketing topic into reviewable X, LinkedIn,
Instagram, and Reddit drafts via a local Ollama model.

```bash
npm install
cp .env.example .env          # set BUSINESS_VAULT_PATH at minimum
npm run generate:dry-run      # prints drafts, writes nothing
npm run generate              # writes output/YYYY-MM-DD/*, updates data/post-history.json
npm test                      # loader + hashtags unit tests
```

## Architecture (post-split)

```
BUSINESS_VAULT_PATH (.env)                 external RidgeHQ business Obsidian vault
  └─ wiki/business-context.md  §2 ✅/❌  ─┐
  └─ wiki/competitors.md       §5        ─┼─▶ src/loadKnowledgeBase.js ─▶ topic chunks
  └─ wiki/pricing.md           §3        ─┘        (runtime, read-only)   { id, category,
                                                                            status, headline,
                                                                            detail, ... }
                                                          │
        data/post-history.json  ◀── read+write ──  src/selectTopic.js  (coverage-first pick)
        (gitignored, this tool's own state)                │
                                                          ▼
                            src/buildOllamaPrompt.js  (Prompt 2 template + PRODUCT_NAME)
                                                          │
                            src/callOllama.js  →  local Ollama /api/generate (format: json)
                                                          │
              src/platformFormatters/{x,linkedin,instagram,reddit}.js  (real char limits)
                                                          │
                            src/index.js  →  output/YYYY-MM-DD/{social-posts,image-prompt}.txt

  --long-form only: same topic, 2nd Ollama pass
    src/buildArticlePrompt.js → callOllamaArticle → one article object
      ├─ src/lib/renderBlogPost.js        → output/YYYY-MM-DD/<slug>.md           (frontmatter, company voice, SEO)
      └─ src/lib/renderLinkedInArticle.js → output/YYYY-MM-DD/linkedin-article.md (first-person hook, no frontmatter)

  --producthunt only: same topic, cooldown-gated extra Ollama pass
    src/productHunt.js (cooldown + least-recently-used format rotation)
      → src/buildProductHuntPrompt.js → callOllamaProductHunt → { title, body, cta? }
      → src/lib/renderProductHuntPost.js → output/YYYY-MM-DD/producthunt-post.txt
```

- **`src/loadKnowledgeBase.js`** replaced the old
  `readFile('../../marketing/knowledge-base.json')`. It is heuristic
  markdown scraping keyed to the vault's current section markers; it
  throws (never emits an empty/wrong list) if those markers move or the
  vault is missing. Fixtures + tests: `src/__tests__/`.
- **`src/claimRules.js`** is the marketing gate on top of the loader: only
  topics mapped (`TOPIC_FACTS`) to a fact the owner approved for `social`
  in the vault's `wiki/ai-operations/facts/registry.json` are offered,
  speaking in that fact's statement; every product prompt carries its
  CLAIM RULES block (approved statements + internal never-claim rules).
  Today that is ten topics: waivers plus the nine social-only `feature.*`
  facts of RidgeHQAPP DECISIONS #216 (2026-11-14), each mapped from its §2
  bullet slug. `src/topicAngles.js` also rotates the story angle within the
  waiver topic (least-recently-used, `topic_angle_id` in history), each angle
  a part of the approved statement. The gate picks topics and instructs the
  model; it cannot guarantee the output — `claimFlags` marks risky wording
  in `social-posts.txt` for the human review. See
  `docs/business-context-reference.md`.
- **`data/post-history.json`** replaced `../../marketing/post-history.json`.
  It's the only file this tool writes besides `output/`. Lives in
  gitignored `data/` — not in the vault (whose pages are immutable sources
  or LLM-maintained prose).
- **`src/seoFocus.js`** is the website side of each run: a hand-kept map of
  ridgehq.app `/solutions/*` verticals and `/platform/*` + `/tools/roi-calculator`
  pages, each with published blurb copy and Google Search Console keywords.
  Every run rotates one vertical (audience + link for every draft) and one
  platform page, least-used first via `vertical_id` / `platform_id` in
  `data/post-history.json`. The platform page is recorded but **not used**
  in any draft while no registry fact approves its feature (no long-form
  section, link or keywords). Blurbs are never sent to the model.
  `#RidgeHQ` is pinned on X/LinkedIn/Instagram and the LinkedIn article;
  the blog post carries the brand as its `ridgehq` front-matter tag; Reddit stays
  hashtag- and link-free (self-promo rules). Keyword coverage is reported in
  each output, never auto-"fixed". When the site adds a page or Search
  Console shows new queries, update this file — only add phrases the linked
  page truthfully serves (rule 4). Vertical choice is not even: `ICP_SHARE`
  (0.6) of runs go to the verticals with an `icpWeight` (dive centers 2, dive
  resorts 1; Phase-1 ICP, Caribbean + SE Asia scenes), interleaved with the rest.
- **`src/ctaLadder.js`** gives each run one CTA job (`discover` weight 2,
  `engage` 1, `convert` 1, least-used via `cta_step_id` in history). Convert
  invites a demo only: never add price, discount, trial, deadline, spot counts
  or Design Partner wording without a registry fact approved for social. Reddit
  keeps the CTA only on `engage`. The short-form prompt also carries the
  **send test**: required `send_to` (not posted, shown in the review header).
- **`PRODUCT_NAME`** (`.env`, default `RidgeHQ`) is templated into
  `buildOllamaPrompt.js`, `buildArticlePrompt.js`, `renderSocialText.js`,
  `renderImagePrompt.js`, and both long-form renderers.
- **`--long-form`** (`generate` flag; `npm run generate:long`) adds one
  Ollama pass on the same topic → `<slug>.md` + `linkedin-article.md`.
  The blog filename, frontmatter slug and canonical URL share one normalized slug
  (`blogSlug` in `renderBlogPost.js`). Same-day reruns remove legacy `blog-post.md`
  and recognizable generated blog drafts with obsolete slugs; other Markdown is
  preserved. The `generateLongVideo` integration test covers slug filenames,
  changed-slug and short-only reruns, and dry-run preservation.
  Same ✅/❌ claim rail as the short-form path (rule 4). `BLOG_BASE_URL`
  (`.env`, default `https://www.ridgehq.app/blog`) only feeds the blog
  post's `canonical_url`. `src/callOllama.js` shares one request/parse/
  retry helper between `callOllama` (short) and `callOllamaArticle` (long);
  with `opts.claimCheck` it also retries once, quoting phrases that break
  the claim rules (never failing the run on them).
- **`--producthunt`** (`generate` flag; `npm run generate:ph`, combinable
  with `--long-form`) writes a draft for RidgeHQ's own Product Hunt forum
  (`src/productHunt.js`'s `FORUM_URL`). This is the only draft type that can
  produce nothing: `productHuntCooldown` in `src/productHunt.js` checks the
  most recent `data/post-history.json` entry carrying a
  `producthunt_format_id` against `PRODUCTHUNT_COOLDOWN_DAYS` (`.env`,
  default `2`) before generating anything — Product Hunt's own community
  rules flag/lock accounts that post too often, drop bare links, ask for
  upvotes, or copy-paste engagement text, so this cooldown and the prompt's
  own style bans in `buildProductHuntPrompt.js` are deliberate, not
  incidental. When it does generate, the format (behind-the-scenes /
  playbook / changelog / feedback-ask) rotates least-recently-used via the
  same `pickLeastUsed` helper `seoFocus.js` uses for the website focus.
  `producthunt-post.txt` holds up to **two labeled blocks**: that
  Self-Promotion post, plus a product-free **General discussion** question
  (`buildProductHuntDiscussionPrompt`, own `producthunt_discussion` history
  flag, `PRODUCTHUNT_DISCUSSION_COOLDOWN_DAYS` default `4`). PH rejects
  promotional posts in General — a rejected "Tenant A / Tenant B" thread
  was the trigger — so the discussion block must never name the product;
  `discussionIsProductFree` drops it if the model does. Keep that
  separation when editing either prompt.

- **Video presenter** (`src/videoCharacter.js`): optional `VIDEO_CHARACTER`
  (+ `VIDEO_CHARACTER_REF`, `VIDEO_VISUAL_MODE`, `generate --video-mode`) puts
  one fixed AI human presenter in `video-script.txt`. Identity comes verbatim
  from `.env`; the model only picks a setting-appropriate `wardrobe` and the
  human `voice`, and the renderer repeats character + wardrobe + voice in every
  clip. `product` mode marks clips 3-5 as the user's real screen recording
  (the model must not invent UI — `validateVideoScriptShape` retries footage
  briefs missing the `Screen recording of the real …` prefix or containing
  quotes/digits); clip 6 resumes on the last presenter frame. Either mode
  without `VIDEO_CHARACTER` throws. `image-prompt.txt` gains a character
  keyframe. The bible also carries a fixed `cast` (presenter only unless the topic
  needs supporting participants, never speaking) and the prompt bans tablets/phones
  resting on surfaces — someone holds them. `VIDEO_LOGO_REF` (optional) makes the
  attached logo image the only branding: once, fixed size, on the presenter's left
  chest (`logoRule`), never on crew or gear. Every presenter clip states it twice
  (`Logo` near the top, `LOGO LOCK` last) — the duplication is deliberate, because
  the logo drifted between clips when the model chose its place. `logoMentions`
  asks the model once to drop its own logo wording. Unset = old no-people behaviour. `npm run cover -- --date
  YYYY-MM-DD` rebuilds `video-cover-image.txt` from that day's
  `video-script.txt` (its presenter, not today's `.env`). Not covered by a
  live Ollama run by the unit suite. Video prompts take the selected topic's approved
  detail and the vertical's physical scene, not the social image's visual metaphor.
  Waiver demo guidance is conditional on the waiver topic. Photorealism, fixed light
  and weather, simple actions and unreadable AI device screens are prompt rules;
  only real product footage may demonstrate UI. Validation retries audio above
  20 words per clip (16 for the closing CTA); measure actual speech separately.
  Add the original logo, website and email closing card in editing. Reference
  filenames are reminders, never loaded or attached by the CLI.
  `src/videoTopicDirection.js` chooses a topic-specific filming brief from the ten
  eligible facts; it grants no claim approval. Both short and long-form commands
  call this same video pipeline. `src/__tests__/generateLongVideo.test.js` exercises
  the package's `generate:long` command with stubbed Ollama responses, checking
  Brain fact/audience/scene inputs and the written video and blog outputs.

- **Special days** (`src/occasions.js`, `src/generateOccasion.js`,
  `src/buildOccasionPrompt.js`): on a listed month-day `generate` also writes a
  greeting pack to `output/occasions/<date>-<id>/`; `--occasion <id>` writes only
  the pack (nearest occurrence), `--no-occasion` skips it. It runs after the daily
  files are saved and never touches them, the history or any rotation. Greeting
  only: no product facts in the prompt, product words are flagged, no Reddit draft.
  Setting, outfit and cast are fixed per occasion, not model-written. A new
  vertical in `seoFocus.js` needs a `GREETED` entry (a test enforces it). Add only
  fixed-date occasions unless the moving date is verified. `cover` does not read
  occasion folders. Tests: `src/__tests__/occasions.test.js`.

## Rules specific to this app

1. **Never auto-publish.** This tool writes reviewable draft files only.
   Posting to any platform is a separate, human-triggered step. Do not
   add a posting integration without being asked explicitly.
2. **Secrets and machine-specific paths live in `.env` only** (gitignored).
   Never print `.env` contents to output, commits, or generated drafts.
   `BUSINESS_VAULT_PATH` is an absolute path — keep it in `.env`, not in
   source (the default in `index.js` is a documented fallback, not a
   commitment).
3. **`output/` and `data/` are gitignored and transient** — scratch, not
   source. Don't add files there to git.
4. **Fact-check generated copy against the business vault before it goes
   out.** Ollama drafts marketing claims (security architecture, feature
   availability, pricing) without access to the real product. Before
   treating a draft as ready to publish, verify any specific technical or
   commercial claim against **`wiki/business-context.md` §2** in the vault
   (`BUSINESS_VAULT_PATH`):
   - **Marketing approval is the registry, not §2.** A ✅ row is *built*;
     it is only *sellable* on social when `wiki/ai-operations/facts/registry.json`
     allows it there (DECISIONS #165(4) approved waivers; #216 added nine
     more features, social only). `src/claimRules.js` gates topics on it — don't widen
     `TOPIC_FACTS` without a registry fact.
   - `✅ Solid and verifiable — sell on this` → safe to state present-tense
     once the registry approves it.
   - `❌ Not yet sellable` → never present-tense; roadmap framing only, and
     some rows (money-moving AI undo) must not be marketed even as roadmap
     — the loader already drops those, keep it that way.
   - Cross-check `wiki/competitors.md` §5 for which differentiators are
     already claimed by competitors (don't lead with "0% commission").
   - The vault's §2 table itself can lag the codebase in **either**
     direction — re-verify `status: "planned"` drafts especially hard, per
     `business-context.md` §8's staleness warning.
5. **Respect the documented honesty limitations in `README.md`** (target
   character-count bands, hashtag counts, ad-tone detection are
   best-effort heuristics; vault extraction is scraping, not parsing;
   the long-form LinkedIn renderer does not rewrite section bodies into
   first person; long-form gives a local model more room to invent
   detail) — don't silently "fix" a draft to look more polished by
   fabricating content the renderer didn't actually produce, and don't
   paper over a loader throw by hand-feeding topics.
6. **Product name.** `PRODUCT_NAME` defaults to `RidgeHQ`, the public brand
   (RidgeHQAPP `DECISIONS.md` #165). `AquaRoster` is not a public name.
   Trademark clearance is undecided, so never claim a registered
   trademark, and never write "no competitor offers this" or call AI
   RidgeHQ's only differentiator (#166).

## Testing

`npm test` runs `node --test` over `src/**/__tests__/*.test.js`:
- `src/__tests__/loadKnowledgeBase.test.js` — vault parsing against
  `src/__tests__/fixtures/vault/` (a miniature vault mirroring the real
  §2 / §5 / §3 structure).
- `src/__tests__/buildArticlePrompt.test.js` — long-form prompt: primary
  topic centered, only `shipped` chunks as supporting material, roadmap
  framing when not shipped, JSON keys requested.
- `src/__tests__/validateArticleShape.test.js` — article-shape validation
  (exported from `callOllama.js`).
- `src/__tests__/productHunt.test.js` — format rotation and posting
  cooldown (`src/productHunt.js`).
- `src/__tests__/validateProductHuntShape.test.js` — Product Hunt post
  shape validation (exported from `callOllama.js`).
- `src/lib/__tests__/renderBlogPost.test.js`,
  `src/lib/__tests__/renderLinkedInArticle.test.js` — the two long-form
  renderers (frontmatter vs. none, section rendering, roadmap warning).
- `src/lib/__tests__/hashtags.test.js` — hashtag sanitization regression.
- `src/__tests__/claimRules.test.js` — registry validation (a mutation
  case per rule this tool checks; full-schema rules are RidgeHQAPP's
  `brain_facts.py check`), the approval gate (other channel, superseded,
  unverified feature, inclusive `review_by`, missing registry), approved
  wording, no internal `scope`, public-name check, dropped topics kept out
  of RECENTLY COVERED, and the CLAIM RULES block in all four product
  prompts; schema-complete fixture
  `fixtures/vault/wiki/ai-operations/facts/registry.json`.
- `src/__tests__/claimFlags.test.js` — post-generation claim-check
  heuristic (every model-written field) and its `social-posts.txt` header.
- `src/__tests__/coverCommand.test.js` — `cover` (`src/coverCommand.js`):
  dropped topic refused, stale stored claims flagged, wrong name refused.
- `src/__tests__/claimFeedback.test.js` — claim-feedback retry (stubbed
  fetch): retried with quoted phrases, clean not retried, drift never fails.
- `src/__tests__/validateShape.test.js` — short-form shape normalisation
  (malformed hashtag/subreddit arrays) through all four formatters.
- `src/__tests__/seoFocus.test.js` — website focus: ICP share and
  interleaving over a 100-run simulation, CTA ladder shares, prompt CTA/send
  test blocks, link/hashtag placement in every renderer.
- `src/__tests__/selectTopic.test.js` — same-day re-run replacement
  (`withoutRunsOn`).
- `src/__tests__/topicAngles.test.js` — angle rotation within one topic and
  the prompt's angle line.
- `src/platformFormatters/__tests__/reddit.test.js` — Reddit title cut at the
  hard limit; link/hashtag review flag.
- `src/lib/__tests__/composeText.test.js` — sentence splitting; X hook
  truncation fallback.
- `src/lib/__tests__/renderSocialText.test.js` — roadmap warning header.
- `src/lib/__tests__/localDate.test.js`, `envNumber.test.js` — local-day
  dating and env number parsing (cooldown `0`).

The Ollama calls and end-to-end `generate` are not unit-tested (they need
a running model). `npm run generate:dry-run` / `generate:long:dry-run` are
the manual checks.
