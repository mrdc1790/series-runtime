# Series Runtime

[Open the interactive demo](https://adampollack.net/series-runtime/)

Series Runtime adds up a TV show's episode lengths, breaks the commitment down
by season, and puts its ratings in a clickable episode grid. The public demo
uses fictional series, so you can try search, season breakdowns, specials, and
incomplete coverage without an account or external data.

## Run locally

Use Node.js 24+ and Python 3. There are no package dependencies.

```
npm test
npm run build
npm start
```

Open [the demo](http://localhost:8000/demo/). Try **Signal Harbor** for a
complete series with a special, or **Orchard Road** for a partial runtime.

## Personal data mode

The personal build uses [TVmaze](https://www.tvmaze.com/api) for show lookup
and aired episodes. It uses a local index of the
[IMDb non-commercial datasets](https://data.imdb.com/non-commercial-datasets/)
for episode runtimes and ratings. Download `title.basics.tsv.gz`,
`title.episode.tsv.gz`, and `title.ratings.tsv.gz` from IMDb into
`data/imdb/`, then run:

```
npm run build -- --personal
python scripts/build_episode_index.py data/imdb dist/personal/imdb
npm start
```

Open [the personal build](http://localhost:8000/personal/). IMDb's datasets
and the generated index are for personal use. Keep both local. A SeriesGraph
button opens the matching chart for known IDs and falls back to a title search.

The matcher checks title and episode identifiers, with explicit handling for
some spelling variants and multipart names. The UI shows coverage when a
provider uses a different episode cut, a rating is missing, or a likely
broadcast slot leaves the runtime unknown. Ratings reflect the data snapshot
used to build the index.

GitHub Pages deploys only the synthetic demo.

## License

The original Series Runtime source code, documentation, and fictional demo
data are licensed under the [MIT License](LICENSE).

[TVmaze API data](https://www.tvmaze.com/api#licensing) is subject to CC BY-SA
4.0. [IMDb datasets](https://data.imdb.com/non-commercial-datasets/) and indexes
derived from them are subject to IMDb's personal, non-commercial use terms.
The externally loaded [DM Sans](https://fonts.google.com/specimen/DM+Sans) and
[Instrument Serif](https://fonts.google.com/specimen/Instrument+Serif) fonts
are licensed under the SIL Open Font License 1.1.
