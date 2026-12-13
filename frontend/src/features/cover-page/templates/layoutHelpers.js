export const A4_WIDTH = 595.28;
export const A4_HEIGHT = 841.89;

const canvasCtx =
  typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null;

const AVG_WIDTH_RATIO = {
  'sans-regular': 0.48,
  'sans-bold': 0.51,
  'serif-regular': 0.45,
  'serif-bold': 0.49,
};

export function createBrowserMeasurer() {
  return function measureText(text, fontKey, fontSize) {
    const str = String(text || '');
    if (!str) return 0;
    if (canvasCtx) {
      const isBold = fontKey.endsWith('-bold');
      const family = fontKey.startsWith('sans')
        ? '"Carlito", Calibri, Arial, sans-serif'
        : '"Times New Roman", "Tinos", Times, serif';
      canvasCtx.font = `${isBold ? '700' : '400'} ${fontSize}px ${family}`;
      const width = canvasCtx.measureText(str).width;
      if (width > 0) return width;
    }
    return str.length * fontSize * (AVG_WIDTH_RATIO[fontKey] || 0.48);
  };
}

/** Word-wraps text cleanly to fit within maxWidth, breaking oversized tokens if needed. */
export function wrapText(text, maxWidth, fontKey, fontSize, measureText) {
  const paragraphs = String(text || '').split(/\r?\n/);
  const lines = [];

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      if (paragraphs.length > 1) lines.push('');
      continue;
    }
    const words = trimmed.split(/\s+/);
    let currentLine = '';

    for (const word of words) {
      const candidate = currentLine ? `${currentLine} ${word}` : word;
      if (measureText(candidate, fontKey, fontSize) <= maxWidth) {
        currentLine = candidate;
      } else if (!currentLine) {
        // Hard-break a single extra-long token with no spaces
        let chunk = '';
        for (const ch of word) {
          if (measureText(chunk + ch, fontKey, fontSize) <= maxWidth) {
            chunk += ch;
          } else {
            if (chunk) lines.push(chunk);
            chunk = ch;
          }
        }
        currentLine = chunk;
      } else {
        lines.push(currentLine);
        if (measureText(word, fontKey, fontSize) <= maxWidth) {
          currentLine = word;
        } else {
          let chunk = '';
          for (const ch of word) {
            if (measureText(chunk + ch, fontKey, fontSize) <= maxWidth) {
              chunk += ch;
            } else {
              if (chunk) lines.push(chunk);
              chunk = ch;
            }
          }
          currentLine = chunk;
        }
      }
    }
    if (currentLine) lines.push(currentLine);
  }

  return lines.length ? lines : [''];
}
