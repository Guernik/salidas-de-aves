# Roadmap

## UI redesign

- Un-clutter the page; the sidebar now has four panels (calendar, email alerts, calendar subscription, feedback).
- Add a detailed section about me in `acerca.html`.

## Email alerts per club

- Subscribe to updates for selected COAs, with a selector grouped by province. Buttondown's tags (the way to target subscribers) are a paid add-on; the alternative is self-hosting subscriptions in ig_monitor.

## Done

- All COAs in Argentina: ig_monitor fetches every active COA in `config/profiles.csv`; outings filter by province; "Clubes que seguimos" page with a form to report a missing club.

- Removed the button in the header (calendar subscribe moved to the sidebar).
- "¿No es una salida?" report button on each outing; the first report of an outing notifies me with its remove link.
- Admin removal: signed remove link in the digests and `just remove-outing`; the site republishes right away and removals survive ig_monitor's regeneration of `data/`.
- Classifier negative cases: the Aves Argentinas course posts, and courses no longer count as outings.
- Feedback form (splitforms) in the sidebar.
