import { toEC, toGC } from 'kenat';

export const ETHIOPIAN_MONTH_NAMES = [
  'Meskerem',
  'Tikimt',
  'Hidar',
  'Tahsas',
  'Tir',
  'Yekatit',
  'Megabit',
  'Miyazya',
  'Ginbot',
  'Sene',
  'Hamle',
  'Nehase',
  'Pagume',
];

export const ETHIOPIAN_REPORTING_MONTH_NAMES = ETHIOPIAN_MONTH_NAMES.slice(0, 12);
export const MIN_ETHIOPIAN_REPORTING_YEAR = 2;

export function isValidEthiopianReportingYear(year) {
  const numericYear = Number(year);
  return Number.isInteger(numericYear)
    && numericYear >= MIN_ETHIOPIAN_REPORTING_YEAR
    && numericYear <= 9999;
}

const ETHIOPIAN_TIME_ZONE = 'Africa/Addis_Ababa';
const ETHIOPIAN_INTL_FORMATTER = new Intl.DateTimeFormat('en-u-ca-ethiopic-nu-latn', {
  day: 'numeric',
  month: 'numeric',
  year: 'numeric',
  timeZone: ETHIOPIAN_TIME_ZONE,
});
const ADDIS_DATE_FORMATTER = new Intl.DateTimeFormat('en-CA-u-nu-latn', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: ETHIOPIAN_TIME_ZONE,
});

function isValidGregorianDate(year, month, day) {
  if (![year, month, day].every(Number.isInteger) || year < 1 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(0, 0, 0, 0);
  return date.getUTCFullYear() === year
    && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day;
}

function utcDateParts(date) {
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
  };
}

function getGregorianDateParts(value) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'string') {
    const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
    if (dateOnly) {
      const [, year, month, day] = dateOnly.map(Number);
      return isValidGregorianDate(year, month, day) ? { year, month, day } : null;
    }
  }

  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;

  const parts = ADDIS_DATE_FORMATTER.formatToParts(date);
  const fields = Object.fromEntries(parts
    .filter(({ type }) => type !== 'literal')
    .map(({ type, value: partValue }) => [type, Number(partValue)]));
  if (!isValidGregorianDate(fields.year, fields.month, fields.day)) return null;
  return fields;
}

function getIntlEthiopianParts(value) {
  if (value === null || value === undefined || value === '') return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const parts = ETHIOPIAN_INTL_FORMATTER.formatToParts(date);
  const fields = Object.fromEntries(parts
    .filter(({ type }) => type !== 'literal')
    .map(({ type, value: partValue }) => [type, Number(partValue)]));
  if (![fields.year, fields.month, fields.day].every(Number.isInteger)) return null;
  return fields;
}

export function getEthiopianDateParts(value) {
  const gregorian = getGregorianDateParts(value);
  if (!gregorian) return null;

  if (gregorian.year >= 1900 && gregorian.year <= 2100) {
    return toEC(gregorian.year, gregorian.month, gregorian.day);
  }
  return getIntlEthiopianParts(value);
}

export function formatEthiopianDate(value) {
  const date = getEthiopianDateParts(value);
  if (!date) return value || '—';
  return `${String(date.day).padStart(2, '0')} ${ETHIOPIAN_MONTH_NAMES[date.month - 1]} ${date.year}`;
}

export function ethiopianMonthName(monthNumber) {
  return ETHIOPIAN_MONTH_NAMES[Number(monthNumber) - 1] || '';
}

export function gregorianISOFromParts(parts) {
  if (!parts?.year || !parts?.month || !parts?.day) return '';
  return `${String(parts.year).padStart(4, '0')}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`;
}

export function todayGregorianISO(value = new Date()) {
  return gregorianISOFromParts(getGregorianDateParts(value));
}

export function currentEthiopianDate(value = new Date()) {
  return getEthiopianDateParts(value);
}

export function currentEthiopianPeriod(value = new Date()) {
  const date = currentEthiopianDate(value);
  return {
    year: date?.year || '',
    month: date?.month || '',
  };
}

export function currentEthiopianReportingPeriod(value = new Date()) {
  const period = ethiopianReportingPeriod(value);
  return {
    year: period.reportingYear || '',
    month: period.reportingMonth || '',
  };
}

