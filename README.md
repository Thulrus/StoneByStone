# StoneByStone

An offline-first web app for surveying, photographing, and transcribing cemeteries, with a
focus on historic ones.

**[Open the app](https://thulrus.github.io/StoneByStone/)** ·
**[Getting started guide](docs/GUIDE.md)**

I built this to help my sister with her work documenting local cemeteries: preserving historic
records and helping families find where their ancestors are buried.

## What it does

- **Walk a row** with your phone and capture a stone in a few seconds, with no signal needed.
  Stones are numbered in walking order, so poor GPS under trees doesn't matter.
- **Place stones** on aerial imagery, a georeferenced plat map, or a schematic diagram.
- **Transcribe at a desk** from the photos, with enhancement filters for faint lettering,
  fuzzy historic dates, and a verify pass.
- **Back up and share** as `.sbs` files, whole or one section at a time, and **merge** partial
  surveys from several people into one, with no server. Merges ask before joining duplicates
  and can be undone.
- **Export** to CSV, GeoJSON, KML, GEDCOM, and a printable booklet.
- **Publish** a read-only map where visitors look up a name and are guided to the grave (see
  [docs/PUBLISHING.md](docs/PUBLISHING.md)). People who may be living are left out.
- Imports files from StoneByStone v1 (`.cem.json`).

Everything stays on your device unless you back it up, share it, or publish it. There is no
account and no telemetry. Install it on your phone's home screen so it works offline and the
browser keeps its data; the [guide](docs/GUIDE.md) explains how, along with how to care for
the stones while you work.

## Documentation

- [Getting started](docs/GUIDE.md), for surveyors
- [Publishing a cemetery](docs/PUBLISHING.md)
- [The `.sbs` file format](docs/FORMAT.md)
- [Design plan](docs/OVERHAUL_PLAN.md) and [progress](docs/PROGRESS.md), for developers

## Development

See [CONTRIBUTING.md](CONTRIBUTING.md). Version 1 is preserved at the git tag `v1-final`.

## License

The code is under the [MIT License](LICENSE). Published cemetery data defaults to
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
