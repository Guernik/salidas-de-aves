// Renders data/outings.json and data/profiles.json (written by the ig-monitor publish workflow). No build step.
const TZ = 'America/Argentina/Buenos_Aires';
const UTC_OFFSET_H = 3; // Argentina has no DST
const DAY_MS = 86400000;

const $ = (sel, root = document) => root.querySelector(sel);

// YYYY-MM-DD in Buenos Aires, regardless of the visitor's timezone
const today = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
const noon = (iso) => new Date(`${iso}T12:00:00Z`);
const addDays = (iso, n) => new Date(noon(iso).getTime() + n * DAY_MS).toISOString().slice(0, 10);
const weekday = (iso) => noon(iso).getUTCDay(); // 0 = domingo

const fmt = (opts) => new Intl.DateTimeFormat('es-AR', { ...opts, timeZone: 'UTC' });
const fmtShort = fmt({ weekday: 'short', day: 'numeric', month: 'short' });
const fmtWeekday = fmt({ weekday: 'long' });
const fmtMonth = fmt({ month: 'long' });
const cap = (s) => s.charAt(0).toLocaleUpperCase('es') + s.slice(1);
const shortDay = (iso) => fmtShort.format(noon(iso));
function longDay(iso) {
  const d = noon(iso);
  const year = iso.slice(0, 4) === today.slice(0, 4) ? '' : ` de ${iso.slice(0, 4)}`;
  return cap(`${fmtWeekday.format(d)} ${d.getUTCDate()} de ${fmtMonth.format(d)}${year}`);
}

// Shared links go to s/<slug>.html (scripts/share-pages.mjs), whose link preview shows the
// flyer, then on to ?salida=<key>, which opens the outing here
const shareSlug = (key) => key.replace(/[^\w-]+/g, '-');
const LINK_PARAM = 'salida';

// "¿No es una salida?" reports go to ig-monitor, which tells the admin
const REPORT_URL = 'https://ig-monitor.hackwhite.com/webhook/ig-monitor/report';
const REPORTED_KEY = 'reported';

// Remembered grid/list choice and reported outings; storage can be unavailable (private mode, blocked)
const LAYOUT_KEY = 'layout';
function savedLayout() {
  try {
    return localStorage.getItem(LAYOUT_KEY) === 'list' ? 'list' : 'grid';
  } catch {
    return 'grid';
  }
}

function reportedKeys() {
  try {
    return new Set(JSON.parse(localStorage.getItem(REPORTED_KEY)) ?? []);
  } catch {
    return new Set();
  }
}

function saveReported(keys) {
  try {
    localStorage.setItem(REPORTED_KEY, JSON.stringify([...keys]));
  } catch {}
}
const markReported = (key) => saveReported(reportedKeys().add(key));
function unmarkReported(key) {
  const keys = reportedKeys();
  keys.delete(key);
  saveReported(keys);
}

const state = {
  view: 'upcoming',
  layout: savedLayout(),
  outings: [],
  profiles: [], // watched accounts: { username, name, province }
  provinceOf: new Map(), // username -> province
  day: null, // YYYY-MM-DD picked on the calendar
  month: today.slice(0, 7), // YYYY-MM shown on the calendar
};

// Saturday and Sunday of this weekend (on a Sunday, today only)
function weekend() {
  const wd = weekday(today);
  if (wd === 0) return [today, today];
  const sat = addDays(today, 6 - wd);
  return [sat, addDays(sat, 1)];
}

const isUpcoming = (o) => o.expires_on >= today;
const inView = (o, view) => (view === 'upcoming') === isUpcoming(o);
// The dates that matter in a view
const viewDates = (o, view) => (view === 'upcoming' ? o.dates.filter((d) => d >= today) : o.dates);

function matchesFilters(o, view) {
  const q = $('#q').value.trim().toLocaleLowerCase('es');
  const province = $('#province').value;
  if (province && state.provinceOf.get(o.username) !== province) return false;
  const club = $('#club').value;
  if (club && o.username !== club) return false;
  if (q) {
    const text = [o.title, o.location, o.details, o.username, o.full_name].filter(Boolean).join(' ').toLocaleLowerCase('es');
    if (!text.includes(q)) return false;
  }
  const when = view === 'upcoming' ? $('#when').value : '';
  if (when) {
    const dates = viewDates(o, view);
    if (when === 'weekend') {
      const [sat, sun] = weekend();
      return dates.some((d) => d >= sat && d <= sun);
    }
    return dates.some((d) => d <= addDays(today, Number(when)));
  }
  return true;
}

