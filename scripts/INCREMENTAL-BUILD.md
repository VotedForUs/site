# Incremental Build System

The site can generate hundreds of thousands of static pages. Rebuilding all of
them on every data update is slow and unnecessary — most pages don't change
between runs. This document explains how the incremental build system works,
when each scenario occurs, and what files are involved.

---

## The Problem

Astro's static output mode (`output: 'static'`) runs every `getStaticPaths()`
call and renders every page on every build. There is no built-in incremental
generation for static sites in Astro 6.

The daily data update workflow may change only a handful of bills or legislators
out of hundreds. Without an incremental system, the site would spend minutes
rendering pages that are byte-for-byte identical to the previous build.

---

## Two-Tier Architecture

### Tier 1 — Data Store Caching (Astro loader digests)

Each content loader (`bills-loader`, `legislators-loader`, etc.) uses Astro's
full Loader API with per-entry `generateDigest`. On a warm build, the loader
compares each entry's new digest against what is stored in `.astro/`. Unchanged
entries are skipped — they are not re-parsed or re-validated. The `.astro/`
directory is persisted between CI runs.

This tier reduces the **loader phase** cost on warm builds.

### Tier 2 — Incremental Page Generation (`incremental-check.ts`)

This tier reduces the **page rendering phase** cost. It runs before `astro build`
and tells `getStaticPaths` which pages need to be rebuilt. Unchanged pages are
served from `dist-cache/` via `rsync`.

This tier is implemented by `scripts/incremental-check.ts`.

---

## Files Involved

| File | Role |
|------|------|
| `scripts/incremental-check.ts` | Pre-build script — hashes source files, diffs, writes manifests |
| `.current-digests.json` | Current run's source-file hashes (gitignored) |
| `dist-cache/.astro-manifest.json` | Previous build's source-file hashes (from last post-build save) |
| `src/data/.build-manifest.json` | Instructions for `getStaticPaths` — which IDs changed/deleted (gitignored) |
| `src/utils/buildManifest.ts` | Runtime utility — reads `.build-manifest.json` and exposes `shouldBuildPage()` |
| `dist-cache/` | Cached built pages from the previous build (gitignored) |

---

## Why File Hashes, Not Loader Digests

Astro's content loaders write their own digest file (`.loader-digests.json`)
**during** `astro build`. This creates a chicken-and-egg problem: a pre-build
script reading `.loader-digests.json` would always see the digests from the
**previous** build, making it identical to `dist-cache/.astro-manifest.json`
and detecting zero changes on every run.

The solution is for `incremental-check.ts` to hash the source data files
**itself** before the build starts. These hashes reflect the *current* state of
`src/data/` and can be accurately diffed against the previous build's hashes.

---

## Cascade Dependency Graph

`recordedVotes` and `legislatorVotes` are derived from bill data — they have no
independent source files. If a bill file changes, all downstream collection
entries for that bill must also be rebuilt.

```
changed bill file (src/data/bills/{congress}/{type}/{number}.json)
  │
  ├─► recorded vote IDs       (from actions.actions[].recordedVotes[].id)
  │     e.g. 119-HR-1-1, 119-HR-1-2
  │
  └─► legislator vote IDs     ({bioguideId}-{voteId})
        e.g. A000001-119-HR-1-1, A000002-119-HR-1-1
          │
          └─► legislator IDs  (bioguideId, de-duplicated)
                e.g. A000001, A000002
```

Legislator pages are also rebuilt if their own `.json` file changed (party
switch, name update, new depiction URL, etc.), independent of bill cascades.

---

## Build Scenarios

### Scenario 1 — First build (no `dist-cache/`)

```mermaid
flowchart TD
    A[incremental-check starts] --> B[Hash src/data/ files]
    B --> C[Write .current-digests.json]
    C --> D{dist-cache/.astro-manifest.json exists?}
    D -- No --> E[Log: full build will run\nDo NOT write .build-manifest.json]
    E --> F[astro build — full build\ngetStaticPaths returns all paths]
    F --> G[Post-build: rsync skipped\ndist-cache/ empty]
    G --> H[cp .current-digests.json → dist-cache/.astro-manifest.json]
    H --> I[cp dist/ → dist-cache/]
```

**Result:** All pages built. `dist-cache/` populated for next run.

---

### Scenario 2 — Second build, no data changes

