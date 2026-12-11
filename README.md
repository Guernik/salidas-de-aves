# Salidas de aves

Upcoming (and past) birdwatching outings announced by clubs and groups on Instagram, in one static page, with a calendar feed people can subscribe to.

**Site:** https://salidasdeaves.com/

The data is produced by [ig_monitor](https://github.com/Guernik/ig_monitor), a set of n8n workflows that fetch the clubs' posts, classify them with Claude and push the outings here. This repo only holds the page and the published data.

## How it works

```mermaid
flowchart LR
    IG[(Instagram)] --> M["ig_monitor<br>(n8n on k3s)"]
    M -- "git push data/<br>(deploy key)" --> R[this repo, main]
    DEV[You] -- "edit the page" --> R
    R -- "every push" --> A["GitHub Actions<br>pages.yml"]
    A --> P[GitHub Pages]
    P --> B[Browser: index.html + app.js]
    P --> C[Calendar apps: data/salidas.ics]
```

```mermaid
sequenceDiagram
    participant N as ig_monitor publish workflow
    participant G as this repo (main)
    participant A as GitHub Actions
    participant S as GitHub Pages
    participant V as Visitor

    N->>G: commit data/ when outings change (every 30 min at most)
    G->>A: push
    A->>S: deploy the whole repo
    V->>S: GET /
    S-->>V: index.html, app.js, style.css
    V->>S: GET data/outings.json
    S-->>V: outings
    Note over V: app.js renders, groups and filters in the browser
```

There is no build step and no server: the page is plain HTML, CSS and JavaScript, and `app.js` reads `data/outings.json` at load time.

## Files

| Path | Owner | What |
|---|---|---|
| `index.html`, `app.js`, `style.css` | edited here | the page |
| `clubes.html`, `clubes.js` | edited here | the watched accounts by province, and the "missing club" form |
| `forms.js` | edited here | sends the splitforms forms (feedback, missing club) in the background |
| `data/outings.json` | ig_monitor | every outing ever found, upcoming and past |
| `data/salidas.ics` | ig_monitor | iCalendar feed, one event per outing date |
| `data/profiles.json` | ig_monitor | the watched accounts (`username`, `name`, `province`), from ig_monitor's `config/profiles.csv` |
| `data/images/` | ig_monitor | the first image of each outing's post |
| `.github/workflows/pages.yml` | edited here | deploys to Pages on every push to `main` |
| `.github/workflows/notify.yml`, `scripts/notify.mjs` | edited here | emails subscribers about new outings |

Don't edit `data/` by hand: ig_monitor regenerates it from its database on every run and would overwrite the change.

### `data/outings.json`

```json
{
  "outings": [
    {
      "key": "coapalermo|2026-12-06",
      "title": "Salida de observación de aves",
      "dates": ["2026-12-06"],
      "start_time": "08:00",
      "location": "Reserva Ecológica Costanera Sur",
      "details": "Inscripción por mensaje directo",
      "expires_on": "2026-12-06",
      "username": "coapalermo",
      "full_name": "COA Palermo",
      "post_url": "https://www.instagram.com/p/...",
      "published_at": "2026-11-27T13:00:00.000Z",
      "caption": "First 600 characters of the post...",
      "image": "images/<post_id>.jpg"
    }
  ]
}
```

An outing is upcoming while `expires_on` (its last date, or 14 days after the post when it has no date) is today or later in Buenos Aires time; otherwise it shows under "Anteriores".

## The page

```mermaid
flowchart TD
    L[load data/outings.json] --> T{Tab}
    T -- Próximas --> U["expires_on >= today<br>sorted by next date"]
    T -- Anteriores --> PA["expires_on < today<br>newest first"]
    U --> F[filters: text, province, club, when]
    PA --> F2[filters: text, province, club]
    F --> GU["groups: Este fin de semana,<br>Próximos días, Más adelante,<br>Fecha a confirmar"]
    F2 --> GP[groups: by month]
```

- **Buscar:** free text over title, location, details and account.
- **Provincia:** the accounts of one province (from `data/profiles.json`); also narrows the club list.
- **Club:** one Instagram account.
- **Cuándo** (upcoming only): this weekend, next 7 days, next 30 days.
- **Suscribirse al calendario:** a `webcal://` link to `data/salidas.ics`, so phones and calendar apps subscribe instead of downloading once.

Dates are always computed in `America/Argentina/Buenos_Aires`, whatever the visitor's timezone.

## Email alerts

Visitors subscribe with the "Avisos por email" form in the sidebar, which opens a picker of clubs grouped by province. The subscriber list lives in [Buttondown](https://buttondown.com) (username `salidasdeaves`), which handles the confirmation email, unsubscribe links and sending.

Each choice is a Buttondown tag on the subscriber: `todos` (every account, including new ones), `provincia:<province>` (every account of that province, including new ones) or `club:<username>`. Tags are created when first picked. Subscribing again with the same email adds tags; removing them is done in Buttondown. Without JS the form subscribes with `todos`.

```mermaid
sequenceDiagram
    participant N as ig_monitor
    participant G as this repo (main)
    participant A as notify.yml
    participant B as Buttondown
    N->>G: push data/outings.json
    G->>A: push (only when outings.json changed)
    A->>A: scripts/notify.mjs: keys not in the previous commit,<br>still upcoming
    A->>B: POST /v1/emails (one email listing them all)
    B-->>B: send to confirmed subscribers
```

- An outing counts as new when its `key` wasn't in `data/outings.json` at the push's previous commit, and it isn't already past. Several new outings in one push go out as one email.
- The email goes to subscribers with any tag matching one of its outings (an audience filter by tag ID), and each outing's section is wrapped in `{% if '<tag>' in subscriber.tags or ... %}`, so subscribers only see the outings of their clubs.
- Subscribers without tags get nothing: tag them `todos` in Buttondown.
- Setup: create the Buttondown newsletter with username `salidasdeaves` (or change the form's `action` in `index.html`), then add its API key as the `BUTTONDOWN_API_KEY` Actions secret. Without the secret the workflow only prints the email.
- Try it without sending: run the workflow by hand (Actions → Email new outings → Run workflow) with a base commit and "Only print the email" checked, or locally: `DRY_RUN=1 node scripts/notify.mjs <commit>`.

## Working on the page

```fish
python3 -m http.server 8000
```

Then open http://localhost:8000. Pushing to `main` deploys.