export function previousEthiopianReportingPeriod(value = new Date()) {
  const { year, month } = currentEthiopianReportingPeriod(value);
  if (!year || !month) return { year: '', month: '' };
  return previousEthiopianReportingMonth(year, month);
}

export function previousEthiopianReportingMonth(year, month) {
  const numericYear = Number(year);
  const numericMonth = Number(month);
  if (!Number.isInteger(numericYear) || numericYear < 1
      || !Number.isInteger(numericMonth) || numericMonth < 1 || numericMonth > 12) {
    return { year: '', month: '' };
  }
  return numericMonth === 1
    ? { year: numericYear - 1, month: 12 }
    : { year: numericYear, month: numericMonth - 1 };
}

export function ethiopianReportingPeriod(value) {
  const date = getEthiopianDateParts(value);
  if (!date) {
    return { reportingMonth: null, reportingYear: null, monthName: null };
  }
  const startsNextReportingYear = date.month === 13 || (date.month === 12 && date.day >= 21);
  const reportingYear = date.year + (startsNextReportingYear ? 1 : 0);
  const reportingMonth = startsNextReportingYear
    ? 1
    : date.month + (date.day >= 21 ? 1 : 0);
  return {
    reportingMonth,
    reportingYear,
    monthName: ethiopianMonthName(reportingMonth),
  };
}

export function isEthiopianLeapYear(year) {
  return Number.isInteger(Number(year)) && Number(year) % 4 === 3;
}

export function daysInEthiopianMonth(year, month) {
  const numericMonth = Number(month);
  if (!Number.isInteger(numericMonth) || numericMonth < 1 || numericMonth > 13) return 0;
  if (numericMonth < 13) return 30;
  return isEthiopianLeapYear(year) ? 6 : 5;
}

export function ethiopianDateToGregorianISO(value) {
  const year = Number(value?.year);
  const month = Number(value?.month);
  const day = Number(value?.day);
  if (!Number.isInteger(year) || year < 1 || year > 9999
      || !Number.isInteger(month) || month < 1 || month > 13
      || !Number.isInteger(day) || day < 1 || day > daysInEthiopianMonth(year, month)) {
    return null;
  }

  const gregorian = toGC(year, month, day);
  return `${String(gregorian.year).padStart(4, '0')}-${String(gregorian.month).padStart(2, '0')}-${String(gregorian.day).padStart(2, '0')}`;
}

function nextGregorianDay(isoDate) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate || '');
  if (!match) return null;
  const [, year, month, day] = match.map(Number);
  const next = new Date(0);
  next.setUTCFullYear(year, month - 1, day + 1);
  next.setUTCHours(0, 0, 0, 0);
  const parts = utcDateParts(next);
  return `${String(parts.year).padStart(4, '0')}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`;
}

function maxISODate(dates) {
  return dates.reduce((latest, date) => (date > latest ? date : latest));
}

function minISODate(dates) {
  return dates.reduce((earliest, date) => (date < earliest ? date : earliest));
}

export function getEthiopianReportingPeriodBounds(filters) {
  const year = Number(filters.year);
  const month = Number(filters.month);
  if (!isValidEthiopianReportingYear(year)
      || !Number.isInteger(month) || month < 1 || month > 12) {
    return null;
  }

  const start = month === 1
    ? { year: year - 1, month: 12, day: 21 }
    : { year, month: month - 1, day: 21 };
  const end = { year, month, day: 20 };
  const from = ethiopianDateToGregorianISO(start);
  const through = ethiopianDateToGregorianISO(end);
  const before = through ? nextGregorianDay(through) : null;
  if (!from || !through || !before) return null;
  return { from, through, before };
}

export function getEthiopianReportingYearBounds(year) {
  const firstMonth = getEthiopianReportingPeriodBounds({ year, month: 1 });
  const lastMonth = getEthiopianReportingPeriodBounds({ year, month: 12 });
  if (!firstMonth || !lastMonth) return null;
  return {
    from: firstMonth.from,
    through: lastMonth.through,
    before: lastMonth.before,
  };
}

