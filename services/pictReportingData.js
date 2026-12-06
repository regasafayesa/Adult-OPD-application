import { supabase } from './supabase';

const PAGE_SIZE = 500;

function assertFacility(facilityId) {
  if (!facilityId) throw new Error('An authorized facility is required for PICT reporting.');
  if (!supabase) throw new Error('The cloud connection is not configured.');
}

function unwrap(response) {
  if (response.error) throw new Error(response.error.message);
  return response.data;
}

function mapPictRecord(row) {
  return {
    id: row.id,
    facilityId: row.facility_id,
    recordNumber: Number(row.record_number),
    serviceDate: row.service_date,
    reportingYear: Number(row.reporting_year),
    reportingMonth: Number(row.reporting_month),
    notes: row.notes || '',
    createdBy: row.created_by,
    updatedBy: row.updated_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapPeriod(row) {
  return {
    reportingYear: Number(row.reporting_year),
    reportingMonth: Number(row.reporting_month),
    totalServices: Number(row.total_services ?? 0),
    lastUpdatedAt: row.last_updated_at || row.updated_at,
    zeroConfirmed: Boolean(row.zero_confirmed),
  };
}

function mapSingleRpcResult(data, label) {
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw new Error(`Supabase did not confirm the ${label}.`);
  return row;
}

export async function listPictServicesForPeriod(facilityId, year, month) {
  assertFacility(facilityId);
  const records = [];
  let offset = 0;

  while (true) {
    const page = unwrap(await supabase
      .from('pict_patient_services')
      .select('id, facility_id, record_number, service_date, reporting_year, reporting_month, notes, created_by, updated_by, created_at, updated_at')
      .eq('facility_id', facilityId)
      .eq('reporting_year', year)
      .eq('reporting_month', month)
      .order('record_number', { ascending: false })
      .range(offset, offset + PAGE_SIZE - 1));
    records.push(...page.map(mapPictRecord));
    if (page.length < PAGE_SIZE) break;
    offset += PAGE_SIZE;
  }

  return records;
}

export async function countPictServicesForDate(facilityId, serviceDate) {
  assertFacility(facilityId);
  const rows = [];
  let offset = 0;

  while (true) {
    const page = unwrap(await supabase
      .from('pict_patient_services')
      .select('id')
      .eq('facility_id', facilityId)
      .eq('service_date', serviceDate)
      .range(offset, offset + PAGE_SIZE - 1));
    rows.push(...page);
    if (page.length < PAGE_SIZE) break;
    offset += PAGE_SIZE;
  }

  return rows.length;
}

export async function listPictReportingHistory(facilityId) {
  assertFacility(facilityId);
  return unwrap(await supabase.rpc('list_pict_reporting_history', {
    p_facility_id: facilityId,
  })).map(mapPeriod);
}

export async function createPictServiceRecord(facilityId, record, idempotencyKey) {
  assertFacility(facilityId);
  const data = unwrap(await supabase.rpc('create_pict_patient_service', {
    p_facility_id: facilityId,
    p_service_date: record.serviceDate,
    p_reporting_year: record.reportingYear,
    p_reporting_month: record.reportingMonth,
    p_notes: record.notes,
    p_idempotency_key: idempotencyKey,
  }));
  return mapPictRecord(mapSingleRpcResult(data, 'PICT service save'));
}

export async function updatePictServiceRecord(facilityId, record, values) {
  assertFacility(facilityId);
  const data = unwrap(await supabase.rpc('update_pict_patient_service', {
    p_facility_id: facilityId,
    p_record_id: record.id,
    p_expected_updated_at: record.updatedAt,
    p_service_date: values.serviceDate,
    p_reporting_year: values.reportingYear,
    p_reporting_month: values.reportingMonth,
    p_notes: values.notes,
  }));
  return mapPictRecord(mapSingleRpcResult(data, 'PICT service update'));
}

export async function deletePictServiceRecord(facilityId, record) {
  assertFacility(facilityId);
  const deleted = unwrap(await supabase.rpc('delete_pict_patient_service', {
    p_facility_id: facilityId,
    p_record_id: record.id,
    p_expected_updated_at: record.updatedAt,
  }));
  if (deleted !== true) throw new Error('Supabase did not confirm the PICT record deletion.');
}

export async function confirmPictZeroPeriod(facilityId, year, month) {
  assertFacility(facilityId);
  const data = unwrap(await supabase.rpc('confirm_pict_zero_period', {
    p_facility_id: facilityId,
    p_reporting_year: year,
    p_reporting_month: month,
  }));
  return mapPeriod(mapSingleRpcResult(data, 'zero-service report'));
}
