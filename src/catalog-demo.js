import { titleKey } from './episode-data.js';

export const demo = true;
const catalog = [
  {
    name: 'Signal Harbor',
    seasons: [
      [['The Relay', 51, 8.5], ['Coeur of the Signal', 47, 8.2, 'Cœur of the Signal'], ['Dead Air', 43, 7.6], ['The Breakwater', 48, 8.8], ['The Last Lighthouse', 58, 9.3], ['Night Watch', 45, 8.4]],
      [['Cold Start', 44, 8.1], ['Bearing North', 46, 8.7], ['The Second Voice', 43, 8.4], ['Static at Dawn', 49, 9.1], ['Beyond the Buoys', 52, 8.9], ['The Open Water', 61, 9.6]],
      [['Low Tide', 48, 8.1], ['False Echo', 45, 6.8], ['Harbor Lights', 50, 8.7], ['No Signal', 48, 8.8], ['Back to Shore', 55, 9.4], ['Beacon', 62, 9.7]]
    ],
    special: ['Inside the Lighthouse', 27, 7.8]
  },
  {
    name: 'After the Last Train',
    seasons: [
      [['Platform Eight', 26, 8.1], ['Lost Property', 28, 7.4], ['The Empty Seat', 31, 8.3], ['The Night Shift', 29, 8.6], ['Passing Through', 30, 8.2], ['End of the Line', 34, 9.2]],
      [['First Light', 30, 8.3], ['Window Seat', 29, 7.9], ['No Ticket', 31, 0], ['Another Route', 30, 8.2], ['Return Journey', 33, 8.8], ['Homebound', 36, 9.1]]
    ]
  },
  {
    name: 'Orchard Road',
    seasons: [[['Spring Frost', 45, 8.0], ['Pruning Season', 46, 7.4], ['A Late Harvest', 60, 8.4, null, 0], ['The Orchard at Night', 50, 9.0]]]
  }
].map((show, id) => ({ ...show, id, status: 'Ended', premiered: '2022-01-02' }));

export const examples = catalog.map(({ name }) => [name, name]);
export async function findById() { return null; }
export async function searchShows(query) {
  const normalized = query.toLowerCase();
  return catalog.filter(show => show.name.toLowerCase().includes(normalized)).map(show => ({ show }));
}

function fixtures(show) {
  const rows = show.seasons.flatMap((season, seasonIndex) =>
    season.map((values, index) => ({ values, season: seasonIndex + 1, number: index + 1 })));
  if (show.special) rows.push({ values: show.special, season: 0, number: null });
  return rows;
}

export async function getEpisodes(show) {
  return fixtures(show).map(({ values, season, number }, index) => ({
    id: 1 + index,
    name: values[3] ?? values[0],
    runtime: values[1],
    season,
    number,
    type: number === null ? 'special' : 'regular',
    airdate: '2022-01-02'
  }));
}

export async function imdbEpisodes(show) {
  return fixtures(show).map(({ values, season, number }) => ({
    key: titleKey(values[0]),
    season,
    number: number ?? 1,
    runtime: values[4] ?? values[1],
    rating: values[2]
  }));
}
