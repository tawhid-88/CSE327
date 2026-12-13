import React, { useEffect, useMemo, useState } from 'react';
import nsuLogoUrl from '../assets/nsu-logo.png';
import { formatCoverDate } from '../coverValidation';
import { A4_HEIGHT, A4_WIDTH, createBrowserMeasurer } from '../templates/layoutHelpers';

function getSvgFontProps(fontKey) {
  const isBold = fontKey.endsWith('-bold');
  const family = fontKey.startsWith('sans')
    ? '"Carlito", Calibri, Arial, sans-serif'
    : '"Times New Roman", "Tinos", Times, serif';
  return {
    fontFamily: family,
    fontWeight: isBold ? 700 : 400,
  };
}

export default function A4Preview({ template, formData }) {
  const [fontVersion, setFontVersion] = useState(0);

  useEffect(() => {
    let active = true;
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (active) setFontVersion((v) => v + 1);
      });
    }
    return () => {
      active = false;
    };
  }, []);

  const measureText = useMemo(() => createBrowserMeasurer(), []);

  const scene = useMemo(() => {
    void fontVersion;
    const normalized = {
      ...formData,
      formattedSubmissionDate: formatCoverDate(formData.submissionDate),
      formattedExperimentDate: formatCoverDate(formData.experimentDate),
    };
    return template.buildLayout(normalized, measureText);
  }, [template, formData, measureText, fontVersion]);

  return (
    <div className="cover-a4-frame">
      <svg
        className="cover-a4-svg"
        viewBox={`0 0 ${A4_WIDTH} ${A4_HEIGHT}`}
        role="img"
        aria-label={`Live A4 preview for ${template.name} cover page`}
      >
        <rect x="0" y="0" width={A4_WIDTH} height={A4_HEIGHT} fill="#ffffff" />
        {scene.map((item, idx) => {
          if (item.type === 'image') {
            return (
              <image
                key={idx}
                href={nsuLogoUrl}
                x={item.x}
                y={item.y}
                width={item.width}
                height={item.height}
                preserveAspectRatio="xMidYMid meet"
              />
            );
          }
          if (item.type === 'rect') {
            return (
              <rect
                key={idx}
                x={item.x}
                y={item.y}
                width={item.width}
                height={item.height}
                fill="none"
                stroke="#000000"
                strokeWidth={item.strokeWidth || 1}
              />
            );
          }
          if (item.type === 'line') {
            return (
              <line
                key={idx}
                x1={item.x1}
                y1={item.y1}
                x2={item.x2}
                y2={item.y2}
                stroke="#000000"
                strokeWidth={item.strokeWidth || 1}
              />
            );
          }
          if (item.type === 'text' && item.text) {
            const { fontFamily, fontWeight } = getSvgFontProps(item.font);
            return (
              <text
                key={idx}
                x={item.x}
                y={item.y}
                fontSize={item.size}
                fontFamily={fontFamily}
                fontWeight={fontWeight}
                fill="#000000"
                textAnchor={item.align === 'center' ? 'middle' : 'start'}
              >
                {item.text}
              </text>
            );
          }
          return null;
        })}
      </svg>
    </div>
  );
}
