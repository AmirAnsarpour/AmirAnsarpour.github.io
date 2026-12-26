// At the end of the page the dots fall once more, and settle as the address of the main site.
(() => {
  const section = document.querySelector('#contact');
  const text = document.querySelector('#contact-title a');
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');
  const MOST = 45000;
  const canvas = document.createElement('canvas');
  canvas.className = 'contact-dots';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.hidden = true;
  section.append(canvas);
  const context = canvas.getContext('2d');
  let rain = null;
  let progress = 0;
  let running = false;

  function plan() {
    const dpr = window.devicePixelRatio || 1;
    const cell = Math.max(1, Math.floor(1.5 * dpr)) / dpr;
    const area = section.getBoundingClientRect();
    const box = text.getBoundingClientRect();
    const width = Math.floor(section.clientWidth / cell);
    const height = Math.ceil((box.bottom - area.top) / cell) + 20;
    if (!(width > 0 && height > 0)) return null;
    let cells = window.dots.stencil(text, { left: area.left, top: area.top, width, height, cell });
    if (!cells.length) return null;
    if (cells.length > MOST) cells = cells.filter(() => Math.random() < MOST / cells.length);
    canvas.width = width;
    canvas.height = height;
    canvas.style.width = `${width * cell}px`;
    canvas.style.height = `${height * cell}px`;
    const picture = context.createImageData(width, height);
    const points = cells.map(({ x, y, accent }) => ({
      x, y, accent,
      fromX: x + (Math.random() - 0.5) * width * 0.5,
      fromY: -Math.random() * height * 0.5 - 4,
      delay: Math.random() * 0.45 + 0.25 * (1 - y / height),
      sway: (Math.random() - 0.5) * 60
    }));
    return { width, height, points, picture, pixels: new Uint32Array(picture.data.buffer) };
  }
  function goal() {
    if (!rain) return 1;
    const view = window.innerHeight;
    const travelled = view * 0.75 - section.getBoundingClientRect().top;
    const needed = text.getBoundingClientRect().bottom - section.getBoundingClientRect().top - view * 0.1;
    // The page may end before that point.
    const left = document.documentElement.scrollHeight - view - window.scrollY - 40;
    const distance = Math.max(150, Math.min(needed, travelled + left));
    return Math.max(0, Math.min(1, travelled / distance));
  }
  function draw() {
    canvas.hidden = !rain || progress <= 0 || progress >= 1;
    window.dots.form(text, rain ? progress : 1);
    if (canvas.hidden) return;
    const { width, height, points, picture, pixels } = rain;
    const accent = window.dots.color('--accent');
    const ink = window.dots.color('--invert-fg');
    pixels.fill(0);
    for (const point of points) {
      const t = Math.max(0, Math.min(1, progress * 1.7 - point.delay));
      if (!t) continue;
      const ease = 1 - (1 - t) ** 3;
      const x = Math.round(point.fromX + (point.x - point.fromX) * ease + point.sway * Math.sin(Math.PI * t));
      const y = Math.round(point.fromY + (point.y - point.fromY) * t * t * (3 - 2 * t));
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      pixels[y * width + x] = t < 0.94 || point.accent ? accent : ink;
    }
    context.putImageData(picture, 0, 0);
  }
  function step() {
    const aim = goal();
    progress = Math.abs(aim - progress) < 0.002 ? aim : progress + (aim - progress) * 0.2;
    draw();
    running = progress !== aim;
    if (running) requestAnimationFrame(step);
  }
  function wake() {
    if (running || goal() === progress) return;
    running = true;
    requestAnimationFrame(step);
  }
  function replan() {
    rain = still.matches ? null : plan();
    progress = goal();
    draw();
  }
  document.fonts.ready.then(() => {
    replan();
    window.addEventListener('scroll', wake, { passive: true });
    window.addEventListener('resize', replan);
    window.addEventListener('themechange', draw);
    still.addEventListener('change', replan);
  });
})();
