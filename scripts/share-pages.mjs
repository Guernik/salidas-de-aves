// Writes one small page per outing, s/<slug>.html, for sharing. Run by
// .github/workflows/pages.yml before deploying; s/ is generated, not committed.
//
//   node scripts/share-pages.mjs
//
// WhatsApp and other apps build their link preview from the page's Open Graph tags
// without running JavaScript, and the site has a single index.html. These pages carry
// each outing's title, date and flyer, then send visitors on to the site with the
// outing open (?salida=<key>). Env: SITE_URL (defaults to https://salidasdeaves.com/).
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { longDay } from './dates.mjs';

const SITE = (process.env.SITE_URL || 'https://salidasdeaves.com/').replace(/\/?$/, '/');
const DIR = 's';

// Same as shareSlug() in app.js
const slug = (key) => key.replace(/[^\w-]+/g, '-');
const html = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function when(o) {
  const day = o.dates.length ? longDay(o.dates[0]) : 'Fecha a confirmar';
  return o.start_time ? `${day}, ${o.start_time} h` : day;
}

const outings = JSON.parse(readFileSync('data/outings.json', 'utf8')).outings;
rmSync(DIR, { recursive: true, force: true });
mkdirSync(DIR);

for (const o of outings) {
  const title = o.title || 'Salida de observación de aves';
  const description = [when(o), o.location, `Organiza @${o.username}`].filter(Boolean).join(' · ');
  const target = `${SITE}?salida=${encodeURIComponent(o.key)}`;
  const tags = [
    `<meta property="og:site_name" content="Salidas de aves">`,
    `<meta property="og:type" content="article">`,
    `<meta property="og:title" content="${html(title)}">`,
    `<meta property="og:description" content="${html(description)}">`,
    `<meta property="og:url" content="${SITE}${DIR}/${slug(o.key)}">`,
    ...(o.image ? [`<meta property="og:image" content="${SITE}data/${html(o.image)}">`, `<meta name="twitter:card" content="summary_large_image">`] : []),
  ];
  writeFileSync(`${DIR}/${slug(o.key)}.html`, `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${html(title)} · Salidas de aves</title>
  <meta name="description" content="${html(description)}">
  ${tags.join('\n  ')}
  <link rel="canonical" href="${html(target)}">
  <meta http-equiv="refresh" content="0; url=${html(target)}">
</head>
<body>
  <p><a href="${html(target)}">Ver la salida en Salidas de aves</a></p>
</body>
</html>
`);
}
console.log(`Wrote ${outings.length} pages to ${DIR}/.`);
