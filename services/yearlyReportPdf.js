import { departmentLabel } from './departments.mjs';

const COLORS = {
  navy: [12, 47, 104],
  blue: [22, 111, 202],
  paleBlue: [232, 241, 252],
  line: [216, 226, 239],
  ink: [30, 48, 76],
  muted: [94, 111, 137],
  female: [236, 92, 153],
  male: [47, 132, 232],
  green: [24, 178, 125],
};
const numberFormat = new Intl.NumberFormat();
const AGE_GROUPS = [
  { key: 'below1', label: 'Below 1' },
  { key: 'months12To59', label: '12–59 months' },
  { key: 'years5To14', label: '5–14' },
  { key: 'years15To29', label: '15–29' },
  { key: 'years30To64', label: '30–64' },
  { key: 'years65Plus', label: '65+' },
];

function drawHeading(doc, settings, report, department) {
  const pageWidth = doc.internal.pageSize.getWidth();
  doc.setFillColor(...COLORS.navy);
  doc.rect(0, 0, pageWidth, 58, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('Annual OPD Report', 28, 27);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(settings.healthCenterName?.trim() || 'Health Center Name not set', 28, 43);
  doc.text(
    `${report.year} E.C.  ·  ${department ? departmentLabel(department) : 'All departments'}`,
    pageWidth - 28,
    28,
    { align: 'right' }
  );
  doc.setFontSize(7.5);
  doc.text(report.periodRange?.label || 'Reporting period unavailable', pageWidth - 28, 43, { align: 'right' });
}

function drawKpis(doc, report, y) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 28;
  const gap = 8;
  const width = (pageWidth - margin * 2 - gap * 4) / 5;
  const diagnoses = Object.values(report.diagnoses).filter(({ total }) => total > 0).length;
  const items = [
    ['Total encounters', report.yearTotal.total],
    ['Female encounters', report.yearTotal.female],
    ['Male encounters', report.yearTotal.male],
    ['Unique diagnoses', diagnoses],
    ['Monthly average', (report.yearTotal.total / 12).toFixed(1)],
  ];

  items.forEach(([label, value], index) => {
    const x = margin + index * (width + gap);
    doc.setFillColor(...COLORS.paleBlue);
    doc.setDrawColor(...COLORS.line);
    doc.roundedRect(x, y, width, 43, 5, 5, 'FD');
    doc.setTextColor(...COLORS.navy);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    doc.text(numberFormat.format(value), x + 10, y + 20);
    doc.setTextColor(...COLORS.muted);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.text(label, x + 10, y + 34);
  });
}

function drawTrendChart(doc, report, x, y, width, height) {
  const data = report.months;
  const max = Math.max(1, ...data.map(({ total }) => total));
  const tick = Math.pow(10, Math.floor(Math.log10(max)));
  const ceiling = Math.ceil(max / tick) * tick || 1;
  const left = 31;
  const top = 14;
  const plotWidth = width - left - 8;
  const plotHeight = height - 42;
  const xFor = (index) => x + left + (plotWidth * index) / Math.max(data.length - 1, 1);
  const yFor = (value) => y + top + plotHeight - (value / ceiling) * plotHeight;
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...COLORS.navy);
  doc.setFontSize(9);
  doc.text('Monthly performance trend', x, y);
  doc.setDrawColor(...COLORS.line);
  doc.setLineWidth(0.5);
  for (let index = 0; index <= 4; index += 1) {
    const value = (ceiling / 4) * index;
    const gridY = yFor(value);
    doc.line(x + left, gridY, x + left + plotWidth, gridY);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...COLORS.muted);
    doc.setFontSize(6.5);
    doc.text(numberFormat.format(value), x + left - 4, gridY + 2, { align: 'right' });
  }
  if (data.length > 1) {
    doc.setDrawColor(...COLORS.blue);
    doc.setLineWidth(1.7);
    data.slice(1).forEach((item, index) => {
      doc.line(xFor(index), yFor(data[index].total), xFor(index + 1), yFor(item.total));
    });
    doc.setFillColor(...COLORS.blue);
    data.forEach((item, index) => {
      doc.circle(xFor(index), yFor(item.total), 2, 'F');
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(...COLORS.ink);
      doc.setFontSize(5.5);
      doc.text(numberFormat.format(item.total), xFor(index), yFor(item.total) - 5, { align: 'center' });
    });
  }
  data.forEach((item, index) => {
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...COLORS.ink);
    doc.setFontSize(5.5);
    doc.text(item.month, xFor(index), y + height - 10, { align: 'center' });
  });
}