```mermaid
flowchart TD
    A[incremental-check starts] --> B[Hash src/data/ files]
    B --> C[Write .current-digests.json]
    C --> D{dist-cache/.astro-manifest.json exists?}
    D -- Yes --> E[Diff current vs previous hashes]
    E --> F{Any changes?}
    F -- No → all changedIds empty --> G[Write .build-manifest.json\nall collections: empty arrays]
    G --> H[astro build\ngetStaticPaths returns 0 dynamic paths]
    H --> I[Only static pages built\n404, about, index, etc.]
    I --> J[rsync: restore all dynamic pages\nfrom dist-cache/]
    J --> K[Update dist-cache/ + manifest]
```

**Result:** Only the handful of static pages are re-rendered (~7 pages). All
~14,000+ dynamic pages served from cache. Build time drops from ~2 min to ~40s
(dominated by Vite bundling, which always runs).

---

### Scenario 3 — Incremental build after data update

```mermaid
flowchart TD
    A[Data update scripts run\nsrc/data/bills/ and/or src/data/legislators/ updated] --> B[incremental-check starts]
    B --> C[Hash src/data/ files]
    C --> D[Write .current-digests.json]
    D --> E[Diff current vs previous hashes]
    E --> F[Changed bills detected]
    F --> G[Parse changed bill files\nextract recordedVote + legislatorVote IDs]
    G --> H[Merge cascaded legislator IDs\nwith directly-changed legislator files]
    H --> I[Write .build-manifest.json\nwith changedIds per collection]
    I --> J[astro build\ngetStaticPaths filters to changed IDs only]
    J --> K[Only changed pages rendered\ne.g. 1 bill = ~800 pages]
    K --> L[rsync: merge unchanged pages\nfrom dist-cache/]
    L --> M[Update dist-cache/ + manifest]
```

**Result:** Only pages affected by the data change are rebuilt. Pages for
unchanged bills/legislators are served from cache.

---

### Scenario 4 — Force full rebuild

Triggered by `FORCE_FULL_REBUILD=true` (workflow dispatch input or env var).
Use this when **layout or component files change** — the cached HTML is stale
for those files but the data hasn't changed, so the diff would detect zero
changes and skip all pages.

```mermaid
flowchart TD
    A[FORCE_FULL_REBUILD=true] --> B[incremental-check starts]
    B --> C{.build-manifest.json exists?}
    C -- Yes --> D[Delete .build-manifest.json]
    C -- No --> E
    D --> E[Return early — no hashing, no diffing]
    E --> F[astro build\ngetStaticPaths: no manifest → returns all paths]
    F --> G[All pages rebuilt]
    G --> H[rsync skipped\nnew dist/ is the complete output]
    H --> I[Replace dist-cache/ with new dist/\nUpdate manifest]
```

**Result:** Complete rebuild from scratch. `dist-cache/` is replaced entirely,
providing a fresh baseline for subsequent incremental runs.

---

## `getStaticPaths` Integration

Every dynamic route reads the manifest via `shouldBuildPage()` from
`src/utils/buildManifest.ts`:

```typescript
import { shouldBuildPage } from '../utils/buildManifest.js';

export async function getStaticPaths() {
  const legislators = await getCollection('legislators');
  return legislators
    .filter(l => shouldBuildPage('legislators-loader', l.id))
    .map(l => ({ params: { bioguideid: l.id }, props: { legislator: l } }));
}
```

`shouldBuildPage` behaviour:

| Condition | Returns |
|-----------|---------|
| No `.build-manifest.json` (first build, force rebuild) | `true` — build the page |
| Collection key absent from manifest (new collection) | `true` — build the page |
| ID in `changedIds[collection]` | `true` — build the page |
| ID **not** in `changedIds[collection]` | `false` — skip, use cached page |

> **Note:** `changedIds` arrays are converted to `Set<string>` on load for O(1)
> lookups. With 100k+ entries, `Array.includes()` per call would be O(n²).

---

## Post-Build Steps

After `astro build` completes, the build pipeline runs two more steps:

**1. Merge cached pages (`_cache:merge`):**
```bash
rsync -a --ignore-existing dist-cache/ dist/
```
`--ignore-existing` means freshly-built pages in `dist/` are never overwritten
by older cached versions. Only pages absent from the new build are restored.

The step needs `rsync` and fails the build when it is missing. It used to end
in `|| true`, which also swallowed "rsync: not found": the merge was skipped,
`dist/` held only the changed pages, and `_cache:save` then replaced the cache
with that partial output — so every later build was missing pages too.

