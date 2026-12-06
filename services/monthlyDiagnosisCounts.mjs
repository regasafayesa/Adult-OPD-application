import { isDepartment, monthlyDiagnosisCountIdentity } from './departments.mjs';
import {
  isValidEthiopianReportingYear,
  MIN_ETHIOPIAN_REPORTING_YEAR,
} from '../utils/ethiopianCalendar.js';

export const MONTHLY_DIAGNOSIS_AGE_GROUPS = [
  { key: 'below1', label: 'Below 1 year', femaleField: 'below1Female', maleField: 'below1Male' },
  { key: 'months12To59', label: '12–59 months', femaleField: 'months12To59Female', maleField: 'months12To59Male' },
  { key: 'years5To14', label: '5–14 years', femaleField: 'years5To14Female', maleField: 'years5To14Male' },
  { key: 'years15To29', label: '15–29 years', femaleField: 'years15To29Female', maleField: 'years15To29Male' },
  { key: 'years30To64', label: '30–64 years', femaleField: 'years30To64Female', maleField: 'years30To64Male' },
  { key: 'years65Plus', label: '65 years and above', femaleField: 'years65PlusFemale', maleField: 'years65PlusMale' },
];

export const MONTHLY_DIAGNOSIS_COUNT_FIELDS = MONTHLY_DIAGNOSIS_AGE_GROUPS.flatMap(
  ({ femaleField, maleField }) => [femaleField, maleField]
);
const MAX_DATABASE_COUNT = 2147483647;

const DATABASE_FIELD_NAMES = {
  below1Female: 'below_1_female',
  below1Male: 'below_1_male',
  months12To59Female: 'months_12_59_female',
  months12To59Male: 'months_12_59_male',
  years5To14Female: 'years_5_14_female',
  years5To14Male: 'years_5_14_male',
  years15To29Female: 'years_15_29_female',
  years15To29Male: 'years_15_29_male',
  years30To64Female: 'years_30_64_female',
  years30To64Male: 'years_30_64_male',
  years65PlusFemale: 'years_65_plus_female',
  years65PlusMale: 'years_65_plus_male',
};

export function isGregorianAggregate(summary) {
  return summary?.reportingCalendar === 'gregorian';
}

export function emptyMonthlyDiagnosisCounts() {
  return Object.fromEntries(MONTHLY_DIAGNOSIS_COUNT_FIELDS.map((field) => [field, '0']));
}

export function calculateMonthlyDiagnosisTotals(counts) {
  const ageGroups = {};
  let female = 0;
  let male = 0;

  MONTHLY_DIAGNOSIS_AGE_GROUPS.forEach(({ key, label, femaleField, maleField }) => {
    const groupFemale = Number(counts[femaleField]) || 0;
    const groupMale = Number(counts[maleField]) || 0;
    ageGroups[key] = {
      label,
      female: groupFemale,
      male: groupMale,
      total: groupFemale + groupMale,
    };
    female += groupFemale;
    male += groupMale;
  });

  return {
    ageGroups,
    female,
    male,
    total: female + male,
  };
}

