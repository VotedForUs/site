# AGENT.md — `@votedforus/site`

Guidance for AI coding agents working in this repository. Prefer **source and this file** over stale README sections (especially routes and data layout).

## Purpose

Static Astro site for **[VotedFor.Us](https://votedfor.us)**: present congressional bills, recorded votes, and legislator profiles.

**Content ownership:** All vote/bill/legislator **payloads** come from `@votedforus/votes` (via `vfu` into `src/data/`). This site **presents** that data (routes, UI, editorial overlays, OG cards). It does **not** decide which bills or votes exist — do not reimplement inclusion filters here.

| Field | Value |
|-------|--------|
| Package | `@votedforus/site` |
| Stack | Astro **7** (static), TypeScript, Node **26** (`.nvmrc`) |
| Site URL | `https://votedfor.us` (`astro.config.mjs` `site`) |
| Output | `output: 'static'` → `dist/` |
| Data dependency | `@votedforus/votes` (published registry package; provides `vfu` CLI) |
| Tooling meta-package | `@scottnath/devx` 3 (Astro, Storybook 11, Chromatic, semantic-release plugins, tsx, Zod) |

## Runtime / install

- Node `>=26` (devx 3 requires it) — run `node -v`; if mismatch, `nvm use`.
- `.npmrc` must include both scopes:
  - `@votedforus:registry=https://npm.pkg.github.com`
  - `@scottnath:registry=https://npm.pkg.github.com`
- **Never** install `@votedforus/votes` via `file:` / `link:` — registry only (`npm.pkg.github.com`).
- Direct deps: `@votedforus/votes`. Dev: `@scottnath/devx`, `typescript`, `@drop-in/graffiti`, `puppeteer`, `parse5`, `@types/node`, `@types/react` (the Storybook panel).
- Astro / Storybook / Chromatic / Zod / tsx arrive **transitively** via `@scottnath/devx`. `typescript` is listed directly: devx does not pass it on.

## Domain rules (must respect)

### Owned by `@votedforus/votes` (do not re-decide in site)

Vote content selection and synthesis live in the votes package (`CongressApi`, CLI writers). See that repo’s `AGENT.md` for recorded-vote kinds, bill inclusion, UC/voice synthesis, and stable vote `id`s. Site agents should:

1. Treat `src/data/**` as the source of truth for **what** to show. Read it through `src/utils/votesData.ts` (`loadVotesData`), which validates every file against the package's Zod schemas (`src/votes.zod.ts`, a copy of the package's `dist/types.zod.ts`).
2. Use votes helpers for **how** to read the data — e.g. `RosterIndex` (who held a seat on a date), `castCategory`, `getBillState` from `@votedforus/votes`.
3. Change inclusion/synthesis rules in **votes**, then regenerate data — not by filtering inventively in Astro pages.

### Owned by site (presentation)

1. **Only identities are pages** — a bill, a vote (its roll), a member. A combination is the identity's page plus a query string, opened in place by a custom element, because static hosting serves no other deep link:
   - one member's cast on a vote → `/votes/{voteId}?member={bioguide}` (`vfu-vote-roll` opens the card)
   - one member's votes on a bill → `/members/{bioguide}?bill={billId}` (`vfu-member-record`), plus `&vote={voteId}` for the card
   Never add a prerendered route per member×vote or member×bill: that was 351,000 pages and a 67 GB build. Build every such URL with `src/utils/voteLinks.ts`.
   - **Share stubs** — `/votes/{voteId}/{bioguide}` is a ~1 KB file written by `scripts/build-share-stubs.ts` (not Astro) holding the link-preview tags and a hand-off to the `?member=` URL. Which casts get one is `src/shareConfig.ts`: every cast on `SHARE_SAMPLE_BILLS` by default, every cast there is under `SHARE_STUBS=all` (launch only). A card shares its stub where one was built and the `?member=` URL otherwise.
