-- Remove only the screening tally-mark field; numeric report counts are retained.

begin;

do $preflight$
begin
  if to_regclass('public.monthly_screening_reports') is null
    or to_regclass('public.monthly_screening_entries') is null
    or to_regprocedure('public.save_monthly_screening_report(uuid, integer, smallint, date, date, jsonb)') is null
    or to_regprocedure('public.can_write_encounters(uuid)') is null then
    raise exception 'Apply and verify the monthly screening reports migration before removing tally marks.';
  end if;
end
$preflight$;

alter table public.monthly_screening_entries
  drop column if exists tally_marks;

create or replace function public.save_monthly_screening_report(
  p_facility_id uuid,
  p_ethiopian_year integer,
  p_ethiopian_month smallint,
  p_date_start date,
  p_date_end date,
  p_entries jsonb
)
returns table (report_id uuid, updated_at timestamptz)
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
#variable_conflict use_column
declare
  entry jsonb;
  entry_key text;
  entry_keys text[] := array[]::text[];
  entry_indicator text;
  entry_sex text;
  entry_age_group text;
  entry_count_text text;
  entry_numeric_count integer;
  saved_report_id uuid;
  saved_updated_at timestamptz;
begin
  if auth.uid() is null
    or not public.can_write_encounters(p_facility_id) then
    raise exception 'Authorized facility data-entry access is required.'
      using errcode = 'insufficient_privilege';
  end if;
  if p_ethiopian_year is null
    or p_ethiopian_year < 2
    or p_ethiopian_year > 9999
    or p_ethiopian_month is null
    or p_ethiopian_month < 1
    or p_ethiopian_month > 12
    or p_date_start is null
    or p_date_end is null
    or p_date_start > p_date_end then
    raise exception 'Choose a valid Ethiopian reporting period and date range.';
  end if;
  if jsonb_typeof(p_entries) is distinct from 'array' then
    raise exception 'A monthly screening report must contain all 48 indicator, sex, and age-group entries.';
  end if;
  if jsonb_array_length(p_entries) <> 48 then
    raise exception 'A monthly screening report must contain all 48 indicator, sex, and age-group entries.';
  end if;

  for entry in select value from jsonb_array_elements(p_entries)
  loop
    entry_indicator := entry ->> 'indicator_code';
    entry_sex := entry ->> 'sex';
    entry_age_group := entry ->> 'age_group';
    entry_count_text := entry ->> 'count';

    if entry_indicator is null
      or entry_sex is null
      or entry_age_group is null
      or entry_indicator not in (
        'htn_screened', 'htn_raised_bp', 'htn_referred',
        'dm_screened', 'dm_raised_glucose', 'dm_referred'
      )
      or entry_sex not in ('male', 'female')
      or entry_age_group not in ('18_29', '30_39', '40_69', '70_plus') then
      raise exception 'The screening report contains an unsupported indicator, sex, or age group.';
    end if;
    if entry_count_text is null or entry_count_text !~ '^(0|[1-9][0-9]*)$' then
      raise exception 'Screening counts must be non-negative whole numbers.';
    end if;
    begin
      entry_numeric_count := entry_count_text::integer;
    exception when numeric_value_out_of_range then
      raise exception 'Screening counts exceed the supported whole-number range.';
    end;

    entry_key := entry_indicator || ':' || entry_sex || ':' || entry_age_group;
    if entry_key = any(entry_keys) then
      raise exception 'The screening report contains a duplicate indicator, sex, and age-group entry.';
    end if;
    entry_keys := array_append(entry_keys, entry_key);
  end loop;

  insert into public.monthly_screening_reports as existing_report (
    facility_id,
    ethiopian_year,
    ethiopian_month,
    date_start,
    date_end,
    created_by,
    updated_by
  )
  values (
    p_facility_id,
    p_ethiopian_year,
    p_ethiopian_month,
    p_date_start,
    p_date_end,
    auth.uid(),
    auth.uid()
  )
  on conflict (facility_id, ethiopian_year, ethiopian_month)
  do update set
    date_start = excluded.date_start,
    date_end = excluded.date_end,
    updated_by = auth.uid()
  returning existing_report.id, existing_report.updated_at
  into saved_report_id, saved_updated_at;

  insert into public.monthly_screening_entries as existing_entry (
    report_id,
    indicator_code,
    sex,
    age_group,
    count,
    created_by,
    updated_by
  )
  select
    saved_report_id,
    entry_row ->> 'indicator_code',
    entry_row ->> 'sex',
    entry_row ->> 'age_group',
    (entry_row ->> 'count')::integer,
    auth.uid(),
    auth.uid()
  from jsonb_array_elements(p_entries) as entries(entry_row)
  on conflict (report_id, indicator_code, sex, age_group)
  do update set
    count = excluded.count,
    updated_by = auth.uid();

  return query select saved_report_id, saved_updated_at;
end;
$$;

revoke all on function public.save_monthly_screening_report(
  uuid, integer, smallint, date, date, jsonb
) from public, anon, authenticated;
grant execute on function public.save_monthly_screening_report(
  uuid, integer, smallint, date, date, jsonb
) to authenticated;

commit;