// The date an outing is listed under, or null when it has none
function listedDate(o, view) {
  if (state.day) return state.day;
  const dates = viewDates(o, view);
  return (view === 'upcoming' ? dates[0] : dates.at(-1)) ?? null;
}

function groups(list, view) {
  const byDay = new Map();
  for (const o of list) {
    const d = listedDate(o, view);
    byDay.set(d, [...(byDay.get(d) ?? []), o]);
  }
  const days = [...byDay.keys()].filter(Boolean).sort();
  if (view === 'past') days.reverse();
  if (byDay.has(null)) days.push(null);
  const byTime = (a, b) => (a.start_time ?? '99').localeCompare(b.start_time ?? '99');
  return days.map((d) => [d, byDay.get(d).sort(byTime)]);
}

function relative(iso, view) {
  if (view !== 'upcoming' || !iso) return '';
  if (iso === today) return 'hoy';
  if (iso === addDays(today, 1)) return 'mañana';
  const [sat, sun] = weekend();
  return iso >= sat && iso <= sun ? 'este finde' : '';
}

// Stable small tilt per flyer, so the page looks pasted in by hand
function tilt(key) {
  let h = 0;
  for (const c of key) h = (h * 31 + c.charCodeAt(0)) | 0;
  return `${((Math.abs(h) % 9) - 4) / 2}deg`;
}

const mapsUrl = (q) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;

// iCalendar for one outing, same shape as data/salidas.ics (3 h events, UTC times)
function ics(o, dates) {
  const esc = (s) => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  const fold = (line) => line.match(/.{1,60}/gu).join('\r\n ');
  const stamp = (ms) => new Date(ms).toISOString().replace(/[-:]|\.\d+/g, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//salidas-de-aves//web//ES', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
  for (const d of dates) {
    const [y, m, day] = d.split('-').map(Number);
    lines.push('BEGIN:VEVENT', `UID:${o.key.replace(/[^\w.-]+/g, '-')}-${d}@salidas-de-aves`, `DTSTAMP:${stamp(Date.now())}`);
    if (o.start_time) {
      const [hh, mm] = o.start_time.split(':').map(Number);
      const start = Date.UTC(y, m - 1, day, hh + UTC_OFFSET_H, mm);
      lines.push(`DTSTART:${stamp(start)}`, `DTEND:${stamp(start + 3 * 3600000)}`);
    } else {
      lines.push(`DTSTART;VALUE=DATE:${d.replace(/-/g, '')}`, `DTEND;VALUE=DATE:${addDays(d, 1).replace(/-/g, '')}`);
    }
    lines.push(`SUMMARY:${esc(`${o.title || 'Salida de observación de aves'} (@${o.username})`)}`);
    if (o.location) lines.push(`LOCATION:${esc(o.location)}`);
    lines.push(`DESCRIPTION:${esc([o.details, `Publicación: ${o.post_url}`].filter(Boolean).join('\n'))}`, `URL:${o.post_url}`, 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n');
}

// The full details of an outing: same block in list rows and in the detail dialog
function info(o, listed, view) {
  const node = $('#info').content.firstElementChild.cloneNode(true);
  const fill = (sel, text) => (text ? ($(sel, node).textContent = text) : $(sel, node).remove());

  $('.title', node).textContent = o.title || 'Salida de observación de aves';
  fill('.where', o.location);
  fill('.note', o.details);
  const others = o.dates.filter((d) => d !== listed && (view === 'past' || d >= today));
  fill('.also', others.length ? `También ${others.map(shortDay).join(', ')}` : '');

  const account = $('.account', node);
  account.href = `https://www.instagram.com/${encodeURIComponent(o.username)}/`;
  account.textContent = `@${o.username}`;
  if (o.full_name) account.title = o.full_name;
  if (o.location) $('.maps', node).href = mapsUrl(o.location);
  else $('.maps', node).remove();
  const dates = viewDates(o, view);
  if (dates.length) {
    const link = $('.ics', node);
    link.href = `data:text/calendar;charset=utf-8,${encodeURIComponent(ics(o, dates))}`;
    link.download = `salida-${o.username}-${dates[0]}.ics`;
    link.title = 'Agregar esta salida a tu calendario';
  } else {
    $('.ics', node).remove();
  }
  $('.post', node).href = o.post_url;
  if (o.caption) $('.caption p', node).textContent = o.caption;
  else $('.caption', node).remove();

  setupShare($('.share', node), o, listed);

  const report = $('.report', node);
  const thanks = 'Gracias, lo vamos a revisar.';
  if (reportedKeys().has(o.key)) report.textContent = thanks;
  else {
    $('button', report).addEventListener('click', () => {
      markReported(o.key);
      report.textContent = thanks;
      // Form-encoded, so no CORS preflight. Not sendBeacon: it sends cookies, and n8n's
      // CORS headers don't allow credentials, so browsers flag the response as a network error.
      // keepalive: the report still goes out if the page is closed right after.
      fetch(REPORT_URL, { method: 'POST', body: new URLSearchParams({ key: o.key }), credentials: 'omit', keepalive: true })
        .then((res) => {
          if (!res.ok) throw new Error(res.status);
        })
        .catch(() => {
          unmarkReported(o.key);
          report.textContent = 'No se pudo enviar. Probá de nuevo en un rato.';
        });
    });
  }
  return node;
}

// The phone's share sheet (WhatsApp, etc.) when there is one; otherwise WhatsApp's web
// link and a copy button. The link previews with the flyer (see shareSlug).
function setupShare(box, o, listed) {
  const url = new URL(`s/${shareSlug(o.key)}`, location.href).href;
  const day = listed ? longDay(listed) : 'Fecha a confirmar';
  const text = [o.title || 'Salida de observación de aves', o.start_time ? `${day}, ${o.start_time} h` : day, o.location].filter(Boolean).join('\n');

  if (navigator.share) {
    $('.whatsapp', box).remove();
    $('.copy', box).remove();
    $('.native', box).addEventListener('click', () => {
      navigator.share({ text, url }).catch(() => {}); // cancelled by the visitor
    });
    return;
  }
  $('.native', box).remove();
  $('.whatsapp', box).href = `https://wa.me/?text=${encodeURIComponent(`${text}\n${url}`)}`;
  const copy = $('.copy', box);
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(url);
      copy.textContent = '¡Enlace copiado!';
    } catch {
      copy.textContent = 'No se pudo copiar';
    }
    setTimeout(() => (copy.textContent = 'Copiar enlace'), 2500);
  });
}