export function validateMonthlyDiagnosisCount(entry, { diagnoses = [] } = {}) {
  const errors = {};

  if (!isDepartment(entry.department)) errors.department = 'Select a department.';
  const minimumReportingYear = entry.reportingCalendar === 'gregorian'
    ? 1
    : MIN_ETHIOPIAN_REPORTING_YEAR;
  const validReportingYear = entry.reportingCalendar === 'gregorian'
    ? Number.isInteger(Number(entry.reportingYear))
      && Number(entry.reportingYear) >= minimumReportingYear
      && Number(entry.reportingYear) <= 9999
    : isValidEthiopianReportingYear(entry.reportingYear);
  if (!validReportingYear) {
    errors.reportingYear = entry.reportingCalendar === 'gregorian'
      ? 'Select a valid reporting year.'
      : `Ethiopian reporting year must be ${MIN_ETHIOPIAN_REPORTING_YEAR} or later.`;
  }
  if (!Number.isInteger(Number(entry.reportingMonth))
      || Number(entry.reportingMonth) < 1
      || Number(entry.reportingMonth) > 12) {
    errors.reportingMonth = 'Select a valid Ethiopian reporting month.';
  }

  const diagnosis = diagnoses.find((item) => item.id === entry.diagnosisId && item.active !== false);
  if (!diagnosis) errors.diagnosisId = 'Select an active diagnosis from the configured list.';

  MONTHLY_DIAGNOSIS_COUNT_FIELDS.forEach((field) => {
    const value = entry[field];
    if (value === '' || value === null || value === undefined
        || !/^\d+$/.test(String(value).trim())) {
      errors[field] = 'Count must be a non-negative whole number.';
    } else if (!Number.isSafeInteger(Number(value)) || Number(value) > MAX_DATABASE_COUNT) {
      errors[field] = 'Count is larger than the supported whole-number range.';
    }
  });

  if (entry.registrationBookTotal !== '' && entry.registrationBookTotal !== null
      && entry.registrationBookTotal !== undefined) {
    if (!/^\d+$/.test(String(entry.registrationBookTotal).trim())
        || !Number.isSafeInteger(Number(entry.registrationBookTotal))) {
      errors.registrationBookTotal = 'Registration-book total must be a non-negative whole number.';
    } else {
      const total = calculateMonthlyDiagnosisTotals(entry).total;
      if (Number(entry.registrationBookTotal) !== total && !entry.discrepancyConfirmed) {
        errors.discrepancyConfirmed = 'Review and confirm the difference before saving this summary.';
      }
    }
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

export function monthlyDiagnosisCountPayload(entry, facilityId) {
  const payload = {
    id: entry.id,
    facility_id: facilityId,
    reporting_year: Number(entry.reportingYear),
    reporting_month: Number(entry.reportingMonth),
    reporting_calendar: entry.reportingCalendar === 'gregorian' ? 'gregorian' : 'ethiopian',
    department: entry.department || null,
    diagnosis_id: entry.diagnosisId,
    diagnosis_source: entry.diagnosisId.startsWith('official:') ? 'official' : 'facility',
    registration_book_total: entry.registrationBookTotal === ''
      || entry.registrationBookTotal === null
      || entry.registrationBookTotal === undefined
      ? null
      : Number(entry.registrationBookTotal),
    notes: String(entry.notes || '').trim(),
    discrepancy_confirmed: Boolean(entry.discrepancyConfirmed),
  };
  if (entry.expectedUpdatedAt) payload.expected_updated_at = entry.expectedUpdatedAt;

  Object.entries(DATABASE_FIELD_NAMES).forEach(([field, databaseField]) => {
    payload[databaseField] = Number(entry[field]);
  });
  return payload;
}

export function mapMonthlyDiagnosisCountRow(row, diagnoses = []) {
  const diagnosis = diagnoses.find((item) => item.id === row.diagnosis_id);
  const entry = {
    id: row.id,
    facilityId: row.facility_id,
    reportingYear: row.reporting_year,
    reportingMonth: row.reporting_month,
    reportingCalendar: row.reporting_calendar === 'ethiopian' ? 'ethiopian' : 'gregorian',
    department: row.department || null,
    diagnosisId: row.diagnosis_id,
    diagnosisSource: row.diagnosis_source,
    diagnosisName: diagnosis?.name || 'Unavailable diagnosis',
    diagnosisCode: diagnosis?.code || '',
    registrationBookTotal: row.registration_book_total ?? '',
    notes: row.notes || '',
    discrepancyConfirmed: Boolean(row.discrepancy_confirmed),
    discrepancyConfirmedBy: row.discrepancy_confirmed_by,
    discrepancyConfirmedAt: row.discrepancy_confirmed_at,
    createdBy: row.created_by,
    updatedBy: row.updated_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    expectedUpdatedAt: row.updated_at,
  };
  Object.entries(DATABASE_FIELD_NAMES).forEach(([field, databaseField]) => {
    entry[field] = row[databaseField];
  });
  return entry;
}

export function monthlyDiagnosisCountRowsMatch(left, right) {
  return (!left.facilityId || !right.facilityId || left.facilityId === right.facilityId)
    && Number(left.reportingYear) === Number(right.reportingYear)
    && Number(left.reportingMonth) === Number(right.reportingMonth)
    && (left.reportingCalendar === 'gregorian' ? 'gregorian' : 'ethiopian')
      === (right.reportingCalendar === 'gregorian' ? 'gregorian' : 'ethiopian')
    && (left.department || null) === (right.department || null)
    && left.diagnosisId === right.diagnosisId
    && (left.diagnosisSource || (left.diagnosisId.startsWith('official:') ? 'official' : 'facility'))
      === (right.diagnosisSource || (right.diagnosisId.startsWith('official:') ? 'official' : 'facility'))
    && MONTHLY_DIAGNOSIS_COUNT_FIELDS.every((field) => Number(left[field]) === Number(right[field]))
    && Number(left.registrationBookTotal || 0) === Number(right.registrationBookTotal || 0)
    && (left.registrationBookTotal === '' || left.registrationBookTotal == null)
      === (right.registrationBookTotal === '' || right.registrationBookTotal == null)
    && String(left.notes || '') === String(right.notes || '')
    && Boolean(left.discrepancyConfirmed) === Boolean(right.discrepancyConfirmed);
}

export async function saveMonthlyDiagnosisCountBatches(
  entries,
  { saveBatch, findByDiagnosisIds, batchSize = 100, verifyDiagnosisIds = [], onProgress = () => {} }
) {
  const savedByIdentity = new Map();
  const errors = [];
  const uncertainDiagnosisIds = new Set();
  const blockedDiagnosisIds = new Set();
  const verifiedMissingIds = new Set();
  const verifySet = new Set(verifyDiagnosisIds);
  const batches = [];
  for (let index = 0; index < entries.length; index += batchSize) {
    batches.push(entries.slice(index, index + batchSize));
  }
  let processed = 0;

  async function reconcile(identities, failureMessage) {
    const attemptedEntries = entries.filter((entry) =>
      identities.includes(monthlyDiagnosisCountIdentity(entry))
    );
    let existingRows;
    try {
      existingRows = await findByDiagnosisIds(
        [...new Set(attemptedEntries.map((entry) => entry.diagnosisId))],
        attemptedEntries
      );
    } catch (error) {
      attemptedEntries.forEach((entry) => uncertainDiagnosisIds.add(monthlyDiagnosisCountIdentity(entry)));
      attemptedEntries.forEach((entry) => errors.push({
        diagnosisId: entry.diagnosisId,
        department: entry.department || null,
        message: `${failureMessage || 'Save outcome is uncertain.'} Could not verify the saved state: ${error.message || 'connection unavailable'}`,
      }));
      return;
    }

    const existingByIdentity = new Map(existingRows.map((row) => [
      monthlyDiagnosisCountIdentity(row),
      row,
    ]));
    identities.forEach((identity) => {
      const attempted = attemptedEntries.find((entry) =>
        monthlyDiagnosisCountIdentity(entry) === identity
      );
      if (!attempted) return;
      const existing = existingByIdentity.get(identity);
      if (existing && monthlyDiagnosisCountRowsMatch(existing, attempted)) {
        savedByIdentity.set(identity, existing);
      } else if (existing) {
        blockedDiagnosisIds.add(identity);
        errors.push({
          diagnosisId: attempted.diagnosisId,
          department: attempted.department || null,
          message: 'A different saved summary already exists. Remove this pending copy, then edit the saved summary.',
        });
      } else {
        verifiedMissingIds.add(identity);
        if (failureMessage) errors.push({
          diagnosisId: attempted.diagnosisId,
          department: attempted.department || null,
          message: failureMessage,
        });
      }
    });
  }

  const entriesToVerify = entries.filter((entry) =>
    verifySet.has(monthlyDiagnosisCountIdentity(entry))
  );
  if (entriesToVerify.length > 0) {
    await reconcile(entriesToVerify.map(monthlyDiagnosisCountIdentity));
    processed += entriesToVerify.length;
    onProgress({ completed: processed, total: entries.length, saved: savedByIdentity.size });
  }

  const entriesToSave = entries.filter((entry) =>
    !savedByIdentity.has(monthlyDiagnosisCountIdentity(entry))
    && !blockedDiagnosisIds.has(monthlyDiagnosisCountIdentity(entry))
    && !uncertainDiagnosisIds.has(monthlyDiagnosisCountIdentity(entry))
    && (!verifySet.has(monthlyDiagnosisCountIdentity(entry))
      || verifiedMissingIds.has(monthlyDiagnosisCountIdentity(entry)))
  );

  for (const batch of batchesFor(entriesToSave, batchSize)) {
    const identities = batch.map(monthlyDiagnosisCountIdentity);
    try {
      const savedRows = await saveBatch(batch);
      const savedById = new Map(savedRows.map((row) => [
        monthlyDiagnosisCountIdentity(row),
        row,
      ]));
      const missingIdentities = [];
      batch.forEach((entry) => {
        const identity = monthlyDiagnosisCountIdentity(entry);
        const saved = savedById.get(identity);
        if (saved && monthlyDiagnosisCountRowsMatch(saved, entry)) {
          savedByIdentity.set(identity, saved);
        } else if (saved) {
          errors.push({
            diagnosisId: entry.diagnosisId,
            department: entry.department || null,
            message: 'The cloud returned a different summary than the one submitted.',
          });
        } else {
          missingIdentities.push(identity);
        }
      });
      if (missingIdentities.length > 0) {
        await reconcile(missingIdentities, 'The cloud did not confirm this summary.');
      }
    } catch (error) {
      await reconcile(
        identities,
        error.message || 'The batch response was interrupted.'
      );
    }
    processed += batch.length;
    onProgress({ completed: processed, total: entries.length, saved: savedByIdentity.size });
  }

  return {
    savedRecords: entries
      .map((entry) => savedByIdentity.get(monthlyDiagnosisCountIdentity(entry)))
      .filter(Boolean),
    errors,
    uncertainDiagnosisIds: [...uncertainDiagnosisIds],
    blockedDiagnosisIds: [...blockedDiagnosisIds],
    verifiedMissingIds: [...verifiedMissingIds],
  };
}

function* batchesFor(entries, batchSize) {
  for (let index = 0; index < entries.length; index += batchSize) {
    yield entries.slice(index, index + batchSize);
  }
}
