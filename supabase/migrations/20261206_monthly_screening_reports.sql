-- Add facility-scoped monthly HTN and diabetes screening counts.
-- This migration is additive; it does not alter or backfill existing reports.

begin;

do $preflight$
begin
  if to_regclass('public.facilities') is null
    or to_regprocedure('public.is_facility_member(uuid)') is null
    or to_regprocedure('public.can_write_encounters(uuid)') is null
    or to_regprocedure('public.set_updated_at()') is null then
    raise exception 'Required facility schema or authorization helpers are missing; inspect the deployed schema before applying this migration.';
  end if;

  if to_regclass('public.monthly_screening_reports') is not null
    or to_regclass('public.monthly_screening_entries') is not null
    or to_regprocedure('public.save_monthly_screening_report(uuid, integer, smallint, date, date, jsonb)') is not null
    or to_regprocedure('public.list_monthly_screening_reports(uuid, integer, smallint)') is not null then
    raise exception 'Monthly screening database objects already exist. Inspect them before applying this migration.';
  end if;
end
$preflight$;

create table public.monthly_screening_reports (
  id uuid primary key default gen_random_uuid(),
  facility_id uuid not null references public.facilities (id) on delete restrict,
  ethiopian_year integer not null check (ethiopian_year between 2 and 9999),
  ethiopian_month smallint not null check (ethiopian_month between 1 and 12),
  date_start date not null,
  date_end date not null,
  created_by uuid not null default auth.uid() references auth.users (id),
  updated_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (facility_id, ethiopian_year, ethiopian_month),
  check (date_start <= date_end)
);

create table public.monthly_screening_entries (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.monthly_screening_reports (id) on delete restrict,
  indicator_code text not null check (indicator_code in (
    'htn_screened',
    'htn_raised_bp',
    'htn_referred',
    'dm_screened',
    'dm_raised_glucose',
    'dm_referred'
  )),
  sex text not null check (sex in ('male', 'female')),
  age_group text not null check (age_group in ('18_29', '30_39', '40_69', '70_plus')),
  count integer not null check (count >= 0),
  created_by uuid not null default auth.uid() references auth.users (id),
  updated_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (report_id, indicator_code, sex, age_group)
);

create trigger monthly_screening_reports_set_updated_at
before update on public.monthly_screening_reports
for each row execute function public.set_updated_at();

create trigger monthly_screening_entries_set_updated_at
before update on public.monthly_screening_entries
for each row execute function public.set_updated_at();

alter table public.monthly_screening_reports enable row level security;
alter table public.monthly_screening_entries enable row level security;

create policy "Facility members can read monthly screening reports"
  on public.monthly_screening_reports for select to authenticated
  using (public.is_facility_member(facility_id));

create policy "Facility members can read monthly screening entries"
  on public.monthly_screening_entries for select to authenticated
  using (
    exists (
      select 1
      from public.monthly_screening_reports report
      where report.id = monthly_screening_entries.report_id
        and public.is_facility_member(report.facility_id)
    )
  );

revoke all on public.monthly_screening_reports,
  public.monthly_screening_entries
  from public, anon, authenticated;
grant select on public.monthly_screening_reports,
  public.monthly_screening_entries
  to authenticated;

create function public.save_monthly_screening_report(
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

create function public.list_monthly_screening_reports(
  p_facility_id uuid,
  p_ethiopian_year integer default null,
  p_ethiopian_month smallint default null
)
returns table (
  report_id uuid,
  ethiopian_year integer,
  ethiopian_month smallint,
  date_start date,
  date_end date,
  htn_screened bigint,
  diabetes_screened bigint,
  raised_bp bigint,
  raised_blood_sugar bigint,
  total_referrals bigint,
  last_updated timestamptz
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
begin
  if auth.uid() is null
    or not public.is_facility_member(p_facility_id) then
    raise exception 'Facility membership is required to view screening reports.'
      using errcode = 'insufficient_privilege';
  end if;
  if (p_ethiopian_year is not null
      and (p_ethiopian_year < 2 or p_ethiopian_year > 9999))
    or (p_ethiopian_month is not null
      and (p_ethiopian_month < 1 or p_ethiopian_month > 12)) then
    raise exception 'Choose a valid Ethiopian reporting year or month.';
  end if;

  return query
  select
    report.id,
    report.ethiopian_year,
    report.ethiopian_month,
    report.date_start,
    report.date_end,
    coalesce(sum(entry.count) filter (
      where entry.indicator_code = 'htn_screened'
    ), 0)::bigint,
    coalesce(sum(entry.count) filter (
      where entry.indicator_code = 'dm_screened'
    ), 0)::bigint,
    coalesce(sum(entry.count) filter (
      where entry.indicator_code = 'htn_raised_bp'
    ), 0)::bigint,
    coalesce(sum(entry.count) filter (
      where entry.indicator_code = 'dm_raised_glucose'
    ), 0)::bigint,
    coalesce(sum(entry.count) filter (
      where entry.indicator_code in ('htn_referred', 'dm_referred')
    ), 0)::bigint,
    greatest(
      report.updated_at,
      coalesce(max(entry.updated_at), report.updated_at)
    )
  from public.monthly_screening_reports report
  left join public.monthly_screening_entries entry
    on entry.report_id = report.id
  where report.facility_id = p_facility_id
    and (p_ethiopian_year is null or report.ethiopian_year = p_ethiopian_year)
    and (p_ethiopian_month is null or report.ethiopian_month = p_ethiopian_month)
  group by report.id, report.ethiopian_year, report.ethiopian_month,
    report.date_start, report.date_end, report.updated_at
  order by report.ethiopian_year desc, report.ethiopian_month desc;
end;
$$;

revoke all on function public.save_monthly_screening_report(
  uuid, integer, smallint, date, date, jsonb
) from public, anon, authenticated;
revoke all on function public.list_monthly_screening_reports(
  uuid, integer, smallint
) from public, anon, authenticated;
grant execute on function public.save_monthly_screening_report(
  uuid, integer, smallint, date, date, jsonb
) to authenticated;
grant execute on function public.list_monthly_screening_reports(
  uuid, integer, smallint
) to authenticated;

commit;
