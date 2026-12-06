begin;

do $preflight$
begin
  if to_regclass('public.facility_settings') is null
    or to_regprocedure('public.can_manage_facility(uuid)') is null then
    raise exception 'Required facility settings or authorization schema is missing; inspect the deployed schema before applying this migration.';
  end if;
end
$preflight$;

alter table public.facility_settings
  add column if not exists monthly_pdf_color text not null default '#000000';

do $color_constraint$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.facility_settings'::regclass
      and conname = 'facility_settings_monthly_pdf_color_check'
  ) then
    alter table public.facility_settings
      add constraint facility_settings_monthly_pdf_color_check
      check (monthly_pdf_color ~ '^#[0-9A-Fa-f]{6}$');
  end if;
end
$color_constraint$;

commit;
