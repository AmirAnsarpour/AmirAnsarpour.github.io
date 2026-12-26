// The last year: a calendar that can be played back or turned into a city, and the hours behind it.
(() => {
  const { cache, element, reveal } = window.portfolio;
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');
  const total = document.querySelector('#contribution-total');
  const grid = document.querySelector('#contribution-grid');
  const months = document.querySelector('#contribution-months');
  const calendar = document.querySelector('#contribution-calendar');
  const city = document.querySelector('#city');
  const cityButton = document.querySelector('#city-toggle');
  const playButton = document.querySelector('#play-year');
  const tooltip = document.querySelector('#contribution-tooltip');
  const plural = count => `${count.toLocaleString('en-US')} contribution${count === 1 ? '' : 's'}`;
  const longDate = date => date.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

  let days = [];
  let summary = '';
  let playhead = Infinity;  // days after this one are not there yet

  function showTooltip(day, x, y) {
    tooltip.querySelector('.tooltip-count').textContent = plural(day.count);
    tooltip.querySelector('.tooltip-date').textContent = day.label;
    tooltip.hidden = false;
    const width = tooltip.offsetWidth;
    tooltip.style.left = `${Math.max(width / 2 + 12, Math.min(window.innerWidth - width / 2 - 12, x))}px`;
    tooltip.style.top = `${Math.max(tooltip.offsetHeight + 12, y - 10)}px`;
  }
  function hideTooltip() { tooltip.hidden = true; }
  function showCell(cell, day) {
    const box = cell.getBoundingClientRect();
    showTooltip(day, box.left + box.width / 2, box.top);
  }
  window.addEventListener('scroll', hideTooltip, { passive: true });
  window.addEventListener('resize', hideTooltip);
  document.addEventListener('pointerdown', event => { if (!calendar.contains(event.target)) hideTooltip(); });

  function drawCalendar(data) {
    const valid = data.filter(day => /^\d{4}-\d{2}-\d{2}$/.test(day.date) && Number.isFinite(day.count) && day.level >= 0 && day.level <= 4).sort((a, b) => a.date.localeCompare(b.date));
    if (!valid.length) throw new Error('No calendar data');
    const offset = new Date(`${valid[0].date}T00:00:00Z`).getUTCDay();
    days = valid.map((day, index) => {
      const date = new Date(`${day.date}T00:00:00Z`);
      return { count: day.count, level: Math.floor(day.level), date, label: longDate(date), month: day.date.slice(0, 7), week: Math.floor((offset + index) / 7), weekday: (offset + index) % 7 };
    });
    const weeks = days[days.length - 1].week + 1;
    const sum = days.reduce((all, day) => all + day.count, 0);
    const number = sum.toLocaleString('en-US');
    const stat = document.querySelector('#stat-contributions');
    if (stat.textContent !== number) stat.textContent = number;
    let streak = 0;
    let longest = 0;
    days.forEach(day => { streak = day.count ? streak + 1 : 0; longest = Math.max(longest, streak); });
    summary = `${days.filter(day => day.count).length} active days. Longest streak: ${longest} day${longest === 1 ? '' : 's'}.`;
    total.textContent = summary;
    grid.setAttribute('aria-label', `${plural(sum)} in the last year. Use arrow keys to explore days.`);
    calendar.style.setProperty('--weeks', weeks);

    grid.replaceChildren();
    months.replaceChildren();
    // A month that only gets a sliver at the start would print over the next label.
    const next = days.find(day => day.month !== days[0].month);
    let lastMonth = next && next.week < 3 ? days[0].month : '';
    days.forEach((day, index) => {
      if (day.month !== lastMonth) {
        const label = element('span', '', day.date.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }));
        label.style.gridColumn = day.week + 1;
        months.append(label);
        lastMonth = day.month;
      }
      const cell = element('button', `contribution-day level-${day.level}`, '');
      cell.type = 'button';
      cell.tabIndex = index === days.length - 1 ? 0 : -1;
      cell.style.gridColumn = day.week + 1;
      cell.style.gridRow = day.weekday + 1;
      cell.style.setProperty('--w', day.week + 1);
      cell.setAttribute('aria-label', `${plural(day.count)} on ${day.label}`);
      cell.addEventListener('pointerenter', event => { if (event.pointerType !== 'touch') showCell(cell, day); });
      cell.addEventListener('pointerleave', event => { if (event.pointerType !== 'touch' && document.activeElement !== cell) hideTooltip(); });
      cell.addEventListener('focus', () => showCell(cell, day));
      cell.addEventListener('blur', hideTooltip);
      cell.addEventListener('click', () => showCell(cell, day));
      grid.append(cell);
    });
    reveal(grid);
  }
  grid.addEventListener('keydown', event => {
    if (event.key === 'Escape') { hideTooltip(); return; }
    const move = { ArrowRight: 7, ArrowLeft: -7, ArrowDown: 1, ArrowUp: -1 }[event.key];
    const cells = Array.from(grid.children);
    const current = cells.indexOf(document.activeElement);
    if (!move || current < 0) return;
    event.preventDefault();
    const next = cells[Math.max(0, Math.min(cells.length - 1, current + move))];
    cells[current].tabIndex = -1;
    next.tabIndex = 0;
    next.focus();
  });

  // The whole year in ten seconds.
  const LENGTH = 10000;
  let playing = 0;
  function markCells() {
    Array.from(grid.children).forEach((cell, index) => {
      cell.classList.toggle('is-ahead', index > playhead);
      cell.classList.toggle('is-now', index === playhead);
    });
  }
  function stop() {
    cancelAnimationFrame(playing);
    playing = 0;
    playhead = Infinity;
    playButton.textContent = 'Play the year';
    total.textContent = summary;
    markCells();
    drawCity();
  }
  function play() {
    if (playing) { stop(); return; }
    hideTooltip();
    playButton.textContent = 'Stop';
    grid.classList.add('in');
    let sum = 0;
    let counted = -1;
    let start = 0;
    const frame = now => {
      start = start || now;
      const at = (now - start) / LENGTH * days.length;
      if (at >= days.length + 12) { stop(); return; }
      playhead = Math.min(days.length - 1, Math.floor(at));
      while (counted < playhead) sum += days[++counted].count;
      total.textContent = `${days[playhead].label}: ${plural(sum)}`;
      if (city.hidden) markCells(); else drawCity(at);
      playing = requestAnimationFrame(frame);
    };
    playing = requestAnimationFrame(frame);
  }
  playButton.addEventListener('click', play);

  // The city: one building a day, as tall as the work done on it.
  const pen = city.getContext('2d');
  const PITCH = 0.5;
  let turn = -0.35;
  let grown = 1;
  let growing = 0;
  let hovered = null;
  let buildings = [];
  function shade(hex, amount) {
    const value = parseInt(hex.length === 4 ? hex.slice(1).replace(/./g, '$&$&') : hex.slice(1), 16);
    return `rgb(${[value >> 16, value >> 8 & 255, value & 255].map(part => Math.round(part * amount)).join(',')})`;
  }
  function drawCity(at = Infinity) {
    if (city.hidden || !days.length) return;
    const width = city.clientWidth;
    const weeks = days[days.length - 1].week + 1;
    const cos = Math.cos(turn);
    const sin = Math.sin(turn);
    // Sized for the widest angle, so nothing jumps while it is being turned.
    const size = width / (weeks + 3);
    const tallest = size * (width < 700 ? 11 : 7);
    const height = Math.round(tallest + size * (weeks * Math.sin(0.55) + 7) * PITCH + size);
    const dpr = window.devicePixelRatio || 1;
    if (city.width !== Math.round(width * dpr) || city.height !== Math.round(height * dpr)) {
      city.style.height = `${height}px`;
      city.width = Math.round(width * dpr);
      city.height = Math.round(height * dpr);
    }
    pen.setTransform(dpr, 0, 0, dpr, 0, 0);
    pen.clearRect(0, 0, width, height);
    const middleY = tallest + (height - tallest) / 2;
    const style = getComputedStyle(document.documentElement);
    const colors = [0, 1, 2, 3, 4].map(level => style.getPropertyValue(`--cal-${level}`).trim());
    const accent = style.getPropertyValue('--accent').trim();
    const dark = document.documentElement.dataset.theme === 'dark';
    const most = Math.max(...days.map(day => day.count), 1);
    const project = (x, z, up) => [width / 2 + (x * cos - z * sin) * size, middleY + (x * sin + z * cos) * PITCH * size - up];
    buildings = days.map((day, index) => {
      const x = day.week - weeks / 2;
      const z = day.weekday - 3.5;
      // While growing, a wave runs through the weeks. While playing, each day rises as it arrives.
      const rise = at === Infinity ? Math.max(0, Math.min(1, grown * 2 - day.week / weeks)) : Math.max(0, Math.min(1, (at - index) / 10));
      const eased = 1 - (1 - rise) ** 3;
      return { day, x, z, now: index === playhead, up: Math.sqrt(day.count / most) * tallest * 0.92 * eased + 1, depth: (x + 0.5) * sin + (z + 0.5) * cos };
    }).sort((a, b) => a.depth - b.depth);
    const face = (points, fill) => {
      pen.fillStyle = fill;
      pen.beginPath();
      points.forEach(([x, y], i) => i ? pen.lineTo(x, y) : pen.moveTo(x, y));
      pen.closePath();
      pen.fill();
    };
    for (const building of buildings) {
      const { day, x, z, up } = building;
      const base = building.now || day === hovered ? accent : colors[day.level];
      const near = 0.06;
      const far = 0.94;
      // The two walls that face the viewer at this angle.
      const wallX = sin > 0 ? far : near;
      const wallZ = cos > 0 ? far : near;
      face([project(x + wallX, z + near, 0), project(x + wallX, z + far, 0), project(x + wallX, z + far, up), project(x + wallX, z + near, up)], shade(base, dark ? 0.5 : 0.62));
      face([project(x + near, z + wallZ, 0), project(x + far, z + wallZ, 0), project(x + far, z + wallZ, up), project(x + near, z + wallZ, up)], shade(base, dark ? 0.72 : 0.82));
      building.top = [project(x + near, z + near, up), project(x + far, z + near, up), project(x + far, z + far, up), project(x + near, z + far, up)];
      // Near-black buildings need a lit roof to read as solid.
      face(building.top, day.level === 4 && !dark && base !== accent ? '#3a3a3a' : base);
      const xs = building.top.map(point => point[0]);
      building.left = Math.min(...xs);
      building.right = Math.max(...xs);
      building.topY = Math.min(...building.top.map(point => point[1]));
      building.bottomY = project(x + 0.5, z + 0.5, 0)[1] + size * PITCH / 2;
    }
  }
  function grow() {
    cancelAnimationFrame(growing);
    if (still.matches || playing) { grown = 1; drawCity(); return; }
    let start = 0;
    const frame = now => {
      start = start || now;
      grown = Math.min(1, (now - start) / 1100);
      if (!playing) drawCity();
      if (grown < 1) growing = requestAnimationFrame(frame);
    };
    growing = requestAnimationFrame(frame);
  }
  cityButton.addEventListener('click', () => {
    hideTooltip();
    const open = city.hidden;
    city.hidden = !open;
    grid.hidden = open;
    months.hidden = open;
    cityButton.textContent = open ? 'Back to calendar' : 'Build a city';
    document.querySelector('#city-hint').hidden = !open;
    if (open) grow(); else markCells();
  });
  let drag = null;
  city.addEventListener('pointerdown', event => {
    drag = { x: event.clientX, turn };
    if (event.pointerType === 'mouse') city.setPointerCapture(event.pointerId);
  });
  ['pointerup', 'pointercancel'].forEach(type => city.addEventListener(type, () => { drag = null; }));
  city.addEventListener('pointermove', event => {
    if (drag) {
      hideTooltip();
      hovered = null;
      turn = Math.max(-0.55, Math.min(0.55, drag.turn + (event.clientX - drag.x) / city.clientWidth * 2));
      if (!playing) drawCity();
      return;
    }
    const box = city.getBoundingClientRect();
    const x = event.clientX - box.left;
    const y = event.clientY - box.top;
    const found = buildings.findLast(item => x >= item.left && x <= item.right && y >= item.topY && y <= item.bottomY);
    if (found?.day === hovered) return;
    hovered = found?.day || null;
    if (!playing) drawCity();
    if (found) showTooltip(found.day, box.left + (found.left + found.right) / 2, box.top + found.topY); else hideTooltip();
  });
  city.addEventListener('pointerleave', () => { if (!drag) { hovered = null; hideTooltip(); if (!playing) drawCity(); } });
  window.addEventListener('resize', () => { if (!playing) drawCity(); });
  window.addEventListener('themechange', () => { if (!playing) drawCity(); });

  // Weekday by hour, in Tehran.
  const NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const clock = hour => `${String(hour % 24).padStart(2, '0')}:00`;
  function drawHours(hours) {
    const table = document.querySelector('#hours');
    if (!Array.isArray(hours) || hours.length !== 7) return;
    const sum = hours.flat().reduce((all, count) => all + count, 0);
    if (!sum) return;
    const most = Math.max(...hours.flat());
    const byDay = hours.map(row => row.reduce((all, count) => all + count, 0));
    const byHour = hours[0].map((_, hour) => hours.reduce((all, row) => all + row[hour], 0));
    // The busiest stretch of three hours says more than one lucky hour.
    const stretch = byHour.map((_, hour) => byHour[hour] + byHour[(hour + 1) % 24] + byHour[(hour + 2) % 24]);
    const best = stretch.indexOf(Math.max(...stretch));
    document.querySelector('#hours-summary').textContent = `Mostly on ${NAMES[byDay.indexOf(Math.max(...byDay))]}s, and between ${clock(best)} and ${clock(best + 3)}.`;
    document.querySelector('#hours-note').textContent = `${sum.toLocaleString('en-US')} public commits, Tehran time`;
    const head = element('tr', '', '');
    head.append(element('td', '', ''));
    for (let hour = 0; hour < 24; hour++) {
      const cell = element('th', '', '');
      cell.scope = 'col';
      cell.append(element('span', hour % 6 ? 'sr-only' : '', String(hour).padStart(2, '0')));
      head.append(cell);
    }
    const rows = hours.map((row, weekday) => {
      const line = element('tr', '', '');
      const name = element('th', '', NAMES[weekday].slice(0, 3));
      name.scope = 'row';
      line.append(name);
      row.forEach((count, hour) => {
        const cell = element('td', '', '');
        cell.title = `${NAMES[weekday]}, ${clock(hour)} to ${clock(hour + 1)}: ${count} commit${count === 1 ? '' : 's'}`;
        cell.append(element('span', 'sr-only', String(count)));
        // The area of the dot follows the count.
        if (count) {
          const dot = element('i', '', '');
          dot.style.setProperty('--size', Math.max(0.16, Math.sqrt(count / most)).toFixed(3));
          cell.append(dot);
        }
        line.append(cell);
      });
      return line;
    });
    table.replaceChildren(head, ...rows);
    document.querySelector('#hours-section').hidden = false;
  }

  // The same sentence is in scripts/prerender.py.
  function compare(before) {
    if (!before) return;
    const now = days.reduce((all, day) => all + day.count, 0);
    const change = Math.round((now / before - 1) * 100);
    document.querySelector('#stat-compare').textContent = `${change < 0 ? '−' : '+'}${Math.abs(change).toLocaleString('en-US')}% on the year before (${before.toLocaleString('en-US')})`;
  }

  cache.then(data => {
    let hours = data?.commit_hours;
    if (!hours) hours = JSON.parse(document.querySelector('#commit-hours').textContent);
    drawHours(hours);
    try {
      drawCalendar(data.contributions.contributions);
      compare(data.previous_total);
    }
    catch (_) {
      total.textContent = 'Contribution calendar is temporarily unavailable.';
      grid.setAttribute('aria-label', 'Contribution calendar unavailable. View contributions on GitHub.');
      cityButton.hidden = playButton.hidden = true;
    }
  });
})();
