// Something to do on a missing page: break the eye out of the wall, dot by dot.
(() => {
  const holder = document.querySelector('#game');
  const canvas = holder.querySelector('canvas');
  const status = document.querySelector('#game-status');
  const button = document.querySelector('#game-start');
  const pen = canvas.getContext('2d', { willReadFrequently: true });
  const WIDTH = canvas.width;
  const HEIGHT = canvas.height;
  const RADIUS = 7;
  const BITE = 20;
  const PADDLE = { width: 84, height: 8, y: HEIGHT - 26 };
  const WIN = 0.9;
  const frame = pen.createImageData(WIDTH, HEIGHT);
  const pixels = new Uint32Array(frame.data.buffer);
  const EMBER = 0xff0045ff;
  let picture;
  let wall = new Uint8Array(WIDTH * HEIGHT);
  let all = 0;
  let left = 0;
  let sparks = [];
  let balls = 0;
  let state = 'idle';     // idle, ready, playing
  let ball = { x: 0, y: 0, vx: 0, vy: 0 };
  let paddle = WIDTH / 2;
  let speed = 0;
  const keys = {};
  let request = 0;
  let last = 0;
  let pending = 0;

  const dotColor = () => document.documentElement.dataset.theme === 'dark' ? 0xff151515 : 0xffffffff;
  function draw() {
    const dot = dotColor();
    for (let i = 0; i < pixels.length; i++) pixels[i] = wall[i] ? dot : 0;
    for (const spark of sparks) {
      const x = Math.round(spark.x);
      const y = Math.round(spark.y);
      if (x >= 0 && x < WIDTH && y >= 0 && y < HEIGHT) pixels[y * WIDTH + x] = EMBER;
    }
    pen.putImageData(frame, 0, 0);
    if (state === 'idle') return;
    pen.fillStyle = document.documentElement.dataset.theme === 'dark' ? '#151515' : '#fff';
    pen.fillRect(Math.round(paddle - PADDLE.width / 2), PADDLE.y, PADDLE.width, PADDLE.height);
    pen.fillStyle = '#ff4500';
    pen.beginPath();
    pen.arc(ball.x, ball.y, RADIUS, 0, Math.PI * 2);
    pen.fill();
  }
  function build() {
    wall = new Uint8Array(WIDTH * HEIGHT);
    all = 0;
    for (let i = 0; i < picture.length / 4; i++) if (picture[i * 4] > 127) { wall[i] = 1; all++; }
    left = all;
  }
  function report() {
    status.textContent = `${Math.floor((1 - left / all) * 100)}% broken, ${balls} ball${balls === 1 ? '' : 's'} left`;
  }
  function ready() {
    state = 'ready';
    ball = { x: paddle, y: PADDLE.y - RADIUS, vx: 0, vy: 0 };
  }
  function launch() {
    if (state !== 'ready') return;
    state = 'playing';
    speed = 6;
    ball.vx = (Math.random() - 0.5) * 4;
    ball.vy = -Math.sqrt(speed ** 2 - ball.vx ** 2);
  }
  function begin() {
    build();
    sparks = [];
    balls = 3;
    ready();
    button.textContent = 'Restart';
    status.textContent = 'Click or press space to launch.';
    canvas.focus({ preventScroll: true });
    if (!request) { last = 0; request = requestAnimationFrame(loop); }
  }
  function finish(text) {
    state = 'idle';
    status.textContent = text;
    button.textContent = 'Play again';
  }

  // Bites the dots around the ball and returns where they were, so it knows which way to bounce.
  function bite() {
    let hits = 0;
    let sumX = 0;
    let sumY = 0;
    const cx = Math.round(ball.x);
    const cy = Math.round(ball.y);
    for (let y = Math.max(0, cy - BITE); y <= Math.min(HEIGHT - 1, cy + BITE); y++) {
      for (let x = Math.max(0, cx - BITE); x <= Math.min(WIDTH - 1, cx + BITE); x++) {
        const i = y * WIDTH + x;
        if (!wall[i] || (x - cx) ** 2 + (y - cy) ** 2 > BITE ** 2) continue;
        wall[i] = 0;
        hits++;
        sumX += x - ball.x;
        sumY += y - ball.y;
        if (Math.random() < 0.7) sparks.push({ x, y, vx: ball.vx * 0.3 + (Math.random() - 0.5) * 3, vy: (Math.random() - 0.7) * 3, life: 40 + Math.random() * 40 });
      }
    }
    left -= hits;
    return hits ? { hits, x: sumX / hits, y: sumY / hits } : null;
  }
  function move() {
    paddle += ((keys.ArrowRight ? 1 : 0) - (keys.ArrowLeft ? 1 : 0)) * 8;
    paddle = Math.max(PADDLE.width / 2, Math.min(WIDTH - PADDLE.width / 2, paddle));
    sparks = sparks.filter(spark => { spark.x += spark.vx; spark.y += spark.vy; spark.vy += 0.12; return --spark.life > 0 && spark.y < HEIGHT; });
    if (state === 'ready') ball.x = paddle;
    if (state !== 'playing') return;
    ball.x += ball.vx;
    ball.y += ball.vy;
    if (ball.x < RADIUS) { ball.x = RADIUS; ball.vx = Math.abs(ball.vx); }
    if (ball.x > WIDTH - RADIUS) { ball.x = WIDTH - RADIUS; ball.vx = -Math.abs(ball.vx); }
    if (ball.y < RADIUS) { ball.y = RADIUS; ball.vy = Math.abs(ball.vy); }
    if (ball.vy > 0 && ball.y > PADDLE.y - RADIUS && ball.y < PADDLE.y + PADDLE.height + RADIUS && Math.abs(ball.x - paddle) < PADDLE.width / 2 + RADIUS) {
      // The edge of the paddle sends it off at a sharper angle.
      const angle = (ball.x - paddle) / (PADDLE.width / 2 + RADIUS) * 1.05;
      speed = Math.min(9, speed + 0.12);
      ball.vx = Math.sin(angle) * speed;
      ball.vy = -Math.cos(angle) * speed;
      ball.y = PADDLE.y - RADIUS;
    }
    const hit = bite();
    if (hit) {
      report();
      // A few loose dots don't stop it.
      if (hit.hits > 90) {
        if (Math.abs(hit.y) >= Math.abs(hit.x)) ball.vy = -Math.sign(hit.y) * Math.abs(ball.vy);
        else ball.vx = -Math.sign(hit.x) * Math.abs(ball.vx);
        // Never sideways for long.
        if (Math.abs(ball.vy) < 1.4) ball.vy = 1.4 * (Math.sign(ball.vy) || 1);
      }
      if (left <= all * (1 - WIN)) { finish('Nothing left to look at. You won.'); return; }
    }
    if (ball.y > HEIGHT + RADIUS) {
      balls--;
      if (balls) { ready(); report(); } else finish(`Game over. ${Math.floor((1 - left / all) * 100)}% broken.`);
    }
  }
  function loop(now) {
    // Fixed steps, so it plays the same on a 60 and a 120 Hz screen.
    const steps = last ? Math.min(4, Math.round((now - last) / (1000 / 60) * 2) / 2) : 1;
    pending += steps;
    last = now;
    while (pending >= 1) { move(); pending--; }
    draw();
    request = state !== 'idle' || sparks.length ? requestAnimationFrame(loop) : 0;
  }

  function steer(event) {
    const box = canvas.getBoundingClientRect();
    paddle = (event.clientX - box.left) / box.width * WIDTH;
  }
  window.addEventListener('pointermove', event => { if (state !== 'idle') steer(event); }, { passive: true });
  canvas.addEventListener('pointerdown', event => { if (state === 'idle') begin(); else { steer(event); launch(); } });
  button.addEventListener('click', begin);
  document.addEventListener('keydown', event => {
    if (state === 'idle') return;
    if (event.key in { ArrowLeft: 1, ArrowRight: 1 }) { keys[event.key] = true; event.preventDefault(); }
    if (event.key === ' ' && event.target !== button) { event.preventDefault(); launch(); }
  });
  document.addEventListener('keyup', event => { keys[event.key] = false; });
  window.addEventListener('blur', () => { keys.ArrowLeft = keys.ArrowRight = false; });
  window.addEventListener('themechange', draw);
  canvas.tabIndex = -1;

  const image = new Image();
  image.onload = () => {
    pen.drawImage(image, 0, 0);
    picture = pen.getImageData(0, 0, WIDTH, 418).data;
    build();
    draw();
  };
  image.src = '/img/me.png';
})();
