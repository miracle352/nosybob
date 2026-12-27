const m = document.querySelector('main'),
  api = async (method, path, body) => {
    const r = await fetch(path, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
    return [r.ok, await r.json()];
  };
const el = (tag, text, cls) => {
  const e = document.createElement(tag);
  if (text) e.textContent = text;
  if (cls) e.className = cls;
  return e;
};
const LOCK =
  '<svg class="lock" viewBox="0 0 84 104" aria-hidden="true"><path d="M24 48V32a18 18 0 0 1 36 0v16" fill="none" stroke="#8d0a35" stroke-width="9"/><path d="M42 102C10 80 2 66 2 55a19 19 0 0 1 40-6 19 19 0 0 1 40 6c0 11-8 25-40 47z" fill="#ffe27a" stroke="#8d0a35" stroke-width="4"/><path d="M42 62a7 7 0 0 1 4 13l3 12H35l3-12a7 7 0 0 1 4-13z" fill="#8d0a35"/></svg>';
async function show() {
  const [ok, list] = await api('GET', '/notes');
  if (!ok) {
    m.innerHTML = `<div class="book shut"><div><h1>Dear Diary</h1><p class="tag">Say anything. Nobody else reads this.</p></div><form class="plate"><label>Email <input type="email" name="email" required></label><label>Password <input type="password" name="password" required></label><button>Sign up</button></form>${LOCK}</div>`;
    m.querySelector('form').onsubmit = async e => {
      e.preventDefault();
      await api('POST', '/signup', Object.fromEntries(new FormData(e.target)));
      show();
    };
    return;
  }
  m.innerHTML =
    '<div class="book open"><section class="leaf left"></section><section class="leaf right"><h2>Dear Diary,</h2><form><textarea name="text" aria-label="Today" placeholder="What happened today?"></textarea><button>Save</button></form><ul></ul></section></div>';
  for (const n of list) {
    const li = el('li'),
      a = el('a', n.text);
    a.href = '#' + n.id;
    li.append(a);
    m.querySelector('ul').append(li);
  }
  m.querySelector('form').onsubmit = async e => {
    e.preventDefault();
    const [, n] = await api('POST', '/notes', Object.fromEntries(new FormData(e.target)));
    location.hash = n.id;
    show();
  };
  const left = m.querySelector('.left'),
    id = location.hash.slice(1),
    now = new Date();
  if (id) {
    const [, n] = await api('GET', '/notes/' + id);
    left.append(el('h2', `Page ${id}`), el('p', n.text, 'read'));
  } else
    left.append(
      el('h2', now.toLocaleDateString('en', { weekday: 'long' })),
      el('div', String(now.getDate()), 'day'),
      el('h2', now.toLocaleDateString('en', { month: 'long', year: 'numeric' })),
    );
}
addEventListener('hashchange', show);
show();