function drawSourceSummary(doc, report, x, y, width) {
  const encounter = report.encounterYearTotal.total;
  const aggregate = report.aggregate.overall.total;
  const total = encounter + aggregate;
  const share = total ? encounter / total : 0;
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...COLORS.navy);
  doc.setFontSize(9);
  doc.text('Source breakdown', x, y);

  const barY = y + 23;
  const barWidth = width;
  const encounterWidth = barWidth * share;
  doc.setFillColor(238, 242, 248);
  doc.roundedRect(x, barY, barWidth, 10, 4, 4, 'F');
  if (encounterWidth > 0) {
    doc.setFillColor(...COLORS.blue);
    doc.roundedRect(x, barY, encounterWidth, 10, 4, 4, 'F');
  }
  if (barWidth - encounterWidth > 0) {
    doc.setFillColor(...COLORS.green);
    doc.rect(x + encounterWidth, barY, barWidth - encounterWidth, 10, 'F');
  }
  const legendX = x;
  const legend = [
    ['Individual patient records', encounter, COLORS.blue],
    ['Registration-book entries', aggregate, COLORS.green],
  ];
  legend.forEach(([label, value, color], index) => {
    const lineY = y + 48 + index * 20;
    doc.setFillColor(...color);
    doc.circle(legendX + 3, lineY - 2, 2, 'F');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(...COLORS.ink);
    doc.text(String(label), legendX + 9, lineY);
    doc.setFont('helvetica', 'bold');
    doc.text(numberFormat.format(value), legendX + width, lineY, { align: 'right' });
  });
}

function drawAgeChart(doc, report, x, y, width, height) {
  const max = Math.max(1, ...AGE_GROUPS.flatMap(({ key }) => [
    report.ageGroups[key]?.female || 0,
    report.ageGroups[key]?.male || 0,
  ]));
  const tick = Math.pow(10, Math.floor(Math.log10(max)));
  const ceiling = Math.ceil(max / tick) * tick || 1;
  const left = 36;
  const top = 20;
  const bottom = 31;
  const plotHeight = height - top - bottom;
  const groupWidth = (width - left - 8) / AGE_GROUPS.length;

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...COLORS.navy);
  doc.setFontSize(10);
  doc.text('Age and sex distribution', x, y);
  doc.setDrawColor(...COLORS.line);
  doc.setLineWidth(0.45);
  for (let index = 0; index <= 4; index += 1) {
    const value = (ceiling / 4) * index;
    const gridY = y + top + plotHeight - (value / ceiling) * plotHeight;
    doc.line(x + left, gridY, x + width - 8, gridY);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6);
    doc.setTextColor(...COLORS.muted);
    doc.text(numberFormat.format(value), x + left - 4, gridY + 2, { align: 'right' });
  }

  AGE_GROUPS.forEach(({ key, label }, index) => {
    const group = report.ageGroups[key] || { female: 0, male: 0 };
    const center = x + left + groupWidth * index + groupWidth / 2;
    const barWidth = 12;
    [
      { value: group.female, color: COLORS.female, barX: center - 13 },
      { value: group.male, color: COLORS.male, barX: center + 1 },
    ].forEach(({ value, color, barX }) => {
      const barHeight = (value / ceiling) * plotHeight;
      doc.setFillColor(...color);
      doc.roundedRect(barX, y + top + plotHeight - barHeight, barWidth, Math.max(barHeight, 0.5), 1.5, 1.5, 'F');
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.5);
      doc.setTextColor(...COLORS.ink);
      doc.text(numberFormat.format(value), barX + barWidth / 2, y + top + plotHeight - barHeight - 3, { align: 'center' });
    });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6);
    doc.setTextColor(...COLORS.ink);
    doc.text(label, center, y + height - 11, { align: 'center' });
  });

  const legendY = y + height + 4;
  doc.setFillColor(...COLORS.female);
  doc.circle(x + width / 2 - 34, legendY, 3, 'F');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(...COLORS.ink);
  doc.text('Female', x + width / 2 - 27, legendY + 2);
  doc.setFillColor(...COLORS.male);
  doc.circle(x + width / 2 + 19, legendY, 3, 'F');
  doc.text('Male', x + width / 2 + 26, legendY + 2);
}