2. **Editorial overlays** — optional display tweaks in `src/content/editorial/` (titles, vote-action copy, acronyms); they refine presentation, they do not invent votes.
3. **UI grouping** — e.g. `BillList` groups by the bill state (`getBillState` from votes) that the finder index already carries; grouping is presentation over data already on disk.
4. **Bills only, for now** — the site shows votes on bills (and amendment and procedural votes on them). A vote on a nomination or treaty alone is in the data but has no page: `VotesData.votes` holds only votes with a bill.
5. **Consent votes** — a voice or unanimous-consent vote records no positions. The data gives every voting member seated that day `noRecordedObjection`; the site shows that as **Yea**, always with the kind named beside it (`castTag`, `displayCast`).

## Routes (`src/pages/`)

### Production

| Route | File | Role |
|-------|------|------|
| `/` | `index.astro` | Votes list: every vote newest first, seven voting days at a time; rows open in place (`vfu-votes-list`); `?vote=` opens one, `?q=` searches |
| `/about` | `about.astro` | Stub |
| `/404` | `404.astro` | Not found (`disableIndexing`) |
| `/bills` | `bills/index.astro` | Congresses with bills (the "Bills" crumb's target) |
| `/bills/[term]` | `bills/[term]/index.astro` | Term bill list, grouped by status (`/bills/119`) |
| `/bills/[term]/[billType]` | `bills/[term]/[billType].astro` | Bills of that type (`/bills/119/hr`) |
| `/bills/[billId]` | `bills/[billId].astro` | Bill detail + votes + timeline + CRS summary + sources (`/bills/119-hr-1`). A congress is a number and a bill id never is, so this and `/bills/[term]` never claim the same path |
| `/votes/[voteId]` | `votes/[voteId].astro` | One vote + `VoteRoll` (`/votes/119-s-1-3`, `/votes/119-s-20251008-s254-uc`); `?member=` opens that member's card in place |
| `/votes/[voteId]/[bioguide]` | *(no route)* — `scripts/build-share-stubs.ts` | Share stub: preview tags + hand-off to `?member=` |
| `/members` | `members.astro` | Members finder (`MembersFinder`): search every member; House / Senate chips link to the chamber pages |
| `/members/senate` | `members/senate.astro` | Members finder over senators only |
| `/members/house` | `members/house.astro` | Members finder over representatives only |
| `/members/[bioguideid]` | `members/[bioguideid].astro` | Member record; `?bill=` and `&vote=` open in place |
| `/changelog` | `changelog/index.astro` | Every vote data sync that changed the data, by month (`changelog.ts`) |
| `/changelog/[id]` | `changelog/[id].astro` | One sync (`{date}-{runId}`): the votes it added and corrected, newer/older links |

### WIP / non-product

| Route | Notes |
|-------|--------|
| `/social-card-design` | OG design playground (`noindex`). Not the Puppeteer capture URL. See `.cursor/social-cards.md`. |
| `/review/vote-panels` | The four votes-list panel treatments side by side (`noindex`). Built only for PR previews (`SITE_NOINDEX=true`) and dev — no file in production. |

**Do not expect:** `/congress/…`, root `/house`/`/senate`, `/v/…`, `/legislators/…`, `/bills/{term}/{type}/{n}/…` (the v2 URLs; there are no redirects), or any social-card route in a build (`/social-card-capture` exists under `astro dev` only).

## Data

**On-disk layout** — what `vfu votes-sync` writes (`@votedforus/votes` 3), plus the changelog:

```
src/data/
  {congress}/votes/{voteId}.json        roll calls, and voice / unanimous-consent votes
  {congress}/bills/{billId}.json        titles, CRS summaries, status, merged timeline, finalVotes, voteIds
  {congress}/amendments/{id}.json
  {congress}/nominations/  treaties/    in the data; not shown
  {congress}/rosters/{house|senate}.json   who held each seat, and when
  legislators/{BIOGUIDE}.json
  legislators/portraits/{BIOGUIDE}.jpg
  changelog/{date}-{runId}.md           one per sync: the run's --summary
```

Ids: votes `119-h-2-123` (congress, chamber, session, roll) or `119-s-20251008-s254-uc` / `…-vv` (no roll call); bills `119-hr-1`. Lowercase.

There are no content collections. `src/utils/votesData.ts` reads everything once per process (`loadVotesData`), and pages and scripts take what they need from it. `VOTES_DATA_DIR` points it elsewhere (`scripts/fixtures/votes` is a real, trimmed sample the tests and stories use).

**Generated indexes** (`npm run finder:index`, before `astro build`; not committed):

- `public/finder/` — `scripts/build-finder-index.ts`: finder rows (`members.json`, `bills.json`), the shared `votes.json` and per-member casts.
- `public/votes/` — `scripts/build-votes-index.ts`: the votes list (`index.json`, every vote newest first with tally, party split and final-chamber flag) and `weeks/{n}.json` (member positions per seven voting days). Shapes and readers in `src/utils/votesList.ts`; plan in `VOTES-SPEC.md`.

**Editorial overlays** (`src/content/editorial/`): `bill-titles/`, `vote-actions/`, `acronyms.json` — preferred titles/actions for display.

**Images:** headshots are served from `public/images/legislators/{BIOGUIDE}.jpg`, copied there from `src/data/legislators/portraits/` by `npm run portraits` (the first step of `finder:index`). The copy is git-ignored.

**Refreshing the data** is `.github/workflows/votes-data.yml`: it runs `vfu votes-sync --output src/data`, writes the run's summary to `src/data/changelog/{date}-{runId}.md`, and commits both to `redesign`. Start a run by editing `.github/votes-data-run` (its `limit=` and `legislators=` lines set the options) or by dispatching the workflow. Locally: `CONGRESS_API_KEY=… npm run votes:sync`.

## Key modules

### Layouts / global

- `src/layouts/Layout.astro` — SEO (`astro-seo`), breadcrumbs util, `socialCardPath` → `og:image`
- `src/layouts/global.css` — imports `@drop-in/graffiti`

### Components (high traffic)

| Component | Role |
|-----------|------|
| `BillList.astro` / `BillResultRow.astro` | A congress's bills (all or one type), grouped by bill state, from the finder index |
| `VoteTable.astro` / `BillTimeline.astro` | Votes list / actions timeline (the votes package merges the timeline; `billTimeline.ts` groups it by day) |
| `Sources.astro` | Where a vote or bill file came from: host, retrieved date, checksum |
| `VoteRoll.astro` / `VoteRollRow.astro` | Sortable roll-call UI |
| `Voted.astro` | Page one-liner (not the OG card) |
| `MemberRecord.astro` / `MemberResultRow.astro` | Member page / one member row (finder and rosters), with the Current/Former tag |
| `SiteName.astro` | Brand wordmark |
| `social-cards/VotedCard.astro` | 1200×630 OG card UI |
| `social-cards/VotedFromResolver.astro` | Disk resolve → card props |

Note: `Breadcrumbs.astro` is **misnamed** (renders vote UI). Layout nav crumbs come from `src/utils/breadcrumbs.ts`.

### Utils (agents touch these often)

| Area | Paths |
|------|--------|
| Shared vote view (page + card) | `legislatorVoteView.ts`, `legislatorVoteDisplay.ts`, `voteCastKind.ts` |
| Vote data | `votesData.ts` (load, casts, rosters, final votes), `voteLine.ts` (a vote's title and one-line summary), `voteRollRows.ts`, `memberRecord.ts`, `partyName.ts` (the data stores party letters) |
| Resolver | `resolveLegislatorVoteViewFromFiles.ts` — a member's card for a vote, from the vote data (capture page, resolver story, fixture generator) |
| Bill titles | `billTitle.ts`, `cleanDisapprovalTitle.ts`, `applyAcronyms.ts`, `shortenBillTitleBoilerplate.ts` |
| Legislation labels | `billLegislationFormat.ts` |
| Vote roll UI | `voteRollDisplay.ts`, `voteRollLanes.ts`, `voteRollSortOrders.ts` |
| Changelog | `changelog.ts` — reads the sync summaries |
| Card types | `src/types/votedCard.ts` (`VotedCardProps`) |

**Invariant:** page copy and OG card props must share `legislatorVoteView` / `toVotedCardProps` — do not invent a second string builder for the generator.

## Social cards

A share card is a 1200×630 PNG of one member's cast on one vote, drawn from the
same `VotedCard` the dialog shows.

| Piece | Where |
|-------|-------|
| Which casts | `SHARE_SAMPLE_BILLS` in `src/shareConfig.ts` — a list of bill ids. Every member's cast on every recorded vote on those bills gets a share stub **and** a card image (about 2,000 today). Add a bill id to widen the sample. |
| Capture route | `src/dev/social-card-capture.astro` — `/social-card-capture?voteId=…` (a whole vote), `&bioguideId=…` (one cast, to look at) or `?default`. Injected by `astro.config.mjs` under `astro dev` only; no build emits it. The server resolves every card through `legislatorVoteView`; `window.vfuShowCast(id)` swaps one in. A vote that does not resolve is a 404, never a sample. |
| Generator | `scripts/generate-social-cards.ts` (`npm run social-cards`) — starts Astro's dev server in-process, loads each vote once, and screenshots each member. Prints the rate and what it means for all ~360,000 casts. About 10 a second on 2 CPUs. |
| Output | `public/social-cards/{voteId}/{bioguideId}.png` — **git-ignored**, drawn by the PR preview workflow on every run. `public/social-card-default.png` (the site-wide `og:image`) is committed. |
| Launch | `SOCIAL_CARDS_BASE=https://…` points every stub's `og:image` at an image host, and `SHARE_STUBS=all` writes a stub per cast. Drawing all the images and standing up that host are not done. |

```bash
npm run social-cards                          # every cast on the sample bills + the default
npm run social-cards -- 119-hr-4405           # one bill
npm run social-cards -- 119-s-1-3/A000382     # one cast
npm run social-cards -- --default             # only the default image
npm run storybook                             # card stories
```

Puppeteer needs a Chrome: its own download, or `PUPPETEER_EXECUTABLE_PATH`.
Do not edit files under `src/` while the generator runs.

## PR previews

`.github/workflows/pr-preview.yml` publishes every pull request as a
Cloudflare **Worker Preview** at
`https://pr-<number>-votedforus-site.<account>.workers.dev`, rebuilds it on
every push, and deletes it when the pull request closes. `wrangler.jsonc`
describes the Worker: no code, just the files in `dist/`. GitHub Pages serves
one site per repository and has no per-branch environments, so production
stays on Pages (`deploy-site.yml`) and only previews are on Cloudflare.

- Secrets: `CLOUDFLARE_API_TOKEN` (edit Workers Scripts) and `CLOUDFLARE_ACCOUNT_ID`.
- A preview builds the pull request's own code and `src/data`, draws the
  sample share cards, and sets `SITE_URL` to its own address and
  `SITE_NOINDEX=true`.
- Cloudflare's free plan allows 20,000 files per preview and 100 previews; a
  preview is about 8,000 files. `SHARE_STUBS=all` (360,000 stubs) will not fit.
- Worker Previews are in open beta.

The site also builds under a sub-path (`BASE_URL`), and that is tested: keep
**every internal link going through `withBaseUrl` / `voteLinks.ts`**.

## Scripts

| Script | Purpose |
|--------|---------|
| `npm run dev` | Astro dev server |
| `npm run build` | Portraits → finder and votes indexes → Astro build → share stubs. Every page, every time |
| `npm run share:stubs` | Write share stubs into an existing `dist/` |
| `npm run build:test` | Limited bills (`BILLS_PER_TYPE_LIMIT=40`) |
| `npm run build:smoke` | Limited build (`BILLS_PER_TYPE_LIMIT=2 LEGISLATORS_LIMIT=20`) with the finder index and share stubs — about 320 pages in half a minute |
| `npm test` | devx's Node test runner (`test.config.js`) + coverage over every `*.test.ts` in `src/` and `scripts/` |
| `npm run test:types` | `astro check` |
| `npm run test:microdata` | Checks the microdata on one built vote, bill and member page, or on the files or URLs given after `--`. See [Microdata](#microdata) |
| `npm run microdata:remote` | The same pages, checked by validator.schema.org |
| `npm run storybook` | Storybook on `:6006` |
| `npm run build-storybook` | Static Storybook in `storybook-static/` (pre-renders every story) |
| `npm run check:storybook` | Fails unless every story in `storybook-static/` pre-rendered |
| `npm run verify` | `test:types` → `test` → `build:smoke` → `build-storybook` → `check:storybook`; what CI and release run. Run it before every push |
| `npm run votes:sync` | `vfu votes-sync --output src/data` (needs `CONGRESS_API_KEY`) |
| `npm run deps:check` | `npm outdated` |

Env knobs: `VOTES_DATA_DIR` (default `src/data`), `BILLS_PER_TYPE_LIMIT`, `LEGISLATORS_LIMIT`, `BASE_URL`, `SITE_URL` (origin for absolute URLs; default `https://votedfor.us`), `SITE_NOINDEX` (`true` = every page noindex), `SHARE_STUBS` (`all` = a stub for every cast), `SOCIAL_CARDS_BASE` (where card images are served from, when not this site).

## Build / deploy

- Every build is a full build: pages are built from the vote data alone, so there is nothing to carry over between builds.
- CI: `.github/workflows/ci.yml` (`npm run verify` + actionlint, on pull requests into `main` and `redesign`), `chromatic.yml` (every push), `pr-preview.yml`, `deploy-site.yml` (Pages), `release.yml`, `votes-data.yml`. `deploy-site.yml` is disabled while the live site is frozen; leave it disabled and unedited. It still runs the v2 incremental build (`scripts/incremental-check.ts`, `dist-cache/`), which is gone: it needs `npm run build` before it is turned back on.
- Release: `release.config.mjs` extends devx's preset (`@scottnath/devx`) and appends ☑️ to its patch rules as both `:ballot_box_with_check:` (the shortcode gitmoji uses for ☑️) and `:ballot_box:`. Without the first, ☑️ data commits never release.
- **Merge without squashing.** semantic-release reads each gitmoji commit on `main`; a squash replaces them with the PR title and drops the dependency lines from the release notes.

## Dependency updates

Made by hand, in a pull request, following devx's [docs/dependency-updates.md](https://github.com/scottnath/devx/blob/main/docs/dependency-updates.md). devx 3 removed the reusable daily update workflow, so there is none here.

1. `npm run deps:check`, then read the release notes of each direct dependency that moved.
2. Update, then `npm run verify`. Fix what breaks in the same PR, as separate commits.
3. Commit with ⬆️ and one `- name: old → new` line per changed dependency in the body; the release notes are built from those lines.
4. Push and review Chromatic: accept intended visual changes; a play-function failure is always a regression.

Astro, Storybook and their kin move when `@scottnath/devx` moves; bump devx rather than adding them directly.

## Storybook

- Stories use `preview.meta({...})` / `meta.story({...})` from `.storybook/preview.ts` (devx's `defineAstroPreview`).
- Write `component: X` with **no cast**. `X as unknown as AstroComponentFactory` hides the component from Storybook's indexer, and the static build then shows "No prerendered HTML was found" for every story. Types come from `@storybook-astro/framework`, not `@storybook-astro/renderer/types`.
- **Every story has a `play` function** asserting what it renders from its args (`expect`, `userEvent`, `waitFor` from `storybook/test`). No fetching in plays. Plays that touch a custom element first `await customElements.whenDefined(…)`. Where parties are shown, assert D, R, I order; never add analysis labels.
- `npm run check:storybook` (part of `verify`) fails when a story did not pre-render; `storybook build` itself still succeeds in that case.
- `astro.config.mjs` bundles `@storybook-astro/framework` into the `prerender` Vite environment. `storybook build` needs it; remove it once the framework sets it itself.
- **Chromatic** (`chromatic.yml`, `CHROMATIC_PROJECT_TOKEN`) builds the static Storybook on every push, snapshots each story and runs its play function. It is the only place the static Storybook is published; PR previews carry the site alone.

### Microdata panel

`.storybook/addons/microdata/` is a local addon: a **Microdata** panel showing the items in a story's HTML, redrawn as the story changes, with problems beside the property they are on.

- It is for writing microdata, not testing it. Its problems must never fail a story: do not report them to Storybook's test results or assert on them in a play function.
- `preview.ts` runs in every story's page, so it does nothing until the panel asks. Keep it that way; Chromatic and the static build load it too.
- Keep it general: rules about votes go in `scripts/microdata/check.ts`.

## Testing conventions

- Native **Node.js test runner** (devx's `runNodeTests`, configured in `test.config.js`) + `node:assert` + `tsx` — not Jest/Mocha.
- Typecheck via **`astro check`**.
- Colocate `*.test.ts` with source or under `scripts/`.
- Prefer mock utility classes when mocking fetch/fs (project rules).

## Microdata

`npm run test:microdata` needs built pages (`npm run build:smoke`) or a running server (`-- http://localhost:4321/votes/119-s-1-3`). It exits 1 on errors, 2 if it could not run.

- `scripts/microdata/read.ts` reads microdata by the HTML standard's rules. `validate.ts` checks it against schema.org's vocabulary and knows nothing about votes. Both run in Node and in the browser, and the Storybook panel uses them too.
- `scripts/microdata/check.ts` adds the site's own rules, for pages only: a `VoteAction` names its member, their position and what it was on, once per member.
- `scripts/microdata/vocabulary.json` is generated from schema.org's published release and committed. Do not edit it: `npm run microdata:vocabulary -- 30.0`.
- `npm run microdata:remote` posts the pages to an endpoint validator.schema.org does not document. Run it by hand; nothing automatic may depend on it.
- Neither is part of `verify`: vote and member pages do not pass yet.
- Google's Rich Results Test has no API and no rich result for votes. Use it on a PR preview when adding a type it supports, such as breadcrumbs.

## Agent pitfalls

1. Trust **this file + source** over README for routes and `src/data/` layout.
2. Do not `file:`-link votes; use GitHub Packages.
3. Image root is `/images/legislators/{BIOGUIDE}.jpg`, not `/img/member/`.
4. Card images are not committed. After changing `VotedCard`, look at the PR preview, or run `npm run social-cards -- <voteId>/<bioguide>` locally.
5. `.cursor/vote-roll-handoff.md` is **obsolete** (references deleted pages/assets).
6. Commits: Gitmoji format (see `.cursor/rules/gitmoji-commits.mdc` and devx's [how-to-write-a-commit.md](https://github.com/scottnath/devx/blob/main/docs/how-to-write-a-commit.md)).
7. Confirm before large refactors; prefer multiple-choice questions when asking the human.
8. Never cast `component` in a story; see [Storybook](#storybook).

## Related packages

| Package | Role |
|---------|------|
| `@votedforus/votes` | Library + `vfu` CLI; Congress.gov fetch, recorded-vote synthesis, types |
| `@scottnath/devx` | Release preset, test runner, Astro/Storybook/Chromatic tooling (import Storybook helpers from here). Its AT Protocol features are not used yet |
