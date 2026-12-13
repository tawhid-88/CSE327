import nsuLogoUrl from './assets/nsu-logo.png';
import { formatCoverDate } from './coverValidation';
import { A4_HEIGHT, A4_WIDTH, createBrowserMeasurer } from './templates/layoutHelpers';

// 300 DPI A4 dimensions (210mm x 297mm)
const DPI_SCALE = 300 / 72;
const CANVAS_WIDTH = Math.round(A4_WIDTH * DPI_SCALE); // 2480 px
const CANVAS_HEIGHT = Math.round(A4_HEIGHT * DPI_SCALE); // 3508 px

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load North South University logo image.'));
    img.src = src;
  });
}

function toCanvasFont(fontKey, fontSize) {
  const isBold = fontKey.endsWith('-bold');
  const family = fontKey.startsWith('sans')
    ? '"Carlito", Calibri, Arial, sans-serif'
    : '"Times New Roman", "Tinos", Times, serif';
  return `${isBold ? '700' : '400'} ${fontSize}px ${family}`;
}

export async function downloadCoverJpg(template, formData, filename) {
  if (document.fonts && document.fonts.ready) {
    await document.fonts.ready;
  }

  const logoImg = await loadImage(nsuLogoUrl);
  const measureText = createBrowserMeasurer();

  const normalizedData = {
    ...formData,
    formattedSubmissionDate: formatCoverDate(formData.submissionDate),
    formattedExperimentDate: formatCoverDate(formData.experimentDate),
  };

  const scene = template.buildLayout(normalizedData, measureText);
  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_WIDTH;
  canvas.height = CANVAS_HEIGHT;

  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  ctx.scale(DPI_SCALE, DPI_SCALE);
  ctx.fillStyle = '#000000';
  ctx.strokeStyle = '#000000';

  for (const item of scene) {
    if (item.type === 'image') {
      ctx.drawImage(logoImg, item.x, item.y, item.width, item.height);
    } else if (item.type === 'rect') {
      ctx.lineWidth = item.strokeWidth || 1;
      ctx.strokeRect(item.x, item.y, item.width, item.height);
    } else if (item.type === 'line') {
      ctx.lineWidth = item.strokeWidth || 1;
      ctx.beginPath();
      ctx.moveTo(item.x1, item.y1);
      ctx.lineTo(item.x2, item.y2);
      ctx.stroke();
    } else if (item.type === 'text' && item.text) {
      ctx.font = toCanvasFont(item.font, item.size);
      ctx.textAlign = item.align === 'center' ? 'center' : 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(item.text, item.x, item.y);
    }
  }

  const blob = await new Promise((resolve) =>
    canvas.toBlob((res) => resolve(res), 'image/jpeg', 0.95)
  );
  if (!blob) {
    throw new Error('Could not render JPG image.');
  }

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
