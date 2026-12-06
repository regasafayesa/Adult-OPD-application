import {
  ethiopianReportingPeriod,
  formatEthiopianDate,
  getEthiopianReportingPeriodBounds,
  MIN_ETHIOPIAN_REPORTING_YEAR,
} from '../utils/ethiopianCalendar.js';

export function preparePictServiceRecord(serviceDate, notes = '') {
  const period = ethiopianReportingPeriod(serviceDate);
  if (!period.reportingYear || !period.reportingMonth) {
    throw new Error('Choose a valid Ethiopian service date.');
  }
  if (period.reportingYear < MIN_ETHIOPIAN_REPORTING_YEAR) {
    throw new Error(`Ethiopian reporting year must be ${MIN_ETHIOPIAN_REPORTING_YEAR} or later.`);
  }
  if (period.reportingMonth < 1 || period.reportingMonth > 12) {
    throw new Error('The service date could not be assigned to an Ethiopian reporting month.');
  }

  return {
    serviceDate,
    reportingYear: period.reportingYear,
    reportingMonth: period.reportingMonth,
    notes: String(notes || '').trim(),
  };
}

export function getPictPeriodAvailability(records, period) {
  return {
    total: records.length,
    available: records.length > 0 || Boolean(period?.zeroConfirmed),
    zeroConfirmed: Boolean(period?.zeroConfirmed),
  };
}

export function buildPictMonthComparison({
  currentTotal,
  currentAvailable,
  previousTotal,
  previousAvailable,
}) {
  const difference = currentAvailable && previousAvailable
    ? currentTotal - previousTotal
    : null;

  return {
    currentTotal: currentAvailable ? currentTotal : null,
    previousTotal: previousAvailable ? previousTotal : null,
    difference,
    currentLabel: currentAvailable ? String(currentTotal) : 'No report available',
    previousLabel: previousAvailable ? String(previousTotal) : 'No previous data available',
    differenceLabel: difference === null
      ? '—'
      : difference > 0
        ? `+${difference}`
        : String(difference),
  };
}

export function getPictReportingPeriodLabel(year, month) {
  const bounds = getEthiopianReportingPeriodBounds({ year, month });
  if (!bounds) return 'Reporting period unavailable';
  return `${formatEthiopianDate(bounds.from)} – ${formatEthiopianDate(bounds.through)}`;
}

export function countPictServicesByDay(records) {
  const counts = new Map();
  records.forEach((record) => {
    if (!record.serviceDate) return;
    counts.set(record.serviceDate, (counts.get(record.serviceDate) || 0) + 1);
  });

  return [...counts.entries()]
    .sort(([left], [right]) => right.localeCompare(left))
    .map(([serviceDate, total]) => ({
      serviceDate,
      serviceDateLabel: formatEthiopianDate(serviceDate),
      total,
    }));
}

export function filterPictServiceRecords(records, search = '', noteFilter = 'all') {
  const normalizedSearch = String(search).trim().toLocaleLowerCase();
  return records.filter((record) => {
    const hasNotes = Boolean(String(record.notes || '').trim());
    if (noteFilter === 'with_notes' && !hasNotes) return false;
    if (noteFilter === 'without_notes' && hasNotes) return false;
    if (!normalizedSearch) return true;

    const searchable = [
      record.recordNumber,
      record.serviceDate,
      formatEthiopianDate(record.serviceDate),
      record.notes,
    ].join(' ').toLocaleLowerCase();
    return searchable.includes(normalizedSearch);
  });
}
