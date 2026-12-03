import { ADULT_AGE_GROUPS } from '../constants.js';
import { getTallyGroupSizes, tallyMarks } from '../utils/tallyMarks.mjs';
import { MONTHLY_DIAGNOSIS_AGE_GROUPS } from './monthlyDiagnosisCounts.mjs';
import { departmentLabel } from './departments.mjs';

export { tallyMarks };

export const ICT_TALLY_AGE_GROUPS = [
  { label: 'Below 1 year', reportKey: null },
  { label: '12–59 months', reportKey: null },
  { label: '5–14 years', reportKey: '5–14' },
  { label: '15–29 years', reportKey: '15–29' },
  { label: '30–64 years', reportKey: '30–64' },
  { label: '65+ years', reportKey: '≥65' },
];

export const MONTHLY_PDF_COLOR_OPTIONS = [
  { value: 'black', label: 'Original Black', color: '#000000' },
  { value: 'blue', label: 'Blue', color: '#2563EB' },
  { value: 'green', label: 'Green', color: '#15803D' },
  { value: 'purple', label: 'Purple', color: '#7E22CE' },
  { value: 'red', label: 'Red', color: '#B91C1C' },
  { value: 'teal', label: 'Teal', color: '#0F766E' },
  { value: 'custom', label: 'Custom Color', color: null },
];

export function getMonthlyPdfTheme(hexColor = '#000000') {
  if (!/^#[0-9a-f]{6}$/i.test(hexColor)) {
    throw new TypeError('Choose a valid six-digit PDF color.');
  }

  if (hexColor.toUpperCase() === '#000000') {
    return {
      ink: [0, 0, 0],
      grid: [45, 45, 45],
      tally: [25, 25, 25],
      headerFill: [255, 255, 255],
    };
  }

  const ink = hexColor.slice(1).match(/.{2}/g).map((part) => parseInt(part, 16));
  return {
    ink,
    grid: ink,
    tally: ink,
    headerFill: ink.map((channel) => Math.round(channel * 0.08 + 255 * 0.92)),
  };
}

const ICT_TALLY_DIAGNOSES = [
  { code: '1A07', name: 'Typhoid fever', aliases: ['typhoid fever'] },
  { code: '1F9Z', name: 'Helminthiasis', aliases: ['helminthiasis'] },
  { code: 'MD92', name: 'Dyspepsia', aliases: ['dyspepsia'] },
  { code: 'GBS1', name: 'Urinary tract infection', aliases: ['urinary tract infection', 'uti'] },
  { code: 'A09', name: 'Diarrhea', aliases: ['diarrhea', 'diarrhoea'] },
  { code: 'R51', name: 'Headache', aliases: ['headache'] },
  { code: 'E56.9', name: 'Avitaminosis', aliases: ['avitaminosis'] },
  { code: 'T14.9', name: 'Injury / unspecified', aliases: ['injury / unspecified', 'injury unspecified'] },
  { code: 'J03', name: 'Tonsillitis', aliases: ['tonsillitis'] },
  { code: 'L30.9', name: 'Dermatitis', aliases: ['dermatitis'] },
  { code: 'CA40', name: 'Pneumonia', aliases: ['pneumonia'] },
  { code: 'K02', name: 'Tooth decay', aliases: ['tooth decay'] },
  { code: 'H66', name: 'Otitis media', aliases: ['otitis media'] },
];

function normalizedDiagnosisName(value) {
  return String(value)
    .replace(/^(?:[A-Z]\d{2}(?:\.\d+)?(?:-[A-Z]?\d{2}(?:\.\d+)?)?)\s*/i, '')
    .replace(/[^a-z0-9]+/gi, ' ')
    .trim()
    .toLocaleLowerCase();
}

function matchesIctDiagnosis(name, definition) {
  const normalizedName = normalizedDiagnosisName(name);
  return definition.aliases.some((alias) => normalizedDiagnosisName(alias) === normalizedName);
}

function diagnosisRowTotal({ counts }) {
  return counts.reduce((total, { male, female }) => total + male + female, 0);
}

