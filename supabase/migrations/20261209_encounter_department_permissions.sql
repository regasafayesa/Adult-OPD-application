-- Allow authenticated facility users to write the encounter department field.
begin;

grant insert (department) on public.encounters to authenticated;
grant update (department) on public.encounters to authenticated;

commit;
