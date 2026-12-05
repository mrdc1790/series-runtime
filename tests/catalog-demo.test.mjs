import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findById, getEpisodes, imdbEpisodes, searchShows } from '../src/catalog-demo.js';
import { matchEpisodeData } from '../src/episode-data.js';

const isSpecial = episode => episode.number == null;
async function sample(name) {
  const [{ show }] = await searchShows(name);
  return matchEpisodeData(await getEpisodes(show), await imdbEpisodes(show), isSpecial);
}

test('sample search serves only fictional shows and supports partial titles', async () => {
  assert.equal((await searchShows('last train'))[0].show.name, 'After the Last Train');
  assert.deepEqual(await searchShows('Hannibal'), []);
  assert.equal(await findById('tt2243973'), null);
});

test('sample catalog exercises a matched title variant and a separate special', async () => {
  const rows = await sample('Signal Harbor');
  const episode = rows.find(row => row.name === 'Cœur of the Signal');
  assert.deepEqual([episode.minutes, episode.rating], [47, 8.2]);
  assert.equal(rows.filter(isSpecial).length, 1);
});

test('sample catalog independently represents missing ratings and runtimes', async () => {
  const train = (await sample('Last Train')).find(row => row.name === 'No Ticket');
  const orchard = (await sample('Orchard Road')).find(row => row.name === 'A Late Harvest');
  assert.deepEqual([train.minutes, train.rating, train.imdbMatched], [31, 0, true]);
  assert.deepEqual([orchard.minutes, orchard.rating, orchard.imdbMatched], [0, 8.4, true]);
});