function diagnosisIdentity({ diagnosisId, code, name }) {
  if (code) return `code:${String(code).trim().toLocaleUpperCase()}`;
  if (diagnosisId) return `id:${String(diagnosisId).replace(/^official:/, '')}`;
  return `legacy:${normalizedDiagnosisName(name)}`;
}

function emptyTallyCounts() {
  return ICT_TALLY_AGE_GROUPS.map(() => ({ male: 0, female: 0 }));
}

function addEncounterCounts(row, block) {
  ICT_TALLY_AGE_GROUPS.forEach(({ reportKey }, index) => {
    if (!ADULT_AGE_GROUPS.includes(reportKey)) return;
    row.counts[index].male += block[reportKey]?.male || 0;
    row.counts[index].female += block[reportKey]?.female || 0;
  });
}

function addAggregateCounts(row, summary) {
  MONTHLY_DIAGNOSIS_AGE_GROUPS.forEach(({ key }, index) => {
    row.counts[index].male += summary.totals.ageGroups[key].male;
    row.counts[index].female += summary.totals.ageGroups[key].female;
  });
  row.hasAggregate = true;
  row.aggregateSummaries.push(summary);
}

export function buildMonthlyIctTallyRows(report) {
  const rowsByIdentity = new Map();
  const rowsByLegacyAlias = new Map();
  const rows = [];
  const rowFor = (metadata) => {
    const key = diagnosisIdentity(metadata);
    if (!rowsByIdentity.has(key)) {
      const row = {
        diagnosisId: metadata.diagnosisId || '',
        code: metadata.code || '',
        name: metadata.canonicalDiagnosisName || metadata.name || 'Unspecified',
        counts: emptyTallyCounts(),
        hasAggregate: false,
        aggregateSummaries: [],
      };
      rowsByIdentity.set(key, row);
      rows.push(row);
    }
    return rowsByIdentity.get(key);
  };

  Object.entries(report.diagnoses).forEach(([name, block]) => {
    const metadata = {
      diagnosisId: block.diagnosisId,
      code: block.diagnosisCode,
      name: block.canonicalDiagnosisName || name,
      canonicalDiagnosisName: block.canonicalDiagnosisName || name,
    };
    const row = rowFor(metadata);
    addEncounterCounts(row, block);
    if (!metadata.diagnosisId && !metadata.code) {
      const definition = ICT_TALLY_DIAGNOSES.find((item) => matchesIctDiagnosis(name, item));
      if (definition) rowsByLegacyAlias.set(`legacy:${normalizedDiagnosisName(name)}`, definition);
    }
  });

  const seenAggregateSummaries = new Set();
  (report.aggregate?.diagnoses || []).forEach((summary) => {
    const dedupeKey = [
      summary.facilityId || '',
      summary.reportingYear,
      summary.reportingMonth,
      summary.department || '',
      summary.diagnosisId,
    ].join('|');
    if (seenAggregateSummaries.has(dedupeKey)) return;
    seenAggregateSummaries.add(dedupeKey);
    const aliasDefinition = !summary.diagnosisId && !summary.diagnosisCode
      ? ICT_TALLY_DIAGNOSES.find((item) => matchesIctDiagnosis(summary.diagnosisName, item))
      : null;
    const row = aliasDefinition
      ? rows.find((item) => item.code === aliasDefinition.code)
        || rowFor({
          code: aliasDefinition.code,
          name: aliasDefinition.name,
          canonicalDiagnosisName: aliasDefinition.name,
        })
      : rowFor({
        diagnosisId: summary.diagnosisId,
        code: summary.diagnosisCode,
        name: summary.diagnosisName,
        canonicalDiagnosisName: summary.diagnosisName,
      });
    addAggregateCounts(row, summary);
  });

  rows.forEach((row) => {
    if (!row.code) {
      const definition = ICT_TALLY_DIAGNOSES.find((item) => matchesIctDiagnosis(row.name, item));
      if (definition) {
        row.code = definition.code;
        if (row.name.toLocaleLowerCase() === 'uti') row.name = definition.name;
      }
    }
  });
  return rows
    .filter((row) => diagnosisRowTotal(row) > 0)
    .sort((left, right) =>
      diagnosisRowTotal(right) - diagnosisRowTotal(left)
      || left.name.localeCompare(right.name)
    );
}

