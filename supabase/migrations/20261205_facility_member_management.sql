begin;

do $preflight$
begin
  if to_regclass('public.facilities') is null
    or to_regclass('public.facility_memberships') is null
    or to_regclass('public.facility_invitations') is null
    or to_regclass('public.facility_settings') is null
    or to_regprocedure('public.can_manage_facility(uuid)') is null then
    raise exception 'Required facility membership, invitation, or authorization schema is missing; inspect the deployed schema before applying this migration.';
  end if;
end
$preflight$;

alter table public.facility_invitations
  add column if not exists expires_at timestamptz;

alter table public.facility_invitations
  drop constraint if exists facility_invitations_status_check;

alter table public.facility_invitations
  add constraint facility_invitations_status_check
  check (status in ('pending', 'accepted', 'revoked', 'expired'));

create index if not exists facility_invitations_pending_expiry_idx
  on public.facility_invitations (facility_id, expires_at)
  where status = 'pending';

create table if not exists public.facility_membership_audit (
  id uuid primary key default gen_random_uuid(),
  facility_id uuid not null,
  actor_id uuid,
  subject_user_id uuid,
  subject_email text,
  invitation_id uuid,
  action text not null check (action in (
    'member_added',
    'member_role_changed',
    'member_removed',
    'invitation_created',
    'invitation_accepted',
    'invitation_revoked',
    'invitation_expired'
  )),
  previous_role text,
  new_role text,
  occurred_at timestamptz not null default now()
);

create index if not exists facility_membership_audit_facility_time_idx
  on public.facility_membership_audit (facility_id, occurred_at desc);

alter table public.facility_membership_audit enable row level security;
revoke all on public.facility_membership_audit from public, anon, authenticated;

create or replace function public.audit_facility_membership_change()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  subject_id uuid;
  subject_email text;
begin
  if tg_op = 'DELETE' then
    subject_id := old.user_id;
  else
    subject_id := new.user_id;
  end if;

  select account.email::text
    into subject_email
  from auth.users as account
  where account.id = subject_id;

  if tg_op = 'INSERT' then
    insert into public.facility_membership_audit (
      facility_id, actor_id, subject_user_id, subject_email, action, new_role
    ) values (
      new.facility_id, auth.uid(), new.user_id, subject_email, 'member_added', new.role
    );
    return new;
  elsif tg_op = 'UPDATE' then
    if old.role is distinct from new.role then
      insert into public.facility_membership_audit (
        facility_id, actor_id, subject_user_id, subject_email,
        action, previous_role, new_role
      ) values (
        new.facility_id, auth.uid(), new.user_id, subject_email,
        'member_role_changed', old.role, new.role
      );
    end if;
    return new;
  else
    insert into public.facility_membership_audit (
      facility_id, actor_id, subject_user_id, subject_email, action, previous_role
    ) values (
      old.facility_id, auth.uid(), old.user_id, subject_email, 'member_removed', old.role
    );
    return old;
  end if;
end;
$$;

create or replace function public.audit_facility_invitation_change()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  event_action text;
begin
  if tg_op = 'INSERT' then
    insert into public.facility_membership_audit (
      facility_id, actor_id, subject_email, invitation_id, action, new_role
    ) values (
      new.facility_id, coalesce(auth.uid(), new.invited_by), new.email,
      new.id, 'invitation_created', new.role
    );
    return new;
  end if;

  if new.status is distinct from old.status then
    event_action := case new.status
      when 'accepted' then 'invitation_accepted'
      when 'revoked' then 'invitation_revoked'
      when 'expired' then 'invitation_expired'
      else null
    end;
    if event_action is not null then
      insert into public.facility_membership_audit (
        facility_id, actor_id, subject_email, invitation_id,
        action, previous_role, new_role
      ) values (
        new.facility_id,
        case when new.status = 'expired' then null else coalesce(auth.uid(), new.invited_by) end,
        new.email,
        new.id, event_action, old.role, new.role
      );
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists facility_membership_audit_trigger on public.facility_memberships;
create trigger facility_membership_audit_trigger
after insert or update or delete on public.facility_memberships
for each row execute function public.audit_facility_membership_change();

drop trigger if exists facility_invitation_audit_trigger on public.facility_invitations;
create trigger facility_invitation_audit_trigger
after insert or update on public.facility_invitations
for each row execute function public.audit_facility_invitation_change();

