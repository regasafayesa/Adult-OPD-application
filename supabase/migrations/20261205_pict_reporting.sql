-- Add facility-scoped individual PICT service reporting.
-- No indicator catalog, age fields, or patient identifiers are introduced.

begin;

do $preflight$
declare
  pict_objects text;
  has_legacy_pict_column boolean;
  has_pict_function boolean;
  legacy_column_type text;
  has_legacy_pict_rows boolean;
begin
  if to_regclass('public.facilities') is null
    or to_regclass('public.facility_memberships') is null
    or to_regprocedure('public.has_facility_role(uuid, text[])') is null
    or to_regprocedure('public.is_facility_member(uuid)') is null
    or to_regprocedure('public.set_updated_at()') is null then
    raise exception 'Required facility tables or role helpers are missing. Inspect the deployed schema before applying this migration.';
  end if;

  select string_agg(format('%I', relation.relname), ', ')
    into pict_objects
  from pg_class relation
  join pg_namespace namespace on namespace.oid = relation.relnamespace
  where namespace.nspname = 'public'
    and relation.relkind in ('r', 'p', 'v', 'm')
    and relation.relname ilike '%pict%';

  if pict_objects is not null then
    raise exception 'Existing PICT database objects were found: %. Inspect them and their data before creating a replacement.', pict_objects;
  end if;

  select exists (
    select 1
    from pg_proc proc
    join pg_namespace namespace on namespace.oid = proc.pronamespace
    where namespace.nspname = 'public'
      and proc.proname ilike '%pict%'
  ) into has_pict_function;

  if has_pict_function then
    raise exception 'An existing PICT-related database function was found. Inspect it before applying this migration.';
  end if;

  select attribute.atttypid::regtype::text
    into legacy_column_type
  from pg_attribute attribute
  where attribute.attrelid = to_regclass('public.department_performance_manual_reports')
    and attribute.attname = 'pict_data'
    and attribute.attnum > 0
    and not attribute.attisdropped;

  has_legacy_pict_column := found;
  if has_legacy_pict_column then
    if legacy_column_type <> 'jsonb' then
      raise exception 'Legacy PICT data exists with an unexpected type. Inspect and back up it before applying this migration.';
    end if;

    execute
      'select exists (
         select 1
         from public.department_performance_manual_reports
         where pict_data is not null
           and pict_data <> ''null''::jsonb
           and pict_data <> ''[]''::jsonb
           and pict_data <> ''{}''::jsonb
       )'
      into has_legacy_pict_rows;

    if has_legacy_pict_rows then
      raise exception 'Legacy PICT records were found in department_performance_manual_reports.pict_data. Preserve and review them before creating the new store.';
    end if;
  end if;
end
$preflight$;

create table public.pict_reporting_periods (
  facility_id uuid not null references public.facilities (id) on delete restrict,
  reporting_year integer not null check (reporting_year between 2 and 9999),
  reporting_month smallint not null check (reporting_month between 1 and 12),
  zero_confirmed boolean not null default false,
  created_by uuid not null default auth.uid() references auth.users (id),
  updated_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (facility_id, reporting_year, reporting_month)
);

create table public.pict_record_sequences (
  facility_id uuid primary key references public.facilities (id) on delete restrict,
  last_record_number bigint not null default 0 check (last_record_number >= 0)
);

create table public.pict_patient_services (
  id uuid primary key default gen_random_uuid(),
  facility_id uuid not null references public.facilities (id) on delete restrict,
  record_number bigint not null check (record_number > 0),
  service_date date not null,
  reporting_year integer not null check (reporting_year between 2 and 9999),
  reporting_month smallint not null check (reporting_month between 1 and 12),
  notes text not null default '' check (char_length(notes) <= 500),
  idempotency_key uuid not null,
  created_by uuid not null default auth.uid() references auth.users (id),
  updated_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (facility_id, record_number),
  unique (facility_id, idempotency_key),
  foreign key (facility_id, reporting_year, reporting_month)
    references public.pict_reporting_periods (facility_id, reporting_year, reporting_month)
    on delete restrict
);

comment on table public.pict_patient_services is
  'One row per individual PICT service; record_number is facility-local and is not an official PICT indicator.';