export function buildMonthlyIctPdfRows(report) {
  return buildMonthlyIctTallyRows(report).map((row) => ({
    ...row,
    totalCount: diagnosisRowTotal(row),
  }));
}

function facilityLines(settings) {
  return [
    settings.healthCenterName || 'Health Center Name not set',
    settings.region ? `Region: ${settings.region}` : null,
    settings.zone ? `Zone: ${settings.zone}` : null,
    settings.woreda ? `Woreda: ${settings.woreda}` : null,
  ].filter(Boolean);
}

function preparedBy(settings) {
  const lines = [];
  if (settings.responsiblePersonName) lines.push(`Prepared by: ${settings.responsiblePersonName}`);
  if (settings.position) lines.push(`Position: ${settings.position}`);
  return lines;
}

function downloadBlob(filename, mime, content) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function cell(value) {
  return `<td>${value ?? 0}</td>`;
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]);
}

function monthlyHtml(report, settings) {
  const rows = buildMonthlyIctTallyRows(report)
    .map(({ code, name, counts }) => {
      const diagnosis = code
        ? `<strong>${escapeHtml(code)}</strong><br />${escapeHtml(name)}`
        : escapeHtml(name);
      const maleCells = counts
        .map(({ male }) => `<td>${escapeHtml(tallyMarks(male))}</td><td>${male || ''}</td>`)
        .join('');
      const femaleCells = counts
        .map(({ female }) => `<td>${escapeHtml(tallyMarks(female))}</td><td>${female || ''}</td>`)
        .join('');
      return `<tr><td>${diagnosis}</td>${maleCells}${femaleCells}</tr>`;
    })
    .join('');
  const ageHeaders = [...ICT_TALLY_AGE_GROUPS, ...ICT_TALLY_AGE_GROUPS]
    .map(({ label }) => `<th colspan="2">${escapeHtml(label)}</th>`)
    .join('');
  const tallyHeaders = Array.from(
    { length: ICT_TALLY_AGE_GROUPS.length * 2 },
    () => '<th>Tally</th><th>Count</th>'
  ).join('');
  return `
    <html><head><meta charset="utf-8" /></head><body>
      <h1>OPD – ICT TALLY SHEET</h1>
      <p><strong>Health Center: ${escapeHtml(settings.healthCenterName || '')}</strong></p>
      <p>Year: ${report.year} &nbsp; Month: ${escapeHtml(String(report.month).toUpperCase())}</p>
      <p>Reporting dates: ${escapeHtml(report.periodRange?.label || '—')}</p>
      ${facilityLines(settings).slice(1).map((line) => `<p>${escapeHtml(line)}</p>`).join('')}
      <table border="1" cellspacing="0" cellpadding="4">
        <thead>
          <tr><th rowspan="3">DIAGNOSIS<br />Code / Name</th><th colspan="${ICT_TALLY_AGE_GROUPS.length * 2}">MALE</th><th colspan="${ICT_TALLY_AGE_GROUPS.length * 2}">FEMALE</th></tr>
          <tr>${ageHeaders}</tr>
          <tr>${tallyHeaders}</tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
      ${preparedBy(settings).map((line) => `<p>${escapeHtml(line)}</p>`).join('')}
    </body></html>
  `;
}

function escapeXmlText(value) {
  return String(value ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/[&<>"']/g, (character) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&apos;',
    })[character]);
}

function docxParagraph(value, { alignment = 'left', fontSize = 16, bold = false, after = 80 } = {}) {
  const runs = String(value ?? '').split('\n').map((line, index) => (
    `${index ? '<w:r><w:br/></w:r>' : ''}<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/>${bold ? '<w:b/>' : ''}<w:sz w:val="${fontSize}"/><w:color w:val="000000"/></w:rPr><w:t xml:space="preserve">${escapeXmlText(line)}</w:t></w:r>`
  )).join('');
  return `<w:p><w:pPr><w:jc w:val="${alignment}"/><w:spacing w:after="${after}"/></w:pPr>${runs}</w:p>`;
}

