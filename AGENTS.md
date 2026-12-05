# Series Runtime contributor guidance

## Layout and checks

- `src/app.js` renders search, runtime totals, and the episode ratings grid.
- `src/episode-data.js` decodes the personal index and matches episode records.
- `src/catalog-demo.js` supplies fictional shows. `src/catalog-personal.js`
  loads TVmaze and the locally generated IMDb index. Keep both modes runnable
  with the shared UI.
- `scripts/build.mjs` writes separate outputs to `dist/demo` and
  `dist/personal`. The Pages workflow uploads only `dist/demo`.
- Use Node 24+ and Python 3. From the root run `npm test`, `npm run build`,
  and `npm start`. Open `http://localhost:8000/demo/` for browser checks.
- For personal index work, run `npm run build -- --personal` and
  `python scripts/build_episode_index.py data/imdb dist/personal/imdb`
  against locally downloaded official TSV files. See the README for inputs.
  Demo tests and Pages builds must run with no movie datasets or API keys.

## Accuracy and source data

- Check missing values against their source records before calling an episode
  unrated. Distinguish unmatched records, missing fields, and unavailable data.
- IMDb and TVmaze can use different names, orderings, and split or combined
  episodes. Confirm aliases against both source records and scope them to the
  provider episode ID. Avoid broadening matches by position alone.
- Keep matching conservative and one-to-one. Cover new failure modes with a
  focused offline test. Always check both rating and runtime coverage.
- Playback totals should expose missing runtimes and identify their sources.
  Keep the Python index builder and the JavaScript decoder aligned when
  changing normalization or the binary format.
- Use only fictional episode data in public fixtures, screenshots, and the
  Pages artifact. Keep IMDb TSVs and derived indexes, personal snapshots,
  private Sites deployment files, and credentials out of Git history.

## Navigation

Use targeted source and test reads for small changes. For unfamiliar impact
analysis, follow the global Dekko instructions and verify the map for this
checkout before relying on it.
