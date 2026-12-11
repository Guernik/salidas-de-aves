// Lists the watched accounts from data/profiles.json (written by the ig-monitor publish
// workflow), grouped by province, and sends the "missing club" form.
const $ = (sel, root = document) => root.querySelector(sel);
const byName = (a, b) => a.localeCompare(b, 'es');
const OTHER = 'Otras cuentas'; // accounts without a province, listed last

function render(profiles) {
  const groups = new Map();
  for (const p of profiles) {
    const key = p.province || OTHER;
    groups.set(key, [...(groups.get(key) ?? []), p]);
  }
  const names = [...groups.keys()].filter((k) => k !== OTHER).sort(byName);
  if (groups.has(OTHER)) names.push(OTHER);

  const provinces = names.filter((k) => k !== OTHER).length;
  $('#clubs-count').textContent = `Seguimos ${profiles.length} cuentas de ${provinces} ${provinces === 1 ? 'provincia' : 'provincias'}.`;
  $('#clubs').replaceChildren(...names.map((name) => {
    const section = document.createElement('section');
    section.className = 'clubs-province';
    const h3 = document.createElement('h3');
    h3.textContent = `${name} (${groups.get(name).length})`;
    const ul = document.createElement('ul');
    ul.className = 'clubs-list';
    ul.append(...groups.get(name).sort((a, b) => byName(a.name, b.name)).map((p) => {
      const li = document.createElement('li');
      const a = document.createElement('a');
      a.href = `https://www.instagram.com/${encodeURIComponent(p.username)}/`;
      a.target = '_blank';
      a.rel = 'noopener';
      a.textContent = `@${p.username}`;
      li.append(p.name, ' ', a);
      return li;
    }));
    section.append(h3, ul);
    return section;
  }));
}

sendInBackground($('.feedback-form'), '¡Gracias! Lo vamos a revisar.');
fetch('data/profiles.json', { cache: 'no-cache' })
  .then((res) => {
    if (!res.ok) throw new Error(res.status);
    return res.json();
  })
  .then((data) => render(data.profiles))
  .catch(() => ($('#clubs-count').textContent = 'No se pudo cargar la lista de clubes. Probá de nuevo en un rato.'));