function docxTableCell(
  value,
  { width, columnSpan = 1, verticalMerge = null, alignment = 'center', fontSize = 10, bold = false, header = false } = {}
) {
  const span = columnSpan > 1 ? `<w:gridSpan w:val="${columnSpan}"/>` : '';
  const merge = verticalMerge === 'restart'
    ? '<w:vMerge w:val="restart"/>'
    : verticalMerge === 'continue' ? '<w:vMerge/>' : '';
  const shading = header ? '<w:shd w:val="clear" w:color="auto" w:fill="FFFFFF"/>' : '';
  return `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/>${span}${merge}${shading}<w:vAlign w:val="center"/></w:tcPr>${docxParagraph(value, { alignment, fontSize, bold, after: 0 })}</w:tc>`;
}

function docxTableRow(cells, header = false) {
  return `<w:tr><w:trPr><w:cantSplit/>${header ? '<w:tblHeader/>' : ''}</w:trPr>${cells.join('')}</w:tr>`;
}

export async function buildMonthlyReportDocx(report, settings) {
  const { strToU8, zipSync } = await import('fflate');
  const rows = buildMonthlyIctPdfRows(report);
  const columnWidths = [
    2340,
    ...Array.from({ length: ICT_TALLY_AGE_GROUPS.length * 2 }, () => [720, 400]).flat(),
    560,
  ];
  const widthFor = (start, span = 1) => columnWidths.slice(start, start + span).reduce((sum, width) => sum + width, 0);
  const border = '<w:top w:val="single" w:sz="4" w:space="0" w:color="2D2D2D"/><w:left w:val="single" w:sz="4" w:space="0" w:color="2D2D2D"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="2D2D2D"/><w:right w:val="single" w:sz="4" w:space="0" w:color="2D2D2D"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="2D2D2D"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="2D2D2D"/>';
  const mergeStartCells = [
    docxTableCell('DIAGNOSIS\nCode / Name', {
      width: columnWidths[0], verticalMerge: 'restart', alignment: 'left', fontSize: 10, bold: true, header: true,
    }),
    docxTableCell('MALE', {
      width: widthFor(1, ICT_TALLY_AGE_GROUPS.length * 2), columnSpan: ICT_TALLY_AGE_GROUPS.length * 2,
      fontSize: 10, bold: true, header: true,
    }),
    docxTableCell('FEMALE', {
      width: widthFor(1 + ICT_TALLY_AGE_GROUPS.length * 2, ICT_TALLY_AGE_GROUPS.length * 2),
      columnSpan: ICT_TALLY_AGE_GROUPS.length * 2, fontSize: 10, bold: true, header: true,
    }),
    docxTableCell('TOTAL\nCOUNT', {
      width: columnWidths[columnWidths.length - 1], verticalMerge: 'restart', fontSize: 10, bold: true, header: true,
    }),
  ];
  const mergeContinuationCells = [
    docxTableCell('', { width: columnWidths[0], verticalMerge: 'continue', header: true }),
    docxTableCell('', { width: columnWidths[columnWidths.length - 1], verticalMerge: 'continue', header: true }),
  ];
  const ageHeaderCells = [...ICT_TALLY_AGE_GROUPS, ...ICT_TALLY_AGE_GROUPS].map(({ label }, index) => (
    docxTableCell(label, {
      width: widthFor(1 + index * 2, 2),
      columnSpan: 2,
      fontSize: 9,
      bold: true,
      header: true,
    })
  ));
  const subcolumnHeaders = Array.from({ length: ICT_TALLY_AGE_GROUPS.length * 4 }, (_, index) => (
    docxTableCell(index % 2 === 0 ? 'Tally' : 'Count', {
      width: columnWidths[index + 1],
      fontSize: 9,
      bold: true,
      header: true,
    })
  ));
  const tableRows = [
    docxTableRow(mergeStartCells, true),
    docxTableRow([mergeContinuationCells[0], ...ageHeaderCells, mergeContinuationCells[1]], true),
    docxTableRow([mergeContinuationCells[0], ...subcolumnHeaders, mergeContinuationCells[1]], true),
    ...rows.map(({ code, name, counts, totalCount }) => {
      const cells = [
        docxTableCell(code ? `${code}\n${name}` : name, {
          width: columnWidths[0], alignment: 'left', fontSize: 14,
        }),
        ...counts.flatMap(({ male }) => [
          docxTableCell(tallyMarks(male), { width: columnWidths[1], fontSize: 8 }),
          docxTableCell(male || '', { width: columnWidths[2], fontSize: 12 }),
        ]),
        ...counts.flatMap(({ female }, index) => [
          docxTableCell(tallyMarks(female), {
            width: columnWidths[1 + (ICT_TALLY_AGE_GROUPS.length + index) * 2], fontSize: 8,
          }),
          docxTableCell(female || '', {
            width: columnWidths[2 + (ICT_TALLY_AGE_GROUPS.length + index) * 2], fontSize: 12,
          }),
        ]),
      ];
      cells.push(docxTableCell(totalCount, {
        width: columnWidths[columnWidths.length - 1], fontSize: 12, bold: true,
      }));
      return docxTableRow(cells);
    }),
  ];

  const header = [
    docxParagraph(`Health Center: ${settings.healthCenterName || ''}`, { fontSize: 16 }),
    docxParagraph(`Year: ${report.year}     Month: ${String(report.month).toUpperCase()}`, { fontSize: 16 }),
    docxParagraph(`Month: ${String(report.month).toUpperCase()} ${report.year}`, { fontSize: 16 }),
    docxParagraph(`Reporting dates: ${report.periodRange?.label || '—'}`, { fontSize: 16, after: 160 }),
  ].join('');
  const signoff = preparedBy(settings).map((line) => docxParagraph(line, { fontSize: 14 })).join('');
  const pageHeader = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
    <w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
      ${docxParagraph('OPD – ICT TALLY SHEET', { alignment: 'center', fontSize: 24, bold: true, after: 120 })}
    </w:hdr>`;
  const docXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
    <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
      <w:body>
        ${header}
        <w:tbl>
          <w:tblPr>
            <w:tblW w:w="${columnWidths.reduce((sum, width) => sum + width, 0)}" w:type="dxa"/>
            <w:tblLayout w:type="fixed"/>
            <w:tblCellMar><w:top w:w="20" w:type="dxa"/><w:left w:w="10" w:type="dxa"/><w:bottom w:w="20" w:type="dxa"/><w:right w:w="10" w:type="dxa"/></w:tblCellMar>
            <w:tblBorders>${border}</w:tblBorders>
          </w:tblPr>
          <w:tblGrid>${columnWidths.map((width) => `<w:gridCol w:w="${width}"/>`).join('')}</w:tblGrid>
          ${tableRows.join('')}
        </w:tbl>
        ${signoff}
        <w:sectPr><w:headerReference w:type="default" r:id="rIdHeader"/><w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/><w:pgMar w:top="400" w:right="240" w:bottom="400" w:left="240" w:header="200" w:footer="200" w:gutter="0"/></w:sectPr>
      </w:body>
    </w:document>`;
  const contentTypes = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>';
  const relationships = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>';
  const documentRelationships = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdHeader" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/></Relationships>';
  const contentTypesWithHeader = contentTypes.replace(
    '</Types>',
    '<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/></Types>'
  );

  return zipSync({
    '[Content_Types].xml': strToU8(contentTypesWithHeader),
    '_rels/.rels': strToU8(relationships),
    'word/_rels/document.xml.rels': strToU8(documentRelationships),
    'word/document.xml': strToU8(docXml),
    'word/header1.xml': strToU8(pageHeader),
  });
}

