-- Add platform approval dashboard data and a durable decision history.
-- Existing facility, membership, invitation, patient, and reporting rows are
-- retained; this migration only adds approval metadata and functions.

begin;

alter table public.facility_registration_requests
  add column if not exists reviewer_message text;

do $replace_registration_status_check$
declare
  constraint_name text;
begin
  for constraint_name in
    select constraint_row.conname
    from pg_constraint as constraint_row
    where constraint_row.conrelid = 'public.facility_registration_requests'::regclass
      and constraint_row.contype = 'c'
      and pg_get_constraintdef(constraint_row.oid) ilike '%status%'
      and pg_get_constraintdef(constraint_row.oid) ilike '%pending%'
  loop
    execute format(
      'alter table public.facility_registration_requests drop constraint %I',
      constraint_name
    );
  end loop;
end;
$replace_registration_status_check$;

alter table public.facility_registration_requests
  add constraint facility_registration_requests_status_check
  check (status in ('pending', 'needs_info', 'approved', 'rejected'));

drop index if exists public.facility_registration_pending_requester_idx;
drop index if exists public.facility_registration_pending_code_ci_idx;

create unique index if not exists facility_registration_open_requester_idx
  on public.facility_registration_requests (requested_by)
  where status in ('pending', 'needs_info');

create unique index if not exists facility_registration_open_code_ci_idx
  on public.facility_registration_requests (lower(btrim(facility_code)))
  where status in ('pending', 'needs_info')
    and facility_code is not null
    and btrim(facility_code) <> '';

create table if not exists public.facility_registration_request_events (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.facility_registration_requests (id) on delete cascade,
  actor_id uuid references auth.users (id) on delete set null,
  action text not null check (action in (
    'submitted', 'approved', 'rejected', 'information_requested'
  )),
  previous_status text check (previous_status in ('pending', 'needs_info', 'approved', 'rejected')),
  new_status text not null check (new_status in ('pending', 'needs_info', 'approved', 'rejected')),
  message text,
  event_at timestamptz not null default now()
);

create index if not exists facility_registration_request_events_request_idx
  on public.facility_registration_request_events (request_id, event_at desc);

alter table public.facility_registration_request_events enable row level security;

drop policy if exists "Platform administrators can read registration events"
  on public.facility_registration_request_events;
create policy "Platform administrators can read registration events"
  on public.facility_registration_request_events for select to authenticated
  using (public.is_platform_admin());

revoke all on public.facility_registration_request_events from public, anon, authenticated;

insert into public.facility_registration_request_events (
  request_id, actor_id, action, previous_status, new_status, event_at
)
select request_row.id, request_row.requested_by, 'submitted', null, 'pending', request_row.created_at
from public.facility_registration_requests as request_row
where not exists (
  select 1
  from public.facility_registration_request_events as event_row
  where event_row.request_id = request_row.id
    and event_row.action = 'submitted'
);

insert into public.facility_registration_request_events (
  request_id, actor_id, action, previous_status, new_status, message, event_at
)
select
  request_row.id,
  request_row.reviewed_by,
  request_row.status,
  'pending',
  request_row.status,
  request_row.rejection_reason,
  request_row.reviewed_at
from public.facility_registration_requests as request_row
where request_row.status in ('approved', 'rejected')
  and request_row.reviewed_at is not null
  and not exists (
    select 1
    from public.facility_registration_request_events as event_row
    where event_row.request_id = request_row.id
      and event_row.action = request_row.status
      and event_row.event_at = request_row.reviewed_at
  );

