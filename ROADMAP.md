# Roadmap

## UI redesign

- Un-clutter the page; the sidebar now has four panels (calendar, email alerts, calendar subscription, feedback).
- Add a detailed section about me in `acerca.html`.

## All COAs in Argentina

- Fetch Instagram posts from every COA in the country, not only CABA and GBA.
- Filter outings by province.
- Subscribe to updates for selected COAs, with a selector grouped by province.

## Done

- Removed the button in the header (calendar subscribe moved to the sidebar).
- "¿No es una salida?" report button on each outing; the first report of an outing notifies me with its remove link.
- Admin removal: signed remove link in the digests and `just remove-outing`; the site republishes right away and removals survive ig_monitor's regeneration of `data/`.
- Classifier negative cases: the Aves Argentinas course posts, and courses no longer count as outings.
- Feedback form (splitforms) in the sidebar.
