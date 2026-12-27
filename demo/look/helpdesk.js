const $ = id => document.getElementById(id),
  list = $('list'),
  f = $('f'),
  raise = $('raise');
async function load() {
  const r = await fetch('/api/tickets');
  if (!r.ok) {
    location.href = '/';
    return;
  }
  const all = await r.json();
  $('count').textContent = String(all.length).padStart(3, '0');
  $('none').hidden = all.length > 0;
  list.replaceChildren(
    ...all.map(t => {
      const li = document.createElement('li'),
        n = document.createElement('b'),
        p = document.createElement('span');
      n.textContent = String(t.id).padStart(3, '0');
      p.textContent = t.text;
      li.append(n, p);
      return li;
    }),
  );
}
raise.onclick = () => {
  f.hidden = false;
  raise.hidden = true;
  $('t').focus();
};
f.onsubmit = async e => {
  e.preventDefault();
  await fetch('/api/tickets', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text: $('t').value }),
  });
  f.reset();
  f.hidden = true;
  raise.hidden = false;
  load();
};
load();
