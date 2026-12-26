// The dithered eye. Every white pixel of img/me.png is a dot. The dots can be pushed around, the
// iris follows the pointer, and scrolling turns all of them into the big number.
// They are white on a black panel in the light theme, and the reverse in the dark one.
(() => {
  const holder = document.querySelector('#hero-eye');
  const image = holder.querySelector('img');
  const number = document.querySelector('#stat-contributions');
  const root = document.documentElement;
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');
  const WIDTH = 424;
  const HEIGHT = 418;
  const REACH = 46;

  // Where things are in the picture, in its own pixels.
  const IRIS = { x: 207, y: 189, r: 38 };
  const UPPER_LID = [[118, 204], [140, 188], [160, 180], [180, 173], [200, 170], [225, 170], [245, 173], [262, 180], [280, 194], [298, 214]];
  const LOWER_LID = [[118, 204], [140, 222], [165, 230], [200, 232], [235, 231], [265, 228], [285, 221], [298, 214]];
  const LASH = 6;
  const SKIN = 0, BALL = 1, PUPIL = 2;

  function curve(points) {
    const line = new Float32Array(WIDTH).fill(-1);
    for (let i = 1; i < points.length; i++) {
      const [x0, y0] = points[i - 1];
      const [x1, y1] = points[i];
      for (let x = x0; x <= x1; x++) line[x] = y0 + (y1 - y0) * (x - x0) / (x1 - x0);
    }
    return line;
  }
  const upper = curve(UPPER_LID);
  const lower = curve(LOWER_LID);

  // Each source pixel covers a whole number of device pixels where there is room, so the dither stays crisp.
  function fit() {
    const dpr = window.devicePixelRatio || 1;
    const room = holder.parentElement.clientWidth * (window.innerWidth <= 700 ? 0.8 : 0.45);
    const tall = holder.parentElement.clientHeight * 0.76;
    const ideal = Math.min(room / WIDTH, tall / HEIGHT) * dpr;
    const cell = ideal < 1 ? ideal : Math.floor(ideal);
    holder.style.width = `${WIDTH * cell / dpr}px`;
  }

  function start() {
    const canvas = document.createElement('canvas');
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.drawImage(image, 0, 0);
    let source;
    try { source = context.getImageData(0, 0, WIDTH, HEIGHT); } catch (_) { return; }

    // Sorted roughly by column, so that neighbours stay together on their way to the number.
    const homes = [];
    for (let i = 0; i < WIDTH * HEIGHT; i++) if (source.data[i * 4] > 127) homes.push([i, i % WIDTH + Math.random() * 60]);
    homes.sort((a, b) => a[1] - b[1]);
    const count = homes.length;
    const floats = () => new Float32Array(count);
    const hx = floats(), hy = floats();
    const dx = floats(), dy = floats();
    const vx = floats(), vy = floats();
    const delay = floats(), swayX = floats(), swayY = floats();
    const part = new Uint8Array(count);
    const shadow = new Uint8Array(count);  // dots of the iris that also shade the white it uncovers
    homes.forEach(([home], i) => {
      const x = hx[i] = home % WIDTH;
      const y = hy[i] = Math.floor(home / WIDTH);
      delay[i] = 0.65 * (1 - y / HEIGHT) + 0.35 * Math.random();
      swayX[i] = (Math.random() - 0.5) * 150;
      swayY[i] = (Math.random() - 0.5) * 90;
      if (upper[x] < 0) return;
      if (y < upper[x] + LASH || y > lower[x]) return;
      part[i] = (x - IRIS.x) ** 2 + (y - IRIS.y) ** 2 < IRIS.r ** 2 ? PUPIL : BALL;
      // The iris is almost solid, so few of its dots are needed for a light grey.
      shadow[i] = part[i] === PUPIL && Math.random() < 0.07 + 0.3 * Math.max(0, (x - 175) / 70) ? 1 : 0;
    });

    const frame = context.createImageData(WIDTH, HEIGHT);
    const pixels = new Uint32Array(frame.data.buffer);
    const DOT = { light: 0xffffffff, dark: 0xff151515 };
    const EMBER = 0xff0045ff;
    const pointer = { x: 0, y: 0, active: false };
    const look = { x: 0, y: 0, toX: 0, toY: 0 };
    let waves = [];
    let mouse = false;
    let tilted = false;
    let progress = 0;     // 0 the eye, 1 the number
    let running = false;
    let visible = true;

    // When dot i sets off for the number, and how far along it is.
    const travel = i => Math.max(0, Math.min(1, progress * 1.7 - delay[i] * 0.7));

    function draw() {
      pixels.fill(0);
      const dot = DOT[root.dataset.theme] || DOT.light;
      const lookX = Math.round(look.x);
      const lookY = Math.round(look.y);
      const irisX = IRIS.x + lookX;
      const irisY = IRIS.y + lookY;
      for (let i = 0; i < count; i++) {
        if (progress > 0 && travel(i) > 0) continue;
        let x = hx[i];
        let y = hy[i];
        const kind = part[i];
        if (kind !== SKIN) {
          const underIris = (x - irisX) ** 2 + (y - irisY) ** 2 < IRIS.r ** 2;
          if (kind === BALL) {
            if (underIris) continue;
          } else {
            if (shadow[i] && !underIris) {
              const sx = Math.round(x + dx[i]);
              const sy = Math.round(y + dy[i]);
              if (sx >= 0 && sy >= 0 && sx < WIDTH && sy < HEIGHT) pixels[sy * WIDTH + sx] = dot;
            }
            x += lookX;
            y += lookY;
            if (upper[x] < 0 || y < upper[x] + LASH - 1 || y > lower[x]) continue;
          }
        }
        x = Math.round(x + dx[i]);
        y = Math.round(y + dy[i]);
        if (x < 0 || y < 0 || x >= WIDTH || y >= HEIGHT) continue;
        pixels[y * WIDTH + x] = dx[i] * dx[i] + dy[i] * dy[i] > 30 ? EMBER : dot;
      }
      context.putImageData(frame, 0, 0);
      if (progress > 0 && progress < 1 && flight) drawFlight();
    }

    // The flight from the eye to the number happens on a second canvas that covers both.
    const sky = document.createElement('canvas');
    sky.className = 'hero-flight';
    sky.setAttribute('aria-hidden', 'true');
    sky.hidden = true;
    const skyContext = sky.getContext('2d');
    let flight = null;
    function plan() {
      const eye = canvas.getBoundingClientRect();
      const text = number.getBoundingClientRect();
      const cell = eye.width / WIDTH;
      const width = Math.floor(root.clientWidth / cell);
      const left = eye.left - Math.floor(eye.left / cell) * cell;
      const height = Math.ceil((text.bottom - eye.top) / cell);
      const top = eye.top + window.scrollY;
      if (!(width > 0 && height > 0)) return null;

      const targets = window.dots.stencil(number, { left, top: eye.top, width, height, cell });
      if (!targets.length) return null;
      const tx = floats(), ty = floats();
      for (let i = 0; i < count; i++) {
        const target = targets[Math.floor((i + Math.random()) * targets.length / count)];
        tx[i] = target.x;
        ty[i] = target.y;
      }
      sky.width = width;
      sky.height = height;
      Object.assign(sky.style, { left: `${left}px`, top: `${top}px`, width: `${width * cell}px`, height: `${height * cell}px` });
      const picture = skyContext.createImageData(width, height);
      return { width, height, tx, ty, picture, pixels: new Uint32Array(picture.data.buffer), offset: Math.round((eye.left - left) / cell), end: text.bottom + window.scrollY };
    }
    function drawFlight() {
      const { width, height, tx, ty } = flight;
      const accent = window.dots.color('--accent');
      const ink = window.dots.color('--fg');
      flight.pixels.fill(0);
      for (let i = 0; i < count; i++) {
        const t = travel(i);
        if (t <= 0) continue;
        const ease = t * t * (3 - 2 * t);
        const drift = Math.sin(Math.PI * t);
        const x = Math.round((hx[i] + flight.offset) * (1 - ease) + tx[i] * ease + swayX[i] * drift);
        const y = Math.round(hy[i] * (1 - ease) + ty[i] * ease + swayY[i] * drift);
        if (x < 0 || y < 0 || x >= width || y >= height) continue;
        flight.pixels[y * width + x] = t < 0.94 ? accent : ink;
      }
      skyContext.putImageData(flight.picture, 0, 0);
    }
    function goal() {
      if (still.matches || !flight) return 0;
      const from = window.innerHeight * 0.05;
      const to = Math.max(from + 200, flight.end - window.innerHeight * 0.82);
      return Math.max(0, Math.min(1, (window.scrollY - from) / (to - from)));
    }
    function show() {
      sky.hidden = !flight || progress <= 0 || progress >= 1;
      window.dots.form(number, flight ? progress : 1);
    }
    function replan() {
      flight = still.matches ? null : plan();
      show();
      wake();
    }

    function step() {
      let energy = 0;
      waves = waves.filter(wave => (wave.r += 9) < 620);
      for (let i = 0; i < count; i++) {
        if (pointer.active) {
          const ox = hx[i] + dx[i] - pointer.x;
          const oy = hy[i] + dy[i] - pointer.y;
          const distance = ox * ox + oy * oy;
          if (distance < REACH * REACH) {
            const length = Math.sqrt(distance) || 1;
            const push = (1 - length / REACH) * 2.4;
            vx[i] += ox / length * push;
            vy[i] += oy / length * push;
          }
        }
        for (const wave of waves) {
          const ox = hx[i] - wave.x;
          const oy = hy[i] - wave.y;
          const length = Math.sqrt(ox * ox + oy * oy) || 1;
          if (Math.abs(length - wave.r) > 12) continue;
          const push = 2.6 * (1 - wave.r / 700);
          vx[i] += ox / length * push;
          vy[i] += oy / length * push;
        }
        vx[i] = (vx[i] - dx[i] * 0.05) * 0.84;
        vy[i] = (vy[i] - dy[i] * 0.05) * 0.84;
        dx[i] += vx[i];
        dy[i] += vy[i];
        energy = Math.max(energy, Math.abs(vx[i]), Math.abs(vy[i]), Math.abs(dx[i]) * 0.05, Math.abs(dy[i]) * 0.05);
      }

      look.x += (look.toX - look.x) * 0.14;
      look.y += (look.toY - look.y) * 0.14;
      const looking = Math.abs(look.toX - look.x) + Math.abs(look.toY - look.y) > 0.1;

      const aim = goal();
      progress = Math.abs(aim - progress) < 0.002 ? aim : progress + (aim - progress) * 0.22;
      show();
      draw();
      if (progress !== aim || (visible && (energy > 0.02 || pointer.active || waves.length || looking))) requestAnimationFrame(step);
      else running = false;
    }
    function wake() {
      if (running) return;
      if (still.matches) { progress = 0; show(); draw(); return; }
      running = true;
      requestAnimationFrame(step);
    }
    function scatter(force) {
      if (still.matches) return;
      for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = Math.random() * force;
        vx[i] += Math.cos(angle) * speed;
        vy[i] += Math.sin(angle) * speed;
      }
      wake();
    }

    function lookAt(x, y) {
      const length = Math.hypot(x, y) || 1;
      const amount = length / (length + 160);
      look.toX = x / length * amount * 19;
      look.toY = y / length * amount * 6;
    }
    // Without a mouse to follow, it looks around by itself.
    (function glance() {
      setTimeout(() => {
        if (!mouse && !tilted && visible && !document.hidden && !still.matches) { lookAt((Math.random() - 0.5) * 900, (Math.random() - 0.5) * 500); wake(); }
        glance();
      }, 2800 + Math.random() * 4200);
    })();

    draw();
    image.replaceWith(canvas);
    document.body.append(sky);
    scatter(14);
    window.addEventListener('themechange', draw);
    window.scatterEye = () => scatter(30);

    const place = event => {
      const box = canvas.getBoundingClientRect();
      return { x: (event.clientX - box.left) / box.width * WIDTH, y: (event.clientY - box.top) / box.height * HEIGHT };
    };
    window.addEventListener('pointermove', event => {
      if (event.pointerType !== 'mouse' || !visible || still.matches) return;
      mouse = true;
      const { x, y } = place(event);
      lookAt(x - IRIS.x, y - IRIS.y);
      wake();
    }, { passive: true });

    // The name sits on top of the eye, so listen on the whole hero.
    const hero = holder.parentElement;
    hero.addEventListener('pointermove', event => {
      if (still.matches) return;
      Object.assign(pointer, place(event));
      pointer.active = pointer.x > -REACH && pointer.y > -REACH && pointer.x < WIDTH + REACH && pointer.y < HEIGHT + REACH;
      wake();
    }, { passive: true });
    hero.addEventListener('pointerdown', event => {
      const { x, y } = place(event);
      if (still.matches || x < 0 || y < 0 || x > WIDTH || y > HEIGHT) return;
      waves.push({ x, y, r: 0 });
      if (event.pointerType !== 'mouse') lookAt(x - IRIS.x, y - IRIS.y);
      wake();
    }, { passive: true });
    ['pointerleave', 'pointerup', 'pointercancel'].forEach(type => hero.addEventListener(type, event => {
      if (type === 'pointerup' && event.pointerType === 'mouse') return;
      pointer.active = false;
    }));
    new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; wake(); }).observe(canvas);

    // On a phone, it looks where the phone leans. How it is held at first counts as straight ahead.
    let rest = null;
    function lean(event) {
      if (event.gamma === null || event.beta === null || still.matches) return;
      const angle = window.screen.orientation?.angle || 0;
      const [x, y] = angle === 90 ? [event.beta, -event.gamma] : angle === 270 ? [-event.beta, event.gamma] : [event.gamma, event.beta];
      if (!rest || rest.angle !== angle) { rest = { x, y, angle }; return; }
      // It slowly gets used to a new position.
      rest.x += (x - rest.x) * 0.004;
      rest.y += (y - rest.y) * 0.004;
      tilted = true;
      const [beforeX, beforeY] = [look.toX, look.toY];
      lookAt((x - rest.x) * 22, (y - rest.y) * 22);
      if (Math.abs(look.toX - beforeX) + Math.abs(look.toY - beforeY) < 0.4) { look.toX = beforeX; look.toY = beforeY; return; }
      if (visible) wake();
    }
    if (window.DeviceOrientationEvent && window.matchMedia('(pointer: coarse)').matches) {
      window.addEventListener('deviceorientation', lean);
      // An iPhone sends nothing until it has asked, and may only ask after a tap. The first tap on the eye is a fair moment.
      if (typeof DeviceOrientationEvent.requestPermission === 'function') hero.addEventListener('click', function ask(event) {
        const { x, y } = place(event);
        if (x < 0 || y < 0 || x > WIDTH || y > HEIGHT) return;
        hero.removeEventListener('click', ask);
        DeviceOrientationEvent.requestPermission().catch(() => { /* it keeps looking around by itself */ });
      });
    }

    // The number moves when the page is resized, the font arrives or the count changes.
    document.fonts.ready.then(() => {
      replan();
      progress = goal();
      show();
      new MutationObserver(replan).observe(number, { childList: true, characterData: true, subtree: true });
      window.addEventListener('resize', replan);
    });
    window.addEventListener('scroll', () => { if (goal() !== progress) wake(); }, { passive: true });
    still.addEventListener('change', replan);
  }

  fit();
  window.addEventListener('resize', fit);
  if (image.complete && image.naturalWidth) start();
  else image.addEventListener('load', start, { once: true });
})();
