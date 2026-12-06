export const SCREENING_AGE_GROUPS = [
  { code: '18_29', label: '18–29' },
  { code: '30_39', label: '30–39' },
  { code: '40_69', label: '40–69' },
  { code: '70_plus', label: '70 and above' },
];

export const SCREENING_SEXES = [
  { code: 'male', label: 'Male' },
  { code: 'female', label: 'Female' },
];

export const SCREENING_SECTIONS = [
  {
    code: 'htn',
    label: 'HYPERTENSION SCREENING',
    indicators: [
      { code: 'htn_screened', label: 'Number of people screened for HTN' },
      { code: 'htn_raised_bp', label: 'Number of people with raised BP (Systolic ≥140 or Diastolic ≥90)' },
      { code: 'htn_referred', label: 'Number of people with raised BP referred to care' },
    ],
  },
  {
    code: 'dm',
    label: 'DIABETES MELLITUS (DM) SCREENING',
    indicators: [
      { code: 'dm_screened', label: 'Number of people screened for diabetes' },
      { code: 'dm_raised_glucose', label: 'Number of people with raised blood sugar (FBS ≥126 mg/dl or RBS ≥200 mg/dl)' },
      { code: 'dm_referred', label: 'Number of people with raised blood sugar referred to care' },
    ],
  },
];

const ALL_INDICATORS = SCREENING_SECTIONS.flatMap((section) => section.indicators);

function entryKey(indicatorCode, sex, ageGroup) {
  return `${indicatorCode}:${sex}:${ageGroup}`;
}

export function createEmptyScreeningEntries() {
  return ALL_INDICATORS.flatMap((indicator) => SCREENING_SEXES.flatMap((sex) => (
    SCREENING_AGE_GROUPS.map((ageGroup) => ({
      key: entryKey(indicator.code, sex.code, ageGroup.code),
      indicatorCode: indicator.code,
      sex: sex.code,
      ageGroup: ageGroup.code,
      count: 0,
    }))
  )));
}

export function mapScreeningEntries(rows = []) {
  const savedEntries = new Map(rows.map((row) => [
    entryKey(row.indicator_code, row.sex, row.age_group),
    row,
  ]));
  return createEmptyScreeningEntries().map((entry) => {
    const saved = savedEntries.get(entry.key);
    if (!saved) return entry;
    return {
      ...entry,
      count: Number(saved.count),
    };
  });
}

export function validateScreeningEntries(entries) {
  const expected = new Set(createEmptyScreeningEntries().map((entry) => entry.key));
  if (!Array.isArray(entries) || entries.length !== expected.size) {
    return 'The report must contain all screening indicators, sexes, and age groups.';
  }

  const seen = new Set();
  for (const entry of entries) {
    if (!expected.has(entry.key) || seen.has(entry.key)) {
      return 'The report contains a duplicate or unsupported screening entry.';
    }
    seen.add(entry.key);
    if (!Number.isSafeInteger(entry.count) || entry.count < 0) {
      return 'Counts must be non-negative whole numbers.';
    }
  }

  return '';
}

function sumEntries(entries, indicatorCode, sex = null) {
  return entries.reduce((sum, entry) => (
    entry.indicatorCode === indicatorCode && (!sex || entry.sex === sex)
      ? sum + (Number(entry.count) || 0)
      : sum
  ), 0);
}

export function getScreeningIndicatorTotals(entries, indicatorCode) {
  const male = sumEntries(entries, indicatorCode, 'male');
  const female = sumEntries(entries, indicatorCode, 'female');
  return { male, female, total: male + female };
}

export function getScreeningSummary(entries) {
  const htnScreened = sumEntries(entries, 'htn_screened');
  const diabetesScreened = sumEntries(entries, 'dm_screened');
  const raisedBp = sumEntries(entries, 'htn_raised_bp');
  const raisedBloodSugar = sumEntries(entries, 'dm_raised_glucose');
  const referrals = sumEntries(entries, 'htn_referred') + sumEntries(entries, 'dm_referred');
  return { htnScreened, diabetesScreened, raisedBp, raisedBloodSugar, referrals };
}