// A shared link (?salida=<key>) opens that outing, in the tab it belongs to
function openLinked() {
  const key = new URLSearchParams(location.search).get(LINK_PARAM);
  const o = key && state.outings.find((x) => x.key === key);
  if (!o) return;
  const view = isUpcoming(o) ? 'upcoming' : 'past';
  if (view !== state.view) setView(view);
  const dates = viewDates(o, view);
  openDetail(o, (view === 'upcoming' ? dates[0] : dates.at(-1)) ?? null, view);
}

function setTime(el, o) {
  if (o.start_time) el.textContent = o.start_time;
  else {
    el.textContent = 'sin hora';
    el.classList.add('unknown');
  }
}

function row(o, listed, view) {
  const node = $('#row').content.firstElementChild.cloneNode(true);
  setTime($('.time', node), o);
  const flyer = $('.flyer', node);
  node.insertBefore(info(o, listed, view), flyer);
  if (o.image) {
    $('img', flyer).src = `data/${o.image}`;
    flyer.setAttribute('aria-label', `Ver el flyer de @${o.username} en grande`);
    flyer.style.setProperty('--tilt', tilt(o.key));
    flyer.addEventListener('click', () => openViewer(o));
  } else {
    flyer.remove();
  }
  return node;
}

function card(o, listed, view) {
  const node = $('#card').content.firstElementChild.cloneNode(true);
  setTime($('.time', node), o);
  $('.account', node).textContent = `@${o.username}`;
  $('.title', node).textContent = o.title || 'Salida de observación de aves';
  if (o.location) $('.where', node).textContent = o.location;
  else $('.where', node).remove();
  const img = $('.card-img img', node);
  if (o.image) img.src = `data/${o.image}`;
  else img.remove();
  $('.card-open', node).addEventListener('click', () => openDetail(o, listed, view));
  return node;
}

function openDetail(o, listed, view) {
  const dialog = $('#detail');
  const body = $('#detail-body').content.firstElementChild.cloneNode(true);
  const img = $('.detail-img', body);
  if (o.image) {
    img.src = `data/${o.image}`;
    img.alt = `Flyer de @${o.username}`;
  } else {
    img.remove();
  }
  const day = listed ? longDay(listed) : view === 'upcoming' ? 'Fecha a confirmar' : 'Sin fecha';
  $('.detail-when', body).textContent = o.start_time ? `${day} · ${o.start_time} h` : day;
  const text = info(o, listed, view);
  // The popup skips the AI summary and keeps the share buttons in view, pinned to its bottom
  $('.note', text)?.remove();
  $('.detail-actions', dialog).replaceChildren($('.share', text));
  $('.detail-text', body).append(text);
  $('.detail-slot', dialog).replaceChildren(body);
  dialog.setAttribute('aria-label', o.title || 'Salida de observación de aves');
  dialog.showModal();
  dialog.scrollTop = 0;
}

