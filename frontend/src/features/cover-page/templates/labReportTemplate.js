import { A4_HEIGHT, A4_WIDTH, wrapText } from './layoutHelpers';

export const labReportTemplate = {
  id: 'lab_report',
  name: 'Lab Report',
  fileTypeSlug: 'LabReport',
  description: 'North South University engineering lab report cover page with Experiment Name box and Written By / Score table.',
  defaultDepartment: 'Department of Electrical & Computer Engineering',
  fontFamilyCss: '"Times New Roman", "Tinos", Times, serif',

  getInitialData(savedPrefs = {}) {
    const member1 = {
      name: savedPrefs.studentName || '',
      studentId: savedPrefs.studentId || '',
    };
    return {
      department: savedPrefs.department || this.defaultDepartment,
      courseCode: '',
      courseTitle: '',
      section: '',
      semester: '',
      facultyName: '',
      experimentNumber: '',
      experimentTitle: '',
      experimentDate: '',
      submissionDate: '',
      groupNumber: '',
      submittedTo: '',
      members: [
        member1,
        { name: '', studentId: '' },
        { name: '', studentId: '' },
        { name: '', studentId: '' },
      ],
    };
  },

  /**
   * Computes exact A4 coordinates matching Sample 2:
   * - Serif typography (bold university title, regular department, bold LAB REPORT)
   * - Full-width Experiment Name rectangle
   * - Full-width Written By / Score table supporting 1 to 6+ members on 1 page
   */
  buildLayout(data, measureText) {
    const items = [];
    const marginX = 24;
    const contentWidth = A4_WIDTH - marginX * 2; // 547.28 pt
    const centerX = A4_WIDTH / 2;

    const deptText = (data.department || '').trim() || this.defaultDepartment;
    const sectionText = [
      data.section?.trim(),
      data.semester?.trim() ? `(${data.semester.trim()})` : '',
    ]
      .filter(Boolean)
      .join(' ');

    const members = Array.isArray(data.members) && data.members.length > 0 ? data.members : [{ name: '', studentId: '' }];

    // First estimate how much vertical room long titles + N members require so everything stays cleanly on 1 A4 page
    const baseMetaSize = 13;
    const countWrapped = (label, value, size = baseMetaSize) => {
      const val = String(value || '').trim();
      if (!val) return 1;
      const lw = measureText(`${label} `, 'serif-bold', size);
      return wrapText(val, Math.max(140, contentWidth - lw), 'serif-regular', size, measureText).length;
    };

    const expTitleText = (data.experimentTitle || '').trim();
    const expBoxLinesEstimate = expTitleText
      ? wrapText(expTitleText, contentWidth - 20, 'serif-regular', 13, measureText).length
      : 1;

    const extraMetaLines =
      Math.max(0, countWrapped('Course Title:', data.courseTitle) - 1) +
      Math.max(0, countWrapped('Faculty:', data.facultyName) - 1) +
      Math.max(0, countWrapped('Submitted To:', data.submittedTo) - 1);

    const isDense = members.length > 4 || expBoxLinesEstimate > 2 || extraMetaLines > 1;
    const metaSize = isDense ? 11.5 : 13;
    const metaStep = isDense ? 19.5 : 24.5;
    const metaLineHeight = isDense ? 14 : 16;

    // Top centered NSU Logo
    const logoWidth = isDense ? 100 : 114;
    const logoHeight = logoWidth * (434 / 358);
    items.push({
      type: 'image',
      x: (A4_WIDTH - logoWidth) / 2,
      y: isDense ? 22 : 30,
      width: logoWidth,
      height: logoHeight,
    });

    // Centered North South University (Serif Bold)
    let cursorY = isDense ? 156 : 182;
    items.push({
      type: 'text',
      text: 'North South University',
      x: centerX,
      y: cursorY,
      font: 'serif-bold',
      size: 20.5,
      align: 'center',
    });

    // Centered Department (Serif Regular — matches Sample 2 unbolded style)
    const deptSize = 19;
    const deptLines = wrapText(deptText, contentWidth, 'serif-regular', deptSize, measureText);
    cursorY += 27;
    for (const line of deptLines) {
      items.push({
        type: 'text',
        text: line,
        x: centerX,
        y: cursorY,
        font: 'serif-regular',
        size: deptSize,
        align: 'center',
      });
      cursorY += 23;
    }

    // Centered LAB REPORT heading
    cursorY += 11;
    items.push({
      type: 'text',
      text: 'LAB REPORT',
      x: centerX,
      y: cursorY,
      font: 'serif-bold',
      size: 16.5,
      align: 'center',
    });

    cursorY += isDense ? 24 : 30;

    const drawMetaLine = (label, value, yStart) => {
      const labelWithSpace = `${label} `;
      const lw = measureText(labelWithSpace, 'serif-bold', metaSize);
      items.push({
        type: 'text',
        text: label,
        x: marginX,
        y: yStart,
        font: 'serif-bold',
        size: metaSize,
        align: 'left',
      });

      const val = String(value || '').trim();
      if (!val) return yStart + metaStep;

      const maxValWidth = Math.max(140, contentWidth - lw);
      const wrapped = wrapText(val, maxValWidth, 'serif-regular', metaSize, measureText);
      let y = yStart;
      wrapped.forEach((line, idx) => {
        if (idx > 0) y += metaLineHeight;
        items.push({
          type: 'text',
          text: line,
          x: marginX + lw,
          y,
          font: 'serif-regular',
          size: metaSize,
          align: 'left',
        });
      });
      return y + metaStep;
    };

    cursorY = drawMetaLine('Course Code:', data.courseCode, cursorY);
    cursorY = drawMetaLine('Course Title:', data.courseTitle, cursorY);
    cursorY = drawMetaLine('Faculty:', data.facultyName, cursorY);
    cursorY = drawMetaLine('Experiment Number:', data.experimentNumber, cursorY);

    // Experiment Name label + full-width bordered box directly beneath
    items.push({
      type: 'text',
      text: 'Experiment Name:',
      x: marginX,
      y: cursorY,
      font: 'serif-bold',
      size: metaSize,
      align: 'left',
    });

    const boxTop = cursorY + 7;
    const boxLines = expTitleText
      ? wrapText(expTitleText, contentWidth - 20, 'serif-regular', metaSize, measureText)
      : [];
    const boxLineHeight = isDense ? 15 : 17;
    const boxHeight = Math.max(38, boxLines.length * boxLineHeight + 16);

    items.push({
      type: 'rect',
      x: marginX,
      y: boxTop,
      width: contentWidth,
      height: boxHeight,
      strokeWidth: 1.1,
    });

    if (boxLines.length > 0) {
      const blockHeight = boxLines.length * boxLineHeight;
      let textY = boxTop + (boxHeight - blockHeight) / 2 + metaSize * 0.88;
      for (const line of boxLines) {
        items.push({
          type: 'text',
          text: line,
          x: marginX + 10,
          y: textY,
          font: 'serif-regular',
          size: metaSize,
          align: 'left',
        });
        textY += boxLineHeight;
      }
    }

    cursorY = boxTop + boxHeight + (isDense ? 16 : 20);
    cursorY = drawMetaLine('Experiment Date:', data.formattedExperimentDate, cursorY);
    cursorY = drawMetaLine('Date of Submission:', data.formattedSubmissionDate, cursorY);
    cursorY = drawMetaLine('Section:', sectionText, cursorY);
    cursorY = drawMetaLine('Group Number:', data.groupNumber, cursorY);
    cursorY = drawMetaLine('Submitted To:', data.submittedTo, cursorY);

    // Written By / Score Table matching Sample 2 column proportions (11.1%, 48.4%, 24.0%, 16.5%)
    const tableTop = cursorY - 6;
    const col1W = Math.round(contentWidth * 0.111); // Serial No.
    const col2W = Math.round(contentWidth * 0.484); // Group Members Name
    const col3W = Math.round(contentWidth * 0.24); // ID
    const col4W = contentWidth - col1W - col2W - col3W; // Score

    const x0 = marginX;
    const x1 = x0 + col1W;
    const x2 = x1 + col2W;
    const x3 = x2 + col3W;
    const x4 = x0 + contentWidth;

    const remainingBottom = Math.max(140, A4_HEIGHT - 24 - tableTop);
    const row1H = isDense ? 22 : 28;
    const row2H = isDense ? 32 : 40;
    const idealMemberH = isDense ? 24 : 28;
    const memberRowH = Math.max(
      16,
      Math.min(idealMemberH, Math.floor((remainingBottom - row1H - row2H) / members.length))
    );
    const tableFontSize = memberRowH < 20 ? 10 : memberRowH < 23 ? 11 : 12.5;

    const totalTableH = row1H + row2H + members.length * memberRowH;
    const yRow1Bottom = tableTop + row1H;
    const yRow2Bottom = yRow1Bottom + row2H;
    const tableBottom = tableTop + totalTableH;

    // Outer table border
    items.push({
      type: 'rect',
      x: x0,
      y: tableTop,
      width: contentWidth,
      height: totalTableH,
      strokeWidth: 1.1,
    });

    // Vertical column dividers:
    // Col 1 & Col 2 dividers start from Row 2 top (Written By spans Col 1..3); Col 3 divider starts from tableTop (separates Score)
    items.push({ type: 'line', x1, y1: yRow1Bottom, x2: x1, y2: tableBottom, strokeWidth: 1 });
    items.push({ type: 'line', x1: x2, y1: yRow1Bottom, x2, y2: tableBottom, strokeWidth: 1 });
    items.push({ type: 'line', x1: x3, y1: tableTop, x2: x3, y2: tableBottom, strokeWidth: 1 });

    // Row 1 bottom line (full width across Written By | Score)
    items.push({ type: 'line', x1: x0, y1: yRow1Bottom, x2: x4, y2: yRow1Bottom, strokeWidth: 1 });

    // Row 2 bottom line (spans only Cols 1..3; Score cell remains vertically merged down!)
    items.push({ type: 'line', x1: x0, y1: yRow2Bottom, x2: x3, y2: yRow2Bottom, strokeWidth: 1 });

    // Row 1 labels
    items.push({
      type: 'text',
      text: 'Written By:',
      x: x0 + 8,
      y: tableTop + row1H / 2 + 4,
      font: 'serif-regular',
      size: 12.5,
      align: 'left',
    });
    items.push({
      type: 'text',
      text: 'Score',
      x: x3 + col4W / 2,
      y: tableTop + row1H / 2 + 4,
      font: 'serif-regular',
      size: 12.5,
      align: 'center',
    });

    // Row 2 column headers
    items.push({
      type: 'text',
      text: 'Serial',
      x: x0 + col1W / 2,
      y: yRow1Bottom + row2H * 0.42,
      font: 'serif-regular',
      size: 12,
      align: 'center',
    });
    items.push({
      type: 'text',
      text: 'No.',
      x: x0 + col1W / 2,
      y: yRow1Bottom + row2H * 0.78,
      font: 'serif-regular',
      size: 12,
      align: 'center',
    });
    items.push({
      type: 'text',
      text: 'Group Members Name',
      x: x1 + col2W / 2,
      y: yRow1Bottom + row2H / 2 + 4,
      font: 'serif-regular',
      size: 12,
      align: 'center',
    });
    items.push({
      type: 'text',
      text: 'ID',
      x: x2 + col3W / 2,
      y: yRow1Bottom + row2H / 2 + 4,
      font: 'serif-regular',
      size: 12,
      align: 'center',
    });

    // Member rows 1..N
    members.forEach((member, idx) => {
      const rTop = yRow2Bottom + idx * memberRowH;
      const rBottom = rTop + memberRowH;
      if (idx < members.length - 1) {
        items.push({ type: 'line', x1: x0, y1: rBottom, x2: x3, y2: rBottom, strokeWidth: 1 });
      }

      const textBaseline = rTop + memberRowH / 2 + tableFontSize * 0.35;
      items.push({
        type: 'text',
        text: `${idx + 1}.`,
        x: x0 + 8,
        y: textBaseline,
        font: 'serif-regular',
        size: tableFontSize,
        align: 'left',
      });

      // Shrink long member name cleanly to fit column width without spilling
      const memberName = (member?.name || '').trim();
      if (memberName) {
        let nameSize = tableFontSize;
        while (
          nameSize > 8 &&
          measureText(memberName, 'serif-regular', nameSize) > col2W - 14
        ) {
          nameSize -= 0.5;
        }
        items.push({
          type: 'text',
          text: memberName,
          x: x1 + 8,
          y: rTop + memberRowH / 2 + nameSize * 0.35,
          font: 'serif-regular',
          size: nameSize,
          align: 'left',
        });
      }

      const memberId = (member?.studentId || '').trim();
      if (memberId) {
        let idSize = tableFontSize;
        while (
          idSize > 8 &&
          measureText(memberId, 'serif-regular', idSize) > col3W - 12
        ) {
          idSize -= 0.5;
        }
        items.push({
          type: 'text',
          text: memberId,
          x: x2 + col3W / 2,
          y: rTop + memberRowH / 2 + idSize * 0.35,
          font: 'serif-regular',
          size: idSize,
          align: 'center',
        });
      }
    });

    return items;
  },
};
