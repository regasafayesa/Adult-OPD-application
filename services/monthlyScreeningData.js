import { supabase } from './supabase';

function assertFacility(facilityId) {
  if (!facilityId) throw new Error('An authorized facility is required for monthly screening reports.');
  if (!supabase) throw new Error('The cloud connection is not configured.');
}

function unwrap(response) {
  if (response.error) throw new Error(response.error.message);
  return response.data;
}

function mapHistoryRow(row) {
  return {
    reportId: row.report_id,
    ethiopianYear: Number(row.ethiopian_year),
    ethiopianMonth: Number(row.ethiopian_month),
    dateStart: row.date_start,
    dateEnd: row.date_end,
    htnScreened: Number(row.htn_screened ?? 0),
    diabetesScreened: Number(row.diabetes_screened ?? 0),
    raisedBp: Number(row.raised_bp ?? 0),
    raisedBloodSugar: Number(row.raised_blood_sugar ?? 0),
    totalReferrals: Number(row.total_referrals ?? 0),
    lastUpdated: row.last_updated,
  };
}

export async function getMonthlyScreeningReport(facilityId, year, month) {
  assertFacility(facilityId);
  const report = unwrap(await supabase
    .from('monthly_screening_reports')
    .select('id, facility_id, ethiopian_year, ethiopian_month, date_start, date_end, created_at, updated_at')
    .eq('facility_id', facilityId)
    .eq('ethiopian_year', year)
    .eq('ethiopian_month', month)
    .maybeSingle());
  if (!report) return null;

  const entries = unwrap(await supabase
    .from('monthly_screening_entries')
    .select('indicator_code, sex, age_group, count')
    .eq('report_id', report.id));

  return {
    reportId: report.id,
    facilityId: report.facility_id,
    ethiopianYear: Number(report.ethiopian_year),
    ethiopianMonth: Number(report.ethiopian_month),
    dateStart: report.date_start,
    dateEnd: report.date_end,
    createdAt: report.created_at,
    updatedAt: report.updated_at,
    entries,
  };
}

export async function saveMonthlyScreeningReport(facilityId, period, entries) {
  assertFacility(facilityId);
  const data = unwrap(await supabase.rpc('save_monthly_screening_report', {
    p_facility_id: facilityId,
    p_ethiopian_year: period.year,
    p_ethiopian_month: period.month,
    p_date_start: period.dateStart,
    p_date_end: period.dateEnd,
    p_entries: entries.map((entry) => ({
      indicator_code: entry.indicatorCode,
      sex: entry.sex,
      age_group: entry.ageGroup,
      count: entry.count,
    })),
  }));
  const row = Array.isArray(data) ? data[0] : data;
  if (!row?.report_id || !row.updated_at) {
    throw new Error('Supabase did not confirm the monthly screening report save.');
  }
  return { reportId: row.report_id, updatedAt: row.updated_at };
}

export async function listMonthlyScreeningReports(facilityId, year = null, month = null) {
  assertFacility(facilityId);
  const rows = unwrap(await supabase.rpc('list_monthly_screening_reports', {
    p_facility_id: facilityId,
    p_ethiopian_year: year ? Number(year) : null,
    p_ethiopian_month: month ? Number(month) : null,
  }));
  if (!Array.isArray(rows)) {
    throw new Error('Supabase returned an invalid monthly screening history response.');
  }
  return rows.map(mapHistoryRow);
}