comment on column public.pict_patient_services.service_date is
  'Gregorian ISO storage date corresponding to the Ethiopian date entered by the user.';
comment on column public.pict_patient_services.idempotency_key is
  'Client-generated request key that prevents retries from creating duplicate service rows.';

create index pict_patient_services_period_idx
  on public.pict_patient_services (facility_id, reporting_year, reporting_month, record_number desc);

create index pict_patient_services_date_idx
  on public.pict_patient_services (facility_id, service_date desc);

create trigger pict_reporting_periods_set_updated_at
before update on public.pict_reporting_periods
for each row execute function public.set_updated_at();

create trigger pict_patient_services_set_updated_at
before update on public.pict_patient_services
for each row execute function public.set_updated_at();

alter table public.pict_reporting_periods enable row level security;
alter table public.pict_record_sequences enable row level security;
alter table public.pict_patient_services enable row level security;

revoke all on public.pict_reporting_periods,
  public.pict_record_sequences,
  public.pict_patient_services
  from public, anon, authenticated;

grant select on public.pict_reporting_periods, public.pict_patient_services
  to authenticated;

create policy "Facility members can read PICT reporting periods"
  on public.pict_reporting_periods for select to authenticated
  using (public.is_facility_member(facility_id));

create policy "Facility members can read PICT service records"
  on public.pict_patient_services for select to authenticated
  using (public.is_facility_member(facility_id));

create function public.create_pict_patient_service(
  p_facility_id uuid,
  p_service_date date,
  p_reporting_year integer,
  p_reporting_month smallint,
  p_notes text,
  p_idempotency_key uuid
)
returns setof public.pict_patient_services
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  locked_facility uuid;
  existing_row public.pict_patient_services%rowtype;
  saved_row public.pict_patient_services%rowtype;
  next_record_number bigint;
  normalized_notes text := coalesce(btrim(p_notes), '');
begin
  if auth.uid() is null
    or not public.has_facility_role(
      p_facility_id,
      array['owner', 'admin', 'data_entry']::text[]
    ) then
    raise exception 'Authorized facility data-entry access is required.'
      using errcode = 'insufficient_privilege';
  end if;
  if p_service_date is null
    or p_reporting_year is null
    or p_reporting_year < 2
    or p_reporting_year > 9999
    or p_reporting_month is null
    or p_reporting_month < 1
    or p_reporting_month > 12
    or p_idempotency_key is null
    or char_length(normalized_notes) > 500 then
    raise exception 'Provide a valid service date, reporting period, request key, and note of at most 500 characters.';
  end if;

  select facility.id
    into locked_facility
  from public.facilities facility
  where facility.id = p_facility_id
  for update;
  if not found then
    raise exception 'The selected facility does not exist.';
  end if;

  select *
    into existing_row
  from public.pict_patient_services service
  where service.facility_id = p_facility_id
    and service.idempotency_key = p_idempotency_key
  for update;

  if found then
    if existing_row.service_date is distinct from p_service_date
      or existing_row.reporting_year is distinct from p_reporting_year
      or existing_row.reporting_month is distinct from p_reporting_month
      or existing_row.notes is distinct from normalized_notes then
      raise exception 'This request key was already used for different service details.';
    end if;
    return next existing_row;
    return;
  end if;

  insert into public.pict_reporting_periods (
    facility_id, reporting_year, reporting_month, zero_confirmed, updated_by
  ) values (
    p_facility_id, p_reporting_year, p_reporting_month, false, auth.uid()
  )
  on conflict (facility_id, reporting_year, reporting_month)
  do update set zero_confirmed = false, updated_by = auth.uid(), updated_at = now();

  insert into public.pict_record_sequences as sequence_row (
    facility_id, last_record_number
  ) values (
    p_facility_id, 1
  )
  on conflict (facility_id)
  do update set last_record_number = sequence_row.last_record_number + 1
  returning last_record_number into next_record_number;

  insert into public.pict_patient_services (
    facility_id, record_number, service_date, reporting_year, reporting_month,
    notes, idempotency_key, created_by, updated_by
  ) values (
    p_facility_id, next_record_number, p_service_date, p_reporting_year,
    p_reporting_month, normalized_notes, p_idempotency_key, auth.uid(), auth.uid()
  )
  returning * into saved_row;

  return next saved_row;
