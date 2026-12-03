export const DEPARTMENTS = Object.freeze([
  { id: 'ADULT_OPD', label: 'ADULT OPD' },
  { id: 'EMERGENCY', label: 'EMERGENCY' },
  { id: 'YOUTH', label: 'YOUTH' },
]);

export const ALL_DEPARTMENTS = 'ALL_DEPARTMENTS';
export const PDF_DEPARTMENTS = Object.freeze([
  ...DEPARTMENTS,
  { id: ALL_DEPARTMENTS, label: 'ALL DEPARTMENTS' },
]);

const DEPARTMENT_IDS = new Set(DEPARTMENTS.map(({ id }) => id));

export function isDepartment(value) {
  return DEPARTMENT_IDS.has(value);
}

export function isDepartmentSelection(value) {
  return isDepartment(value) || value === ALL_DEPARTMENTS;
}

export function matchesDepartmentSelection(recordDepartment, selection) {
  if (selection === ALL_DEPARTMENTS) return isDepartment(recordDepartment);
  return isDepartment(selection) && recordDepartment === selection;
}

export function departmentLabel(value) {
  return PDF_DEPARTMENTS.find(({ id }) => id === value)?.label || '';
}

export function monthlyDiagnosisCountIdentity(entry) {
  return entry.department
    ? `${entry.department}::${entry.diagnosisId}`
    : entry.diagnosisId;
}
