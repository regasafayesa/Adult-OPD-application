-- REVIEW-ONLY proposal. This file is intentionally outside supabase/migrations
-- and is not executed by the application or Supabase CLI.
--
-- Run manual_reporting_database_inventory.sql against the intended project,
-- review its complete output, and take an independent Supabase backup first.
-- This proposal preserves a full row copy before its deletion transaction.
-- Do not run until the inventory is confirmed and the change is approved.
--
-- Objects covered:
--   public.department_performance_manual_reports and its PICT, hypertension,
--   and diabetes JSONB data, table-local policies, triggers, indexes,
--   constraints, and grants;
--   public.validate_department_performance_manual_report();
--   public.valid_department_performance_rows(jsonb, text[]).
--
-- No facilities, memberships, encounters, diagnoses, monthly diagnosis
-- counts, shared authorization functions, or shared department columns are
-- dropped. DROP TABLE uses RESTRICT; there is no CASCADE.

begin;

do $backup_preflight$
declare
  target_table oid := to_regclass('public.department_performance_manual_reports');
  actual_columns integer;
  expected_columns integer;
  has_complete_read_access boolean;
  unexpected_routines text;
  unexpected_tables text;
  unrelated_foreign_keys text;
begin
  if target_table is null then
    raise exception 'Expected public.department_performance_manual_reports is absent. Re-run the read-only inventory; no backup or deletion was made.';
  end if;

  select count(*)
    into actual_columns
  from pg_attribute
  where attrelid = target_table
    and attnum > 0
    and not attisdropped;

  select count(*)
    into expected_columns
  from pg_attribute
  where attrelid = target_table
    and attnum > 0
    and not attisdropped
    and attname = any(array[
      'id', 'facility_id', 'department_id', 'reporting_calendar',
      'reporting_year', 'reporting_month', 'pict_data',
      'hypertension_data', 'diabetes_data', 'created_by', 'updated_by',
      'created_at', 'updated_at'
    ]);

  if actual_columns <> 13 or expected_columns <> 13 then
    raise exception 'The manual-report table columns differ from the reviewed 13-column schema. No backup or deletion was made.';
  end if;

  select
    current_role_entry.rolsuper
      or current_role_entry.rolbypassrls
      or (
        target_table_owner.rolname = current_user
        and not target_relation.relforcerowsecurity
      )
    into has_complete_read_access
  from pg_roles current_role_entry
  join pg_class target_relation on target_relation.oid = target_table
  join pg_roles target_table_owner on target_table_owner.oid = target_relation.relowner
  where current_role_entry.rolname = current_user;

  if has_complete_read_access is distinct from true then
    raise exception 'Current role cannot be verified as able to back up every row despite RLS. Run only as the table owner (without FORCE ROW LEVEL SECURITY) or a superuser/BYPASSRLS role.';
  end if;

  if exists (
    select 1
    from pg_attribute
    where attrelid = target_table
      and attname in ('pict_data', 'hypertension_data', 'diabetes_data')
      and atttypid <> 'jsonb'::regtype
  ) then
    raise exception 'A manual-report JSONB column has an unexpected type. No backup or deletion was made.';
  end if;

  select string_agg(format('%I.%I', n.nspname, c.relname), ', ')
    into unexpected_tables
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname not in ('pg_catalog', 'information_schema')
    and n.nspname not like 'pg_toast%'
    and c.relkind in ('r', 'p')
    and c.oid <> target_table
    and (
      c.relname ilike '%department_performance%'
      or c.relname ilike '%manual_report%'
      or c.relname ilike '%pict%'
      or c.relname ilike '%hypertension%'
      or c.relname ilike '%diabetes%'
    );

  if unexpected_tables is not null then
    raise exception 'Additional feature-named tables exist: %. Back them up and review them before updating this proposal.', unexpected_tables;
  end if;

  select string_agg(p.oid::regprocedure::text, ', ')
    into unexpected_routines
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname not in ('pg_catalog', 'information_schema')
    and n.nspname not like 'pg_toast%'
    and (
      p.proname ilike '%department_performance%'
      or p.proname ilike '%manual_report%'
      or p.proname ilike '%pict%'
      or p.proname ilike '%hypertension%'
      or p.proname ilike '%diabetes%'
      or p.prosrc ilike '%department_performance_manual_reports%'
      or p.prosrc ilike '%pict_data%'
      or p.prosrc ilike '%hypertension_data%'
      or p.prosrc ilike '%diabetes_data%'
    )
    and not (
      coalesce(
        p.oid = to_regprocedure('public.validate_department_performance_manual_report()'),
        false
      )
      or coalesce(
        p.oid = to_regprocedure('public.valid_department_performance_rows(jsonb, text[])'),
        false
      )
    );

  if unexpected_routines is not null then
    raise exception 'Unreviewed feature-related routines exist: %. Inspect them and update the proposal before proceeding.', unexpected_routines;
  end if;

  select string_agg(
      format('%I.%I (%I)', source_ns.nspname, source.relname, constraint_row.conname),
      ', '
    )
    into unrelated_foreign_keys
  from pg_constraint constraint_row
  join pg_class source on source.oid = constraint_row.conrelid
  join pg_namespace source_ns on source_ns.oid = source.relnamespace
  where constraint_row.contype = 'f'
    and constraint_row.confrelid = target_table
    and constraint_row.conrelid <> target_table;

  if unrelated_foreign_keys is not null then
    raise exception 'Other tables reference the manual-report table: %. Review those dependencies; no backup or deletion was made.', unrelated_foreign_keys;
  end if;

  if to_regnamespace('aopd_feature_retirement_20261204') is not null then
    raise exception 'Backup schema aopd_feature_retirement_20261204 already exists. Inspect it and choose a new backup name; no data was overwritten.';
  end if;