end;
$$;

create function public.update_pict_patient_service(
  p_facility_id uuid,
  p_record_id uuid,
  p_expected_updated_at timestamptz,
  p_service_date date,
  p_reporting_year integer,
  p_reporting_month smallint,
  p_notes text
)
returns setof public.pict_patient_services
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  locked_facility uuid;
  current_row public.pict_patient_services%rowtype;
  saved_row public.pict_patient_services%rowtype;
  normalized_notes text := coalesce(btrim(p_notes), '');
begin
  if auth.uid() is null
    or not public.has_facility_role(
      p_facility_id,
      array['owner', 'admin', 'data_entry']::text[]
    ) then
    raise exception 'Authorized facility data-entry access is required.'
      using errcode = 'insufficient_privilege';
  end if;
  if p_service_date is null
    or p_reporting_year is null
    or p_reporting_year < 2
    or p_reporting_year > 9999
    or p_reporting_month is null
    or p_reporting_month < 1
    or p_reporting_month > 12
    or p_expected_updated_at is null
    or char_length(normalized_notes) > 500 then
    raise exception 'Provide valid service details and the record version you are editing.';
  end if;

  select facility.id
    into locked_facility
  from public.facilities facility
  where facility.id = p_facility_id
  for update;
  if not found then
    raise exception 'The selected facility does not exist.';
  end if;

  select *
    into current_row
  from public.pict_patient_services service
  where service.facility_id = p_facility_id
    and service.id = p_record_id
  for update;
  if not found then
    raise exception 'This PICT service record no longer exists.';
  end if;
  if current_row.updated_at is distinct from p_expected_updated_at then
    raise exception 'This PICT service record changed after it was loaded. Reload it before editing.';
  end if;

  insert into public.pict_reporting_periods (
    facility_id, reporting_year, reporting_month, zero_confirmed, updated_by
  ) values (
    p_facility_id, p_reporting_year, p_reporting_month, false, auth.uid()
  )
  on conflict (facility_id, reporting_year, reporting_month)
  do update set zero_confirmed = false, updated_by = auth.uid(), updated_at = now();

  update public.pict_patient_services
  set service_date = p_service_date,
      reporting_year = p_reporting_year,
      reporting_month = p_reporting_month,
      notes = normalized_notes,
      updated_by = auth.uid()
  where facility_id = p_facility_id
    and id = p_record_id
  returning * into saved_row;

  update public.pict_reporting_periods
  set updated_by = auth.uid(), updated_at = now()
  where facility_id = current_row.facility_id
    and reporting_year = current_row.reporting_year
    and reporting_month = current_row.reporting_month
    and (current_row.reporting_year <> p_reporting_year
      or current_row.reporting_month <> p_reporting_month);

  return next saved_row;
end;
$$;