function isWithinGregorianDateBounds(value, bounds) {
  if (!bounds) return false;
  const parts = getGregorianDateParts(value);
  if (!parts) return false;
  const date = gregorianISOFromParts(parts);
  return date >= bounds.from && date <= bounds.through;
}

export function matchesEthiopianReportingPeriod(recordDate, year, month) {
  return isWithinGregorianDateBounds(
    recordDate,
    getEthiopianReportingPeriodBounds({ year, month })
  );
}

export function matchesEthiopianReportingYear(recordDate, year) {
  return isWithinGregorianDateBounds(recordDate, getEthiopianReportingYearBounds(year));
}

export function getEthiopianEncounterDateBounds(filters) {
  const lowerBounds = [];
  const upperBounds = [];
  const dateFilter = filters.date && typeof filters.date === 'object'
    ? filters.date
    : {};
  const year = Number(filters.year || dateFilter.year);
  const month = Number(filters.month || dateFilter.month);

  if ((filters.year || dateFilter.year) && Number.isInteger(year) && year > 0) {
    lowerBounds.push(ethiopianDateToGregorianISO({ year, month: 1, day: 1 }));
    upperBounds.push(ethiopianDateToGregorianISO({ year: year + 1, month: 1, day: 1 }));
  }

  if ((filters.month || dateFilter.month) && Number.isInteger(month) && month >= 1 && month <= 13
      && (filters.year || dateFilter.year)
      && Number.isInteger(year) && year > 0) {
    lowerBounds.push(ethiopianDateToGregorianISO({ year, month, day: 1 }));
    upperBounds.push(month === 13
      ? ethiopianDateToGregorianISO({ year: year + 1, month: 1, day: 1 })
      : ethiopianDateToGregorianISO({ year, month: month + 1, day: 1 }));
  }

  const exactDate = ethiopianDateToGregorianISO(dateFilter);
  if (exactDate) {
    lowerBounds.push(exactDate);
    upperBounds.push(nextGregorianDay(exactDate));
  }

  const startDate = ethiopianDateToGregorianISO(filters.startDate);
  if (startDate) lowerBounds.push(startDate);

  const endDate = ethiopianDateToGregorianISO(filters.endDate);
  if (endDate) upperBounds.push(nextGregorianDay(endDate));

  const validLowerBounds = lowerBounds.filter(Boolean);
  const validUpperBounds = upperBounds.filter(Boolean);
  return {
    from: validLowerBounds.length ? maxISODate(validLowerBounds) : '',
    before: validUpperBounds.length ? minISODate(validUpperBounds) : '',
  };
}

function sameEthiopianDate(actual, selected) {
  if (!selected?.year || !selected?.month || !selected?.day) return null;
  const selectedGregorian = ethiopianDateToGregorianISO(selected);
  if (!selectedGregorian) return false;
  return ethiopianDateToGregorianISO(actual) === selectedGregorian;
}

export function matchesEthiopianEncounterDate(recordDate, filters) {
  const actual = getEthiopianDateParts(recordDate);
  const dateFilter = filters.date && typeof filters.date === 'object'
    ? filters.date
    : {};
  const year = filters.year || dateFilter.year;
  const month = filters.month || dateFilter.month;
  const hasDateFilter = Boolean(year || month
    || ethiopianDateToGregorianISO(dateFilter)
    || ethiopianDateToGregorianISO(filters.startDate)
    || ethiopianDateToGregorianISO(filters.endDate));
  if (!actual) return !hasDateFilter;

  if (year && actual.year !== Number(year)) return false;
  if (month && actual.month !== Number(month)) return false;

  const exactMatch = sameEthiopianDate(actual, dateFilter);
  if (exactMatch === false) return false;

  const actualGregorian = getGregorianDateParts(recordDate);
  const startDate = ethiopianDateToGregorianISO(filters.startDate);
  const endDate = ethiopianDateToGregorianISO(filters.endDate);
  const actualISO = actualGregorian
    ? `${String(actualGregorian.year).padStart(4, '0')}-${String(actualGregorian.month).padStart(2, '0')}-${String(actualGregorian.day).padStart(2, '0')}`
    : '';
  if (startDate && actualISO < startDate) return false;
  if (endDate && actualISO > endDate) return false;
  return true;
}
