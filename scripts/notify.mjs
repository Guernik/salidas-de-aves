// Emails subscribers about outings that appeared in data/outings.json since a given commit.
// Run by .github/workflows/notify.yml after ig_monitor pushes new data. No dependencies.
//
// Subscribers pick clubs in the site's alerts picker, stored as Buttondown tags: "todos",
// "provincia:<province>" or "club:<username>" (province from data/profiles.json). One email
// goes to every subscriber with a matching tag, and each outing's section is wrapped in a
// Buttondown template condition, so a subscriber only sees the outings of their clubs.
//
//   node scripts/notify.mjs <base-commit>
//
// Env: BUTTONDOWN_API_KEY (without it, or with DRY_RUN=1, the email is only printed),
//      SITE_URL (defaults to https://salidasdeaves.com/).
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const TZ = 'America/Argentina/Buenos_Aires';
const SITE = (process.env.SITE_URL || 'https://salidasdeaves.com/').replace(/\/?$/, '/');
const FILE = 'data/outings.json';
const PROFILES = 'data/profiles.json';
const API = 'https://api.buttondown.com/v1';

const base = process.argv[2];
if (!base || /^0+$/.test(base)) {
  console.log('No base commit to compare with: nothing to do.');
  process.exit(0);
}

function outingsAt(rev) {
  try {
    return JSON.parse(execFileSync('git', ['show', `${rev}:${FILE}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })).outings;
  } catch {
    return null; // the commit or the file isn't there
  }
}

const before = outingsAt(base);
if (!before) {
  console.log(`Can't read ${FILE} at ${base}: skipping rather than announcing every outing.`);
  process.exit(0);
}
const known = new Set(before.map((o) => o.key));
const today = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
const fresh = JSON.parse(readFileSync(FILE, 'utf8'))
  .outings.filter((o) => !known.has(o.key) && o.expires_on >= today)
  .sort((a, b) => (a.dates[0] || '9999').localeCompare(b.dates[0] || '9999'));

if (!fresh.length) {
  console.log('No new upcoming outings.');
  process.exit(0);
}

let provinceOf = new Map();
try {
  provinceOf = new Map(JSON.parse(readFileSync(PROFILES, 'utf8')).profiles.map((p) => [p.username, p.province]));
} catch {
  console.log(`Can't read ${PROFILES}: outings go to "todos" and club subscribers only.`);
}

// The Buttondown tags that get an outing
function tagsFor(o) {
  const province = provinceOf.get(o.username);
  return ['todos', `club:${o.username}`, ...(province ? [`provincia:${province}`] : [])];
}

// Same date wording as the page
const noon = (iso) => new Date(`${iso}T12:00:00Z`);
const fmt = (opts) => new Intl.DateTimeFormat('es-AR', { ...opts, timeZone: 'UTC' });
const fmtWeekday = fmt({ weekday: 'long' });
const fmtMonth = fmt({ month: 'long' });
const cap = (s) => s.charAt(0).toLocaleUpperCase('es') + s.slice(1);
const longDay = (iso) => cap(`${fmtWeekday.format(noon(iso))} ${noon(iso).getUTCDate()} de ${fmtMonth.format(noon(iso))}`);

// Captions come from Instagram: keep markdown characters literal
const md = (s) => String(s ?? '').replace(/([\\`*_\[\]<>])/g, '\\$1').replace(/\s*\n\s*/g, ' ');

function when(o) {
  const days = o.dates.filter((d) => d >= today);
  if (!days.length) return 'Fecha a confirmar';
  return days.map(longDay).join(', ') + (o.start_time ? `, ${o.start_time} h` : '');
}

function section(o) {
  const lines = [`## ${md(o.title)}`, '', `**${when(o)}**`];
  if (o.location) lines.push('', `📍 ${md(o.location)}`);
  if (o.details) lines.push('', md(o.details));
  lines.push('', `Organiza [${md(o.full_name || o.username)}](https://www.instagram.com/${o.username}/) · [Ver publicación en Instagram](${o.post_url})`);
  if (o.image) lines.push('', `![](${SITE}data/${o.image})`);
  return lines.join('\n');
}

// Buttondown templating: the section only renders for subscribers with one of its tags.
// Tags are usernames and province names, never quotes.
function forTags(o, text) {
  const test = tagsFor(o).map((t) => `'${t}' in subscriber.tags`).join(' or ');
  return `{% if ${test} %}\n\n${text}\n\n{% endif %}`;
}

// Subscribers may see only some of the outings, so the wording doesn't count them
const subject = fresh.length === 1 ? `Nueva salida: ${fresh[0].title}` : 'Nuevas salidas de aves';
const body = [
  'Hay salidas nuevas de los clubes que seguís.',
  ...fresh.map((o) => forTags(o, section(o))),
  '---',
  `Las salidas se detectan automáticamente, así que puede haber errores: confirmá fecha, horario e inscripción en la publicación original. Todas las salidas en [Salidas de aves](${SITE}). Para sumar clubes, volvé a suscribirte desde el sitio con el mismo email.`,
].join('\n\n');
const audience = [...new Set(fresh.flatMap(tagsFor))];

const key = process.env.BUTTONDOWN_API_KEY;
if (!key || process.env.DRY_RUN === '1') {
  console.log(`${key ? 'DRY_RUN' : 'No BUTTONDOWN_API_KEY'}: not sending.\n\nTo tags: ${audience.join(', ')}\nSubject: ${subject}\n\n${body}`);
  process.exit(0);
}

async function api(path, options = {}) {
  const res = await fetch(`${API}${path}`, { ...options, headers: { Authorization: `Token ${key}`, 'Content-Type': 'application/json', ...options.headers } });
  const text = await res.text();
  if (!res.ok) {
    console.error(`Buttondown answered ${res.status} to ${path}: ${text}`);
    process.exit(1);
  }
  return JSON.parse(text);
}

// Audience filters take tag IDs. A tag nobody picked yet doesn't exist: nobody to send to.
const tagIds = new Map();
for (let page = 1; ; page++) {
  const data = await api(`/tags?page_size=1000&page=${page}`);
  for (const t of data.results) tagIds.set(t.name, t.id);
  if (!data.next) break;
}
const ids = audience.filter((t) => tagIds.has(t)).map((t) => tagIds.get(t));
if (!ids.length) {
  console.log(`No subscriber has any of the tags ${audience.join(', ')}: not sending.`);
  process.exit(0);
}

await api('/emails', {
  method: 'POST',
  // Buttondown requires this to create an email that sends right away
  headers: { 'X-Buttondown-Live-Dangerously': 'true' },
  body: JSON.stringify({
    subject,
    body,
    status: 'about_to_send',
    filters: { predicate: 'or', groups: [], filters: ids.map((id) => ({ field: 'subscriber.tags', operator: 'contains', value: id })) },
  }),
});
console.log(`Sent "${subject}" to ${audience.filter((t) => tagIds.has(t)).join(', ')} (${fresh.map((o) => o.key).join(', ')}).`);