create function public.delete_pict_patient_service(
  p_facility_id uuid,
  p_record_id uuid,
  p_expected_updated_at timestamptz
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  locked_facility uuid;
  current_row public.pict_patient_services%rowtype;
begin
  if auth.uid() is null
    or not public.has_facility_role(
      p_facility_id,
      array['owner', 'admin']::text[]
    ) then
    raise exception 'Facility owner or admin access is required to delete PICT records.'
      using errcode = 'insufficient_privilege';
  end if;
  if p_expected_updated_at is null then
    raise exception 'Reload this record before deleting it.';
  end if;

  select facility.id
    into locked_facility
  from public.facilities facility
  where facility.id = p_facility_id
  for update;
  if not found then
    raise exception 'The selected facility does not exist.';
  end if;

  select *
    into current_row
  from public.pict_patient_services service
  where service.facility_id = p_facility_id
    and service.id = p_record_id
  for update;
  if not found then
    raise exception 'This PICT service record no longer exists.';
  end if;
  if current_row.updated_at is distinct from p_expected_updated_at then
    raise exception 'This PICT service record changed after it was loaded. Reload it before deleting.';
  end if;

  delete from public.pict_patient_services
  where facility_id = p_facility_id
    and id = p_record_id;

  update public.pict_reporting_periods
  set updated_by = auth.uid(), updated_at = now()
  where facility_id = current_row.facility_id
    and reporting_year = current_row.reporting_year
    and reporting_month = current_row.reporting_month;

  return true;
end;
$$;

create function public.confirm_pict_zero_period(
  p_facility_id uuid,
  p_reporting_year integer,
  p_reporting_month smallint
)
returns setof public.pict_reporting_periods
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  locked_facility uuid;
  saved_period public.pict_reporting_periods%rowtype;
begin
  if auth.uid() is null
    or not public.has_facility_role(
      p_facility_id,
      array['owner', 'admin', 'data_entry']::text[]
    ) then
    raise exception 'Authorized facility data-entry access is required.'
      using errcode = 'insufficient_privilege';
  end if;
  if p_reporting_year is null
    or p_reporting_year < 2
    or p_reporting_year > 9999
    or p_reporting_month is null
    or p_reporting_month < 1
    or p_reporting_month > 12 then
    raise exception 'Choose a valid Ethiopian reporting period.';
  end if;

  select facility.id
    into locked_facility
  from public.facilities facility
  where facility.id = p_facility_id
  for update;
  if not found then
    raise exception 'The selected facility does not exist.';
  end if;

  if exists (
    select 1
    from public.pict_patient_services service
    where service.facility_id = p_facility_id
      and service.reporting_year = p_reporting_year
      and service.reporting_month = p_reporting_month
  ) then
    raise exception 'This period has saved service records and cannot be confirmed as zero.';
  end if;

  insert into public.pict_reporting_periods (
    facility_id, reporting_year, reporting_month, zero_confirmed, updated_by
  ) values (
    p_facility_id, p_reporting_year, p_reporting_month, true, auth.uid()
  )
  on conflict (facility_id, reporting_year, reporting_month)
  do update set zero_confirmed = true, updated_by = auth.uid(), updated_at = now()
  returning * into saved_period;

  return next saved_period;
end;
$$;

create function public.list_pict_reporting_history(p_facility_id uuid)
returns table (
  reporting_year integer,
  reporting_month smallint,
  total_services bigint,
  last_updated_at timestamptz,
  zero_confirmed boolean
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
begin
  if auth.uid() is null or not public.is_facility_member(p_facility_id) then
    raise exception 'Facility membership is required to view PICT reporting history.'
      using errcode = 'insufficient_privilege';
  end if;

  return query
  select
    period.reporting_year,
    period.reporting_month,
    count(service.id)::bigint as total_services,
    greatest(period.updated_at, coalesce(max(service.updated_at), period.updated_at)),
    period.zero_confirmed
  from public.pict_reporting_periods period
  left join public.pict_patient_services service
    on service.facility_id = period.facility_id
    and service.reporting_year = period.reporting_year
    and service.reporting_month = period.reporting_month
  where period.facility_id = p_facility_id
  group by period.facility_id, period.reporting_year, period.reporting_month,
    period.updated_at, period.zero_confirmed
  order by period.reporting_year desc, period.reporting_month desc;
end;
$$;

revoke all on function public.create_pict_patient_service(uuid, date, integer, smallint, text, uuid)
  from public, anon, authenticated;
revoke all on function public.update_pict_patient_service(uuid, uuid, timestamptz, date, integer, smallint, text)
  from public, anon, authenticated;
revoke all on function public.delete_pict_patient_service(uuid, uuid, timestamptz)
  from public, anon, authenticated;
revoke all on function public.confirm_pict_zero_period(uuid, integer, smallint)
  from public, anon, authenticated;
revoke all on function public.list_pict_reporting_history(uuid)
  from public, anon, authenticated;

grant execute on function public.create_pict_patient_service(uuid, date, integer, smallint, text, uuid)
  to authenticated;
grant execute on function public.update_pict_patient_service(uuid, uuid, timestamptz, date, integer, smallint, text)
  to authenticated;
grant execute on function public.delete_pict_patient_service(uuid, uuid, timestamptz)
  to authenticated;
grant execute on function public.confirm_pict_zero_period(uuid, integer, smallint)
  to authenticated;
grant execute on function public.list_pict_reporting_history(uuid)
  to authenticated;

commit;
