(() => {
  const key = 'portfolio-color-mode';
  const root = document.documentElement;
  const system = window.matchMedia('(prefers-color-scheme: dark)');
  const stored = () => {
    try { const value = localStorage.getItem(key); return value === 'dark' || value === 'light' ? value : null; } catch (_) { return null; }
  };
  let mode = stored() || (system.matches ? 'dark' : 'light');
  root.classList.add('js');
  root.dataset.theme = mode;

  function sync() {
    const dark = mode === 'dark';
    root.dataset.theme = mode;
    document.querySelectorAll('.mode-switch').forEach(button => {
      button.setAttribute('aria-checked', String(dark));
      button.title = dark ? 'Switch to light mode' : 'Switch to dark mode';
    });
    const themeColor = document.querySelector('meta[name="theme-color"]');
    if (themeColor) themeColor.setAttribute('content', dark ? '#151515' : '#ffffff');
    window.dispatchEvent(new Event('themechange'));
  }

  // One frame of the reveal: a circle cut out of large square blocks, with a torn edge.
  function blockCircle(x, y, radius, size, width, height) {
    const right = [];
    const left = [];
    const torn = () => Math.floor(Math.random() * Math.random() * 6) * size;
    for (let top = 0; top < height; top += size) {
      const dy = top + size / 2 - y;
      const half = Math.abs(dy) < radius ? Math.sqrt(radius * radius - dy * dy) : 0;
      const snap = value => Math.round(value / size) * size;
      const r = half ? Math.min(width, snap(x + half) + torn()) : x;
      const l = half ? Math.max(0, snap(x - half) - torn()) : x;
      right.push(`${r}px ${top}px`, `${r}px ${top + size}px`);
      left.push(`${l}px ${top}px`, `${l}px ${top + size}px`);
    }
    return `polygon(${right.concat(left.reverse()).join(',')})`;
  }

  function toggle() {
    const change = () => {
      mode = mode === 'dark' ? 'light' : 'dark';
      try { localStorage.setItem(key, mode); } catch (_) { /* continue without persistence */ }
      sync();
    };
    if (!document.startViewTransition || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { change(); return; }
    const button = document.querySelector('.mode-track');
    const box = button.getBoundingClientRect();
    const width = root.clientWidth;
    const height = window.innerHeight;
    const x = Math.round(box.left + box.width / 2);
    const y = Math.max(0, Math.round(box.top + box.height / 2));
    const reach = Math.hypot(Math.max(x, width - x), Math.max(y, height - y));
    const size = Math.max(20, Math.round(width / 40));
    const steps = 11;
    const frames = Array.from({ length: steps }, (_, i) => ({
      clipPath: blockCircle(x, y, reach * ((i + 1) / steps) ** 1.5, size, width, height),
      easing: 'steps(1, end)'
    }));
    frames.push({ clipPath: 'inset(0)' });
    // Tells the CSS that this is not a move to another page.
    root.classList.add('theme-change');
    const transition = document.startViewTransition(change);
    transition.finished.finally(() => root.classList.remove('theme-change'));
    transition.ready.then(() => {
      root.animate(frames, { duration: 520, pseudoElement: '::view-transition-new(root)' });
    }).catch(() => { /* the theme has still changed */ });
  }
  window.toggleColorMode = toggle;

  system.addEventListener('change', event => {
    if (stored()) return;
    mode = event.matches ? 'dark' : 'light';
    sync();
  });
  function init() {
    sync();
    document.querySelectorAll('.mode-switch').forEach(button => button.addEventListener('click', toggle));
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