create or replace function public.get_platform_approval_summary()
returns table (
  pending_count bigint,
  approved_count bigint,
  rejected_count bigint,
  total_facilities bigint
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Platform administrator access is required'
      using errcode = '42501';
  end if;

  return query
  select
    count(*) filter (where request_row.status = 'pending'),
    count(*) filter (where request_row.status = 'approved'),
    count(*) filter (where request_row.status = 'rejected'),
    (select count(*) from public.facilities)
  from public.facility_registration_requests as request_row;
end;
$$;

create or replace function public.list_platform_facility_registration_requests()
returns table (
  request_id uuid,
  requested_by uuid,
  requester_name text,
  requester_email text,
  facility_name text,
  facility_code text,
  facility_type text,
  region text,
  zone text,
  woreda text,
  contact_email text,
  contact_phone text,
  reporting_year integer,
  status text,
  rejection_reason text,
  reviewer_message text,
  reviewed_by uuid,
  facility_id uuid,
  submitted_at timestamptz,
  reviewed_at timestamptz
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Platform administrator access is required'
      using errcode = '42501';
  end if;

  return query
  select
    request_row.id,
    request_row.requested_by,
    coalesce(
      nullif(user_row.raw_user_meta_data ->> 'full_name', ''),
      nullif(user_row.raw_user_meta_data ->> 'name', '')
    ),
    user_row.email::text,
    request_row.facility_name,
    request_row.facility_code,
    request_row.facility_type,
    request_row.region,
    request_row.zone,
    request_row.woreda,
    request_row.contact_email,
    request_row.contact_phone,
    request_row.reporting_year,
    request_row.status,
    request_row.rejection_reason,
    request_row.reviewer_message,
    request_row.reviewed_by,
    request_row.facility_id,
    request_row.created_at,
    request_row.reviewed_at
  from public.facility_registration_requests as request_row
  left join auth.users as user_row on user_row.id = request_row.requested_by
  order by request_row.created_at desc;
end;
$$;

create or replace function public.list_platform_facility_invitations()
returns table (
  invitation_id uuid,
  facility_id uuid,
  facility_name text,
  facility_type text,
  region text,
  zone text,
  woreda text,
  email text,
  role text,
  status text,
  invited_by uuid,
  created_at timestamptz,
  accepted_at timestamptz
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Platform administrator access is required'
      using errcode = '42501';
  end if;

  return query
  select
    invitation.id,
    invitation.facility_id,
    coalesce(nullif(facility.facility_name, ''), nullif(settings.health_center_name, '')),
    facility.facility_type,
    settings.region,
    settings.zone,
    settings.woreda,
    invitation.email,
    invitation.role,
    invitation.status,
    invitation.invited_by,
    invitation.created_at,
    invitation.accepted_at
  from public.facility_invitations as invitation
  join public.facilities as facility on facility.id = invitation.facility_id
  left join public.facility_settings as settings on settings.facility_id = facility.id
  order by invitation.created_at desc;
end;
$$;

create or replace function public.list_platform_approval_events()
returns table (
  event_id uuid,
  request_id uuid,
  facility_name text,
  actor_id uuid,
  action text,
  previous_status text,
  new_status text,
  message text,
  event_at timestamptz
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Platform administrator access is required'
      using errcode = '42501';
  end if;

  return query
  select
    event_row.id,
    event_row.request_id,
    request_row.facility_name,
    event_row.actor_id,
    event_row.action,
    event_row.previous_status,
    event_row.new_status,
    event_row.message,
    event_row.event_at
  from public.facility_registration_request_events as event_row
  join public.facility_registration_requests as request_row
    on request_row.id = event_row.request_id
  order by event_row.event_at desc;
end;
$$;

create or replace function public.submit_facility_registration(
  p_facility_name text,
  p_facility_code text,
  p_region text,
  p_zone text,
  p_woreda text,
  p_facility_type text,
  p_contact_email text,
  p_contact_phone text,
  p_reporting_year integer
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  requester uuid := auth.uid();
  normalized_code text := nullif(upper(btrim(coalesce(p_facility_code, ''))), '');
  request_id uuid;
begin
  if requester is null then
    raise exception 'Authentication is required to register a facility'
      using errcode = '42501';
  end if;

  if p_facility_name is null or btrim(p_facility_name) = ''
    or p_region is null or btrim(p_region) = ''
    or p_zone is null or btrim(p_zone) = ''
    or p_woreda is null or btrim(p_woreda) = ''
    or p_facility_type is null or btrim(p_facility_type) = ''
    or p_contact_email is null
    or p_contact_email !~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$'
    or p_reporting_year is null or p_reporting_year not between 1 and 9999
    or length(coalesce(p_contact_phone, '')) > 40 then
    raise exception 'Facility registration fields are invalid'
      using errcode = '22023';
  end if;

  if exists (
    select 1 from public.facilities as facility
    where normalized_code is not null
      and lower(btrim(facility.facility_code)) = lower(normalized_code)
  ) then
    raise exception 'That facility code is already registered'
      using errcode = '23505';
  end if;

  insert into public.facility_registration_requests (
    requested_by, facility_name, facility_code, region, zone, woreda,
    facility_type, contact_email, contact_phone, reporting_year
  ) values (
    requester, btrim(p_facility_name), normalized_code, btrim(p_region),
    btrim(p_zone), btrim(p_woreda), btrim(p_facility_type),
    lower(btrim(p_contact_email)), btrim(coalesce(p_contact_phone, '')),
    p_reporting_year
  )
  returning id into request_id;

  insert into public.facility_registration_request_events (
    request_id, actor_id, action, new_status
  ) values (request_id, requester, 'submitted', 'pending');

  return request_id;
end;
$$;

create or replace function public.approve_facility_registration(p_request_id uuid)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  request_row public.facility_registration_requests%rowtype;
  new_facility_id uuid;
begin
  if not public.is_platform_admin() then
    raise exception 'Platform administrator access is required'
      using errcode = '42501';
  end if;

  select * into request_row
  from public.facility_registration_requests
  where id = p_request_id and status in ('pending', 'needs_info')
  for update;

  if not found then
    raise exception 'The open facility request was not found'
      using errcode = 'P0002';
  end if;

  insert into public.facilities (
    facility_name, facility_code, facility_type, contact_email, contact_phone
  ) values (
    request_row.facility_name, request_row.facility_code,
    request_row.facility_type, request_row.contact_email, request_row.contact_phone
  )
  returning id into new_facility_id;

  insert into public.facility_settings (
    facility_id, health_center_name, region, zone, woreda, reporting_year
  ) values (
    new_facility_id, request_row.facility_name, request_row.region,
    request_row.zone, request_row.woreda, request_row.reporting_year
  );

  insert into public.facility_memberships (facility_id, user_id, role)
  values (new_facility_id, request_row.requested_by, 'owner');

  update public.facility_registration_requests
  set status = 'approved',
      rejection_reason = null,
      reviewer_message = null,
      reviewed_by = auth.uid(),
      facility_id = new_facility_id,
      reviewed_at = now()
  where id = request_row.id;

  insert into public.facility_registration_request_events (
    request_id, actor_id, action, previous_status, new_status
  ) values (
    request_row.id, auth.uid(), 'approved', request_row.status, 'approved'
  );

  return new_facility_id;
end;
$$;

create or replace function public.reject_facility_registration(
  p_request_id uuid,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  request_row public.facility_registration_requests%rowtype;
  rejection_message text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if not public.is_platform_admin() then
    raise exception 'Platform administrator access is required'
      using errcode = '42501';
  end if;

  if rejection_message is null or length(rejection_message) > 500 then
    raise exception 'A rejection reason between 1 and 500 characters is required'
      using errcode = '22023';
  end if;

  select * into request_row
  from public.facility_registration_requests
  where id = p_request_id and status in ('pending', 'needs_info')
  for update;

  if not found then
    raise exception 'The open facility request was not found'
      using errcode = 'P0002';
  end if;

  update public.facility_registration_requests
  set status = 'rejected',
      rejection_reason = rejection_message,
      reviewer_message = null,
      reviewed_by = auth.uid(),
      reviewed_at = now()
  where id = request_row.id;

  insert into public.facility_registration_request_events (
    request_id, actor_id, action, previous_status, new_status, message
  ) values (
    request_row.id, auth.uid(), 'rejected', request_row.status, 'rejected',
    rejection_message
  );
end;
$$;

create or replace function public.request_facility_registration_information(
  p_request_id uuid,
  p_message text
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  request_row public.facility_registration_requests%rowtype;
  information_message text := nullif(btrim(coalesce(p_message, '')), '');
begin
  if not public.is_platform_admin() then
    raise exception 'Platform administrator access is required'
      using errcode = '42501';
  end if;

  if information_message is null or length(information_message) > 1000 then
    raise exception 'A request message between 1 and 1000 characters is required'
      using errcode = '22023';
  end if;

  select * into request_row
  from public.facility_registration_requests
  where id = p_request_id and status = 'pending'
  for update;

  if not found then
    raise exception 'The pending facility request was not found'
      using errcode = 'P0002';
  end if;

  update public.facility_registration_requests
  set status = 'needs_info',
      reviewer_message = information_message,
      rejection_reason = null,
      reviewed_by = auth.uid(),
      reviewed_at = now()
  where id = request_row.id;

  insert into public.facility_registration_request_events (
    request_id, actor_id, action, previous_status, new_status, message
  ) values (
    request_row.id, auth.uid(), 'information_requested', request_row.status,
    'needs_info', information_message
  );
end;
$$;

revoke all on function public.get_platform_approval_summary() from public, anon;
revoke all on function public.list_platform_facility_registration_requests() from public, anon;
revoke all on function public.list_platform_facility_invitations() from public, anon;
revoke all on function public.list_platform_approval_events() from public, anon;
revoke all on function public.submit_facility_registration(text, text, text, text, text, text, text, text, integer)
  from public, anon;
revoke all on function public.approve_facility_registration(uuid) from public, anon;
revoke all on function public.reject_facility_registration(uuid, text) from public, anon;
revoke all on function public.request_facility_registration_information(uuid, text)
  from public, anon;

grant execute on function public.get_platform_approval_summary() to authenticated;
grant execute on function public.list_platform_facility_registration_requests() to authenticated;
grant execute on function public.list_platform_facility_invitations() to authenticated;
grant execute on function public.list_platform_approval_events() to authenticated;
grant execute on function public.submit_facility_registration(text, text, text, text, text, text, text, text, integer)
  to authenticated;
grant execute on function public.approve_facility_registration(uuid) to authenticated;
grant execute on function public.reject_facility_registration(uuid, text) to authenticated;
grant execute on function public.request_facility_registration_information(uuid, text)
  to authenticated;

commit;
