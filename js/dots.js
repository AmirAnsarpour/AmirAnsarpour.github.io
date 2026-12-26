// Shared by the two places where dots turn into text: the big number and the last line.
window.dots = {
  // "#f03c00" in a CSS variable, as the little-endian number that ImageData wants.
  color(name) {
    let hex = getComputedStyle(document.documentElement).getPropertyValue(name).trim().slice(1);
    if (hex.length === 3) hex = hex.replace(/./g, '$&$&');
    const value = parseInt(hex, 16);
    return (0xff000000 | (value & 255) << 16 | value & 0xff00 | value >> 16) >>> 0;
  },

  // Every cell that the text of a node covers, drawn exactly where the page has it.
  // left and top are the corner of the area in the window, and width and height count cells.
  stencil(node, { left, top, width, height, cell }) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const pen = canvas.getContext('2d', { willReadFrequently: true });
    const style = getComputedStyle(node);
    pen.scale(1 / cell, 1 / cell);
    pen.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    // Browsers put the baseline on a whole pixel.
    const ascent = Math.round(pen.measureText('0').fontBoundingBoxAscent);
    const range = document.createRange();
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const text = walker.currentNode;
      pen.fillStyle = text.parentElement.closest('.period') ? '#f00' : '#000';
      for (let i = 0; i < text.length; i++) {
        range.setStart(text, i);
        range.setEnd(text, i + 1);
        // The left edge of a letter already includes its kerning. Its width doesn't tell where that went.
        const box = range.getBoundingClientRect();
        pen.fillText(text.data[i], box.left - left, box.top + ascent - top);
      }
    }
    const ink = pen.getImageData(0, 0, width, height).data;
    const cells = [];
    for (let x = 0; x < width; x++) {
      for (let y = 0; y < height; y++) {
        const i = (y * width + x) * 4;
        if (ink[i + 3] > 127) cells.push({ x, y, accent: ink[i] > 127 });
      }
    }
    return cells;
  },

  // The real text fades in under the last dots.
  form(node, progress) {
    node.classList.toggle('is-forming', progress < 1);
    node.style.setProperty('--formed', Math.max(0, (progress - 0.88) / 0.12).toFixed(3));
  }
};
