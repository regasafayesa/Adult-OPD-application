import { ETHIOPIAN_REPORTING_MONTH_NAMES, formatEthiopianDate } from '../utils/ethiopianCalendar';
import {
  buildPictMonthComparison,
  getPictReportingPeriodLabel,
} from './pictReporting.mjs';

const COLORS = {
  navy: [12, 35, 67],
  blue: [223, 237, 250],
  teal: [17, 139, 135],
  ink: [36, 53, 75],
  muted: [101, 119, 142],
  line: [208, 220, 234],
  white: [255, 255, 255],
};
const numberFormat = new Intl.NumberFormat();

export async function exportPictReportingPdf({
  facilityName,
  facilityRegion,
  year,
  month,
  records,
  period,
  previousPeriod,
  previousRecords,
  previousAvailable,
}) {
  const { jsPDF } = await import('jspdf');
  const autoTable = (await import('jspdf-autotable')).default;
  const doc = new jsPDF({ unit: 'pt', format: 'a4', orientation: 'portrait' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 36;
  const monthName = ETHIOPIAN_REPORTING_MONTH_NAMES[month - 1] || 'Unknown month';
  const periodLabel = getPictReportingPeriodLabel(year, month);
  const reportAvailable = Boolean(period) || records.length > 0;
  const currentTotal = records.length;
  const previousTotal = previousRecords.length;
  const comparison = buildPictMonthComparison({
    currentTotal,
    currentAvailable: reportAvailable,
    previousTotal,
    previousAvailable,
  });
  const generatedOn = formatEthiopianDate(new Date());
  const facilityLabel = String(facilityName || '').trim() || 'Facility name not set';

  doc.setProperties({
    title: `PICT Report - ${monthName} ${year} E.C.`,
    subject: `PICT reporting period ${monthName} ${year} E.C.`,
    author: facilityLabel,
  });

  const drawHeading = () => {
    doc.setFillColor(...COLORS.navy);
    doc.rect(0, 0, pageWidth, 82, 'F');
    doc.setTextColor(...COLORS.white);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(17);
    doc.text('PICT Reporting', margin, 30);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(facilityLabel, margin, 48, { maxWidth: pageWidth / 2 - margin });
    if (facilityRegion) {
      doc.text(facilityRegion, margin, 63, { maxWidth: pageWidth - margin * 2 });
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text(`${monthName} ${year} E.C.`, pageWidth - margin, 35, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.text(periodLabel, pageWidth - margin, 52, { align: 'right' });
  };

  drawHeading();
  doc.setTextColor(...COLORS.ink);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('Monthly service summary', margin, 109);

  const summaryY = 120;
  const gap = 10;
  const cardWidth = (pageWidth - margin * 2 - gap * 2) / 3;
  const summaryItems = [
    ['Monthly total PICT services', reportAvailable ? numberFormat.format(currentTotal) : 'No report'],
    [
      'Previous month',
      previousAvailable ? numberFormat.format(previousTotal) : 'No previous data',
    ],
    ['Difference', comparison.differenceLabel],
  ];

  summaryItems.forEach(([label, value], index) => {
    const x = margin + index * (cardWidth + gap);
    doc.setFillColor(...COLORS.blue);
    doc.setDrawColor(...COLORS.line);
    doc.roundedRect(x, summaryY, cardWidth, 48, 6, 6, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(...COLORS.navy);
    doc.text(String(value), x + 11, summaryY + 22, { maxWidth: cardWidth - 22 });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...COLORS.muted);
    doc.text(label, x + 11, summaryY + 37);
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...COLORS.muted);
  const previousMonthName = ETHIOPIAN_REPORTING_MONTH_NAMES[previousPeriod.reportingMonth - 1] || '';
  const comparisonText = previousAvailable
    ? `${previousMonthName} ${previousPeriod.reportingYear} E.C.: ${numberFormat.format(previousTotal)} services`
    : 'No previous data available';
  doc.text(`Previous-month comparison: ${comparisonText}`, margin, summaryY + 66);
  doc.text(`Report prepared: ${generatedOn}`, pageWidth - margin, summaryY + 66, { align: 'right' });

  autoTable(doc, {
    startY: summaryY + 82,
    head: [['Record no.', 'Ethiopian service date', 'Service note']],
    body: records.length
      ? records.map((record) => [
        numberFormat.format(record.recordNumber),
        formatEthiopianDate(record.serviceDate),
        record.notes || '—',
      ])
      : [[
        '—',
        '—',
        period?.zeroConfirmed
          ? 'Zero PICT services confirmed for this reporting period.'
          : 'No PICT service records are available for this reporting period.',
      ]],
    margin: { left: margin, right: margin, bottom: 42, top: 28 },
    showHead: 'everyPage',
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: 6,
      overflow: 'linebreak',
      valign: 'middle',
      textColor: COLORS.ink,
      lineColor: COLORS.line,
      lineWidth: 0.45,
    },
    headStyles: {
      fillColor: COLORS.navy,
      textColor: COLORS.white,
      fontStyle: 'bold',
      halign: 'left',
    },
    alternateRowStyles: { fillColor: [242, 248, 254] },
    columnStyles: {
      0: { cellWidth: 70, halign: 'center', fontStyle: 'bold' },
      1: { cellWidth: 150, halign: 'center' },
      2: { cellWidth: 'auto' },
    },
    didDrawPage: () => {
      if (doc.internal.getNumberOfPages() > 1) drawHeading();
    },
  });

  const pageCount = doc.internal.getNumberOfPages();
  for (let page = 1; page <= pageCount; page += 1) {
    doc.setPage(page);
    doc.setDrawColor(...COLORS.line);
    doc.line(margin, pageHeight - 27, pageWidth - margin, pageHeight - 27);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...COLORS.muted);
    doc.text(facilityLabel, margin, pageHeight - 14, { maxWidth: pageWidth / 2 });
    doc.text(`Page ${page} of ${pageCount}`, pageWidth - margin, pageHeight - 14, { align: 'right' });
  }

  doc.save(`PICT-${year}-${String(month).padStart(2, '0')}.pdf`);
}