export async function exportMonthlyReportDocx(report, settings) {
  const content = await buildMonthlyReportDocx(report, settings);
  downloadBlob(
    `OPD-Monthly-${report.month}-${report.year}.docx`,
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    content
  );
}

export function printMonthlyReport() {
  window.print();
}

export async function exportMonthlyReportExcel(report, settings) {
  try {
    const XLSX = await import('xlsx');
    const rows = [];
    rows.push([settings.healthCenterName || 'Health Center Name not set']);
    rows.push(['OPD – ICT TALLY SHEET']);
    rows.push([`Year: ${report.year}`, `Month: ${String(report.month).toUpperCase()}`]);
    rows.push([`Reporting dates: ${report.periodRange?.label || '—'}`]);
    if (settings.region) rows.push([`Region: ${settings.region}`]);
    if (settings.zone) rows.push([`Zone: ${settings.zone}`]);
    if (settings.woreda) rows.push([`Woreda: ${settings.woreda}`]);
    rows.push([]);
    rows.push([
      'DIAGNOSIS Code / Name',
      ...ICT_TALLY_AGE_GROUPS.flatMap(({ label }) => [`Male ${label} Tally`, `Male ${label} Count`]),
      ...ICT_TALLY_AGE_GROUPS.flatMap(({ label }) => [`Female ${label} Tally`, `Female ${label} Count`]),
    ]);
    buildMonthlyIctTallyRows(report).forEach(({ code, name, counts }) => {
      rows.push([
        code ? `${code} ${name}` : name,
        ...counts.flatMap(({ male }) => [tallyMarks(male), male || '']),
        ...counts.flatMap(({ female }) => [tallyMarks(female), female || '']),
      ]);
    });
    preparedBy(settings).forEach((line) => rows.push([line]));
    const worksheet = XLSX.utils.aoa_to_sheet(rows);
    worksheet['!cols'] = [
      { wch: 36 },
      ...Array.from({ length: ICT_TALLY_AGE_GROUPS.length * 4 }, (_, index) => ({
        wch: index % 2 === 0 ? 16 : 10,
      })),
    ];
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'OPD ICT Tally');
    XLSX.writeFile(workbook, `OPD-Monthly-${report.month}-${report.year}.xlsx`);
  } catch {
    downloadBlob(
      `OPD-Monthly-${report.month}-${report.year}.xls`,
      'application/vnd.ms-excel',
      monthlyHtml(report, settings)
    );
  }
}