function addPageNumbers(doc, report, settings) {
  const pageCount = doc.internal.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  for (let page = 1; page <= pageCount; page += 1) {
    doc.setPage(page);
    doc.setDrawColor(...COLORS.line);
    doc.line(28, pageHeight - 24, pageWidth - 28, pageHeight - 24);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...COLORS.muted);
    doc.text(settings.healthCenterName?.trim() || 'Health Center Name not set', 28, pageHeight - 12);
    doc.text(`${report.year} E.C.  ·  Page ${page} of ${pageCount}`, pageWidth - 28, pageHeight - 12, { align: 'right' });
  }
}

export async function exportYearlyReportPdf(report, settings, { department = '' } = {}) {
  const { jsPDF } = await import('jspdf');
  const autoTable = (await import('jspdf-autotable')).default;
  const doc = new jsPDF({ unit: 'pt', format: 'a4', orientation: 'landscape' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 28;
  doc.setProperties({
    title: `Annual OPD Report ${report.year}`,
    subject: `Ethiopian reporting year ${report.year}`,
    author: settings.healthCenterName?.trim() || 'Health Center',
  });
  drawHeading(doc, settings, report, department);
  drawKpis(doc, report, 70);
  drawTrendChart(doc, report, margin, 129, pageWidth - 285, 158);
  drawSourceSummary(doc, report, pageWidth - 245, 129, 217);

  const monthHeaders = report.months.map(({ month }) => month);
  autoTable(doc, {
    startY: 302,
    head: [['Sex / month', ...monthHeaders, 'Annual total']],
    body: [
      ['Female', ...report.months.map(({ female }) => numberFormat.format(female)), numberFormat.format(report.yearTotal.female)],
      ['Male', ...report.months.map(({ male }) => numberFormat.format(male)), numberFormat.format(report.yearTotal.male)],
      ['Monthly total', ...report.months.map(({ total }) => numberFormat.format(total)), numberFormat.format(report.yearTotal.total)],
    ],
    margin: { left: margin, right: margin, bottom: 34 },
    styles: { font: 'helvetica', fontSize: 6, cellPadding: 3, textColor: COLORS.ink, lineColor: COLORS.line, lineWidth: 0.35, halign: 'right' },
    headStyles: { fillColor: COLORS.navy, textColor: 255, fontStyle: 'bold', halign: 'center' },
    columnStyles: { 0: { cellWidth: 70, halign: 'left', fontStyle: 'bold' }, 13: { cellWidth: 66, fontStyle: 'bold' } },
    alternateRowStyles: { fillColor: [248, 251, 255] },
    didParseCell: (data) => {
      if (data.section === 'body' && data.row.index === 2) {
        data.cell.styles.fillColor = COLORS.paleBlue;
        data.cell.styles.fontStyle = 'bold';
      }
    },
  });

  doc.addPage('a4', 'landscape');
  drawHeading(doc, settings, report, department);
  doc.setTextColor(...COLORS.navy);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('Top 10 diagnoses', margin, 80);
  const diagnosisRows = Object.entries(report.diagnoses)
    .sort((left, right) => right[1].total - left[1].total || left[0].localeCompare(right[0]))
    .slice(0, 10)
    .map(([name, diagnosis], index) => [
      index + 1,
      diagnosis.diagnosisCode || 'Not entered',
      name,
      numberFormat.format(diagnosis.total),
      report.yearTotal.total
        ? `${((diagnosis.total / report.yearTotal.total) * 100).toFixed(1)}%`
        : 'Not entered',
    ]);
  autoTable(doc, {
    startY: 88,
    head: [['Rank', 'Diagnosis code', 'Diagnosis name', 'Annual count', 'Percentage']],
    body: diagnosisRows.length ? diagnosisRows : [['—', '—', 'No diagnoses recorded for this reporting year.', '—', '—']],
    margin: { left: margin, right: margin, bottom: 34 },
    styles: { font: 'helvetica', fontSize: 8, cellPadding: 5, textColor: COLORS.ink, lineColor: COLORS.line, lineWidth: 0.4 },
    headStyles: { fillColor: COLORS.navy, textColor: 255, fontStyle: 'bold' },
    columnStyles: {
      0: { cellWidth: 44, halign: 'center' },
      1: { cellWidth: 100 },
      2: { cellWidth: 'auto' },
      3: { cellWidth: 105, halign: 'right' },
      4: { cellWidth: 95, halign: 'right' },
    },
    alternateRowStyles: { fillColor: [248, 251, 255] },
  });
  const chartTop = (doc.lastAutoTable?.finalY || 260) + 35;
  drawAgeChart(doc, report, margin, chartTop, pageWidth - margin * 2, 220);
  addPageNumbers(doc, report, settings);
  doc.save(`OPD-Yearly-${department ? `${department}-` : ''}${report.year}.pdf`);
}
