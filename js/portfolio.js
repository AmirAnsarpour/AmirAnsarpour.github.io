(() => {
  const username = 'AmirAnsarpour';
  const cacheUrl = 'https://nepmcsckxjlpkmnujoma.supabase.co/storage/v1/object/public/portfolio-public-cache/sites/amir-ansarpour/github.json';
  const cacheKey = 'portfolio_central_cache_v1';
  async function loadSharedCache() {
    try {
      const response = await fetch(cacheUrl);
      if (!response.ok) throw new Error('Shared cache unavailable');
      const data = await response.json();
      if (data.version !== 1 || !Array.isArray(data.repos) || !data.profile || !Array.isArray(data.events)) throw new Error('Invalid shared cache');
      try { localStorage.setItem(cacheKey, JSON.stringify(data)); } catch (_) { /* optional browser fallback */ }
      return data;
    } catch (_) {
      try {
        const data = JSON.parse(localStorage.getItem(cacheKey));
        if (data?.version === 1 && Array.isArray(data.repos) && data.profile && Array.isArray(data.events)) return data;
      } catch (_) { /* no previous cache */ }
      return null;
    }
  }
  const sharedCache = loadSharedCache().then(data => {
    if (data?.updated_at) {
      const updated = new Date(data.updated_at);
      if (!Number.isNaN(updated.getTime())) document.querySelector('#cache-status').textContent = `GitHub / Updated ${updated.toLocaleDateString('en-US', {month:'short', day:'numeric', year:'numeric', timeZone:'UTC'})} UTC`;
    }
    return data;
  });
  const meta = JSON.parse(document.querySelector('#project-meta').textContent);
  const details = repo => meta.projects[repo.name] || {};
  const describe = repo => details(repo).description || repo.description || '';
  const list = document.querySelector('#project-list');
  const count = document.querySelector('#project-count');
  const clearFilter = document.querySelector('#clear-filter');
  const toolList = document.querySelector('#tool-list');
  const stackList = document.querySelector('#stack-list');
  const stackNote = document.querySelector('#stack-note');
  // scripts/prerender.py writes these pages. A repository that is newer than the last build has none yet.
  const pages = JSON.parse(document.querySelector('#project-pages').textContent);
  const slug = name => name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const projectUrl = repo => pages.includes(slug(repo.name)) ? `/projects/${slug(repo.name)}/` : repo.html_url;

  // Links shared before projects had their own pages.
  function followOldLink() {
    const old = location.hash.startsWith('#project/') && slug(location.hash.slice(9));
    if (pages.includes(old)) location.replace(`/projects/${old}/`);
  }
  followOldLink();
  window.addEventListener('hashchange', followOldLink);

  let repos = [];
  let selected = '';
  document.querySelector('#year').textContent = new Date().getFullYear();

  // Adds .in once an element scrolls into view. The CSS decides what moves.
  const reveal = (() => {
    const observer = new IntersectionObserver(entries => entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('in');
      entry.target.dispatchEvent(new Event('reveal'));
      observer.unobserve(entry.target);
    }), { threshold: 0.2 });
    return node => observer.observe(node);
  })();
  function element(tag, className, text) {
    const node = document.createElement(tag);
    node.className = className;
    node.textContent = text;
    return node;
  }
  // The same rules are in scripts/prerender.py.
  function statusOf(repo) {
    if (repo.archived) return 'archived';
    return details(repo).status || (Date.now() - new Date(repo.pushed_at) < 90 * 86400000 ? 'active' : 'stable');
  }
  function statusText(repo) {
    const state = statusOf(repo);
    const release = repo.latest_release;
    const date = release && new Date(release.published_at).toLocaleDateString('en-US', {month:'short', year:'numeric', timeZone:'UTC'});
    return `${state[0].toUpperCase()}${state.slice(1)} / ${release ? `${release.tag_name}, ${date}` : 'No release yet'}`;
  }
  function showLatest() {
    const commits = repos.flatMap(repo => (repo.recent_commits || []).map(commit => ({ ...commit, repo })));
    const latest = commits.filter(commit => /[a-z]{3}/i.test(commit.message) && !commit.message.startsWith('Merge ')).sort((a, b) => b.date.localeCompare(a.date))[0];
    if (!latest) return;
    const link = document.querySelector('#latest-commit');
    link.textContent = latest.message;
    link.href = latest.html_url;
    const project = document.querySelector('#latest-project');
    project.textContent = latest.repo.name;
    project.href = projectUrl(latest.repo);
    const days = Math.floor((Date.now() - new Date(latest.date)) / 86400000);
    const time = document.querySelector('#latest-time');
    time.dateTime = latest.date;
    time.textContent = new Intl.RelativeTimeFormat('en', { numeric: 'auto' }).format(...(days < 1 ? [-Math.floor((Date.now() - new Date(latest.date)) / 3600000), 'hour'] : days < 60 ? [-days, 'day'] : [-Math.round(days / 30), 'month']));
  }
  function languages(repo) {
    const names = repo.languages ? Object.keys(repo.languages) : [];
    return names.length ? names : repo.language ? [repo.language] : [];
  }
  function render() {
    const items = repos.filter(repo => !selected || languages(repo).includes(selected));
    items.sort((a, b) => b.stargazers_count - a.stargazers_count || new Date(b.pushed_at || b.updated_at) - new Date(a.pushed_at || a.updated_at));
    count.textContent = `${items.length} project${items.length === 1 ? '' : 's'}${selected ? ` / ${selected}` : ''}`;
    clearFilter.hidden = !selected;
    hidePreview();
    list.replaceChildren();
    for (const repo of items) {
      const row = element('a', 'project-row', '');
      row.href = projectUrl(repo);
      const date = new Date(repo.pushed_at || repo.updated_at);
      row.append(element('span', 'date', Number.isNaN(date.getTime()) ? 'N/A' : date.toLocaleDateString('en-US', {month:'short', year:'numeric', timeZone:'UTC'})));
      const title = element('span', 'project-title', '');
      title.append(element('span', 'project-name', repo.name));
      if (describe(repo)) title.append(element('span', 'project-description', describe(repo)));
      const status = element('span', `project-status is-${statusOf(repo)}`, statusText(repo));
      title.append(status);
      row.append(title, element('span', 'language', repo.language || 'N/A'), element('span', 'stars', String(repo.stargazers_count)));
      const image = details(repo).images?.[0].src;
      if (image) {
        row.addEventListener('pointerenter', event => showPreview(image, event));
        row.addEventListener('pointerleave', hidePreview);
      }
      list.append(row);
    }
  }

  // The screenshot that follows the pointer along the project index.
  const preview = document.querySelector('#project-preview');
  const previewImage = preview.querySelector('img');
  function movePreview(event) {
    const x = Math.min(event.clientX + 28, window.innerWidth - preview.offsetWidth - 16);
    const y = Math.max(16, Math.min(event.clientY - preview.offsetHeight / 2, window.innerHeight - preview.offsetHeight - 16));
    preview.style.transform = `translate(${x}px, ${y}px)`;
  }
  function showPreview(image, event) {
    if (event.pointerType !== 'mouse') return;
    if (previewImage.getAttribute('src') !== image) previewImage.src = image;
    movePreview(event);
    preview.classList.add('is-visible');
  }
  function hidePreview() { preview.classList.remove('is-visible'); }
  list.addEventListener('pointermove', event => { if (preview.classList.contains('is-visible')) movePreview(event); });
  window.addEventListener('scroll', hidePreview, {passive:true});

  function selectLanguage(language) {
    selected = selected === language ? '' : language;
    stackList.querySelectorAll('.stack-item').forEach(item => item.setAttribute('aria-pressed', String(item.dataset.language === selected)));
    render();
  }
  function renderTools() {
    const tools = new Map();
    Object.entries(meta.projects).forEach(([name, project]) => {
      const repo = repos.find(item => item.name === name);
      if (repo) (project.tools || []).forEach(tool => tools.set(tool, [...(tools.get(tool) || []), repo]));
    });
    toolList.replaceChildren();
    tools.forEach((users, tool) => {
      const item = element('li', 'tool', '');
      const where = element('span', 'tool-projects', '');
      users.forEach((repo, index) => {
        if (index) where.append(', ');
        const link = element('a', '', repo.name);
        link.href = projectUrl(repo);
        where.append(link);
      });
      item.append(element('span', 'tool-name', tool), where);
      toolList.append(item);
    });
  }
  function renderStack() {
    const totals = {};
    repos.forEach(repo => Object.entries(repo.languages || {}).forEach(([language, bytes]) => {
      if (Number.isFinite(bytes) && bytes > 0) totals[language] = (totals[language] || 0) + bytes;
    }));
    const entries = Object.entries(totals).sort((a, b) => b[1] - a[1]);
    const total = entries.reduce((sum, entry) => sum + entry[1], 0);
    if (!total) { stackNote.textContent = 'Language data is unavailable right now.'; return; }
    stackList.replaceChildren();
    entries.forEach(([language, bytes], index) => {
      const percent = (bytes / total * 100).toFixed(1);
      const button = element('button', 'stack-item', '');
      button.type = 'button';
      button.dataset.language = language;
      button.setAttribute('aria-pressed', 'false');
      const track = element('span', 'stack-track', '');
      track.setAttribute('aria-hidden', 'true');
      const fill = element('span', 'stack-fill', '');
      fill.style.width = `${percent}%`;
      fill.style.setProperty('--i', index);
      track.append(fill);
      button.append(element('span', 'stack-name', language), element('span', 'stack-value', `${percent}%`), track);
      button.addEventListener('click', () => {
        selectLanguage(language);
        if (selected) document.querySelector('.work-controls').scrollIntoView();
      });
      stackList.append(button);
    });
    reveal(stackList);
  }
  clearFilter.addEventListener('click', () => {
    selectLanguage(selected);
    list.querySelector('.project-row')?.focus({preventScroll: true});
  });
  function updateData(data) {
    repos = data.filter(repo => !meta.hidden.includes(repo.name));
    const sum = key => data.reduce((total, repo) => total + (repo[key] || 0), 0);
    document.querySelector('#stat-repos').textContent = data.length;
    document.querySelector('#stat-stars').textContent = sum('stargazers_count').toLocaleString('en-US');
    document.querySelector('#stat-forks').textContent = sum('forks_count').toLocaleString('en-US');
    document.querySelectorAll('[data-stars]').forEach(node => {
      const repo = repos.find(item => item.name === node.dataset.stars);
      if (repo) node.textContent = repo.stargazers_count.toLocaleString('en-US');
    });
    renderTools();
    renderStack();
    render();
  }
  async function load() {
    const data = await sharedCache;
    // Without data, the project list already in the HTML stays, linking to GitHub.
    if (!data) return;
    updateData(data.repos);
    window.portfolioProjects = repos.map(repo => ({ name: repo.name, description: describe(repo), url: projectUrl(repo), github: repo.html_url, language: repo.language, stars: repo.stargazers_count, status: statusText(repo) }));
    showLatest();
  }
  function safeUrl(value, base) {
    try {
      if (!value || !value.trim()) return null;
      const url = new URL(value, base);
      return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
    } catch (_) { return null; }
  }
  async function loadStarred() {
    const container = document.querySelector('#starred-list');
    const pagination = document.querySelector('#starred-pagination');
    const previous = document.querySelector('#starred-previous');
    const next = document.querySelector('#starred-next');
    const status = document.querySelector('#starred-page-status');
    const cached = (await sharedCache)?.starred;
    if (!Array.isArray(cached)) { container.replaceChildren(element('p', 'list-message', 'Starred projects are temporarily unavailable.')); return; }
    const starred = cached.filter(repo => repo && safeUrl(repo.html_url) && repo.full_name);
    if (!starred.length) { container.replaceChildren(element('p', 'list-message', 'No starred projects to show yet.')); return; }
    let page = 0;
    const pageCount = Math.ceil(starred.length / 5);
    function renderPage() {
      container.replaceChildren();
      for (const repo of starred.slice(page * 5, (page + 1) * 5)) {
        const url = safeUrl(repo.html_url);
        if (!url || !repo.full_name) continue;
        const row = element('a', 'starred-row', '');
        row.href = url; row.target = '_blank'; row.rel = 'noopener noreferrer';
        const info = element('span', 'starred-info', '');
        info.append(element('span', 'starred-name', repo.full_name));
        if (repo.description) info.append(element('span', 'starred-description', repo.description));
        const meta = element('span', 'starred-meta', '');
        if (Number.isFinite(repo.stargazers_count)) {
          const stars = element('span', 'starred-stars', '');
          stars.append(element('strong', '', repo.stargazers_count.toLocaleString()), document.createTextNode(repo.stargazers_count === 1 ? ' star' : ' stars'));
          meta.append(stars);
        }
        if (repo.language) meta.append(element('span', 'starred-language', repo.language));
        row.append(info, meta);
        container.append(row);
      }
      previous.disabled = page === 0;
      next.disabled = page === pageCount - 1;
      status.textContent = `${String(page + 1).padStart(2, '0')} / ${String(pageCount).padStart(2, '0')}`;
      pagination.hidden = pageCount <= 1;
    }
    previous.addEventListener('click', () => { if (page > 0) { page--; renderPage(); } });
    next.addEventListener('click', () => { if (page < pageCount - 1) { page++; renderPage(); } });
    renderPage();
  }
  loadStarred();
  async function loadProfile() {
    const followers = (await sharedCache)?.profile?.followers;
    if (Number.isInteger(followers)) document.querySelector('#stat-followers').textContent = followers.toLocaleString('en-US');
  }
  function updateTehranTime() {
    const clock = document.querySelector('#tehran-time');
    try {
      const now = new Date();
      clock.textContent = new Intl.DateTimeFormat('en-GB', {timeZone:'Asia/Tehran', hour:'2-digit', minute:'2-digit', hourCycle:'h23'}).format(now);
      clock.dateTime = now.toISOString();
    } catch (_) {
      clock.textContent = '';
    }
  }
  loadProfile();
  updateTehranTime();
  setInterval(updateTehranTime, 30000);
  async function loadActivity() {
    const section = document.querySelector('#recent-activity');
    const container = document.querySelector('#activity-list');
    const more = document.querySelector('#activity-more');
    const labels = { PushEvent: 'Pushed code', CreateEvent: 'Created', DeleteEvent: 'Deleted a branch or tag', WatchEvent: 'Starred', ForkEvent: 'Forked', IssuesEvent: 'Updated an issue in', IssueCommentEvent: 'Commented on an issue in', PullRequestEvent: 'Updated a pull request in', PullRequestReviewEvent: 'Reviewed a pull request in', ReleaseEvent: 'Published a release in', PublicEvent: 'Made public' };
    try {
      const publicEvents = (await sharedCache)?.events;
      if (!publicEvents) throw new Error('Activity unavailable');
      const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
      const events = publicEvents.filter(event => labels[event.type] && event.repo?.name && Date.parse(event.created_at) >= cutoff).sort((a,b) => Date.parse(b.created_at) - Date.parse(a.created_at));
      if (!events.length) return;
      section.hidden = false;
      let expanded = false;
      function renderActivity() {
        container.replaceChildren();
        (expanded ? events : events.slice(0, 3)).forEach(event => {
          const row = element('a', 'activity-row', '');
          row.href = `https://github.com/${event.repo.name}`;
          row.target = '_blank'; row.rel = 'noopener noreferrer';
          const date = new Date(event.created_at);
          row.append(element('span', 'activity-date', date.toLocaleDateString('en-US', {month:'short', day:'numeric', year:'numeric'})), element('span', 'activity-action', labels[event.type]), element('span', 'activity-repo', event.repo.name));
          container.append(row);
        });
        more.hidden = events.length <= 3;
        more.textContent = expanded ? 'Show less' : 'Show all';
        more.setAttribute('aria-expanded', String(expanded));
        more.setAttribute('aria-controls', container.id);
      }
      more.addEventListener('click', () => { expanded = !expanded; renderActivity(); });
      renderActivity();
    } catch (_) {
      section.hidden = true;
    }
  }
  loadActivity();
  load();
  // js/activity.js draws the calendar and the hours.
  window.portfolio = { cache: sharedCache, element, reveal };
})();
