import { matchEpisodeData } from './episode-data.js';
import * as catalog from './catalog.js';

const $ = id => document.getElementById(id);
let current;
let request;
const count = (n, word) => `${n.toLocaleString()} ${word}${n === 1 ? '' : 's'}`;
function duration(minutes) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return hours ? `${hours.toLocaleString()}h ${String(rest).padStart(2, '0')}m` : `${rest}m`;
}
function element(tag, content, className) {
  const node = document.createElement(tag);
  if (content) node.textContent = content;
  if (className) node.className = className;
  return node;
}
function link(label, url) {
  const node = element('a', label);
  node.href = url;
  node.target = '_blank';
  node.rel = 'noopener';
  return node;
}
function image(url) {
  if (!url) return element('span', '', 'blank');
  const node = element('img');
  node.src = url;
  node.alt = '';
  node.addEventListener('error', () => node.replaceWith(element('span', '', 'blank')), { once: true });
  return node;
}
function imdbId(query) {
  if (/^tt\d{7,}$/i.test(query)) return query.toLowerCase();
  const normalized = /^(?:www\.|m\.)?imdb\.com\//i.test(query) ? `https://${query}` : query;
  if (!/^https?:\/\//i.test(normalized)) return null;
  const url = new URL(normalized);
  const match = /^\/title\/(tt\d{7,})(?:\/|$)/i.exec(url.pathname);
  if ((url.hostname === 'imdb.com' || url.hostname.endsWith('.imdb.com')) && match) return match[1].toLowerCase();
  throw new Error('Paste an IMDb title page link, an IMDb title ID, or type a TV show name.');
}
function years(show) {
  const first = show.premiered?.slice(0, 4);
  const last = show.ended?.slice(0, 4);
  if (!first) return '';
  if (last && first !== last) return `${first}–${last}`;
  return show.status === 'Running' ? `${first}–present` : first;
}
function begin(message) {
  request?.abort();
  request = new AbortController();
  $('matches').hidden = true;
  $('result').hidden = true;
  $('status').textContent = message;
  return request.signal;
}
function fail(error, signal) {
  if (signal.aborted) return;
  $('status').textContent = error instanceof TypeError || error.name === 'TimeoutError'
    ? 'Could not load the episode catalog. Try again shortly.' : error.message;
}
async function search(query) {
  const signal = begin('Looking up the series…');
  try {
    const id = catalog.demo ? null : imdbId(query);
    if (id) {
      const show = await catalog.findById(id, signal);
      if (!show) throw new Error('TVmaze has no TV series mapped to that IMDb ID. Try searching by the show name.');
      await load(show, signal);
      return;
    }
    const matches = await catalog.searchShows(query, signal);
    if (signal.aborted) return;
    if (!matches?.length) throw new Error(catalog.demo
      ? 'No sample series found. Try one of the shows below the search box.'
      : 'No series found. Try a different title or an IMDb link.');
    if (matches.length === 1) {
      await load(matches[0].show, signal);
      return;
    }
    $('choices').replaceChildren(...matches.map(({ show }) => {
      const button = element('button', '', 'choice');
      button.type = 'button';
      const label = element('span', show.name);
      label.append(element('small', [years(show), show.network?.name ?? show.webChannel?.name, show.country ?? show.language].filter(Boolean).join(' · ')));
      button.append(image(show.image?.medium), label);
      button.addEventListener('click', () => {
        const next = begin('Adding up the episodes…');
        load(show, next).catch(error => fail(error, next));
      });
      return button;
    }));
    $('status').textContent = '';
    $('matches').hidden = false;
    $('choices').querySelector('button').focus();
  } catch (error) {
    fail(error, signal);
  }
}
const isSpecial = episode => episode.type?.startsWith('special') || episode.number == null;
function hasAired(episode) {
  if (episode.airstamp) return Date.parse(episode.airstamp) <= Date.now();
  if (!episode.airdate) return false;
  const today = new Date();
  const localDate = new Date(today.getTime() - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  return episode.airdate <= localDate;
}
async function load(show, signal) {
  $('status').textContent = 'Checking episode runtimes and ratings…';
  const imdb = show.externals?.imdb;
  const [episodes, indexed] = await Promise.all([
    catalog.getEpisodes(show, signal),
    catalog.imdbEpisodes(show, signal).catch(error => {
      if (!signal.aborted) console.warn('IMDb episode snapshot unavailable', error);
      return null;
    })
  ]);
  if (signal.aborted) return;
  if (!episodes?.length) throw new Error('TVmaze has no episode list for this series yet.');
  const aired = matchEpisodeData(episodes.filter(hasAired), indexed ?? [], isSpecial, imdb);
  current = { aired, imdbUnavailable: indexed === null, imdbListed: Boolean(imdb), imdbIndexed: Boolean(indexed?.length), groups: [] };
  const lastRegular = aired.filter(ep => !isSpecial(ep) && ep.airdate)
    .map(ep => ep.airdate).sort().at(-1);
  const seriesYears = years({ ...show, ended: show.status === 'Ended' ? lastRegular : show.ended });
  $('poster').replaceChildren(image(show.image?.medium));
  $('meta').textContent = [seriesYears, show.network?.name ?? show.webChannel?.name].filter(Boolean).join(' · ');
  $('show-name').textContent = show.name;
  if (!catalog.demo) {
    const links = [link('TVmaze', show.url)];
    if (imdb) links.unshift(link('IMDb', `https://www.imdb.com/title/${imdb}/`));
    const seriesGraph = link('SeriesGraph', 'https://seriesgraph.com/');
    seriesGraph.className = 'seriesgraph';
    links.unshift(seriesGraph);
    $('links').replaceChildren(...links);
    catalog.seriesGraphLink(imdb, show.name, show.premiered?.slice(0, 4)).then(({ url, direct }) => {
      seriesGraph.href = url;
      seriesGraph.textContent = direct ? 'Open on SeriesGraph' : 'Find on SeriesGraph';
    });
  }
  $('specials').checked = false;
  $('special-control').hidden = !aired.some(isSpecial);
  setView(false);
  render();
  $('status').textContent = '';
  $('result').hidden = false;
}
function render() {
  const groups = new Map();
  const included = current.aired.filter(ep => $('specials').checked || !isSpecial(ep));
  let total = 0;
  let supplemental = 0;
  let listed = 0;
  let missing = 0;
  for (const ep of included) {
    const name = isSpecial(ep) ? 'Specials' : ep.season == null ? 'Unseasoned' : `Season ${ep.season}`;
    const known = ep.minutes > 0;
    if (!known) missing++;
    else if (ep.source === 'TVmaze') supplemental++;
    if (ep.listedMinutes) listed++;
    if (!groups.has(name)) groups.set(name, { episodes: [], total: 0, missing: false });
    const group = groups.get(name);
    const code = isSpecial(ep) ? 'Special' : ep.number == null ? '' : `E${String(ep.number).padStart(2, '0')}`;
    const time = known ? duration(ep.minutes) : 'Unknown';
    group.episodes.push({
      code, name: ep.name, time, source: ep.source, rating: ep.rating, imdbMatched: ep.imdbMatched,
      listedTime: ep.listedMinutes ? duration(ep.listedMinutes) : ''
    });
    group.missing ||= !known;
    group.total += ep.minutes;
    total += ep.minutes;
  }
  const seasons = [...groups.entries()].sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true }));
  current.groups = seasons;
  const regularSeasons = seasons.filter(([name]) => name.startsWith('Season ')).length;
  $('total-label').textContent = missing ? 'Known watch time' : 'Total watch time';
  $('total-time').textContent = total ? duration(total) : 'Unavailable';
  $('counts').textContent = `${count(regularSeasons, 'season')} · ${count(included.length, 'episode')}`;
  const notes = [included.length ? `${count(included.length - missing, 'episode')} with a runtime out of ${included.length.toLocaleString()} aired episodes.`
    : 'No aired episodes with dates are listed for this selection.'];
  if (current.imdbUnavailable) notes.push('The IMDb snapshot could not be loaded.');
  if (supplemental) notes.push(`${count(supplemental, 'runtime')} from TVmaze.`);
  if (missing) notes.push('Unknown playback runtimes are excluded.');
  if (listed && !catalog.demo) notes.push(`TVmaze lists a possible broadcast slot for ${count(listed, 'episode')}.`);
  $('coverage').textContent = notes.join(' ');
  const max = Math.max(1, ...seasons.map(([, group]) => group.total));
  $('seasons').replaceChildren(...seasons.map(([name, group]) => {
    const details = element('details');
    const summary = element('summary');
    const track = element('span', '', 'track');
    track.setAttribute('aria-hidden', 'true');
    const fill = element('span', '', 'fill');
    fill.style.width = `${100 * group.total / max}%`;
    track.append(fill);
    const time = group.total ? `${duration(group.total)}${group.missing ? '+' : ''}` : 'Unknown';
    summary.append(element('strong', name), track, element('span', count(group.episodes.length, 'ep'), 'episode-count'), element('span', time, 'season-time'));
    const episodes = element('ul', '', 'episodes');
    for (const ep of group.episodes) {
      const row = element('li');
      const timeLabel = element('span', ep.time);
      if (ep.source) timeLabel.append(element('small', catalog.demo ? 'Sample data' : ep.source));
      if (ep.listedTime && !catalog.demo) timeLabel.append(element('small', `${ep.listedTime} TVmaze listing`));
      row.append(element('span', ep.code, 'episode-code'), element('span', ep.name), timeLabel);
      episodes.append(row);
    }
    details.append(summary, episodes);
    return details;
  }));
  if (!$('ratings-view').hidden) renderRatings();
}

