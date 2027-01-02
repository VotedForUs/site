# Votes test data

Real `vfu votes-sync` output for a small slice of the 119th Congress, used by
tests through `VOTES_DATA_DIR`:

- `119-h-2-123` (House roll call on H.Amdt. 175 to H.Res. 1175) and
  `119-s-2-251` (Senate roll call on S.J.Res. 197), with their bills, the
  amendment and both rosters: written by `@votedforus/votes` 3.0.0's offline
  `votes-sync` test from its recorded Congress.gov and senate.gov responses.
- `119-s-20251008-s254-uc` (Senate unanimous consent on S. 254) and the
  S. 254 bill file: built from the same recorded responses with the package's
  `detectUnrecordedVotes` and `buildTimeline`. The bill's House roll call
  `119-h-2-193` has no recorded response, so its id is left out of
  `voteIds` and the timeline.
- `legislators/`: every member on those three votes. Their `ids` are dropped
  and `sources` emptied to keep the files small; nothing in the site reads them.
- `changelog/`: sync summaries for the changelog; see its README.
