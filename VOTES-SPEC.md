# Votes list and `/members` — spec

**Status:** agreed 2026-12-05, new scope on the redesign (PR 196). No design handoff exists
for the votes list; where this file is silent, take the closest decision in
`design_handoff_finder/` and flag it.

## Votes list — the home page, `/`

**Menu:** Votes · Bills · Members · About. "Home" goes; the wordmark links to `/`. There is
no separate `/votes` route.

**What's listed:** every recorded vote, newest first — voice votes and unanimous consent
included. Those show their result and no tally.

**Layout:** grouped under date headings. The page opens on 7 *voting* days (days with at
least one vote, so a recess never gives an empty chunk); a button adds the next 7.

**Each row shows:**

- Chamber, date and time
- The vote question and result
- The tally with a party split — `218–212 · R 216–2 · D 2–210`
- Bill title and ID
- Final chamber votes are visually emphasized

**Search and filters:**

- The search box searches every vote, not only the days on screen.
- It matches bill title, bill ID, nickname, roll call number and date.
- Toggles: chamber, result, final chamber votes only.

**Opening a row:**

- It expands in place and pushes the rows below it down — much more compact than the
  bill's vote page.
- One row open at a time.
- The URL updates (`/?vote=<vote id>`) so an open vote can be shared.
- The panel links to the full vote page.

**Inside the panel:**

- Members as name plus party and state (`Ocasio-Cortez D-NY`), no photos.
- State chips narrow it to one delegation.
- "My members": a reader picks their state or members once; it is kept in the browser,
  and those members show first in every vote they open.
- Voice and UC votes show the result only.
- **The panel's organization is open.** Four treatments are built, each an Astro component
  with its own stories under `Votes/Panel` (`src/components/votes/panels/`): **By vote**
  (Yea · Nay · Not voting columns), **By party** (who broke with their party first),
  **By state** (a line per delegation) and **Seats** (a square per member; tap to name).
  Until one is chosen, every panel carries a switcher between them (remembered per browser;
  `?panel=cast|party|state|seats` picks one in a link). Choosing one means deleting the
  other three and the switcher. On a PR preview, `/review/vote-panels` shows all four side
  by side (a static Storybook build does not render Astro stories).

## Data

Written by `scripts/build-votes-index.ts` (run by `npm run finder:index`, before
`astro build`) into `public/votes/`:

| File | Holds | Loaded |
|---|---|---|
| `index.json` | One row per vote, newest first: chamber, question, result, time, roll, kind, final flag, tally, party split, and which week file holds its positions | With the page — search covers every vote |
| `weeks/{n}.json` | Member positions for the votes in week `n` (week 0 = the newest 7 voting days): a roster per chamber, and one cast string per roll call aligned to it | Up front with each week the page shows — opening a row is instant. A search hit in an unloaded week fetches that week |

Bill titles, IDs and nicknames come from the finder's `bills.json`; member names, party and
state from `members.json`. The votes index does not repeat them.

## `/members`

- The finder replaces the current hub page; its search box stays.
- House and Senate chips show each chamber's members only. `/members/house` and
  `/members/senate` stay.
- Swiping or arrowing to a member's next or previous vote belongs on the member page
  (`/members/[id]`), not in the votes panel.