create or replace function public.list_facility_member_directory(p_facility_id uuid)
returns table (
  user_id uuid,
  email text,
  display_name text,
  role text,
  created_at timestamptz,
  last_activity_at timestamptz,
  status text
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
begin
  if not public.can_manage_facility(p_facility_id) then
    raise exception 'Facility owner or admin access is required'
      using errcode = '42501';
  end if;

  return query
  select
    membership.user_id,
    account.email::text,
    coalesce(
      nullif(btrim(account.raw_user_meta_data ->> 'full_name'), ''),
      nullif(btrim(account.raw_user_meta_data ->> 'name'), ''),
      nullif(btrim(account.raw_user_meta_data ->> 'display_name'), '')
    ),
    membership.role,
    membership.created_at,
    account.last_sign_in_at,
    case
      when account.banned_until > now() then 'inactive'
      else 'active'
    end
  from public.facility_memberships as membership
  join auth.users as account on account.id = membership.user_id
  where membership.facility_id = p_facility_id
  order by membership.created_at, account.email;
end;
$$;

create or replace function public.list_facility_invitations(p_facility_id uuid)
returns table (
  id uuid,
  email text,
  role text,
  status text,
  created_at timestamptz,
  accepted_at timestamptz,
  expires_at timestamptz
)
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
begin
  if not public.can_manage_facility(p_facility_id) then
    raise exception 'Facility owner or admin access is required'
      using errcode = '42501';
  end if;

  update public.facility_invitations as invitation
  set status = 'expired'
  where invitation.facility_id = p_facility_id
    and invitation.status = 'pending'
    and invitation.expires_at is not null
    and invitation.expires_at <= now();

  return query
  select invitation.id, invitation.email, invitation.role, invitation.status,
    invitation.created_at, invitation.accepted_at, invitation.expires_at
  from public.facility_invitations as invitation
  where invitation.facility_id = p_facility_id
  order by invitation.created_at desc;
end;
$$;

create or replace function public.list_facility_member_activity(
  p_facility_id uuid,
  p_limit integer default 50
)
returns table (
  id uuid,
  actor_email text,
  subject_email text,
  action text,
  previous_role text,
  new_role text,
  occurred_at timestamptz
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
begin
  if not public.can_manage_facility(p_facility_id) then
    raise exception 'Facility owner or admin access is required'
      using errcode = '42501';
  end if;

  return query
  select
    event.id,
    actor.email::text,
    coalesce(subject.email::text, event.subject_email),
    event.action,
    event.previous_role,
    event.new_role,
    event.occurred_at
  from public.facility_membership_audit as event
  left join auth.users as actor on actor.id = event.actor_id
  left join auth.users as subject on subject.id = event.subject_user_id
  where event.facility_id = p_facility_id
  order by event.occurred_at desc
  limit least(greatest(coalesce(p_limit, 50), 1), 100);
end;
$$;

create or replace function public.change_facility_member_role(
  p_facility_id uuid,
  p_user_id uuid,
  p_role text
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  actor_role text;
  target_role text;
  owner_count integer;
begin
  if auth.uid() is null then
    raise exception 'A signed-in facility administrator is required'
      using errcode = '42501';
  end if;

  perform 1
  from public.facilities as facility
  where facility.id = p_facility_id
  for update;
  if not found then
    raise exception 'Facility was not found'
      using errcode = 'P0002';
  end if;

  select membership.role into actor_role
  from public.facility_memberships as membership
  where membership.facility_id = p_facility_id
    and membership.user_id = auth.uid();

  select membership.role into target_role
  from public.facility_memberships as membership
  where membership.facility_id = p_facility_id
    and membership.user_id = p_user_id
  for update;

  if actor_role is null or actor_role not in ('owner', 'admin') then
    raise exception 'Facility owner or admin access is required'
      using errcode = '42501';
  end if;
  if target_role is null then
    raise exception 'Facility member was not found'
      using errcode = 'P0002';
  end if;
  if p_role is null or p_role not in ('admin', 'data_entry', 'viewer') then
    raise exception 'Select a supported facility role'
      using errcode = '22023';
  end if;
  if target_role = p_role then
    return;
  end if;
  if actor_role = 'admin'
    and (
      target_role not in ('data_entry', 'viewer')
      or p_role not in ('data_entry', 'viewer')
    ) then
    raise exception 'Administrators may only manage data-entry and viewer roles'
      using errcode = '42501';
  end if;

  if target_role = 'owner' then
    select count(*) into owner_count
    from public.facility_memberships as membership
    where membership.facility_id = p_facility_id
      and membership.role = 'owner';
    if owner_count <= 1 then
      raise exception 'The last facility owner cannot be demoted'
        using errcode = '42501';
    end if;
  end if;

  update public.facility_memberships
  set role = p_role
  where facility_id = p_facility_id
    and user_id = p_user_id;
end;
$$;

create or replace function public.invite_facility_member(
  p_facility_id uuid,
  p_email text,
  p_role text
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  actor_role text;
  invitation_id uuid;
  normalized_email text := lower(btrim(coalesce(p_email, '')));
begin
  perform 1
  from public.facilities as facility
  where facility.id = p_facility_id
  for update;
  if not found then
    raise exception 'Facility was not found'
      using errcode = 'P0002';
  end if;

  select membership.role into actor_role
  from public.facility_memberships as membership
  where membership.facility_id = p_facility_id
    and membership.user_id = auth.uid();

  if actor_role is null or actor_role not in ('owner', 'admin') then
    raise exception 'Facility owner or admin access is required'
      using errcode = '42501';
  end if;
  if p_role is null
    or p_role not in ('admin', 'data_entry', 'viewer')
    or (p_role = 'admin' and actor_role <> 'owner') then
    raise exception 'You are not authorized to assign that facility role'
      using errcode = '42501';
  end if;
  if normalized_email = ''
    or normalized_email !~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$' then
    raise exception 'A valid invitation email is required'
      using errcode = '22023';
  end if;

  update public.facility_invitations as invitation
  set status = 'expired'
  where invitation.facility_id = p_facility_id
    and invitation.status = 'pending'
    and invitation.expires_at is not null
    and invitation.expires_at <= now();

  if exists (
    select 1
    from auth.users as account
    join public.facility_memberships as membership
      on membership.user_id = account.id
    where membership.facility_id = p_facility_id
      and lower(account.email) = normalized_email
  ) then
    raise exception 'That user is already a member of this facility'
      using errcode = '23505';
  end if;

  insert into public.facility_invitations (
    facility_id, email, role, invited_by, expires_at
  )
  values (
    p_facility_id, normalized_email, p_role, auth.uid(), now() + interval '7 days'
  )
  returning id into invitation_id;

  return invitation_id;
end;
$$;

create or replace function public.accept_facility_invitation(p_invitation_id uuid)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  actor_id uuid := auth.uid();
  actor_email text;
  invitation public.facility_invitations%rowtype;
begin
  if actor_id is null then
    raise exception 'A signed-in account with a verified email is required'
      using errcode = '42501';
  end if;

  select lower(btrim(account.email))
    into actor_email
  from auth.users as account
  where account.id = actor_id and account.email_confirmed_at is not null;

  if actor_email is null or actor_email = '' then
    raise exception 'A signed-in account with a verified email is required'
      using errcode = '42501';
  end if;

  select * into invitation
  from public.facility_invitations
  where id = p_invitation_id and status = 'pending'
  for update;

  if not found or lower(invitation.email) <> actor_email then
    raise exception 'No pending invitation was found for this signed-in email'
      using errcode = '42501';
  end if;
  if invitation.expires_at is not null and invitation.expires_at <= now() then
    raise exception 'This invitation has expired. Ask a facility administrator for a new invitation.'
      using errcode = '42501';
  end if;

  if exists (
    select 1 from public.facility_memberships
    where facility_id = invitation.facility_id and user_id = actor_id
  ) then
    raise exception 'This account is already a member of the facility'
      using errcode = '23505';
  end if;

  insert into public.facility_memberships (facility_id, user_id, role)
  values (invitation.facility_id, actor_id, invitation.role);

  update public.facility_invitations
  set status = 'accepted', accepted_at = now()
  where id = invitation.id;

  return invitation.facility_id;
end;
$$;

create or replace function public.list_my_facility_invitations()
returns table (
  invitation_id uuid,
  facility_id uuid,
  facility_name text,
  email text,
  role text,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
  select invitation.id,
    invitation.facility_id,
    coalesce(nullif(facility.facility_name, ''), settings.health_center_name, 'Health facility'),
    invitation.email,
    invitation.role,
    invitation.created_at
  from public.facility_invitations as invitation
  join auth.users as account
    on account.id = auth.uid()
   and lower(account.email) = lower(invitation.email)
   and account.email_confirmed_at is not null
  join public.facilities as facility on facility.id = invitation.facility_id
  left join public.facility_settings as settings on settings.facility_id = facility.id
  where invitation.status = 'pending'
    and (invitation.expires_at is null or invitation.expires_at > now());
$$;

create or replace function public.revoke_facility_invitation(p_invitation_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  invitation public.facility_invitations%rowtype;
begin
  select * into invitation
  from public.facility_invitations
  where id = p_invitation_id
    and status = 'pending'
    and (expires_at is null or expires_at > now())
  for update;

  if not found or not public.can_manage_facility(invitation.facility_id) then
    raise exception 'Facility owner or admin access is required'
      using errcode = '42501';
  end if;

  update public.facility_invitations
  set status = 'revoked'
  where id = invitation.id;
end;
$$;

revoke all on function public.audit_facility_membership_change() from public, anon, authenticated;
revoke all on function public.audit_facility_invitation_change() from public, anon, authenticated;
revoke all on function public.list_facility_member_directory(uuid) from public, anon;
revoke all on function public.list_facility_invitations(uuid) from public, anon;
revoke all on function public.list_facility_member_activity(uuid, integer) from public, anon;
revoke all on function public.change_facility_member_role(uuid, uuid, text) from public, anon;
revoke all on function public.invite_facility_member(uuid, text, text) from public, anon;
revoke all on function public.accept_facility_invitation(uuid) from public, anon;
revoke all on function public.list_my_facility_invitations() from public, anon;
revoke all on function public.revoke_facility_invitation(uuid) from public, anon;

grant execute on function public.list_facility_member_directory(uuid) to authenticated;
grant execute on function public.list_facility_invitations(uuid) to authenticated;
grant execute on function public.list_facility_member_activity(uuid, integer) to authenticated;
grant execute on function public.change_facility_member_role(uuid, uuid, text) to authenticated;
grant execute on function public.invite_facility_member(uuid, text, text) to authenticated;
grant execute on function public.accept_facility_invitation(uuid) to authenticated;
grant execute on function public.list_my_facility_invitations() to authenticated;
grant execute on function public.revoke_facility_invitation(uuid) to authenticated;

commit;
