import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crc32 } from 'node:zlib';
import { matchEpisodeData } from '../src/episode-data.js';

const isSpecial = episode => episode.number == null;

test('matches a title with a ligature to its expanded spelling', () => {
  const [actual] = matchEpisodeData(
    [{ name: 'Œuf', season: 1, number: 4, runtime: 60 }],
    [{ key: crc32('oeuf'), season: 1, number: 4, runtime: 43, rating: 7.7 }],
    isSpecial
  );
  assert.equal(actual.minutes, 43);
  assert.equal(actual.rating, 7.7);
  assert.equal(actual.imdbMatched, true);
});

test('uses the confirmed Hannibal alias only for its provider episode ID', () => {
  const indexed = [{ key: crc32('sakizuke'), season: 2, number: 2, runtime: 42, rating: 9 }];
  const episode = { name: 'Sakizuki', season: 2, number: 2, runtime: 60 };
  const [actual] = matchEpisodeData([{ ...episode, id: 13193 }], indexed, isSpecial);
  assert.equal(actual.minutes, 42);
  assert.equal(actual.rating, 9);
  assert.equal(actual.imdbMatched, true);

  const [differentEpisode] = matchEpisodeData([{ ...episode, id: 1 }], indexed, isSpecial);
  assert.equal(differentEpisode.minutes, 0);
  assert.equal(differentEpisode.rating, 0);
  assert.equal(differentEpisode.imdbMatched, false);
});

test('identifies a matched episode with a runtime and a missing rating', () => {
  const [actual] = matchEpisodeData(
    [{ name: 'Pilot', season: 1, number: 1, runtime: 60 }],
    [{ key: crc32('pilot'), season: 1, number: 1, runtime: 48, rating: 0 }],
    isSpecial
  );
  assert.equal(actual.minutes, 48);
  assert.equal(actual.rating, 0);
  assert.equal(actual.imdbMatched, true);
});
