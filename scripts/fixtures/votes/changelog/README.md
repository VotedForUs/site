# Changelog test data

Sync summaries as the `Vote data` workflow saves them, written by
`@votedforus/votes` 3.0.0's own `summaryMarkdown` (the `--summary` output of
`vfu votes-sync`) from made-up run reports:

- `2026-12-12-48999325479.md` — the three sample votes plus one that is in
  no data file (`119-s-1-9999`), one correction, a checks warning.
- `2026-12-12-49000000001.md` — a second run that day, 203 votes added, so the
  summary stops its list at 200.
- `2026-12-11-48900000000.md` — legislator files only.

This file is not named `{date}-{runId}.md`, so the changelog skips it.
