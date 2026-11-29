# Publishing a cemetery

Published cemeteries are read-only copies on the StoneByStone site that anyone can open
without the app or any data of their own: `https://thulrus.github.io/StoneByStone/#/c/<slug>`.
The list of them is at `#/c`. Publishing is a manual step for now: you make a bundle in the
app and add it to this repository with a pull request.

## 1. Check the data

- Every person born in the last 100 years with no death date is treated as **possibly
  living** and left out. So are the inscription, epitaph and photos of their stone, because
  those show the name anyway. The stone itself stays on the map.
- Fix the guess where it is wrong: in a stone's details, each person has a **May be living**
  box. Untick it for someone you know has died (or add their death date); tick it for a
  living person the guess missed (no birth year carved, say).
- Set the cemetery's **country** and **state/region** (the first admin area), and its
  **license** (CC BY 4.0 unless you have a reason to choose another). They decide the folder
  and are shown to visitors.
- Ask the owner or sexton of an active or private cemetery before publishing.

## 2. Make the bundle

Cemetery → More → **Export and print** → **Publish on the StoneByStone site**:

1. Check the web address name (the `<slug>`). It must be unique on the site; add the town if
   the name is common (`oak-hill-reading`).
2. Optionally leave out recent burials (default: the last 25 years).
3. Confirm you have the right to share the data and photos.
4. **Download publish bundle** gives `<slug>-publish.zip`.

The bundle holds `data/<country>/<region>/<slug>/` with:

| File                | What                                                             |
| ------------------- | ---------------------------------------------------------------- |
| `cemetery.sbs.json` | The cemetery as a `.sbs.json` document with `kind: "publish"`    |
| `photos/<id>.jpg`   | Photos, long edge ≤ 1200 px and ≤ 200 KB each                    |
| `thumbs/<id>.jpg`   | Thumbnails (≤ 20 KB)                                             |
| `README.txt`        | What the files are, the license and the transcription convention |

A publish document has no history, no tombstones, no notes, no overlays and no contributor
contact details (see [FORMAT.md](FORMAT.md)).

## 3. Open the pull request

```sh
git switch -c publish/<slug>
unzip <slug>-publish.zip -d public/     # makes public/data/<country>/<region>/<slug>/
npm run catalog                          # rebuilds public/data/catalog.json
git add public/data
git commit -m "data: publish <cemetery name>"
git push -u origin publish/<slug>
gh pr create --fill
```

CI fails if `catalog.json` is out of date (`node scripts/catalog.ts --check`) or two
cemeteries share a slug. Once the PR is merged and deployed, the cemetery is at
`#/c/<slug>`, and each stone has its own link (`#/c/<slug>/<stone id>`).

To update a published cemetery, make a new bundle with the same slug, unzip it over the old
folder (delete the old `photos/` and `thumbs/` first, so removed photos go), run
`npm run catalog`, and open another PR.

## Size

GitHub Pages sites should stay under 1 GB. A cemetery with 2,000 stones and one photo each is
roughly 300–400 MB at 200 KB a photo, so keep an eye on the repository's size. If published
data grows past a few hundred MB, move it to a separate data repository (plan §13.2).