export async function exportMonthlyReportPdf(report, settings, hexColor = '#000000') {
  const { jsPDF } = await import('jspdf');
  const autoTable = (await import('jspdf-autotable')).default;
  const doc = new jsPDF({ unit: 'pt', format: 'a4', orientation: 'landscape' });
  const theme = getMonthlyPdfTheme(hexColor);
  const margin = 20;
  const pageWidth = doc.internal.pageSize.getWidth();
  const rows = buildMonthlyIctPdfRows(report);
  const monthYear = `${String(report.month).toUpperCase()} ${report.year}`;
  const department = departmentLabel(report.department);
  const title = department ? `${department} – ICT TALLY SHEET` : 'OPD – ICT TALLY SHEET';

  let y = 28;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(...theme.ink);
  doc.text(title, pageWidth / 2, y, { align: 'center' });
  y += 24;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...theme.ink);
  doc.text(`Health Center: ${settings.healthCenterName || ''}`, margin, y);
  doc.text(
    `Year: ${report.year}     Month: ${String(report.month).toUpperCase()}`,
    pageWidth - margin,
    y,
    { align: 'right' }
  );
  y += 15;
  doc.text(`Month: ${monthYear}`, margin, y);
  doc.text(`Reporting dates: ${report.periodRange?.label || '—'}`, pageWidth - margin, y, { align: 'right' });

  const tallyHead = [
    [
      { content: 'DIAGNOSIS\nCode / Name', rowSpan: 3, styles: { valign: 'middle' } },
      { content: 'MALE', colSpan: ICT_TALLY_AGE_GROUPS.length * 2, styles: { halign: 'center' } },
      { content: 'FEMALE', colSpan: ICT_TALLY_AGE_GROUPS.length * 2, styles: { halign: 'center' } },
      { content: 'TOTAL\nCOUNT', rowSpan: 3, styles: { valign: 'middle', halign: 'center' } },
    ],
    [
      ...ICT_TALLY_AGE_GROUPS.map(({ label }) => ({ content: label, colSpan: 2, styles: { halign: 'center' } })),
      ...ICT_TALLY_AGE_GROUPS.map(({ label }) => ({ content: label, colSpan: 2, styles: { halign: 'center' } })),
    ],
    Array.from({ length: ICT_TALLY_AGE_GROUPS.length * 2 }, () => [
      { content: 'Tally', styles: { halign: 'center' } },
      { content: 'Count', styles: { halign: 'center' } },
    ]).flat(),
  ];

  const bodyRows = rows.map(({ code, name, counts, totalCount }) => [
    code ? `${code}\n${name}` : name,
    ...counts.flatMap(({ male }) => ['', male || '']),
    ...counts.flatMap(({ female }) => ['', female || '']),
    totalCount,
  ]);
  const subcolumnCount = ICT_TALLY_AGE_GROUPS.length * 4;
  const columnStyles = {
    0: { cellWidth: 117, halign: 'left', fontSize: 7 },
    [subcolumnCount + 1]: { cellWidth: 28, halign: 'center', fontSize: 6 },
  };
  for (let index = 1; index <= subcolumnCount; index += 1) {
    columnStyles[index] = {
      cellWidth: index % 2 === 1 ? 36 : 20,
      halign: 'center',
      fontSize: index % 2 === 1 ? 4 : 6,
    };
  }

  autoTable(doc, {
    startY: y + 8,
    head: tallyHead,
    body: bodyRows,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 5,
      cellPadding: 1.5,
      minCellHeight: 20,
      overflow: 'linebreak',
      valign: 'middle',
      lineColor: theme.grid,
      lineWidth: 0.5,
      textColor: theme.ink,
    },
    didParseCell: (data) => {
      if (
        data.section !== 'body'
        || data.column.index < 1
        || data.column.index > subcolumnCount
        || data.column.index % 2 !== 1
      ) return;

      const rowCounts = rows[data.row.index].counts;
      const countIndex = Math.floor((data.column.index - 1) / 2);
      const count = countIndex < ICT_TALLY_AGE_GROUPS.length
        ? rowCounts[countIndex].male
        : rowCounts[countIndex - ICT_TALLY_AGE_GROUPS.length].female;
      const groupCount = getTallyGroupSizes(count).length;
      const availableWidth = data.cell.width - 4;
      const groupWidth = 10;
      const groupGap = 1.5;
      const groupsPerLine = Math.max(1, Math.floor((availableWidth + groupGap) / (groupWidth + groupGap)));
      const lineCount = Math.ceil(groupCount / groupsPerLine);
      data.cell.styles.minCellHeight = Math.max(
        data.cell.styles.minCellHeight || 0,
        4 + lineCount * 9
      );
    },
    didDrawCell: (data) => {
      if (
        data.section !== 'body'
        || data.column.index < 1
        || data.column.index > subcolumnCount
        || data.column.index % 2 !== 1
      ) return;

      const rowCounts = rows[data.row.index].counts;
      const countIndex = Math.floor((data.column.index - 1) / 2);
      const count = countIndex < ICT_TALLY_AGE_GROUPS.length
        ? rowCounts[countIndex].male
        : rowCounts[countIndex - ICT_TALLY_AGE_GROUPS.length].female;
      const groups = getTallyGroupSizes(count);
      const groupWidth = 10;
      const groupHeight = 8;
      const groupGap = 1.5;
      const lineGap = 1.5;
      const columns = Math.max(1, Math.floor((data.cell.width - 4 + groupGap) / (groupWidth + groupGap)));
      const lines = Math.ceil(groups.length / columns);
      const totalWidth = Math.min(groups.length, columns) * groupWidth
        + Math.max(0, Math.min(groups.length, columns) - 1) * groupGap;
      const totalHeight = lines * groupHeight + Math.max(0, lines - 1) * lineGap;
      const startX = data.cell.x + (data.cell.width - totalWidth) / 2;
      const startY = data.cell.y + (data.cell.height - totalHeight) / 2;

      doc.setDrawColor(...theme.tally);
      doc.setLineWidth(0.55);
      groups.forEach((size, index) => {
        const row = Math.floor(index / columns);
        const column = index % columns;
        const x = startX + column * (groupWidth + groupGap);
        const y = startY + row * (groupHeight + lineGap);
        const verticalCount = size === 5 ? 4 : size;

        for (let mark = 0; mark < verticalCount; mark += 1) {
          const markX = x + 1.5 + mark * 1.75;
          doc.line(markX, y, markX, y + groupHeight);
        }

        if (size === 5) doc.line(x + 0.5, y + groupHeight, x + 8.5, y);
      });
    },
    headStyles: {
      fillColor: theme.headerFill,
      textColor: theme.ink,
      fontStyle: 'bold',
      fontSize: 5,
      halign: 'center',
      minCellHeight: 14,
    },
    columnStyles,
    margin: { left: 12, right: 12, bottom: 28 },
    rowPageBreak: 'avoid',
    didDrawPage: ({ pageNumber }) => {
      if (pageNumber > 1) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9);
        doc.setTextColor(...theme.ink);
        doc.text(title, pageWidth / 2, 20, { align: 'center' });
      }
    },
  });

  const signoff = preparedBy(settings);
  if (signoff.length) {
    const signoffText = signoff.join('    ');
    const pageHeight = doc.internal.pageSize.getHeight();
    const maxTextWidth = pageWidth - margin * 2;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...theme.ink);
    const textWidth = doc.getTextWidth(signoffText);
    if (textWidth > maxTextWidth) {
      doc.setFontSize(7 * maxTextWidth / textWidth);
    }
    doc.text(signoffText, pageWidth / 2, pageHeight - 12, { align: 'center' });
  }

  doc.save(`OPD-Monthly-${department ? `${report.department}-` : ''}${report.month}-${report.year}.pdf`);
}