function openViewer(o) {
  const dialog = $('#viewer');
  $('img', dialog).src = `data/${o.image}`;
  $('img', dialog).alt = `Flyer de @${o.username}`;
  $('.post', dialog).href = o.post_url;
  dialog.showModal();
}

function dayPages(shown, view) {
  return groups(shown, view).map(([d, items]) => {
    const page = $('#day').content.firstElementChild.cloneNode(true);
    $('h2', page).textContent = d ? longDay(d) : view === 'upcoming' ? 'Fecha a confirmar' : 'Sin fecha';
    const rel = relative(d, view);
    if (rel) $('.rel', page).textContent = rel;
    else $('.rel', page).remove();
    $('.n', page).textContent = `${items.length} ${items.length === 1 ? 'salida' : 'salidas'}`;
    const make = state.layout === 'grid' ? card : row;
    $('.items', page).classList.add(state.layout === 'grid' ? 'cards' : 'rows');
    $('.items', page).append(...items.map((o) => make(o, d, view)));
    return page;
  });
}

function renderList(shown, poolSize) {
  const list = $('#list');
  list.replaceChildren(...dayPages(shown, state.view));
  list.classList.toggle('grid', state.layout === 'grid');
  if (!shown.length) {
    const p = document.createElement('p');
    p.className = 'empty hand';
    p.textContent = poolSize ? 'ninguna salida coincide con los filtros' : 'todavía no hay salidas para mostrar';
    list.append(p);
  }
  // With nothing upcoming, offer the past outings
  if (state.view === 'upcoming' && !poolSize && state.outings.some((o) => inView(o, 'past'))) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn see-past';
    b.textContent = 'Ver salidas anteriores';
    b.addEventListener('click', () => setView('past'));
    list.append(b);
  }
}

function renderCount(shown, poolSize) {
  const count = $('#count');
  const noun = state.view === 'upcoming' ? ['salida próxima', 'salidas próximas'] : ['salida anterior', 'salidas anteriores'];
  count.textContent = shown.length === poolSize
    ? `${poolSize} ${noun[poolSize === 1 ? 0 : 1]}`
    : `${shown.length} de ${poolSize} ${noun[1]}`;
  if (state.day) {
    count.append(` · solo el ${shortDay(state.day)} `);
    const all = document.createElement('button');
    all.type = 'button';
    all.className = 'link';
    all.textContent = 'Ver todas';
    all.addEventListener('click', () => {
      state.day = null;
      render();
    });
    count.append(all);
  }
}

function renderCalendar(filtered) {
  const perDay = new Map();
  for (const o of filtered) for (const d of viewDates(o, state.view)) perDay.set(d, (perDay.get(d) ?? 0) + 1);

  const first = `${state.month}-01`;
  const d0 = noon(first);
  $('#cal-title').textContent = cap(`${fmtMonth.format(d0)}${state.month.slice(0, 4) === today.slice(0, 4) ? '' : ` ${state.month.slice(0, 4)}`}`);
  const grid = $('#cal-days');
  grid.replaceChildren();
  const lead = (weekday(first) + 6) % 7; // weeks start on Monday
  for (let i = 0; i < lead; i++) grid.append(document.createElement('span'));
  for (let d = first; d.startsWith(state.month); d = addDays(d, 1)) {
    const n = perDay.get(d);
    const label = String(Number(d.slice(8)));
    let cell;
    if (n) {
      cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'outing';
      cell.setAttribute('aria-pressed', String(state.day === d));
      cell.setAttribute('aria-label', `${longDay(d)}: ${n} ${n === 1 ? 'salida' : 'salidas'}`);
      cell.addEventListener('click', () => {
        state.day = state.day === d ? null : d;
        render();
        if (state.day && matchMedia('(max-width: 899px)').matches) $('#list').scrollIntoView({ behavior: 'smooth' });
      });
    } else {
      cell = document.createElement('span');
      if (d < today) cell.className = 'past';
    }
    if (d === today) cell.classList.add('today');
    cell.textContent = label;
    grid.append(cell);
  }
}

