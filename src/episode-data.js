const slots = new Set([15, 30, 45, 60, 90, 120]);
const romanParts = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX',
  'X', 'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX'];
const titleAliases = new Map([
  // Hannibal S2E2, TVmaze 13193 and IMDb tt3230882.
  [13193, { from: 'Sakizuki', to: 'Sakizuke' }]
]);
const episodesByAirdate = new Map([
  ['tt0286486', new Map([
    ['5:10:2006-03-14', 'Of Mice and Lem'], // IMDb tt0757684
    ['6:8:2007-05-22', 'The Math of the Wrath'] // IMDb tt0865248
  ])]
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

function partKeys(title, part) {
  const roman = romanParts[part];
  return [titleKey(`${title} (${part})`), titleKey(`${title} Part ${part}`),
    ...(roman ? [titleKey(`${title} (${roman})`), titleKey(`${title} Part ${roman}`)] : [])];
}

function decodeIMDb(buffer, series) {
  const bytes = new DataView(buffer);
  let offset = 0;
  while (offset < bytes.byteLength) {
    if (bytes.byteLength - offset < 8) throw new Error('Incomplete IMDb episode index.');
    const idAtOffset = bytes.getUint32(offset, true);
    const size = bytes.getUint32(offset + 4, true);
    offset += 8;
    if (size % 13 || size > bytes.byteLength - offset) throw new Error('Incomplete IMDb episode index.');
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

async function fetchIMDbShard(url, series, signal, cache) {
  const response = await fetch(url, {
    cache,
    signal: AbortSignal.any([signal, AbortSignal.timeout(12000)])
  });
  if (!response.ok || response.headers.get('content-type')?.includes('text/html')) {
    throw new Error('IMDb episode index could not be loaded.');
  }
  return decodeIMDb(await response.arrayBuffer(), series);
}

export async function readIMDb(id, signal) {
  if (!/^tt\d+$/.test(id ?? '')) return [];
  const series = Number(id.slice(2));
  if (!Number.isSafeInteger(series) || series > 0xffffffff) return [];
  const shard = (series % 256).toString(16).padStart(2, '0');
  const url = new URL(`./imdb/${shard}.bin`, import.meta.url);
  try {
    return await fetchIMDbShard(url, series, signal, 'default');
  } catch (error) {
    if (signal.aborted) throw error;
    // Keep the existing snapshot URL as a fallback and require a fresh response.
    url.search = 'v=2';
    return fetchIMDbShard(url, series, signal, 'reload');
  }
}

export function matchEpisodeData(episodes, imdbEpisodes, isSpecial, imdbId) {
  const byTitle = new Map();
  const byNumber = new Map();
  for (const episode of imdbEpisodes) {
    if (episode.key) {
      if (!byTitle.has(episode.key)) byTitle.set(episode.key, []);
      byTitle.get(episode.key).push(episode);
    }
    const key = episode.season + ':' + episode.number;
    if (!byNumber.has(key)) byNumber.set(key, []);
    byNumber.get(key).push(episode);
  }

  const entries = episodes.map(ep => ({ ep, key: titleKey(ep.name ?? ''), altKeys: [] }));
  const seen = new Set();
  const used = new Set();
  const duplicates = new Set();
  for (const entry of entries) {
    if (seen.has(entry.key)) duplicates.add(entry.key);
    seen.add(entry.key);
  }
  const consecutiveParts = new Map();
  const datedEpisodes = episodesByAirdate.get(imdbId);
  for (const entry of entries) {
    const { ep } = entry;
    const numberedTitle = /^(.*?)(?:\s*\((?:part\s+)?(\d+|[ivx]+)\)|(?:\s*[:,-]\s*|\s+)part\s+(\d+|[ivx]+))$/i.exec(ep.name?.trim() ?? '');
    if (numberedTitle) {
      const label = numberedTitle[2] ?? numberedTitle[3];
      const part = Number(label) || romanParts.indexOf(label.toUpperCase());
      if (part > 0 && Number.isSafeInteger(part)) entry.altKeys = partKeys(numberedTitle[1], part);
    }
    if (duplicates.has(entry.key) && !numberedTitle && !isSpecial(ep)) {
      const runKey = ep.season + ':' + entry.key;
      const prior = consecutiveParts.get(runKey);
      const part = prior && prior.number + 1 === ep.number ? prior.part + 1 : 1;
      consecutiveParts.set(runKey, { number: ep.number, part });
      entry.altKeys = partKeys(ep.name, part);
    }
    if (isSpecial(entry.ep)) continue;
    const candidates = byNumber.get(ep.season + ':' + ep.number) ?? [];
    const alias = titleAliases.get(ep.id);
    const verifiedAlias = alias && alias.from === ep.name ? titleKey(alias.to) : 0;
    const exact = candidates.filter(candidate => candidate.key === entry.key && entry.key);
    const matches = exact.length ? exact : candidates.filter(candidate =>
      candidate.key && (entry.altKeys.includes(candidate.key) || candidate.key === verifiedAlias));
    if (matches.length === 1 && !used.has(matches[0])) {
      const [match] = matches;
      entry.match = match;
      used.add(match);
    }
  }
  if (datedEpisodes) {
    for (const entry of entries) {
      const { ep } = entry;
      if (entry.match || isSpecial(ep)) continue;
      const position = `${ep.season}:${ep.number}`;
      const title = datedEpisodes.get(`${position}:${ep.airdate}`);
      if (!title) continue;
      const key = titleKey(title);
      const candidates = byNumber.get(position) ?? [];
      const matches = candidates.filter(candidate => candidate.key === key);
      if (matches.length === 1 && !used.has(matches[0])) {
        entry.match = matches[0];
        used.add(entry.match);
      }
    }
  }
  const titleClaims = new Map();
  for (const { ep, key, altKeys, match } of entries) {
    if (match) continue;
    const special = isSpecial(ep);
    const keys = duplicates.has(key) ? altKeys.filter(altKey => altKey !== key) : [key, ...altKeys];
    const candidates = new Set(keys.flatMap(title => byTitle.get(title) ?? [])
      .filter(candidate => special ? candidate.season === 0 : candidate.season > 0));
    if (candidates.size === 1) {
      const [candidate] = candidates;
      if (!used.has(candidate)) {
        if (titleClaims.has(candidate)) titleClaims.set(candidate, null);
        else titleClaims.set(candidate, ep);
      }
    }
  }
  const titleMatches = new Map([...titleClaims].filter(([, ep]) => ep).map(([candidate, ep]) => [ep, candidate]));
  for (const match of titleMatches.values()) used.add(match);
  return entries.map(({ ep, key, match }, index) => {
    match ??= titleMatches.get(ep);
    const special = isSpecial(ep);
    if (!match && !special && !key && ep.name?.trim()) {
      const candidates = byNumber.get(ep.season + ':' + ep.number) ?? [];
      const candidate = candidates.length === 1 ? candidates[0] : null;
      const before = entries[index - 1]?.match;
      const after = entries[index + 1]?.match;
      if (candidate?.key === 0 && !used.has(candidate)
        && before?.season === ep.season && after?.season === ep.season
        && before.number === ep.number - 1 && after.number === ep.number + 1) {
        match = candidate;
        used.add(match);
      }
    }
    // Standard TVmaze slot lengths may include ads. Keep them out of the playback sum.
    const fallback = Number.isFinite(ep.runtime) && ep.runtime > 0 && !slots.has(ep.runtime);
    return {
      ...ep,
      minutes: match?.runtime || (fallback ? ep.runtime : 0),
      source: match?.runtime ? 'IMDb' : fallback ? 'TVmaze' : '',
      listedMinutes: !match?.runtime && slots.has(ep.runtime) ? ep.runtime : 0,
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
