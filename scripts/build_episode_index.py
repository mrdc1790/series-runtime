"""Build the owner-only site's episode index from IMDb's official TSV dumps."""
import argparse
from collections import defaultdict
import gzip
from pathlib import Path
import re
import struct
import unicodedata
import zlib

SHARDS = 256
ABSENT = rb"\N"
TITLE_CHARS = re.compile(rb"[^a-z0-9]")
TITLE_LIGATURES = str.maketrans({"œ": "oe", "æ": "ae"})
EPISODE = struct.Struct("<IHHIB")  # Title CRC, season, minutes, episode number, rating × 10


def rows(directory, name):
    with gzip.open(directory / f"title.{name}.tsv.gz", "rb") as source:
        next(source)
        for line in source:
            yield line.rstrip(b"\r\n").split(b"\t")


def title_key(title):
    folded = title.decode().lower().translate(TITLE_LIGATURES)
    ascii_title = unicodedata.normalize("NFKD", folded).encode("ascii", "ignore").lower()
    return zlib.crc32(TITLE_CHARS.sub(b"", ascii_title))


def build(directory, output):
    ratings = {
        int(identity[2:]): int(round(float(score) * 10))
        for identity, score, _ in rows(directory, "ratings")
    }
    episode_data = {}
    for identity, kind, title, _, _, _, _, minutes, _ in rows(directory, "basics"):
        if kind != b"tvEpisode":
            continue
        episode_id = int(identity[2:])
        score = ratings.get(episode_id, 0)
        runtime = 0 if minutes == ABSENT else int(minutes)
        if runtime or score:
            episode_data[episode_id] = (title_key(title), min(runtime, 65535), score)
    print(f"Found {len(episode_data):,} IMDb episodes with a runtime or rating.", flush=True)
    series = defaultdict(bytearray)
    for identity, parent, season, number in rows(directory, "episode"):
        data = episode_data.get(int(identity[2:]))
        if not data or season == ABSENT or number == ABSENT:
            continue
        title, minutes, score = data
        season_number = int(season)
        episode_number = int(number)
        if not (0 <= season_number <= 65535 and 0 <= episode_number <= 4294967295):
            continue
        series[int(parent[2:])].extend(EPISODE.pack(title, season_number, minutes, episode_number, score))
    output.mkdir(parents=True, exist_ok=True)
    shards = [bytearray() for _ in range(SHARDS)]
    for identity, records in sorted(series.items()):
        shard = shards[identity % SHARDS]
        shard.extend(struct.pack("<II", identity, len(records)))
        shard.extend(records)
    for number, shard in enumerate(shards):
        (output / f"{number:02x}.bin").write_bytes(shard)
    print(f"Indexed {len(series):,} series with {sum(map(len, shards)):,} bytes.", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("tsv_directory", type=Path)
    parser.add_argument("output_directory", type=Path)
    args = parser.parse_args()
    build(args.tsv_directory, args.output_directory)
