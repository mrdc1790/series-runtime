import { readIMDb, seriesGraphLink } from './episode-data.js';

export const demo = false;
export const examples = [
  ['Breaking Bad', 'tt0903747'],
  ['Lost', 'tt0411008'],
  ['Stranger Things', 'tt4574334']
];
export const imdbEpisodes = (show, signal) => readIMDb(show.externals?.imdb, signal);
export { seriesGraphLink };

async function get(path, signal) {
  const response = await fetch('https://api.tvmaze.com' + path, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(12000)])
  });
  if (response.status === 404) return null;
  if (response.status === 429) throw new Error('TVmaze is receiving too many requests. Try again in a few seconds.');
  if (!response.ok) throw new Error('TVmaze is temporarily unavailable. Try again in a moment.');
  return response.json();
}

export const findById = (id, signal) => get('/lookup/shows?imdb=' + id, signal);
export const searchShows = (query, signal) => get('/search/shows?q=' + encodeURIComponent(query), signal);
export const getEpisodes = (show, signal) => get('/shows/' + show.id + '/episodes?specials=1', signal);
