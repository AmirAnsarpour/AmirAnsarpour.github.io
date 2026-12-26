// A small terminal. Opens with ~ and only knows this site.
(() => {
  const dialog = document.querySelector('#terminal');
  const output = document.querySelector('#terminal-output');
  const input = document.querySelector('#terminal-input');
  const sections = { stack: '#tech-stack', work: '#work', activity: '#activity', starred: '#starred', about: '#about', contact: '#contact' };
  const links = { github: 'https://github.com/AmirAnsarpour', telegram: 'https://t.me/AmirAnsarpour', instagram: 'https://instagram.com/AmirAnsarpour_', youtube: 'https://youtube.com/@AmirAnsarpour', 'ansarpour.me': 'https://ansarpour.me/' };
  const projects = () => window.portfolioProjects || [];
  const history = [];
  let recall = 0;

  function print(text, className = '') {
    const line = document.createElement('p');
    line.className = className;
    line.textContent = text;
    output.append(line);
  }
  const pad = (rows, gap = 2) => {
    const width = Math.max(...rows.map(row => row[0].length)) + gap;
    return rows.map(([name, text]) => name.padEnd(width) + text).join('\n');
  };
  const tidy = name => name.toLowerCase().replace(/^\.?\/|\/$/g, '').replace(/^projects\//, '');
  const findProject = name => projects().find(project => project.name.toLowerCase() === tidy(name)) || projects().find(project => name && project.name.toLowerCase().startsWith(tidy(name)));

  const commands = {
    help: ['this list', () => print(pad(Object.entries(commands).filter(([, command]) => command[0]).map(([name, command]) => [name, command[0]])))],
    ls: ['list projects, sections or links', where => {
      const place = tidy(where || '');
      if (place === 'sections') print(Object.keys(sections).join('  '));
      else if (place === 'links') print(Object.keys(links).join('  '));
      else if (place && place !== 'projects' && place !== '.' && place !== '~') print(`ls: ${where}: no such directory`);
      else {
        print(projects().length ? pad(projects().map(project => [`${project.name}/`, project.status]), 3) : 'No projects loaded. Is the network down?');
        if (!place || place !== 'projects') print('sections/  links/', 'terminal-quiet');
      }
    }],
    open: ['go to a project, section or link', name => {
      if (!name) { print('open what? Try: open finely'); return; }
      const key = tidy(name).replace(/^(sections|links)\//, '');
      if (Object.hasOwn(sections, key)) { dialog.close(); if (location.hash === sections[key]) document.querySelector(sections[key]).scrollIntoView(); else location.hash = sections[key]; return; }
      if (Object.hasOwn(links, key)) { print(`Opening ${links[key]}`); window.open(links[key], '_blank', 'noopener'); return; }
      const year = document.querySelector(`.topbar nav a[href="/${CSS.escape(key)}/"]`);
      if (year) { location.href = year.href; return; }
      const project = findProject(name);
      if (!project) { print(`open: ${name}: not found. Try ls.`); return; }
      print(`Opening ${project.name}…`);
      location.href = project.url;
    }],
    cat: ['read about a project', name => {
      const project = name && findProject(name);
      if (!project) { print(name ? `cat: ${name}: no such file` : 'meow'); return; }
      print(`${project.name}\n${project.description || 'No description.'}\n\n${pad([['status', project.status], ['language', project.language || 'none'], ['stars', String(project.stars)], ['code', project.github]])}`);
    }],
    theme: ['switch between light and dark', () => { window.toggleColorMode(); print('Done.'); }],
    date: ['the time in Tehran', () => print(new Date().toLocaleString('en-GB', { timeZone: 'Asia/Tehran', dateStyle: 'full', timeStyle: 'short' }))],
    clear: ['clear the screen', () => output.replaceChildren()],
    exit: ['close the terminal', () => dialog.close()],
    // The rest are not in help.
    whoami: ['', () => print('A visitor. A curious one.')],
    pwd: ['', () => print('/home/amir/projects')],
    cd: ['', () => print('There is only one directory here. Try open.')],
    echo: ['', (...words) => print(words.join(' '))],
    sudo: ['', () => print('Permission denied. Nice try.')],
    rm: ['', () => print("Deleted. Just kidding, it's on GitHub.")],
    vim: ['', () => print('You would never get out.')],
    boom: ['', () => { dialog.close(); window.scrollTo({ top: 0 }); setTimeout(() => window.scatterEye?.(), 500); }],
    fire: ['', () => { dialog.close(); window.setOnFire(); }]
  };

  function run(line) {
    print(`~ ${line}`, 'terminal-echo');
    const [name, ...words] = line.trim().split(/\s+/);
    if (!name) return;
    history.push(line.trim());
    recall = history.length;
    const key = name.toLowerCase();
    if (Object.hasOwn(commands, key)) commands[key][1](...words);
    else print(`${name}: command not found. Try help.`);
    output.scrollTop = output.scrollHeight;
  }
  function complete() {
    const [first, ...rest] = input.value.split(' ');
    const last = rest.length ? rest[rest.length - 1] : first;
    const names = rest.length ? [...projects().map(project => project.name), ...Object.keys(sections), ...Object.keys(links)] : Object.keys(commands).filter(name => commands[name][0]);
    const matches = names.filter(name => name.toLowerCase().startsWith(last.toLowerCase()));
    if (matches.length === 1) input.value = rest.length ? [first, ...rest.slice(0, -1), matches[0]].join(' ') : `${matches[0]} `;
    else if (matches.length) { print(matches.join('  '), 'terminal-quiet'); output.scrollTop = output.scrollHeight; }
  }
  function open() {
    if (dialog.open) { dialog.close(); return; }
    if (document.querySelector('dialog[open]')) return;
    if (!output.children.length) print('amiransarpour.ir. Type help, or ls to look around.');
    input.value = '';
    dialog.showModal();
    input.focus();
  }
  window.openTerminal = open;

  document.addEventListener('keydown', event => {
    if (event.metaKey || event.ctrlKey || event.altKey || event.isComposing) return;
    // The key is the same on a Persian layout, but it types something else.
    if (event.key !== '~' && event.code !== 'Backquote') return;
    if (event.target.matches('input:not(#terminal-input), textarea')) return;
    event.preventDefault();
    open();
  });
  dialog.querySelector('form').addEventListener('submit', event => {
    event.preventDefault();
    const line = input.value;
    input.value = '';
    run(line);
  });
  input.addEventListener('keydown', event => {
    if (event.key === 'Tab' && !event.shiftKey && input.value.trim()) { event.preventDefault(); complete(); return; }
    const move = { ArrowUp: -1, ArrowDown: 1 }[event.key];
    if (!move || !history.length) return;
    event.preventDefault();
    recall = Math.max(0, Math.min(history.length, recall + move));
    input.value = history[recall] || '';
  });
  dialog.addEventListener('click', event => {
    if (event.target === dialog) dialog.close();
    else if (!String(getSelection())) input.focus();
  });
})();
