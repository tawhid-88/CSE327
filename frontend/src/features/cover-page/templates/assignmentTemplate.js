import { A4_HEIGHT, A4_WIDTH, wrapText } from './layoutHelpers';

export const assignmentTemplate = {
  id: 'assignment',
  name: 'Assignment',
  fileTypeSlug: 'Assignment',
  description: 'Standard North South University individual assignment cover page (sans-serif layout).',
  defaultDepartment: 'Department of Electrical and Computer Engineering',
  fontFamilyCss: '"Times New Roman", "Tinos", Times, serif',

  getInitialData(savedPrefs = {}) {
    return {
      department: savedPrefs.department || this.defaultDepartment,
      courseCode: '',
      courseTitle: '',
      section: '',
      semester: '',
      assignmentNumber: '',
      assignmentTitle: '',
      facultyName: '',
      studentName: savedPrefs.studentName || '',
      studentId: savedPrefs.studentId || '',
      submissionDate: '',
    };
  },

  /**
   * Computes exact A4 point coordinates matching Sample 1.
   * All elements (logo, header, upper block, ASSIGNMENT heading, lower block) use a single
   * coordinate space shared by A4Preview, PDF export, and JPG canvas export.
   */
  buildLayout(data, measureText) {
    const items = [];
    const marginLeft = 91; // ~15.3% of A4 width (matches Sample 1's 1.25in margin)
    const marginRight = 64;
    const contentWidth = A4_WIDTH - marginLeft - marginRight;
    const centerX = A4_WIDTH / 2;

    const deptText = (data.department || '').trim() || this.defaultDepartment;
    const courseText = [data.courseCode?.trim(), data.courseTitle?.trim()]
      .filter(Boolean)
      .join(' - ');
    const sectionText = [
      data.section?.trim(),
      data.semester?.trim() ? `(${data.semester.trim()})` : '',
    ]
      .filter(Boolean)
      .join(' ');

    const headingText = data.assignmentNumber?.trim()
      ? `ASSIGNMENT - ${data.assignmentNumber.trim()}`
      : 'ASSIGNMENT';

    // Logo centered at top (134 x 162.4 pt matching Sample 1 scale)
    const logoWidth = 134;
    const logoHeight = 162.4;
    const logoX = (A4_WIDTH - logoWidth) / 2;
    const logoY = 72;
    items.push({ type: 'image', x: logoX, y: logoY, width: logoWidth, height: logoHeight });

    // Centered University Name
    const uniSize = 20.5;
    items.push({
      type: 'text',
      text: 'North South University',
      x: centerX,
      y: 288,
      font: 'sans-bold',
      size: uniSize,
      align: 'center',
    });

    // Centered Department Name (auto-wraps cleanly if custom department is long)
    const deptSize = 16;
    const deptLines = wrapText(deptText, A4_WIDTH - 108, 'sans-bold', deptSize, measureText);
    let cursorY = 324;
    for (const line of deptLines) {
      items.push({
        type: 'text',
        text: line,
        x: centerX,
        y: cursorY,
        font: 'sans-bold',
        size: deptSize,
        align: 'center',
      });
      cursorY += 20;
    }

    // Determine vertical budget for upper + middle + lower blocks so everything stays on 1 A4 page
    const infoFontSize = 14.5;
    const drawLabeledRow = (label, value, startY, rowGap, lineHeight) => {
      const labelText = `${label} `;
      const labelWidth = measureText(labelText, 'serif-bold', infoFontSize);
      items.push({
        type: 'text',
        text: label,
        x: marginLeft,
        y: startY,
        font: 'serif-bold',
        size: infoFontSize,
        align: 'left',
      });

      const valStr = String(value || '').trim();
      if (!valStr) {
        return startY + rowGap;
      }

      const firstLineMax = Math.max(120, contentWidth - labelWidth);
      const wrappedLines = wrapText(valStr, firstLineMax, 'serif-regular', infoFontSize, measureText);
      items.push({
        type: 'text',
        text: wrappedLines[0],
        x: marginLeft + labelWidth,
        y: startY,
        font: 'serif-regular',
        size: infoFontSize,
        align: 'left',
      });

      let y = startY;
      for (let i = 1; i < wrappedLines.length; i++) {
        y += lineHeight;
        items.push({
          type: 'text',
          text: wrappedLines[i],
          x: marginLeft + labelWidth,
          y,
          font: 'serif-regular',
          size: infoFontSize,
          align: 'left',
        });
      }
      return y + rowGap;
    };

    // Measure first with standard spacing; compress gracefully if very long titles would overflow
    const estimateNeededHeight = (rowGap, lineHeight) => {
      const estLines = (label, val) => {
        if (!val) return 1;
        const lw = measureText(`${label} `, 'serif-bold', infoFontSize);
        return wrapText(val, Math.max(120, contentWidth - lw), 'serif-regular', infoFontSize, measureText).length;
      };
      const upperLines =
        estLines('Name:', data.studentName) +
        estLines('ID:', data.studentId) +
        estLines('Course:', courseText) +
        estLines('Section:', sectionText);
      const titleLines = data.assignmentTitle?.trim()
        ? wrapText(data.assignmentTitle.trim(), contentWidth, 'serif-regular', 14, measureText).length
        : 0;
      const lowerLines =
        estLines('Submitted To:', data.facultyName) +
        estLines('Submission Date:', data.formattedSubmissionDate);
      return (
        upperLines * lineHeight +
        4 * (rowGap - lineHeight) +
        52 +
        titleLines * 18 +
        lowerLines * lineHeight +
        2 * (rowGap - lineHeight)
      );
    };

    let yUpper = Math.max(cursorY + 62, 412);
    const available = A4_HEIGHT - 54 - yUpper;
    const standardRowGap = 35;
    const compact = estimateNeededHeight(standardRowGap, 18) > available;
    const rowGap = compact ? 25 : standardRowGap;
    const lineHeight = compact ? 16 : 18;
    if (compact) yUpper = Math.max(cursorY + 34, 384);

    // Upper Student & Course Block
    let y = yUpper;
    y = drawLabeledRow('Name:', data.studentName, y, rowGap, lineHeight);
    y = drawLabeledRow('ID:', data.studentId, y, rowGap, lineHeight);
    y = drawLabeledRow('Course:', courseText, y, rowGap, lineHeight);
    y = drawLabeledRow('Section:', sectionText, y, rowGap, lineHeight);

    // Middle Centered ASSIGNMENT Heading (+ optional Assignment Title cleanly below)
    y = compact ? y + 18 : Math.max(y + 28, 594);
    items.push({
      type: 'text',
      text: headingText,
      x: centerX,
      y,
      font: 'sans-bold',
      size: 17,
      align: 'center',
    });

    if (data.assignmentTitle?.trim()) {
      const titleSize = compact ? 12 : 14;
      const titleLines = wrapText(
        data.assignmentTitle.trim(),
        A4_WIDTH - 140,
        'serif-regular',
        titleSize,
        measureText
      );
      for (const tLine of titleLines) {
        y += compact ? 16 : 19;
        items.push({
          type: 'text',
          text: tLine,
          x: centerX,
          y,
          font: 'serif-regular',
          size: titleSize,
          align: 'center',
        });
      }
    }

    // Lower Submission Block
    y = compact ? y + 24 : Math.max(y + 42, 640);
    y = drawLabeledRow('Submitted To:', data.facultyName, y, rowGap, lineHeight);
    drawLabeledRow('Submission Date:', data.formattedSubmissionDate, y, rowGap, lineHeight);

    return items;
  },
};
