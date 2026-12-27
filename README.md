# Bible Tree

An immersive 3D family tree of every person named in the Bible — ~3,000 people, connected by scripture genealogy, laid out on a timeline from Adam to Jesus.

**Live site:** https://bible-tree-life.web.app

## Features

- **3D universe** of every named biblical person, scrollable through time (three.js)
- **Family view** — tap anyone to see their family as a flat genealogy chart: spouses beside them, children under each marriage, ancestors above, with the lineage running down to Jesus in gold
- **Timeline view** — every person as a bar across the years they lived (solid where scripture records birth and death, faded where estimated), reigns highlighted, ~430 key moments above the axis; zoom, drag, click anyone or any moment
- **Maps view** — every named place in scripture (1,246) on a stylised vector basemap; dots size by mentions and colour by kind, born/died links back to people, era highlight pills, deep links `#/m/<place>`
- **Connected view** — curated relationships to Jesus for people outside his bloodline
- **Detail cards** — biography, scripture references, era, lineage count to Jesus
- **Mobile mode** — top-down flat tree, pan/pinch/tap controls, compact cards
- Search, filters (believers, villains, kings, prophets, apostles, women), era timeline and a guided journey

## Tech

Static site — vanilla HTML/CSS/JS + [three.js](https://threejs.org) (vendored in `public/vendor`). No build step, no dependencies, no API keys.

```
python3 -m http.server 5178 --directory public
# open http://localhost:5178
```

## Deploy (Firebase Hosting)

```
firebase use --add            # pick your project, then map a hosting site in .firebaserc
firebase deploy --only hosting:<site>
```

(`firebase.json` is included; `.firebaserc` is intentionally not committed — create your own.)

## Data

People, family links and verse indexes come from [Theographic Bible Metadata](https://github.com/robertrouse/theographic-bible-metadata) (CC BY-SA 4.0), rebuilt by `tools/build_data.py` into `public/data/`. Short biographies are scripture-cited extracts from Easton's Bible Dictionary (public domain). Quotations are KJV (public domain); every reference opens on-domain — verse text is fetched from the free [HelloAO Bible API](https://github.com/HelloAOLab/bible-api) (Berean Standard Bible) by `js/verse.js`. The Timeline and Maps views take inspiration from [Biblia Chronos](https://github.com/jamers99/biblia-chronos) (MIT); the Maps basemap is baked by `tools/build_basemap.py` from [Natural Earth](https://www.naturalearthdata.com/) geography (public domain). Journey itineraries in the Journeys view are adapted from the [Biblical Atlas](https://github.com/GeiserX/biblical-atlas-mcp) data (GPL-3.0, coordinates from OpenBible), rebuilt to `data/journeys.json` by `tools/build_journeys.py` with English titles and ledes of our own.
