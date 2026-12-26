// Draws the year as a picture for a story: 1080 by 1920, with the edges that apps cover left empty.
// Everything on it is read from the page.
(() => {
  const button = document.querySelector('#save-year');
  const WIDTH = 1080, HEIGHT = 1920, SIDE = 84;
  const INK = '#fff', DIM = '#a0a0a0', PAPER = '#111', EMBER = '#f03c00';
  const text = (selector, node = document) => node.querySelector(selector)?.textContent.trim() || '';

  async function draw() {
    const eye = new Image();
    eye.src = '/img/me.png';
    await Promise.all([eye.decode(), document.fonts.load('600 100px Inter'), document.fonts.load('400 30px Inter')]);
    const canvas = document.createElement('canvas');
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    const pen = canvas.getContext('2d');

    // Not every browser has letterSpacing on a canvas. Measuring from the start keeps the kerning.
    function write(value, x, y, size, { weight = 400, color = INK, spacing = -0.02, right = false } = {}) {
      pen.font = `${weight} ${size}px Inter, Arial, sans-serif`;
      pen.fillStyle = color;
      const letters = [...value];
      const at = index => pen.measureText(letters.slice(0, index + 1).join('')).width - pen.measureText(letters[index]).width + index * spacing * size;
      const width = pen.measureText(value).width + (letters.length - 1) * spacing * size;
      letters.forEach((letter, index) => pen.fillText(letter, x + at(index) - (right ? width : 0), y));
      return x + width;
    }

    pen.fillStyle = PAPER;
    pen.fillRect(0, 0, WIDTH, HEIGHT);
    pen.imageSmoothingEnabled = false;
    // Only the white dots of the eye are kept.
    pen.globalCompositeOperation = 'lighten';
    pen.drawImage(eye, (WIDTH - 848) / 2, 296, 848, 836);
    pen.globalCompositeOperation = 'source-over';

    write('Amir Ansarpour on GitHub', SIDE, 250, 32);
    write('amiransarpour.ir', WIDTH - SIDE, 250, 32, { right: true });

    const year = text('h1').replace('.', '');
    const end = write(year, SIDE - 14, 1130, 330, { weight: 600, spacing: -0.075 });
    write('.', end - 26, 1130, 330, { weight: 600, color: EMBER });
    const number = write(text('.stat-number'), SIDE, 1235, 76, { spacing: -0.05 });
    write(text('.stat-caption'), number + 22, 1235, 32, { color: DIM });

    const months = [...document.querySelectorAll('.year-months li')];
    const gap = 12, bar = (WIDTH - SIDE * 2 - gap * 11) / 12;
    months.forEach((month, index) => {
      const x = SIDE + index * (bar + gap);
      const height = Math.max(3, Number(month.style.getPropertyValue('--share')) * 150);
      pen.fillStyle = month.classList.contains('is-best') ? EMBER : INK;
      pen.fillRect(x, 1435 - height, bar, height);
      write(text('span', month), x, 1470, 22, { color: DIM });
    });

    const facts = [...document.querySelectorAll('.year-facts div')].map(fact => [text('dt', fact), text('dd', fact)]);
    ['Busiest day', 'Longest streak', 'Favourite weekday', 'Top language'].map(name => facts.find(fact => fact[0] === name)).filter(Boolean).forEach(([name, value], index) => {
      const x = index % 2 ? WIDTH / 2 + 12 : SIDE;
      const y = 1535 + Math.floor(index / 2) * 108;
      write(name, x, y, 24, { color: DIM });
      write(value, x, y + 50, 48, { spacing: -0.045 });
    });
    return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('No picture')), 'image/png'));
  }

  function download(file) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(file);
    link.download = file.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  }

  const label = button.textContent;
  button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      const file = new File([await draw()], `amir-ansarpour-${text('h1').replace('.', '')}.png`, { type: 'image/png' });
      // On a phone, the share sheet leads straight to a story or the photos.
      if (window.matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file] }).catch(error => { if (error.name !== 'AbortError') download(file); });
      } else download(file);
      button.textContent = label;
    } catch (_) {
      button.textContent = "That didn't work. Try again";
    }
    button.disabled = false;
  });
})();