export async function exportYearlyReportExcel(report, settings) {
  try {
    const XLSX = await import('xlsx');
    const rows = [
      [settings.healthCenterName || 'Health Center Name not set'],
      ['OPD YEARLY REPORT'],
      [`Reporting Year: ${report.year}`],
      [`Reporting dates: ${report.periodRange?.label || '—'}`],
      [],
      ['Month', 'Male', 'Female', 'Total'],
      ...report.months.map((row) => [row.month, row.male, row.female, row.total]),
      ['YEAR TOTAL', report.yearTotal.male, report.yearTotal.female, report.yearTotal.total],
      [],
      ['Age group', 'Male', 'Female', 'Total'],
      ...Object.values(report.ageGroups).map((group) => [
        group.label,
        group.male,
        group.female,
        group.total,
      ]),
      [],
      ['Diagnosis', 'Male', 'Female', 'Total'],
      ...Object.entries(report.diagnoses).map(([name, counts]) => [name, counts.male, counts.female, counts.total]),
    ];
    const worksheet = XLSX.utils.aoa_to_sheet(rows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'OPD Yearly');
    XLSX.writeFile(workbook, `OPD-Yearly-${report.year}.xlsx`);
  } catch {
    const monthRows = report.months
      .map((row) => `<tr><td>${row.month}</td>${cell(row.male)}${cell(row.female)}${cell(row.total)}</tr>`)
      .join('');
    const ageRows = Object.values(report.ageGroups)
      .map((group) => `<tr><td>${escapeHtml(group.label)}</td>${cell(group.male)}${cell(group.female)}${cell(group.total)}</tr>`)
      .join('');
    const diagnosisRows = Object.entries(report.diagnoses)
      .map(([name, counts]) => `<tr><td>${escapeHtml(name)}</td>${cell(counts.male)}${cell(counts.female)}${cell(counts.total)}</tr>`)
      .join('');
    const html = `<html><body>
      <h1>OPD YEARLY REPORT</h1>
      <p>${settings.healthCenterName || 'Health Center Name not set'}</p>
      <p>Year: ${report.year}</p>
      <p>Reporting dates: ${escapeHtml(report.periodRange?.label || '—')}</p>
      <table border="1">${monthRows}<tr><th>YEAR TOTAL</th><th>${report.yearTotal.male}</th><th>${report.yearTotal.female}</th><th>${report.yearTotal.total}</th></tr></table>
      <h2>Combined cases by age group</h2>
      <table border="1"><thead><tr><th>Age group</th><th>Male</th><th>Female</th><th>Total</th></tr></thead><tbody>${ageRows}</tbody></table>
      <h2>Combined yearly diagnosis statistics</h2>
      <table border="1"><thead><tr><th>Diagnosis</th><th>Male</th><th>Female</th><th>Total</th></tr></thead><tbody>${diagnosisRows}</tbody></table>
    </body></html>`;
    downloadBlob(`OPD-Yearly-${report.year}.xls`, 'application/vnd.ms-excel', html);
  }
}
