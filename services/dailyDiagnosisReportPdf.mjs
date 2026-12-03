import { createDiagnosisColorMap, normalizeDiagnosisName } from './diagnosisColors.mjs';
import { departmentLabel } from './departments.mjs';

export async function createDailyDiagnosisReportPdf(report) {
  const { jsPDF } = await import('jspdf');
  const autoTable = (await import('jspdf-autotable')).default;
  const doc = new jsPDF({ unit: 'pt', format: 'a4', orientation: 'landscape' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 30;
  const department = departmentLabel(report.department);
  const title = report.reportTitle || 'MONTHLY DIAGNOSIS REPORT';
  const periodLabel = report.dailyDateLabel
    ? `Encounter date: ${report.dailyDateLabel} E.C.`
    : `Reporting month: ${report.monthName} ${report.year} E.C.`;
  const headingLabel = `${periodLabel}${department ? ` · Department: ${department}` : ''}`;

  doc.setProperties({
    title: `${title} - ${headingLabel}`,
    subject: 'Individual patient diagnosis records',
    author: 'Buta Bedaso Health Center',
  });

  const drawHeader = () => {
    doc.setTextColor(25, 55, 45);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    doc.text(title, pageWidth / 2, 27, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text('Buta Bedaso Health Center', pageWidth / 2, 43, { align: 'center' });
    doc.text(headingLabel, pageWidth / 2, 57, {
      align: 'center',
    });
  };

  const diagnosisGroupKey = (record) => normalizeDiagnosisName(
    `code:${String(record.diagnosisCode || '').trim()}|name:${record.diagnosisName}`
  );
  const diagnosisGroupCounts = new Map();
  report.records.forEach((record) => {
    const key = diagnosisGroupKey(record);
    diagnosisGroupCounts.set(key, (diagnosisGroupCounts.get(key) || 0) + 1);
  });
  const diagnosisColors = createDiagnosisColorMap(
    report.records.map(diagnosisGroupKey)
  );
  let previousDiagnosisGroup = null;

  autoTable(doc, {
    startY: 72,
    head: [['No.', 'Diagnosis Code', 'Diagnosis Name', 'Age', 'Sex', 'Ethiopian Date']],
    body: report.records.map((record) => {
      const groupKey = diagnosisGroupKey(record);
      const colors = diagnosisColors.get(groupKey);
      const groupCount = diagnosisGroupCounts.get(groupKey);
      const startsDiagnosisGroup = groupKey !== previousDiagnosisGroup;
      previousDiagnosisGroup = groupKey;
      const rowStyles = {
        fillColor: colors?.background,
        lineColor: startsDiagnosisGroup ? [165, 180, 171] : undefined,
        lineWidth: startsDiagnosisGroup
          ? { top: 1, right: 0.4, bottom: 0.4, left: 0.4 }
          : undefined,
      };
      return [
        { content: record.number, styles: rowStyles },
        {
          content: record.diagnosisCode || '—',
          styles: { ...rowStyles, fontStyle: startsDiagnosisGroup ? 'bold' : 'normal' },
        },
        {
          content: startsDiagnosisGroup
            ? `${record.diagnosisName} (${groupCount} case${groupCount === 1 ? '' : 's'})`
            : record.diagnosisName,
          styles: {
            ...rowStyles,
            textColor: colors?.text,
            fontStyle: startsDiagnosisGroup ? 'bold' : 'normal',
          },
        },
        { content: record.age ?? '', styles: rowStyles },
        { content: record.sex ?? '', styles: rowStyles },
        { content: record.date, styles: rowStyles },
      ];
    }),
    showHead: 'everyPage',
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: 4,
      overflow: 'linebreak',
      valign: 'middle',
      textColor: [35, 51, 45],
      lineColor: [211, 222, 215],
      lineWidth: 0.4,
    },
    headStyles: {
      fillColor: [31, 94, 72],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'center',
    },
    columnStyles: {
      0: { cellWidth: 38, halign: 'center' },
      1: { cellWidth: 82, halign: 'center' },
      2: { cellWidth: 412 },
      3: { cellWidth: 55, halign: 'center' },
      4: { cellWidth: 75, halign: 'center' },
      5: { cellWidth: 120, halign: 'center' },
    },
    margin: { left: margin, right: margin, top: 72, bottom: 38 },
    rowPageBreak: 'avoid',
    didDrawPage: drawHeader,
  });

  if (report.records.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(96, 115, 104);
    doc.text(
      report.dailyDateLabel
        ? `No diagnosed patient records were found for ${report.dailyDateLabel}.`
        : 'No diagnosed patient records were found for this month.',
      margin,
      doc.lastAutoTable.finalY + 18
    );
  }

  const pageCount = doc.internal.getNumberOfPages();
  for (let page = 1; page <= pageCount; page += 1) {
    doc.setPage(page);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(90, 105, 97);
    doc.text(`Page ${page} of ${pageCount}`, pageWidth - margin, doc.internal.pageSize.getHeight() - 15, {
      align: 'right',
    });
  }

  return doc;
}