**2. Save cache and manifest (`_cache:save`):**
```bash
rm -rf dist-cache
mkdir -p dist-cache
cp -r dist/. dist-cache/
cp .current-digests.json dist-cache/.astro-manifest.json
```
`dist-cache/` is **replaced** by the complete new site output. A merge-copy
left deleted families (the old `/v/` pages) in the cache, and the next
incremental `_cache:merge` would put them back. The manifest is promoted so
the next run can diff against it.

`_cache:merge` is a no-op when `FORCE_FULL_REBUILD=true`, so a full rebuild
cannot copy leftover `/v/` pages back in. For the same flag, `getBuildManifest()`
ignores any `src/data/.build-manifest.json` an earlier incremental build left:
`build:full` does not run `incremental-check.ts`, which is what deletes it, and
with the merge skipped a stale manifest would ship only the changed pages. `_cache:save` hard-links on Linux
(`cp -al`) so the replace does not need a second copy of the site on disk.

`build:full` also runs `_check:no-legacy-v` so a leftover `dist/v` or
`dist-cache/v` fails the build.

GitHub Actions skips restoring `dist-cache/` on a dispatched full rebuild.
The hosted runner has ~14 GB of disk; the previous cache plus a new 200k-page
`dist/` will not both fit. That is what killed run 35426241038.

---

## Deleted Entries

When a source file is removed (e.g. a bill is retracted):

- `getChangedAndDeleted` puts its ID in `deletedIds[collection]`.
- `getStaticPaths` does not return a path for it (the entry is gone from the
  collection), so it is not rebuilt.
- Without intervention, `rsync --ignore-existing` would copy the stale cached
  page back into `dist/`.
- The `deletedIds` in the manifest signals the post-build merge to exclude
  those paths from the `rsync` and prune them from `dist-cache/`.

For deleted bills, the exact child IDs (recordedVotes, legislatorVotes) cannot
be determined because the file is gone. A wildcard `{billId}-*` is recorded in
`deletedRecordedVotes`. The post-build step uses this to glob-delete matching
paths from `dist-cache/`.

---

## npm Scripts

| Script | Description |
|--------|-------------|
| `npm run build` | Full incremental build pipeline (check → build → merge → save) |
| `npm run build:test` | Same pipeline with `BILLS_PER_TYPE_LIMIT=2 LEGISLATORS_LIMIT=20` |
| `npm run build:full` | Force full rebuild (`FORCE_FULL_REBUILD=true`), skip merge, replace cache |
| `FORCE_FULL_REBUILD=true npm run build` | Same emit as `build:full`; still runs incremental-check first |

---

## Page families as of 2026-11-09

Only identities are prerendered. One member's cast on one vote is **not** a
page: the roll page opens the card in place from `?member={bioguide}`, and a
member's votes on a bill open on the member page from `?bill=`. The
`/bills/…/[voteId]/[bioguideId]` route is deleted — it rendered the whole roll
into every one of ~351,000 pages (217 KB each, 67 GB, a two-hour build that
filled the Actions runner's disk).

Measured `build:full`, 2026-11-09, 757 bills / 1,246 votes:

| Family | Count |
|--------|------:|
| Finder (`/`) | 1 |
| `/members/[bioguideid]` | ~610 |
| `/bills/…/[billNumber]` | 757 |
| `/bills/…/[voteId]` | 1,246 |
| Hubs, about, changelog | ~245 |
| **Total** | **2,857 pages · 439 MB · 3 min 41 s** |

### Share stubs are not Astro pages

`scripts/build-share-stubs.ts` runs after `astro build` (and after the cache
merge) and writes `dist/bills/…/[voteId]/[bioguideId]/index.html`: ~1.3 KB of
link-preview tags plus a hand-off to the `?member=` URL. `src/shareConfig.ts`
decides which casts get one:

| `SHARE_STUBS` | Stubs | Cost |
|---|---|---|
| unset (default) | every cast on `SHARE_SAMPLE_BILLS`, 1,999 today | under a second |
| `all` (launch) | every cast, 360,393 | 16 s to write, +472 MB of content — but 360k files occupy ~3 GB of 4 KB disk blocks and a 1.4 GB tar, so upload and deploy are what slow down, not the write |

A stub replaces an earlier stub but refuses to overwrite any other file, so a
stale `dist-cache/` holding the old 217 KB pages fails loudly: run
`npm run build:full` once.

The `legislator-votes-loader` digests in the manifest no longer gate any page
family; the collection is still read by the member pages.
