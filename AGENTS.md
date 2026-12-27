# Bible Tree

Immersive 3D "family tree" of every person named in the Bible. Static SPA (vanilla HTML/CSS/JS + three.js r160) for Firebase Hosting.

## Layout
- `public/` — deployed site (Firebase `hosting.public`)
  - `js/app.js` controller (timeline, cycling/filters, search, browse, hash routes `#/f/<slug>` focus, `#/p/<slug>` open card)
  - `js/universe.js` three.js scene (node shader: light rays / dark haze / gold ring; gold lines; golden thread tube; DOM plates sized by tier)
  - `js/chrono.js` lifespan timeline (canvas 2D): bars from `data/chrono.json`, lane packing per zoom, key moments above the axis, popovers; toggled by `#btn-time`, routes `#/t` and `#/t/<slug>`
  - `js/gmap.js` maps view (canvas 2D): places from `data/places.json` over `assets/basemap.svg` (vector Path2D), pan/zoom/pinch, era pills, born/died person links; toggled by `#btn-map`, routes `#/m` and `#/m/<place-slug>`
  - `js/card.js` game cards + exploding detail sheet; `js/art.js` procedural SVG scenes/figures/emblems; `js/data.js` data + ref labels; `js/verse.js` on-domain scripture reader (HelloAO Bible API, BSB)
  - `vendor/` three.js + Line2 add-ons (imports rewritten to `./`; `three` resolved via import map in index.html)
  - `data/chrono.json` lifespans `s:[i,start,end,kind]` (0 recorded, 1 estimated, 2 genealogy-only), reigns `r`, key moments `m` — written by build_data.py
  - `data/places.json` map `p:[slug,name,type,verseCount,era,x,y,born[],died[],ref]` — Mercator-projected (extent lng -12..80, lat 4..50, w=1600); `assets/basemap.svg` baked once by tools/build_basemap.py from tools/geo/*.json (Natural Earth via Biblia Chronos)
  - `data/index.json` compact index (all people) + `data/d/NNN.json` detail chunks (100 people each, loaded on demand)
- `tools/build_data.py` builds `public/data/` from Theographic Bible Metadata (cached in `$BT_RAW`, default `/tmp/bt`, auto-downloads)
- `tools/curation.py` scripture-cited believer/villain/mixed verdicts, Jesus connections, roles, year pins

## Commands
- Rebuild data: `python3 tools/build_data.py` (warns about unknown curated slugs)
- Local preview: `python3 -m http.server 5178 --directory public`
- Deploy: `firebase use --add` (once) then `firebase deploy --only hosting`

## Rules
- Phase 1 = biblical text only. Never add non-biblical people. Bio sentences pass a KJV-vocabulary + banned-phrase filter in build_data.py.
- Light/haze verdicts only where scripture gives one, always with a verse in curation.py.
- References open the on-domain reader (BSB via HelloAO API); quoted text on cards is KJV (public domain).
- Gold = Jesus' ancestors (parent links) + curated JESUS_LINKS. Impact tier (1–5) drives node, plate and card size.
