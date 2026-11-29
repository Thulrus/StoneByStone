# Getting started with StoneByStone

A guide for surveyors: people who record cemeteries. No technical knowledge needed.

StoneByStone runs in your phone's or computer's web browser, works without a signal, and keeps
everything on your device. There is no account. Nothing leaves your device unless you back
it up, share it, or publish it.

**Open the app:** <https://thulrus.github.io/StoneByStone/>

## 1. Install it on your phone

Install the app before you go out. An installed app opens with no signal, and the phone is
much less likely to clear its data.

- **Android (Chrome):** open the app, then tap **Install** on the "Install StoneByStone" card,
  or use the browser menu → **Install app**.
- **iPhone (Safari):** tap the Share button → **Add to Home Screen**. On an iPhone this matters
  most: Safari deletes a website's data after a week without a visit, but not an installed
  app's.

The first time it opens, the app asks your name. It goes with your work, so others can see who
recorded what when you share or merge.

## 2. Ask permission, and look after the stones

For a cemetery that is still in use, or on private, church or family land, ask the owner, the
sexton or the caretaker before you survey, and follow their rules about when to visit and what
to photograph. The app reminds you when you create a cemetery.

Old stones are fragile. Leave each one as you found it:

- **Never** use chalk, shaving cream, flour or paint to bring out the letters. They stay in the
  stone and wear it away. No wire brushes, scrapers or household cleaners, and no rubbings on
  soft, cracked or flaking stones. Don't lean on, lift or reset a stone, even a fallen one.
- **Instead,** light the face from the side: a mirror or a reflector throws sunlight across it
  so the carving casts shadows. Clear grass and leaves with your hand or a soft brush, plain
  water at most. Photograph straight on, with the whole face in the frame. Flat midday light
  hides shallow letters; early morning or late afternoon is better. If you can't read a
  stone, mark it illegible and come back in other light.

The same advice is in the app under **Settings → Help**, and in the "Before you go out"
checklist.

## 3. Create a cemetery

On the home screen, tap **New cemetery**. Only the name is required. You can also search for
the cemetery by name, use "near me" (which can fill in its boundary from OpenStreetMap), or
drop a pin on the map.

To bring in work from the old StoneByStone (a `.cem.json` file) or a file someone sent you,
use **Import** on the home screen.

## 4. Sections and rows

A new cemetery opens on the **Setup** tab. Divide it the way the cemetery itself is divided:

1. Type a name under **New section** (for example "North" or "Old ground") and tap
   **Add section**. A small cemetery can skip sections.
2. In each section, fill in **First row** (`1` or `A`) and **How many**, then tap
   **Add rows**.
3. If you have imagery, you can draw each row as a line on the map. It helps place stones, but
   it is optional: the **Diagram** tab works with no map at all, which is handy under trees
   where GPS is poor.

Before you go out, check **Before you go out** on the Setup tab (battery, free space, offline
map, storage protection) and use **Download for offline** so the map works with no signal.

## 5. Walk a row

This is the main job in the field: one stone after another, a few seconds each.

1. Tap **Walk a row**, choose the row (or **New row**), and say where it starts: stand at the
   start and tap **Row start here**, draw it on the map, or just name it and place it later.
2. At each stone, take its photo. The app saves as you tap and moves on to the next stone.
   Add a back photo or a detail if you need one.
3. Tap **Next stone** to go on, **Skip** for a stone you can't record now, or **Gap** for an
   empty place in the row. **Insert…** and **Reorder…** fix the order afterwards.
4. At the far end, **Row end here** spaces the stones evenly along the row. Then
   **End walk**.

Stones are numbered in the order you walk, so you don't need GPS for each one. Photos taken
with another camera app can be added later with **More → Import photos**; the app places them
by time and location.

## 6. Transcribe at a desk

Back home, open the cemetery and tap **Transcribe** (it works best on a computer).

- **Show** picks the list: stones with a photo and no transcription yet, stones with no photo,
  transcribed stones waiting for a check, and so on.
- Type the inscription exactly as carved, then the people named on the stone. Dates can be
  fuzzy ("abt 1820", "1709/10"); the app keeps exactly what you typed.
- **Enhance** on the photo has filters for faint or weathered lettering, including a raking
  light effect.
- **Save & next** (or Enter in a name or date field) saves and opens the next stone.
  Ctrl+Enter adds another person. In the text, Ctrl+I marks an illegible part and Ctrl+.
  marks the selected letters as uncertain.
- To check someone's work against the photos, choose the transcribed stones and use
  **Verified & next** (Ctrl+Shift+Enter).

**People** lists everyone in the cemetery and searches names, dates and inscriptions.
**Progress** shows what's done row by row and what needs a revisit.

## 7. Back up

Your survey lives in this browser on this device. If the phone is lost or the browser clears
its data, it is gone, so back up often.

- When stones are not backed up, the home screen says so. Tap **Back up now**: on a phone it
  opens the share sheet (save to Files, Drive, or email it to yourself); on a computer it
  saves a `.sbs` file (Chrome and Edge let you pick a folder and remember it).
- A large cemetery with many photos can make a file too big to send. Use **More → Export and
  print → StoneByStone file, whole or by section** to save one section at a time. Each file
  counts as a backup of its sections. To restore, open the files one after another with
  **Import**.

## 8. Share and merge

Several people can survey the same cemetery and combine their work, with no server.

- On the home screen, tap the **Share** button next to the cemetery. Send everything, or only
  the changes since you last shared, and the whole cemetery or some sections.
- The other person opens the file with **Import**. If they already have the cemetery, the app
  shows what's new, asks about stones that look like they were recorded twice (it never joins
  them without asking), lines up positions if one phone's GPS was off, and lets them settle any
  disagreements. Then **Merge**.
- A merge can be undone, and nothing is ever deleted outright.

## 9. Export and publish

**More → Export and print** has:

- a spreadsheet (CSV), map points (GeoJSON) and Google Earth (KML) files;
- a family tree file (GEDCOM) for genealogy programs;
- a printable booklet with a map, an index and row-by-row listings;
- a **publish bundle** for the public viewer, where families can look up a name and be guided
  to the grave. People who may be living are left out. Publishing is a short manual step; see
  [PUBLISHING.md](PUBLISHING.md).

Published data is shared under the cemetery's license (CC BY 4.0 unless you choose another).