function render() {
  const pool = state.outings.filter((o) => inView(o, state.view));
  const filtered = pool.filter((o) => matchesFilters(o, state.view));
  const shown = state.day ? filtered.filter((o) => o.dates.includes(state.day)) : filtered;
  renderList(shown, pool.length);
  renderCount(shown, pool.length);
  renderCalendar(filtered);
  $('#when-field').hidden = state.view !== 'upcoming';
}

function setView(view) {
  state.view = view;
  state.day = null;
  // Past view opens on the month of the latest past outing
  const latest = view === 'past' ? state.outings.filter((o) => inView(o, view)).flatMap((o) => o.dates).sort().at(-1) : null;
  state.month = (latest ?? today).slice(0, 7);
  document.querySelectorAll('.tab').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === view)));
  render();
}

function setLayout(layout) {
  state.layout = layout;
  try {
    localStorage.setItem(LAYOUT_KEY, layout);
  } catch {}
  document.querySelectorAll('[data-layout]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.layout === layout)));
  render();
}

function shiftMonth(n) {
  const [y, m] = state.month.split('-').map(Number);
  state.month = new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
  render();
}

const byName = (a, b) => a.localeCompare(b, 'es');

// Provinces with watched accounts, alphabetically; accounts without one are left out
function provinces() {
  const names = new Set(state.profiles.map((p) => p.province).filter(Boolean));
  return [...names].sort(byName);
}

// The club filter lists the accounts with outings, only those of the chosen province
function fillClubs() {
  const select = $('#club');
  const province = $('#province').value;
  const current = select.value;
  const clubs = [...new Set(state.outings.map((o) => o.username))]
    .filter((u) => !province || state.provinceOf.get(u) === province)
    .sort(byName);
  select.replaceChildren(new Option('Todos los clubes', ''), ...clubs.map((u) => new Option(`@${u}`, u)));
  select.value = clubs.includes(current) ? current : '';
}

async function main() {
  sendInBackground($('.feedback-form'), '¡Gracias! ¡Tu mensaje llegó volando!');
  // webcal:// makes phones and calendar apps offer to subscribe instead of downloading
  const webcal = new URL('data/salidas.ics', location.href).href.replace(/^https?:/, 'webcal:');
  document.querySelectorAll('.subscribe').forEach((a) => (a.href = webcal));

  for (const dialog of [$('#viewer'), $('#detail')]) {
    dialog.querySelectorAll('.close, .close-x').forEach((b) => b.addEventListener('click', () => dialog.close()));
    dialog.addEventListener('click', (e) => e.target === dialog && dialog.close());
  }
  // Closing a shared outing leaves a plain URL, so reloading doesn't open it again
  $('#detail').addEventListener('close', () => {
    const url = new URL(location.href);
    if (url.searchParams.has(LINK_PARAM)) {
      url.searchParams.delete(LINK_PARAM);
      history.replaceState(null, '', url);
    }
  });
  document.querySelectorAll('[data-layout]').forEach((b) => {
    b.setAttribute('aria-pressed', String(b.dataset.layout === state.layout));
    b.addEventListener('click', () => setLayout(b.dataset.layout));
  });

  // Both requests at once. Without profiles the page still works, with no province filter.
  const profiles = fetch('data/profiles.json', { cache: 'no-cache' })
    .then((res) => (res.ok ? res.json() : { profiles: [] }))
    .then((data) => data.profiles)
    .catch(() => []);
  try {
    const res = await fetch('data/outings.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error(res.status);
    state.outings = (await res.json()).outings;
    const modified = res.headers.get('last-modified');
    if (modified) {
      $('#updated').textContent = `Actualizado: ${new Date(modified).toLocaleString('es-AR', { timeZone: TZ, dateStyle: 'long', timeStyle: 'short' })}`;
    }
  } catch {
    $('#list').innerHTML = '<p class="empty hand">no se pudieron cargar las salidas: probá de nuevo en un rato</p>';
    return;
  }

  state.profiles = await profiles;
  state.provinceOf = new Map(state.profiles.map((p) => [p.username, p.province]));
  $('#province').append(...provinces().map((p) => new Option(p, p)));
  $('#province').closest('.field').hidden = !state.profiles.length;
  fillClubs();

  document.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => setView(b.dataset.view)));
  $('#province').addEventListener('input', () => {
    fillClubs();
    render();
  });
  for (const id of ['#q', '#club', '#when']) $(id).addEventListener('input', render);
  $('#prev-month').addEventListener('click', () => shiftMonth(-1));
  $('#next-month').addEventListener('click', () => shiftMonth(1));
  render();
  openLinked();
}

main();