function setView(ratings) {
  $('runtime-view').hidden = ratings;
  $('ratings-view').hidden = !ratings;
  $('show-runtimes').setAttribute('aria-pressed', String(!ratings));
  $('show-ratings').setAttribute('aria-pressed', String(ratings));
  if (ratings) renderRatings();
}

function renderRatings() {
  const episodes = current.groups.flatMap(([, group]) => group.episodes);
  const rated = episodes.filter(ep => ep.rating);
  const unmatched = episodes.filter(ep => !ep.imdbMatched).length;
  const withoutRating = episodes.length - rated.length - unmatched;
  const notes = episodes.length
    ? [`${rated.length.toLocaleString()} of ${count(episodes.length, 'episode')} have ${catalog.demo ? 'sample' : 'IMDb'} ratings.`]
    : ['No episodes in this selection.'];
  if (current.imdbUnavailable) notes.push('The IMDb snapshot could not be loaded.');
  else if (!catalog.demo && !current.imdbListed) notes.push('TVmaze has no IMDb ID for this series.');
  else if (!catalog.demo && !current.imdbIndexed) notes.push('The IMDb snapshot has no episode records for this series.');
  else if (unmatched) notes.push(`${count(unmatched, 'episode')} without an IMDb match.`);
  if (withoutRating) notes.push(`${count(withoutRating, 'matched episode')} without a rating in the ${catalog.demo ? 'sample' : 'snapshot'}.`);
  $('rating-coverage').textContent = notes.join(' ');
  $('episode-preview').hidden = !episodes.length;
  $('episode-preview').textContent = 'Select an episode to see its title, runtime, and rating.';
  $('heatmap').replaceChildren();
  if (!episodes.length) return;
  const rows = current.groups.map(([name, group]) => {
    const row = element('section', '', 'rating-row');
    const scored = group.episodes.filter(ep => ep.rating);
    const mean = scored.length ? scored.reduce((sum, ep) => sum + ep.rating, 0) / scored.length : null;
    const heading = element('h3', name);
    if (mean) heading.append(element('span', ` · ${mean.toFixed(1)} avg`));
    const cells = element('div', '', 'rating-cells');
    group.episodes.forEach((ep, index) => {
      const score = ep.rating ? ep.rating.toFixed(1) : '—';
      const tone = !ep.rating ? 'none' : ep.rating < 7 ? 'low' : ep.rating < 8 ? 'mid' : ep.rating < 9 ? 'high' : 'top';
      const cell = element('button', '', `rating-cell tone-${tone}`);
      cell.type = 'button';
      const code = ep.code === 'Special' ? `SP${index + 1}` : ep.code || `E${index + 1}`;
      const rating = ep.rating ? score + (catalog.demo ? ' sample rating' : ' on IMDb')
        : catalog.demo ? 'No sample rating'
        : current.imdbUnavailable ? 'IMDb snapshot unavailable'
        : ep.imdbMatched ? 'No rating in the IMDb snapshot' : 'IMDb match unavailable';
      const runtime = ep.time === 'Unknown' ? 'Unknown playback runtime' : ep.time;
      const listing = ep.listedTime && !catalog.demo ? ` · ${ep.listedTime} TVmaze listing` : '';
      const description = `${name} ${code} · ${ep.name} · ${rating} · ${runtime}${listing}`;
      cell.setAttribute('aria-label', description);
      cell.setAttribute('aria-pressed', 'false');
      cell.title = description;
      cell.append(element('small', code), element('strong', score));
      cell.addEventListener('click', () => {
        $('heatmap').querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed', 'false');
        cell.setAttribute('aria-pressed', 'true');
        $('episode-preview').textContent = description;
      });
      cells.append(cell);
    });
    row.append(heading, cells);
    return row;
  });
  $('heatmap').append(...rows);
}
$('search').addEventListener('submit', event => {
  event.preventDefault();
  const query = $('query').value.trim();
  if (query) search(query);
  else $('query').focus();
});
$('specials').addEventListener('change', render);
$('show-runtimes').addEventListener('click', () => setView(false));
$('show-ratings').addEventListener('click', () => setView(true));
if (!catalog.demo) {
  $('query-label').textContent = 'IMDb link, title ID, or TV show name';
  $('query').placeholder = 'Paste an IMDb link or enter a show title';
  $('show-ratings').textContent = 'IMDb ratings';
  $('intro-copy').textContent = 'See how long a TV show takes to watch and how viewers rated each episode.';
  $('demo-footer').hidden = true;
  $('personal-footer').hidden = false;
}
for (const [label, query] of catalog.examples) {
  const button = element('button', label);
  button.type = 'button';
  button.addEventListener('click', () => {
    $('query').value = query;
    search(query);
  });
  $('examples').append(button);
}
search(catalog.examples[0][1]);