end
$backup_preflight$;

create schema aopd_feature_retirement_20261204;
revoke all on schema aopd_feature_retirement_20261204 from public, anon, authenticated;

create table aopd_feature_retirement_20261204.department_performance_manual_reports
as table public.department_performance_manual_reports;

revoke all on table aopd_feature_retirement_20261204.department_performance_manual_reports
  from public, anon, authenticated;

comment on table aopd_feature_retirement_20261204.department_performance_manual_reports
  is 'Pre-removal row backup of public.department_performance_manual_reports. Retain until explicitly approved for deletion.';

do $backup_verify$
declare
  source_count bigint;
  backup_count bigint;
begin
  select count(*) into source_count
  from public.department_performance_manual_reports;
  select count(*) into backup_count
  from aopd_feature_retirement_20261204.department_performance_manual_reports;

  if source_count <> backup_count then
    raise exception 'Backup verification failed: source has % rows and backup has % rows.', source_count, backup_count;
  end if;

  raise notice 'Backed up % manual-report rows to aopd_feature_retirement_20261204.department_performance_manual_reports.', backup_count;
end
$backup_verify$;

commit;

-- Deletion phase. This is a separate transaction so a failed preflight or
-- RESTRICT dependency check cannot roll back the committed row backup.
begin;

lock table public.department_performance_manual_reports in access exclusive mode;

do $delete_preflight$
declare
  target_table oid := to_regclass('public.department_performance_manual_reports');
  has_difference boolean;
begin
  if target_table is null then
    raise exception 'The source table is absent. No deletion was made.';
  end if;

  if to_regclass('aopd_feature_retirement_20261204.department_performance_manual_reports') is null then
    raise exception 'The required row backup is absent. No deletion was made.';
  end if;

  execute
    'select exists (
       (select * from public.department_performance_manual_reports
        except all
        select * from aopd_feature_retirement_20261204.department_performance_manual_reports)
       union all
       (select * from aopd_feature_retirement_20261204.department_performance_manual_reports
        except all
        select * from public.department_performance_manual_reports)
     )'
    into has_difference;

  if has_difference then
    raise exception 'Source rows differ from the backup. No deletion was made.';
  end if;

  if exists (
    select 1
    from pg_trigger
    where tgfoid in (
      to_regprocedure('public.validate_department_performance_manual_report()'),
      to_regprocedure('public.valid_department_performance_rows(jsonb, text[])')
    )
      and not tgisinternal
      and tgrelid <> target_table
  ) then
    raise exception 'A feature validation function is attached to another table. Review dependencies; no deletion was made.';
  end if;

  if exists (
    select 1
    from pg_policy policy_row
    where policy_row.polrelid <> target_table
      and (
        coalesce(pg_get_expr(policy_row.polqual, policy_row.polrelid), '') ilike '%department_performance_manual_reports%'
        or coalesce(pg_get_expr(policy_row.polwithcheck, policy_row.polrelid), '') ilike '%department_performance_manual_reports%'
      )
  ) then
    raise exception 'A policy on another table references the manual-report table. Review dependencies; no deletion was made.';
  end if;
end
$delete_preflight$;

do $drop_table_objects$
declare
  object_row record;
begin
  for object_row in
    select polname
    from pg_policy
    where polrelid = 'public.department_performance_manual_reports'::regclass
  loop
    execute format(
      'drop policy %I on public.department_performance_manual_reports',
      object_row.polname
    );
  end loop;

  for object_row in
    select tgname
    from pg_trigger
    where tgrelid = 'public.department_performance_manual_reports'::regclass
      and not tgisinternal
  loop
    execute format(
      'alter table public.department_performance_manual_reports drop trigger %I',
      object_row.tgname
    );
  end loop;
end
$drop_table_objects$;

drop table public.department_performance_manual_reports restrict;

drop function if exists public.validate_department_performance_manual_report() restrict;
drop function if exists public.valid_department_performance_rows(jsonb, text[]) restrict;

commit;

-- Retain aopd_feature_retirement_20261204.department_performance_manual_reports
-- as the verified backup until its owner explicitly approves its later removal.
