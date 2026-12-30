begin;

create table public.encounter_date_correction_audit (
  id bigint generated always as identity primary key,
  facility_id uuid not null references public.facilities (id),
  changed_by uuid not null,
  occurred_at timestamptz not null default now(),
  record_count integer not null check (record_count > 0),
  original_dates jsonb not null,
  corrected_date date not null
);

create index encounter_date_correction_audit_facility_time_idx
  on public.encounter_date_correction_audit (facility_id, occurred_at desc);

alter table public.encounter_date_correction_audit enable row level security;
revoke all on public.encounter_date_correction_audit from public, anon, authenticated;

create function public.correct_facility_encounter_dates(
  p_facility_id uuid,
  p_encounter_ids text[],
  p_encounter_date date
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  requested_count integer;
  matched_count integer;
  audit_id bigint;
  original_dates jsonb;
  current_user_id uuid := auth.uid();
begin
  if current_user_id is null then
    raise exception 'A signed-in user is required to correct encounter dates';
  end if;
  if p_facility_id is null or not public.can_write_encounters(p_facility_id) then
    raise exception 'You are not authorized to correct encounters for this facility';
  end if;
  if p_encounter_date is null then
    raise exception 'A corrected encounter date is required';
  end if;
  if p_encounter_ids is null or cardinality(p_encounter_ids) = 0
    or array_position(p_encounter_ids, null) is not null then
    raise exception 'Select at least one valid encounter';
  end if;

  select count(*) into requested_count from unnest(p_encounter_ids);
  if requested_count <> (
    select count(distinct requested.id) from unnest(p_encounter_ids) as requested(id)
  ) then
    raise exception 'The selected encounter list contains duplicates';
  end if;

  perform 1
  from public.encounters as encounter
  where encounter.facility_id = p_facility_id
    and encounter.id = any(p_encounter_ids)
  for update;
  get diagnostics matched_count = row_count;

  if matched_count <> requested_count then
    raise exception 'One or more selected encounters are unavailable; no changes were saved';
  end if;

  select jsonb_agg(
    jsonb_build_object('date', grouped.encounter_date, 'count', grouped.record_count)
    order by grouped.encounter_date
  )
  into original_dates
  from (
    select encounter_date, count(*)::integer as record_count
    from public.encounters
    where facility_id = p_facility_id
      and id = any(p_encounter_ids)
    group by encounter_date
  ) as grouped;

  update public.encounters
  set encounter_date = p_encounter_date
  where facility_id = p_facility_id
    and id = any(p_encounter_ids);
  get diagnostics matched_count = row_count;

  if matched_count <> requested_count then
    raise exception 'The selected encounters changed during correction; no changes were saved';
  end if;

  insert into public.encounter_date_correction_audit (
    facility_id, changed_by, record_count, original_dates, corrected_date
  )
  values (
    p_facility_id, current_user_id, matched_count, original_dates, p_encounter_date
  )
  returning id into audit_id;

  return jsonb_build_object('updated_count', matched_count, 'audit_id', audit_id);
end;
$$;

create function public.list_facility_encounter_date_corrections(
  p_facility_id uuid,
  p_limit integer default 20
)
returns table (
  id bigint,
  occurred_at timestamptz,
  record_count integer,
  original_dates jsonb,
  corrected_date date,
  changed_by uuid
)
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
begin
  if auth.uid() is null or p_facility_id is null
    or not public.can_manage_facility(p_facility_id) then
    raise exception 'Only facility owners and administrators can review correction history';
  end if;

  return query
  select audit.id, audit.occurred_at, audit.record_count,
    audit.original_dates, audit.corrected_date, audit.changed_by
  from public.encounter_date_correction_audit as audit
  where audit.facility_id = p_facility_id
  order by audit.occurred_at desc, audit.id desc
  limit least(greatest(coalesce(p_limit, 20), 1), 100);
end;
$$;

revoke all on function public.correct_facility_encounter_dates(uuid, text[], date)
  from public, anon, authenticated;
grant execute on function public.correct_facility_encounter_dates(uuid, text[], date)
  to authenticated;
revoke all on function public.list_facility_encounter_date_corrections(uuid, integer)
  from public, anon, authenticated;
grant execute on function public.list_facility_encounter_date_corrections(uuid, integer)
  to authenticated;

commit;
