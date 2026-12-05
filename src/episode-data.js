const slots = new Set([15, 30, 45, 60, 90, 120]);
const titleAliases = new Map([
  // Hannibal S2E2, TVmaze 13193 and IMDb tt3230882.
  [13193, { from: 'Sakizuki', to: 'Sakizuke' }]
]);
const crcTable = Array.from({ length: 256 }, (_, value) => {
  for (let i = 0; i < 8; i++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value;
});

export function titleKey(title) {
  let crc = 0xffffffff;
  const normalized = title.toLowerCase().replaceAll('œ', 'oe').replaceAll('æ', 'ae')
    .normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g, '');
  for (const char of normalized) crc = crcTable[(crc ^ char.charCodeAt(0)) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

export async function readIMDb(id, signal) {
  if (!/^tt\d+$/.test(id ?? '')) return [];
  const series = Number(id.slice(2));
  const shard = (series % 256).toString(16).padStart(2, '0');
  const response = await fetch('./imdb/' + shard + '.bin?v=2', {
    signal: AbortSignal.any([signal, AbortSignal.timeout(6000)])
  });
  if (!response.ok) throw new Error('IMDb episode data could not be loaded.');
  const bytes = new DataView(await response.arrayBuffer());
  let offset = 0;
  while (offset < bytes.byteLength) {
    const idAtOffset = bytes.getUint32(offset, true);
    const size = bytes.getUint32(offset + 4, true);
    offset += 8;
    if (idAtOffset > series) break;
    if (idAtOffset === series) {
      const episodes = [];
      for (let position = offset; position < offset + size; position += 13) {
        episodes.push({
          key: bytes.getUint32(position, true),
          season: bytes.getUint16(position + 4, true),
          runtime: bytes.getUint16(position + 6, true),
          number: bytes.getUint32(position + 8, true),
          rating: bytes.getUint8(position + 12) / 10
        });
      }
      return episodes;
    }
    offset += size;
  }
  return [];
}

export function matchEpisodeData(episodes, imdbEpisodes, isSpecial) {
  const byTitle = new Map();
  const byNumber = new Map();
  for (const episode of imdbEpisodes) {
    if (episode.key) {
      if (!byTitle.has(episode.key)) byTitle.set(episode.key, []);
      byTitle.get(episode.key).push(episode);
    }
    const key = episode.season + ':' + episode.number;
    if (byNumber.has(key)) byNumber.set(key, null);
    else byNumber.set(key, episode);
  }

  const entries = episodes.map(ep => ({ ep, key: titleKey(ep.name ?? ''), altKey: 0 }));
  const seen = new Set();
  const used = new Set();
  const duplicates = new Set();
  for (const entry of entries) {
    if (seen.has(entry.key)) duplicates.add(entry.key);
    seen.add(entry.key);
  }
  const consecutiveParts = new Map();
  for (const entry of entries) {
    const { ep } = entry;
    const numberedTitle = /^(.*?)\s*\((\d+)\)$/.exec(ep.name ?? '');
    if (numberedTitle) entry.altKey = titleKey(numberedTitle[1] + ' Part ' + numberedTitle[2]);
    if (duplicates.has(entry.key) && !numberedTitle && !isSpecial(ep)) {
      const runKey = ep.season + ':' + entry.key;
      const prior = consecutiveParts.get(runKey);
      const part = prior && prior.number + 1 === ep.number ? prior.part + 1 : 1;
      consecutiveParts.set(runKey, { number: ep.number, part });
      entry.altKey = titleKey(ep.name + ' Part ' + part);
    }
    if (isSpecial(entry.ep)) continue;
    const match = byNumber.get(entry.ep.season + ':' + entry.ep.number);
    const alias = titleAliases.get(ep.id);
    const verifiedAlias = alias && alias.from === ep.name ? titleKey(alias.to) : 0;
    if (match && match.key && [entry.key, entry.altKey, verifiedAlias].includes(match.key)) {
      entry.match = match;
      used.add(match);
    }
  }
  return entries.map(({ ep, key, altKey, match }, index) => {
    const special = isSpecial(ep);
    const candidates = byTitle.get(altKey) ?? (duplicates.has(key) ? null : byTitle.get(key));
    if (!match && candidates?.length === 1) {
      const candidate = candidates[0];
      if (!used.has(candidate) && (special ? candidate.season === 0 : candidate.season > 0)) {
        match = candidate;
        used.add(match);
      }
    }
    if (!match && !special && !key && ep.name?.trim()) {
      const candidate = byNumber.get(ep.season + ':' + ep.number);
      const before = entries[index - 1]?.match;
      const after = entries[index + 1]?.match;
      if (candidate?.key === 0 && before?.season === ep.season && after?.season === ep.season
        && before.number === ep.number - 1 && after.number === ep.number + 1) match = candidate;
    }
    // Standard TVmaze slot lengths may include ads. Keep them out of the playback sum.
    const fallback = Number.isFinite(ep.runtime) && ep.runtime > 0 && !slots.has(ep.runtime);
    return {
      ...ep,
      minutes: match?.runtime || (fallback ? ep.runtime : 0),
      source: match?.runtime ? 'IMDb' : fallback ? 'TVmaze' : '',
      rating: match?.rating || 0,
      imdbMatched: Boolean(match)
    };
  });
}

const verifiedSeriesGraph = { tt0903747: '1396', tt0411008: '4607', tt4574334: '66732' };
let seriesGraphMap;

export async function seriesGraphLink(id, title, year) {
  let tmdb = verifiedSeriesGraph[id];
  if (!tmdb && id) {
    try {
      seriesGraphMap ??= fetch('./seriesgraph-map.json', { signal: AbortSignal.timeout(4000) })
        .then(response => {
          if (!response.ok) throw new Error('SeriesGraph links unavailable');
          return response.json();
        });
      tmdb = (await seriesGraphMap)[id];
    } catch {
      seriesGraphMap = undefined;
    }
  }
  if (tmdb) return { url: 'https://seriesgraph.com/show/' + tmdb, direct: true };
  const query = ['site:seriesgraph.com/show', title, year].filter(Boolean).join(' ');
  return { url: 'https://www.google.com/search?q=' + encodeURIComponent(query), direct: false };
}
