// Command palette: ⌘K / Ctrl K.
(() => {
  const palette = document.querySelector('#palette');
  const input = document.querySelector('#palette-input');
  const list = document.querySelector('#palette-list');
  const message = document.querySelector('#palette-message');
  const opener = document.querySelector('#palette-open');
  const mac = /Mac|iPhone|iPad/.test(navigator.platform);
  opener.querySelector('kbd').textContent = mac ? '⌘K' : 'Ctrl K';

  function go(hash) {
    if (location.hash === hash) document.querySelector(hash)?.scrollIntoView();
    else location.hash = hash;
  }
  const leave = url => () => { window.open(url, '_blank', 'noopener'); };
  const sections = [['Tech stack', '#tech-stack'], ['Open source', '#work'], ['Activity', '#activity'], ['Starred projects', '#starred'], ['About', '#about'], ['Contact', '#contact']];
  const commands = [
    { label: 'Switch theme', words: 'dark light mode color', kind: 'Command', run: () => window.toggleColorMode() },
    { label: 'Open the terminal', words: 'shell console command line ~', kind: 'Command', run: () => window.openTerminal() },
    { label: 'Copy link to this page', words: 'share url address', kind: 'Command', keep: true, run: copyLink },
    { label: 'ansarpour.me', words: 'main site home contact hello email', kind: 'Link', run: () => { location.href = 'https://ansarpour.me/'; } },
    { label: 'GitHub', words: 'code profile', kind: 'Link', run: leave('https://github.com/AmirAnsarpour') },
    { label: 'Telegram', words: 'message chat', kind: 'Link', run: leave('https://t.me/AmirAnsarpour') },
    { label: 'Instagram', words: 'photos', kind: 'Link', run: leave('https://instagram.com/AmirAnsarpour_') },
    { label: 'YouTube', words: 'video', kind: 'Link', run: leave('https://youtube.com/@AmirAnsarpour') }
  ];
  // The year page, if there is one, is linked in the navigation.
  const year = document.querySelector('.topbar nav a[href^="/20"]');
  if (year) commands.unshift({ label: `${year.textContent} in review`, words: 'year busiest streak contributions', kind: 'Page', run: () => { location.href = year.href; } });
  // Only shown when typed in full.
  const secrets = {
    sudo: { label: 'sudo make it work', kind: '???', keep: true, run: () => say('Permission denied. Nice try.') },
    boom: { label: 'Boom', kind: '???', run: () => { window.scrollTo({ top: 0 }); setTimeout(() => window.scatterEye?.(), 500); } },
    fire: { label: 'Set the site on fire', kind: '???', run: () => window.setOnFire() },
    'rm -rf': { label: 'rm -rf /portfolio', kind: '???', keep: true, run: () => say("Deleted. Just kidding, it's on GitHub.") }
  };
  window.setOnFire = () => {
    document.documentElement.classList.add('on-fire');
    setTimeout(() => document.documentElement.classList.remove('on-fire'), 5000);
  };
  let results = [];
  let active = 0;

  function say(text) { message.textContent = text; }
  async function copyLink() {
    try { await navigator.clipboard.writeText(location.href); say('Link copied.'); }
    catch (_) { say('The browser blocked copying. The link is in the address bar.'); }
  }
  function items() {
    const projects = (window.portfolioProjects || []).map(project => ({ label: project.name, words: project.description, kind: 'Project', run: () => { location.href = project.url; } }));
    return projects.concat(sections.map(([label, hash]) => ({ label, words: '', kind: 'Section', run: () => go(hash) })), commands);
  }
  function mark(index) {
    active = index;
    Array.from(list.children).forEach((option, i) => option.setAttribute('aria-selected', String(i === active)));
    const option = list.children[active];
    if (option) { input.setAttribute('aria-activedescendant', option.id); option.scrollIntoView({ block: 'nearest', behavior: 'instant' }); }
    else input.removeAttribute('aria-activedescendant');
  }
  function render() {
    const query = input.value.trim().toLowerCase();
    const rank = item => item.label.toLowerCase().startsWith(query) ? 0 : item.label.toLowerCase().includes(query) ? 1 : 2;
    results = items().filter(item => `${item.label} ${item.words}`.toLowerCase().includes(query));
    if (query) results.sort((a, b) => rank(a) - rank(b));
    if (Object.hasOwn(secrets, query)) results.unshift(secrets[query]);
    say(results.length ? '' : `Nothing found for “${input.value.trim()}”.`);
    list.replaceChildren(...results.map((item, index) => {
      const option = document.createElement('li');
      option.id = `palette-option-${index}`;
      option.setAttribute('role', 'option');
      const label = document.createElement('span');
      label.textContent = item.label;
      const kind = document.createElement('span');
      kind.className = 'palette-kind';
      kind.textContent = item.kind;
      option.append(label, kind);
      option.addEventListener('pointermove', () => { if (active !== index) mark(index); });
      option.addEventListener('click', () => choose(index));
      return option;
    }));
    mark(0);
  }
  function choose(index) {
    const item = results[index];
    if (!item) return;
    if (!item.keep) palette.close();
    item.run();
  }
  function open() {
    if (palette.open) { palette.close(); return; }
    input.value = '';
    render();
    palette.showModal();
    input.focus();
  }

  opener.addEventListener('click', open);
  document.addEventListener('keydown', event => {
    if ((event.metaKey || event.ctrlKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'k') { event.preventDefault(); open(); }
  });
  input.addEventListener('input', render);
  input.addEventListener('keydown', event => {
    if (event.isComposing) return;
    if (event.key === 'Enter') { event.preventDefault(); choose(active); }
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!step || !results.length) return;
    event.preventDefault();
    mark((active + step + results.length) % results.length);
  });
  palette.addEventListener('click', event => { if (event.target === palette) palette.close(); });
})();
