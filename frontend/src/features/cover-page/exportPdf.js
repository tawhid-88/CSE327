import { PDFDocument, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import nsuLogoUrl from './assets/nsu-logo.png';
import carlitoRegularUrl from './assets/fonts/carlito-regular.ttf';
import carlitoBoldUrl from './assets/fonts/carlito-bold.ttf';
import tinosRegularUrl from './assets/fonts/tinos-regular.ttf';
import tinosBoldUrl from './assets/fonts/tinos-bold.ttf';
import { formatCoverDate } from './coverValidation';
import { A4_HEIGHT, A4_WIDTH } from './templates/layoutHelpers';

let cachedAssetBytesPromise = null;

async function fetchArrayBuffer(url) {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to load cover asset: ${url}`);
  }
  return new Uint8Array(await res.arrayBuffer());
}

export function loadCoverAssetBytes() {
  if (!cachedAssetBytesPromise) {
    cachedAssetBytesPromise = Promise.all([
      fetchArrayBuffer(nsuLogoUrl),
      fetchArrayBuffer(carlitoRegularUrl),
      fetchArrayBuffer(carlitoBoldUrl),
      fetchArrayBuffer(tinosRegularUrl),
      fetchArrayBuffer(tinosBoldUrl),
    ]).then(([logo, sansRegular, sansBold, serifRegular, serifBold]) => ({
      logo,
      sansRegular,
      sansBold,
      serifRegular,
      serifBold,
    }));
  }
  return cachedAssetBytesPromise;
}

/**
 * Generates an A4 PDF (595.28 x 841.89 pt) with embedded TrueType fonts and selectable text.
 * Pure helper decoupled from DOM triggers so both browser downloads and Node tests can call it.
 */
export async function generateCoverPdfBytes(template, formData, assetBytes) {
  const assets = assetBytes || (await loadCoverAssetBytes());
  const pdfDoc = await PDFDocument.create();
  pdfDoc.registerFontkit(fontkit);

  const [logoImage, sansRegular, sansBold, serifRegular, serifBold] = await Promise.all([
    pdfDoc.embedPng(assets.logo),
    pdfDoc.embedFont(assets.sansRegular, { subset: true }),
    pdfDoc.embedFont(assets.sansBold, { subset: true }),
    pdfDoc.embedFont(assets.serifRegular, { subset: true }),
    pdfDoc.embedFont(assets.serifBold, { subset: true }),
  ]);

  const fontMap = {
    'sans-regular': sansRegular,
    'sans-bold': sansBold,
    'serif-regular': serifRegular,
    'serif-bold': serifBold,
  };

  const measureText = (text, fontKey, fontSize) => {
    const font = fontMap[fontKey] || sansRegular;
    return font.widthOfTextAtSize(String(text || ''), fontSize);
  };

  const normalizedData = {
    ...formData,
    formattedSubmissionDate: formatCoverDate(formData.submissionDate),
    formattedExperimentDate: formatCoverDate(formData.experimentDate),
  };

  const scene = template.buildLayout(normalizedData, measureText);
  const page = pdfDoc.addPage([A4_WIDTH, A4_HEIGHT]);
  const black = rgb(0, 0, 0);

  for (const item of scene) {
    if (item.type === 'image') {
      page.drawImage(logoImage, {
        x: item.x,
        y: A4_HEIGHT - item.y - item.height,
        width: item.width,
        height: item.height,
      });
    } else if (item.type === 'rect') {
      page.drawRectangle({
        x: item.x,
        y: A4_HEIGHT - item.y - item.height,
        width: item.width,
        height: item.height,
        borderColor: black,
        borderWidth: item.strokeWidth || 1,
      });
    } else if (item.type === 'line') {
      page.drawLine({
        start: { x: item.x1, y: A4_HEIGHT - item.y1 },
        end: { x: item.x2, y: A4_HEIGHT - item.y2 },
        thickness: item.strokeWidth || 1,
        color: black,
      });
    } else if (item.type === 'text' && item.text) {
      const font = fontMap[item.font] || sansRegular;
      const textWidth = font.widthOfTextAtSize(item.text, item.size);
      const drawX = item.align === 'center' ? item.x - textWidth / 2 : item.x;
      page.drawText(item.text, {
        x: drawX,
        y: A4_HEIGHT - item.y,
        size: item.size,
        font,
        color: black,
      });
    }
  }

  return pdfDoc.save();
}

export async function downloadCoverPdf(template, formData, filename) {
  const bytes = await generateCoverPdfBytes(template, formData);
  const blob = new Blob([bytes], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
