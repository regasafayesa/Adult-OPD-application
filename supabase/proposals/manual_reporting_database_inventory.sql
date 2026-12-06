-- Read-only inventory for the retired Department Performance, PICT,
-- Hypertension, and Diabetes reporting features.
-- Run against the intended Supabase project before reviewing the removal SQL.

select to_regclass('public.department_performance_manual_reports')
  as manual_reporting_table;

select
  table_schema,
  table_name,
  column_name,
  data_type,
  is_nullable
from information_schema.columns
where table_schema not in ('pg_catalog', 'information_schema')
  and table_schema not like 'pg_toast%'
  and (
    table_name ilike '%department_performance%'
    or table_name ilike '%manual_report%'
    or table_name ilike '%pict%'
    or table_name ilike '%hypertension%'
    or table_name ilike '%diabetes%'
    or column_name in ('pict_data', 'hypertension_data', 'diabetes_data')
  )
order by table_name, ordinal_position;

select
  routine_schema,
  routine_name,
  specific_name,
  routine_type
from information_schema.routines
where routine_schema not in ('pg_catalog', 'information_schema')
  and routine_schema not like 'pg_toast%'
  and (
    routine_name ilike '%department_performance%'
    or routine_name ilike '%manual_report%'
    or routine_name ilike '%pict%'
    or routine_name ilike '%hypertension%'
    or routine_name ilike '%diabetes%'
  )
order by routine_name, specific_name;

select
  n.nspname as schema_name,
  p.proname as routine_name,
  p.oid::regprocedure as signature
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname not in ('pg_catalog', 'information_schema')
  and n.nspname not like 'pg_toast%'
  and (
    p.prosrc ilike '%department_performance_manual_reports%'
    or p.prosrc ilike '%pict_data%'
    or p.prosrc ilike '%hypertension_data%'
    or p.prosrc ilike '%diabetes_data%'
    or p.proname ilike '%department_performance%'
    or p.proname ilike '%manual_report%'
    or p.proname ilike '%pict%'
    or p.proname ilike '%hypertension%'
    or p.proname ilike '%diabetes%'
  )
order by p.proname, p.oid::regprocedure::text;

select
  pg_describe_object(dependency.classid, dependency.objid, dependency.objsubid)
    as dependent_object,
  dependency.deptype as dependency_type
from pg_depend dependency
where dependency.refclassid = 'pg_class'::regclass
  and dependency.refobjid = to_regclass('public.department_performance_manual_reports')
order by dependent_object;

select
  relation.relrowsecurity as row_level_security_enabled,
  relation.relforcerowsecurity as row_level_security_forced
from pg_class relation
where relation.oid = to_regclass('public.department_performance_manual_reports');

select
  grantee,
  privilege_type,
  is_grantable
from information_schema.role_table_grants
where table_schema = 'public'
  and table_name = 'department_performance_manual_reports'
order by grantee, privilege_type;

select
  schemaname,
  tablename,
  policyname,
  permissive,
  roles,
  cmd,
  qual,
  with_check
from pg_policies
where schemaname = 'public'
  and (
    tablename = 'department_performance_manual_reports'
    or coalesce(qual, '') ilike '%department_performance_manual_reports%'
    or coalesce(with_check, '') ilike '%department_performance_manual_reports%'
  )
order by tablename, policyname;

select
  trigger_schema,
  event_object_table,
  trigger_name,
  action_timing,
  event_manipulation,
  action_statement
from information_schema.triggers
where trigger_schema = 'public'
  and event_object_table = 'department_performance_manual_reports'
order by trigger_name, event_manipulation;

select
  schemaname,
  tablename,
  indexname,
  indexdef
from pg_indexes
where schemaname = 'public'
  and tablename = 'department_performance_manual_reports'
order by indexname;

select
  constraint_schema,
  table_name,
  constraint_name,
  constraint_type
from information_schema.table_constraints
where constraint_schema = 'public'
  and table_name = 'department_performance_manual_reports'
order by constraint_name;

select
  source_ns.nspname as source_schema,
  source.relname as source_table,
  constraint_row.conname as foreign_key,
  target_ns.nspname as target_schema,
  target.relname as target_table
from pg_constraint constraint_row
join pg_class source on source.oid = constraint_row.conrelid
join pg_namespace source_ns on source_ns.oid = source.relnamespace
join pg_class target on target.oid = constraint_row.confrelid
join pg_namespace target_ns on target_ns.oid = target.relnamespace
where constraint_row.contype = 'f'
  and (
    source.oid = to_regclass('public.department_performance_manual_reports')
    or target.oid = to_regclass('public.department_performance_manual_reports')
  )
order by source_ns.nspname, source.relname, constraint_row.conname;

-- This final count reveals a count only, not report contents.
do $row_count$
declare
  row_count bigint;
begin
  if to_regclass('public.department_performance_manual_reports') is null then
    raise notice 'Manual reporting table is absent; there are no rows to back up.';
  else
    execute 'select count(*) from public.department_performance_manual_reports'
      into row_count;
    raise notice 'Manual reporting table contains % rows.', row_count;
  end if;
end
$row_count$;
